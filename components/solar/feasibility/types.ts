/** 사업성 검토 화면의 부지 · 둘레 자료 — FeasibilityTool 이 짓고 판들이 읽는다 */
import type { Dem } from '@/lib/solar-map/dem';
import type { LocalProjection, Ring } from '@/lib/solar-map/geo';
import type { PolygonGeometry } from '@/lib/solar-map/polygon';
import type { BuildingFeature } from '@/lib/solar-map/shading';

export type PolyFeature = { type: 'Feature'; properties: Record<string, unknown>; geometry: PolygonGeometry };

export interface Site {
  feature: PolyFeature;
  /** 필지를 골랐나 · 설치 구역(옥상은 지붕)을 먼저 그려 그것이 부지가 됐나 */
  source: 'parcel' | 'draw';
  label: string;
}

/** 부지의 평면 좌표 — 부지 가운데를 원점으로 한 미터 좌표(LocalProjection) */
export interface SiteGeo {
  proj: LocalProjection;
  rings: Ring[];
  area: number;
  lon: number;
  lat: number;
  bbox: [number, number, number, number];
}

/** 부지 둘레 자료 — 부지(둘레 상자)가 바뀌면 다시 받는다 */
export interface SiteContext {
  key: string;
  buildings: BuildingFeature[];
  buildingSource: string;
  /** 둘레 건물이 너무 많아 일부만 받았다 */
  truncated: boolean;
  /** 둘레 건물을 못 받은 까닭 — 받았으면 null(그때 0동은 정말 0동이다) */
  buildingErr: string | null;
  dem: Dem;
  /** 지형 타일 일부를 못 받았다(「타일 N장 못 받음」) — 다 못 받았으면 dem 의 이름이 말한다 */
  demNote: string | null;
  zoning: string[];
  /** 용도지역을 못 받은 까닭 — 받았는데 없으면 null */
  zoningErr: string | null;
}
