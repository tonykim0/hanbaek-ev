/**
 * 사업성 검토 지도의 겹 — 부모(FeasibilityTool)가 짓고 지도(MapView)가 그린다. 겹 이름 하나가 지도 소스 하나다.
 * 지도 파일은 maplibre 를 불러 무거우므로(브라우저에서만) 이름 · 모양은 여기 따로 둔다 — 부모가 지도 묶음 없이 쓴다.
 */
import type { FeatureCollection } from 'geojson';
import type { Map as MlMap } from 'maplibre-gl';

export type MapMode = 'pan' | 'parcel' | 'draw' | 'building';

export const MAP_SOURCES = ['buildings', 'shadows', 'site', 'inset', 'tables', 'samples', 'slope', 'draft'] as const;
export type MapSource = (typeof MAP_SOURCES)[number];
export type MapLayers = Record<MapSource, FeatureCollection>;

export const EMPTY_FC: FeatureCollection = { type: 'FeatureCollection', features: [] };

export function emptyLayers(): MapLayers {
  return { buildings: EMPTY_FC, shadows: EMPTY_FC, site: EMPTY_FC, inset: EMPTY_FC, tables: EMPTY_FC, samples: EMPTY_FC, slope: EMPTY_FC, draft: EMPTY_FC };
}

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
