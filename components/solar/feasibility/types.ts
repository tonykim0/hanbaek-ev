/** 사업성 검토 화면의 부지 · 둘레 자료 — FeasibilityTool 이 짓고 판들이 읽는다 */
import type { Dem } from '@/lib/solar-map/dem';
import type { LocalProjection, Ring } from '@/lib/solar-map/geo';
import type { PolygonGeometry } from '@/lib/solar-map/polygon';
import type { BuildingFeature } from '@/lib/solar-map/shading';

export type PolyFeature = { type: 'Feature'; properties: Record<string, unknown>; geometry: PolygonGeometry };

export interface Site {
  feature: PolyFeature;
  /** 필지를 골랐나 · 손으로 그렸나 · 건물 지붕을 골랐나 */
  source: 'parcel' | 'draw' | 'building';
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
  dem: Dem;
  zoning: string[];
}
