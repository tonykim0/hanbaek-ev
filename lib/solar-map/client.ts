// 사업성 검토 — 브라우저가 자료를 받는 길. 필지 · 건물 · 용도지역은 콘솔 API(키는 서버), 지형(DEM)은 공개 타일을 바로 받는다.
import { FlatDem, LayeredDem, TerrariumDem, type Dem } from './dem';
import type { ParcelFeature } from './vworld-data';
import type { BuildingFeature } from './shading';

export type BBoxLL = [number, number, number, number];

async function getJson<T>(url: string, what: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { cache: 'no-store' });
  } catch {
    throw new Error(`${what} — 연결 실패`);
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `${what} — HTTP ${res.status}`);
  return body;
}

export async function fetchParcel(lng: number, lat: number): Promise<ParcelFeature | null> {
  const r = await getJson<{ feature: ParcelFeature | null }>(`/api/solar/map/parcel?lng=${lng}&lat=${lat}`, '필지');
  return r.feature;
}

export async function fetchBuildings(bbox: BBoxLL): Promise<{ features: BuildingFeature[]; source: string; truncated: boolean }> {
  return getJson(`/api/solar/map/buildings?bbox=${bbox.map((v) => v.toFixed(6)).join(',')}`, '둘레 건물');
}

export async function fetchZoning(lng: number, lat: number): Promise<string[]> {
  const r = await getJson<{ zones: string[] }>(`/api/solar/map/zoning?lng=${lng}&lat=${lat}`, '용도지역');
  return r.zones;
}

/** 부지 둘레 DEM: 상세(z14 — 경사) + 광역(z11 — 먼 산의 수평선). 둘 다 못 받으면 평지로 친다 */
export async function loadDem(bbox: BBoxLL): Promise<{ dem: Dem; note: string | null }> {
  const [w, s, e, n] = bbox;
  const latMid = (s + n) / 2;
  const dLat = (m: number) => m / 110_574;
  const dLon = (m: number) => m / (111_320 * Math.cos((latMid * Math.PI) / 180));
  const detail = new TerrariumDem(14);
  const wide = new TerrariumDem(11);
  const [f1, f2] = await Promise.all([
    detail.load(w - dLon(150), s - dLat(150), e + dLon(150), n + dLat(150)),
    wide.load(w - dLon(7000), s - dLat(7000), e + dLon(7000), n + dLat(7000)),
  ]);
  if (detail.tileCount === 0 && wide.tileCount === 0) return { dem: new FlatDem('지형 자료 없음 — 평지 가정'), note: '지형(DEM)을 못 받아 평지로 가정' };
  return { dem: new LayeredDem([detail, wide]), note: f1 + f2 > 0 ? `지형(DEM) 타일 ${f1 + f2}장 못 받음` : null };
}
