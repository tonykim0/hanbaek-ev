/**
 * 사업성 검토의 바깥 자료(서버에서만) — VWorld 의 필지 · 둘레 건물 · 용도지역. 키는 서버에만 있다.
 * 원형(hanbaek-solar-map)의 /api/vworld/* 를 옮겼다. 부르는 길은 부지 검토와 같은 lib/solar/sources/vworld 의 features 다.
 */
import { features, type Feature } from '@/lib/solar/sources/vworld';
import { parseJimok } from './finance';
import type { BuildingFeature } from './shading';
import type { PolygonGeometry } from './polygon';

export type ParcelFeature = {
  type: 'Feature';
  geometry: PolygonGeometry;
  properties: { pnu: string; jibun: string; addr: string; jiga: number | null; gosiYear: string | null; jimok: string | null };
};

const geometryOf = (f: Feature): PolygonGeometry | null => {
  const polys = f.polygons.filter((p) => p.length && p[0].length >= 4) as number[][][][];
  if (!polys.length) return null;
  return polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys };
};
const text = (v: unknown): string => (v == null ? '' : String(v));

/** 누른 자리의 필지 하나 — 연속지적도 LP_PA_CBND_BUBUN(공시지가 · 지목이 같이 온다) */
export async function parcelFeatureAt(lng: number, lat: number): Promise<ParcelFeature | null> {
  const f = (await features('LP_PA_CBND_BUBUN', { geomFilter: `POINT(${lng} ${lat})` }, 10))[0];
  const geometry = f ? geometryOf(f) : null;
  if (!f || !geometry) return null;
  const p = f.properties;
  const jiga = Number(p.jiga);
  return {
    type: 'Feature',
    geometry,
    properties: {
      pnu: text(p.pnu),
      jibun: text(p.jibun),
      addr: text(p.addr),
      jiga: p.jiga != null && text(p.jiga).trim() !== '' && Number.isFinite(jiga) ? jiga : null,
      gosiYear: text(p.gosi_year) || null,
      jimok: parseJimok(text(p.jibun)),
    },
  };
}

/** 층 높이(m) — 도로명주소 건물에는 높이가 없어 지상 층수 × 이 값으로 센다. 층수가 없으면 1층으로 친다 */
export const FLOOR_HEIGHT_M = 3.3;
/** 둘레 한 변의 한도(m) — 넘으면 받지 않는다(바깥 자료의 하루 한도) */
export const MAX_BBOX_M = 6000;
const CELL_M = 1100; // VWorld 데이터 API 는 BOX 를 2㎢ 안으로 받는다 — 1.1km 칸으로 나눈다
const PAGE = 1000;
const MAX_PAGES = 3;

export function bboxMeters([w, s, e, n]: [number, number, number, number]): { wM: number; hM: number } {
  const lat = (s + n) / 2;
  return { wM: (e - w) * 111_320 * Math.cos((lat * Math.PI) / 180), hM: (n - s) * 110_574 };
}

/** 둘레의 건물 — 도로명주소 건물(LT_C_SPBD). 칸으로 나눠 받고 칸마다 셋째 쪽까지, 같은 건물(관리번호)은 한 번 */
export async function buildingsAround(bbox: [number, number, number, number]): Promise<{ features: BuildingFeature[]; truncated: boolean }> {
  const [w, s, e, n] = bbox;
  const { wM, hM } = bboxMeters(bbox);
  const nx = Math.min(6, Math.max(1, Math.ceil(wM / CELL_M)));
  const ny = Math.min(6, Math.max(1, Math.ceil(hM / CELL_M)));
  const cells: string[] = [];
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const x0 = w + ((e - w) * i) / nx;
      const x1 = w + ((e - w) * (i + 1)) / nx;
      const y0 = s + ((n - s) * j) / ny;
      const y1 = s + ((n - s) * (j + 1)) / ny;
      cells.push(`BOX(${x0},${y0},${x1},${y1})`);
    }
  let truncated = false;
  const cellFeatures = async (box: string): Promise<Feature[]> => {
    const out: Feature[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const got = await features('LT_C_SPBD', { geomFilter: box }, PAGE, page);
      out.push(...got);
      if (got.length < PAGE) return out;
    }
    truncated = true;
    return out;
  };
  // 넷씩 — 칸 수십 개를 한꺼번에 던지지 않는다
  const all: Feature[] = [];
  for (let i = 0; i < cells.length; i += 4) for (const fs of await Promise.all(cells.slice(i, i + 4).map(cellFeatures))) all.push(...fs);

  const seen = new Set<string>();
  const out: BuildingFeature[] = [];
  for (const f of all) {
    const geometry = geometryOf(f);
    if (!geometry) continue;
    const p = f.properties;
    const id = text(p.bd_mgt_sn) || `${geometry.type}:${JSON.stringify(geometry.coordinates).slice(0, 80)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const floors = Number(p.gro_flo_co) || 0;
    out.push({
      type: 'Feature',
      id,
      geometry,
      properties: { height: Math.max(1, floors) * FLOOR_HEIGHT_M, floors: floors || null, name: text(p.buld_nm) || null, estimated: !floors },
    });
  }
  return { features: out, truncated };
}

const ZONE_LAYERS = [
  { id: 'LT_C_UQ111', label: '도시지역' },
  { id: 'LT_C_UQ112', label: '관리지역' },
  { id: 'LT_C_UQ113', label: '농림지역' },
  { id: 'LT_C_UQ114', label: '자연환경보전지역' },
];

/** 그 자리의 용도지역(국토계획법) — 넷 중 걸리는 것의 세부 이름(「계획관리지역」). 한 겹이 실패해도 나머지는 돌려준다 */
export async function zonesAt(lng: number, lat: number): Promise<{ zones: string[]; failed: number }> {
  let failed = 0;
  const got = await Promise.all(
    ZONE_LAYERS.map(async (l) => {
      try {
        const fs = await features(l.id, { geomFilter: `POINT(${lng} ${lat})` }, 10);
        return fs.map((f) => text(f.properties.uname) || l.label);
      } catch {
        failed++;
        return [];
      }
    }),
  );
  return { zones: [...new Set(got.flat())], failed };
}
