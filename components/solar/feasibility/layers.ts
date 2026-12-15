/**
 * 사업성 검토 지도의 겹 — 부모(FeasibilityTool)가 짓고 지도(MapView)가 그린다. 겹 이름 하나가 지도 소스 하나다.
 * 지도 파일은 maplibre 를 불러 무거우므로(브라우저에서만) 이름 · 모양은 여기 따로 둔다 — 부모가 지도 묶음 없이 쓴다.
 */
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { Map as MlMap } from 'maplibre-gl';
import { ringToLngLat, type LocalProjection, type Ring, type XY } from '@/lib/solar-map/geo';
import type { LayoutResult, SlopeGrid } from '@/lib/solar-map/layout';
import { unionGeometries, type PolygonGeometry } from '@/lib/solar-map/polygon';
import { shadowRings, type Building } from '@/lib/solar-map/shading';
import type { SunPos } from '@/lib/solar-map/sun';

export type MapMode = 'pan' | 'parcel' | 'draw' | 'building';

export const MAP_SOURCES = ['buildings', 'shadows', 'site', 'inset', 'tables', 'samples', 'slope', 'draft'] as const;
export type MapSource = (typeof MAP_SOURCES)[number];
export type MapLayers = Record<MapSource, FeatureCollection>;

export const EMPTY_FC: FeatureCollection = { type: 'FeatureCollection', features: [] };

/**
 * 지도에 넘길 겹 — ★겉의 id 를 뗀다★. maplibre 는 GeoJSON 을 타일로 구울 때 글 id 를 parseInt 해 varint 로 쓰는데, 둘레 건물의 id(도로명주소
 * 건물관리번호 — 25자리 숫자 글 · vworld-data 가 겹친 건물을 거르는 열쇠)는 2^64 를 넘어 「Given varint doesn't fit into 10 bytes」로 그 타일을
 * 통째로 버렸다 — 둘레 건물이 지도에 하나도 서지 않았다(2D 칸 · 3D 높이 모두 · 2026-12-15 고침). 음영 셈은 자료를 바로 읽어 맞았다.
 * 지도는 id 를 쓰지 않는다(feature-state 없음)
 */
export function withoutIds(fs: ReadonlyArray<{ properties: unknown; geometry: unknown }>): FeatureCollection {
  return { type: 'FeatureCollection', features: fs.map((f) => ({ type: 'Feature', properties: f.properties, geometry: f.geometry }) as Feature) };
}

/*
 * 겹 짓기 — 겹마다 따로 짓는다. ★지도는 바뀐 겹만 다시 받는다★(MapView sync 가 겹을 그 객체로 견준다). 그전에는 겹 여덟을 한 묶음으로
 * 지어, 해 시각 막대를 움직일 때마다(재생은 0.18초마다) 모듈 수만 장 · 둘레 건물 천여 동까지 새로 지어 지도에 다시 넘겼다 — 지도는 넘겨받은
 * 겹을 그때마다 타일로 다시 굽는다. 시각이 바꾸는 겹은 그림자 · 음영점 둘이다.
 */
const fc = (features: Feature[]): FeatureCollection => (features.length ? { type: 'FeatureCollection', features } : EMPTY_FC);
const feature = (geometry: Geometry, properties: Record<string, unknown> = {}): Feature => ({ type: 'Feature', properties, geometry });

/** 그리는 중인 꼭짓점과 이은 선(셋부터 닫는다) */
export function draftLayer(pts: [number, number][]): FeatureCollection {
  const feats: Feature[] = pts.map((p) => feature({ type: 'Point', coordinates: p }));
  if (pts.length > 1) feats.push(feature({ type: 'LineString', coordinates: pts.length > 2 ? [...pts, pts[0]] : pts }));
  return fc(feats);
}

/** 도형 하나(부지 · 이격선) */
export function shapeLayer(g: PolygonGeometry | null | undefined): FeatureCollection {
  return g ? fc([feature(g)]) : EMPTY_FC;
}

/** 모듈 테이블 — 3D 는 바닥(base) · 꼭대기(top) 높이로 세운다. 바닥은 지붕 위(surface) + 가대 높이에서 테이블 높이의 절반을 내린 자리 */
export function tablesLayer(layout: LayoutResult, proj: LocalProjection, surface: number, mountHeight: number): FeatureCollection {
  const base = surface + Math.max(0.2, mountHeight - layout.geom.rise / 2);
  const top = base + Math.max(0.25, layout.geom.rise);
  return fc(layout.tables.map((t) => feature({ type: 'Polygon', coordinates: [ringToLngLat(t.ring, proj)] }, { base, top })));
}

/** 음영점 — 상태 s 는 instantShading 의 states(색은 SAMPLE_KEYS) */
export function samplesLayer(samples: XY[], states: ArrayLike<number>, proj: LocalProjection): FeatureCollection {
  return fc(samples.map((p, i) => feature({ type: 'Point', coordinates: proj.toLngLat(p) }, { s: states[i] })));
}

/** 경사도 칸 */
export function slopeLayer(slope: SlopeGrid, proj: LocalProjection): FeatureCollection {
  const h = slope.cell / 2;
  return fc(
    slope.cells.map((c) => {
      const ring: Ring = [
        [c.x - h, c.y - h],
        [c.x + h, c.y - h],
        [c.x + h, c.y + h],
        [c.x - h, c.y + h],
      ];
      return feature({ type: 'Polygon', coordinates: [ringToLngLat(ring, proj)] }, { slope: c.slope });
    }),
  );
}

/** 둘레 건물의 그림자 — 겹친 그림자는 한 덩이로(겹친 곳이 진해지지 않게). 너무 많으면(400 넘게) 겹친 채 둔다 */
export function shadowsLayer(buildings: Building[], sun: SunPos, proj: LocalProjection): FeatureCollection {
  const polys: PolygonGeometry[] = shadowRings(buildings, sun, 0).map((r) => ({ type: 'Polygon', coordinates: [ringToLngLat(r, proj)] }));
  const merged = polys.length > 1 && polys.length < 400 ? unionGeometries(polys) : null;
  return fc((merged ? [merged] : polys).map((g) => feature(g)));
}

/*
 * 겹의 색 — 지도(MapView 의 paint)와 지도 밑 범례(MapTools LayerLegend)가 같이 읽는다. 범례의 색이 지도와 갈리면 범례가 틀린 말을 한다.
 */
/** 그림자 — 겹친 그림자는 한 덩이로 칠한다(FeasibilityTool) */
export const SHADOW_FILL = { color: '#0b1220', opacity: 0.42 } as const;
/** 둘레 건물(2D) — 옅은 칸 + 흰 테두리. 3D 는 높이로 세운다 */
export const BUILDING_FILL = { color: '#e2e8f0', opacity: 0.35, outline: '#f8fafc' } as const;
/** 음영점 — 상태 s: 0 햇빛 · 2 지형 그늘 · 그 밖(1 건물 그늘 · 3 둘 다 · 해 진 시간)은 진한 색 */
export const SAMPLE_KEYS = {
  sun: { color: '#fde047', label: '햇빛' },
  terrain: { color: '#ea580c', label: '지형 그늘' },
  shade: { color: '#0f172a', label: '건물 그늘' },
} as const;

/** 경사도 칸의 색 — 지도의 step 식과 같은 경계(범례도 이것을 읽는다) */
export const SLOPE_STEPS: ReadonlyArray<{ color: string; label: string }> = [
  { color: '#22c55e', label: '5° 미만' },
  { color: '#a3e635', label: '5–10°' },
  { color: '#facc15', label: '10–15°' },
  { color: '#f97316', label: '15–20°' },
  { color: '#dc2626', label: '20° 이상' },
];

/**
 * 지금 지도 화면을 PNG 로 — 검토 보고서의 배치도. 3초 안에 못 그리면 빈 글.
 * 그린 직후(render 안)에 읽어야 WebGL 버퍼가 남아 있다. maplibre 를 값으로 부르지 않는다 — 이 파일은 지도 없이도 불린다.
 */
export function snapshot(map: MlMap): Promise<string> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(''), 3000);
    map.once('render', () => {
      clearTimeout(t);
      try {
        resolve(map.getCanvas().toDataURL('image/png'));
      } catch {
        resolve('');
      }
    });
    map.triggerRepaint();
  });
}
