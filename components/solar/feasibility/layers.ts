/**
 * 사업성 검토 지도의 겹 — 부모(FeasibilityTool)가 짓고 지도(MapView)가 그린다. 겹 이름 하나가 지도 소스 하나다.
 * 지도 파일은 maplibre 를 불러 무거우므로(브라우저에서만) 이름 · 모양은 여기 따로 둔다 — 부모가 지도 묶음 없이 쓴다.
 */
import type { Feature, FeatureCollection } from 'geojson';
import type { Map as MlMap } from 'maplibre-gl';

export type MapMode = 'pan' | 'parcel' | 'draw' | 'building';

export const MAP_SOURCES = ['buildings', 'shadows', 'site', 'inset', 'tables', 'samples', 'slope', 'draft'] as const;
export type MapSource = (typeof MAP_SOURCES)[number];
export type MapLayers = Record<MapSource, FeatureCollection>;

export const EMPTY_FC: FeatureCollection = { type: 'FeatureCollection', features: [] };

export function emptyLayers(): MapLayers {
  return { buildings: EMPTY_FC, shadows: EMPTY_FC, site: EMPTY_FC, inset: EMPTY_FC, tables: EMPTY_FC, samples: EMPTY_FC, slope: EMPTY_FC, draft: EMPTY_FC };
}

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
