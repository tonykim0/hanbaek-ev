// 부지 유형·설계조건·모듈 배치
import { LAYOUT, MODULE, TILT_DEG } from '@/lib/solar/assumptions';
import type { Dem } from './dem';
import {
  type LocalProjection,
  type Ring,
  type XY,
  intersectIntervals,
  pointInRings,
  ringsArea,
  ringsBBox,
  scanlineIntervals,
} from './geo';
import { type SunPos, kstDate, solarNoonMinutes, sunPosition } from './sun';

const RAD = Math.PI / 180;

export type SiteType = 'ground' | 'agri' | 'parking' | 'rooftop' | 'floating';

export const SITE_TYPES: { key: SiteType; label: string; hint: string }[] = [
  { key: 'ground', label: '노지', hint: '일반 토지 지상형' },
  { key: 'agri', label: '영농형', hint: '농지 위 높은 구조물, 차광률 제한' },
  { key: 'parking', label: '주차장', hint: '카포트(차양형) 구조물' },
  { key: 'rooftop', label: '옥상', hint: '공장·창고 지붕/옥상' },
  { key: 'floating', label: '수상', hint: '저수지·유수지 부유식' },
];

export interface ModuleSpec {
  id: string;
  label: string;
  /** 장변(m) */
  length: number;
  /** 단변(m) */
  width: number;
  watt: number;
}

// 일반적인 시판 규격 예시 — 실제 견적 모델로 교체해서 쓰세요. n645 는 부지 검토가 지붕에 까는 모듈(lib/solar/assumptions MODULE) — 옥상의 처음 값이라
// 부지 검토 · 제안서와 같은 장수 · kW 가 나온다(lib/solar-map/roof-layout)
export const MODULES: ModuleSpec[] = [
  { id: 'n620', label: 'N형 620W · 2382×1134', length: 2.382, width: 1.134, watt: 620 },
  { id: 'n645', label: `N형 ${MODULE.watt}W · 2382×1134 (부지 검토 기준)`, length: MODULE.lengthM, width: MODULE.widthM, watt: MODULE.watt },
  { id: 'n590', label: 'N형 590W · 2278×1134', length: 2.278, width: 1.134, watt: 590 },
  { id: 'n700', label: 'N형 700W · 2384×1303', length: 2.384, width: 1.303, watt: 700 },
  { id: 'p450', label: '소형 450W · 1903×1134 (지붕용)', length: 1.903, width: 1.134, watt: 450 },
];

export type SpacingMode = 'auto' | 'gap' | 'coverage';

export interface DesignConfig {
  siteType: SiteType;
  /** 경계 이격(m) */
  setback: number;
  /** 지면 최대 경사(°) — 초과 구역 제외 */
  maxSlope: number;
  /** 정지(절성토) 후 설치 가정 — 경사 제한 무시, 토목비 가산 */
  allowGrading: boolean;
  /** 패널 방위(°), 정남=180 */
  azimuth: number;
  /** 패널 경사각(°) */
  tilt: number;
  moduleId: string;
  /** 테이블당 모듈 단수 */
  rowsPerTable: number;
  orientation: 'portrait' | 'landscape';
  spacingMode: SpacingMode;
  /** spacingMode=gap: 열 사이 통로(m) */
  gap: number;
  /** spacingMode=coverage: 투영 피복률(%) */
  coverage: number;
  /** 패널 높이(지면/옥상면 기준 m) — 음영 분석 높이 */
  mountHeight: number;
  /** 옥상: 지붕 높이(m, 지면 기준) */
  roofHeight: number;
}

export const PRESETS: Record<SiteType, Omit<DesignConfig, 'siteType' | 'roofHeight'>> = {
  ground: { setback: 3, maxSlope: 15, allowGrading: false, azimuth: 180, tilt: 30, moduleId: 'n620', rowsPerTable: 2, orientation: 'portrait', spacingMode: 'auto', gap: 3, coverage: 45, mountHeight: 1.0 },
  agri: { setback: 3, maxSlope: 10, allowGrading: false, azimuth: 180, tilt: 30, moduleId: 'n620', rowsPerTable: 2, orientation: 'portrait', spacingMode: 'coverage', gap: 4, coverage: 30, mountHeight: 3.5 },
  parking: { setback: 1, maxSlope: 30, allowGrading: true, azimuth: 180, tilt: 5, moduleId: 'n620', rowsPerTable: 4, orientation: 'portrait', spacingMode: 'gap', gap: 6, coverage: 50, mountHeight: 3.0 },
  // 옥상은 부지 검토의 배치(lib/solar/layout layoutRoof)로 깐다 — 경사 · 가장자리 이격 · 모듈을 그 값으로 둬야 처음 값이 같다(roof-layout)
  rooftop: { setback: LAYOUT.setbackM, maxSlope: 30, allowGrading: true, azimuth: 180, tilt: TILT_DEG.roof, moduleId: 'n645', rowsPerTable: 1, orientation: 'portrait', spacingMode: 'auto', gap: 1, coverage: 60, mountHeight: 0.5 },
  floating: { setback: 10, maxSlope: 90, allowGrading: true, azimuth: 180, tilt: 12, moduleId: 'n620', rowsPerTable: 2, orientation: 'landscape', spacingMode: 'gap', gap: 1.2, coverage: 60, mountHeight: 0.5 },
};

export function defaultConfig(siteType: SiteType, roofHeight = 10): DesignConfig {
  return { siteType, roofHeight, ...PRESETS[siteType] };
}

/** 경사 적용 대상인지 (옥상·주차장·수상은 지형 경사 무시) */
export function usesTerrainSlope(t: SiteType) {
  return t === 'ground' || t === 'agri';
}

// ───────────────────────── 경사도 격자 ─────────────────────────

export interface SlopeCell {
  x: number;
  y: number;
  slope: number;
}
export interface SlopeGrid {
  cell: number;
  originX: number;
  originY: number;
  cells: SlopeCell[];
  map: Map<string, number>;
  mean: number;
  max: number;
}

export function computeSlopeGrid(rings: Ring[], dem: Dem, proj: LocalProjection, targetCells = 900): SlopeGrid | null {
  const area = ringsArea(rings);
  if (area <= 0) return null;
  const bb = ringsBBox(rings);
  const cell = Math.max(5, Math.sqrt(area / targetCells));
  const d = Math.max(cell / 2, 8);
  const cells: SlopeCell[] = [];
  const map = new Map<string, number>();
  const elev = (x: number, y: number) => {
    const ll = proj.toLngLat([x, y]);
    return dem.elevation(ll[0], ll[1]);
  };
  let sum = 0,
    max = 0;
  for (let j = 0; bb.minY + j * cell < bb.maxY; j++) {
    for (let i = 0; bb.minX + i * cell < bb.maxX; i++) {
      const x = bb.minX + (i + 0.5) * cell,
        y = bb.minY + (j + 0.5) * cell;
      if (!pointInRings([x, y], rings)) continue;
      const e1 = elev(x + d, y),
        e2 = elev(x - d, y),
        e3 = elev(x, y + d),
        e4 = elev(x, y - d);
      if (e1 == null || e2 == null || e3 == null || e4 == null) continue;
      const gx = (e1 - e2) / (2 * d),
        gy = (e3 - e4) / (2 * d);
      const slope = Math.atan(Math.hypot(gx, gy)) / RAD;
      cells.push({ x, y, slope });
      map.set(`${i},${j}`, slope);
      sum += slope;
      if (slope > max) max = slope;
    }
  }
  return { cell, originX: bb.minX, originY: bb.minY, cells, map, mean: cells.length ? sum / cells.length : 0, max };
}

export function slopeAt(g: SlopeGrid, x: number, y: number): number | null {
  const i = Math.floor((x - g.originX) / g.cell),
    j = Math.floor((y - g.originY) / g.cell);
  return g.map.get(`${i},${j}`) ?? null;
}

// ───────────────────────── 이격(열간) 거리 ─────────────────────────

/** 동지 진태양시 9~15시 태양 위치(15분 간격) */
export function winterDesignSuns(lat: number, lon: number, year = 2026): SunPos[] {
  const noon = solarNoonMinutes(year, 12, 22, lat, lon);
  const out: SunPos[] = [];
  for (let m = noon - 180; m <= noon + 180; m += 15) out.push(sunPosition(kstDate(year, 12, 22, m), lat, lon));
  return out;
}

export interface TableGeom {
  /** 경사 방향 테이블 길이(m) */
  slopeLength: number;
  /** 수평 투영 깊이(m) */
  depth: number;
  /** 앞뒤 높이차(m) */
  rise: number;
  /** 행 방향 모듈 1열 폭(m, 간격 포함) */
  colWidth: number;
}

export function tableGeom(cfg: DesignConfig, m: ModuleSpec): TableGeom {
  const along = cfg.orientation === 'portrait' ? m.length : m.width;
  const across = cfg.orientation === 'portrait' ? m.width : m.length;
  const slopeLength = cfg.rowsPerTable * along + (cfg.rowsPerTable - 1) * 0.02;
  return {
    slopeLength,
    depth: slopeLength * Math.cos(cfg.tilt * RAD),
    rise: slopeLength * Math.sin(cfg.tilt * RAD),
    colWidth: across + 0.02,
  };
}

export function rowPitch(cfg: DesignConfig, g: TableGeom, designSuns: SunPos[]): number {
  if (cfg.spacingMode === 'gap') return g.depth + Math.max(0, cfg.gap);
  if (cfg.spacingMode === 'coverage') return g.depth / Math.min(1, Math.max(0.05, cfg.coverage / 100));
  let f = 0;
  for (const s of designSuns) {
    if (s.altitude <= 1) continue;
    const k = Math.cos((s.azimuth - cfg.azimuth) * RAD) / Math.tan(s.altitude * RAD);
    if (k > f) f = k;
  }
  return g.depth + g.rise * f;
}

// ───────────────────────── 배치 ─────────────────────────

export interface Table {
  ring: Ring;
  modules: number;
}
export interface LayoutResult {
  tables: Table[];
  moduleCount: number;
  capacityKw: number;
  pitch: number;
  geom: TableGeom;
  rowCount: number;
  usableArea: number;
  /** 경사 초과로 빠진 모듈 수 */
  steepDropped: number;
  /** 정지 대상(경사 초과) 면적 ㎡ */
  steepArea: number;
  /** 투영 모듈면적 / 이격 후 면적 */
  gcr: number;
  /** 옥상 — 모듈을 깐 지붕 수(roof-layout). 지상은 없다(열 수 rowCount 를 센다) */
  roofs?: number;
}

export function computeLayout(opts: {
  inset: Ring[];
  cfg: DesignConfig;
  module: ModuleSpec;
  slope: SlopeGrid | null;
  designSuns: SunPos[];
}): LayoutResult {
  const { inset, cfg, module, slope } = opts;
  const geom = tableGeom(cfg, module);
  const pitch = rowPitch(cfg, geom, opts.designSuns);
  const usableArea = ringsArea(inset);
  const empty: LayoutResult = { tables: [], moduleCount: 0, capacityKw: 0, pitch, geom, rowCount: 0, usableArea, steepDropped: 0, steepArea: 0, gcr: 0 };
  if (!inset.length || usableArea <= 0) return empty;

  const A = cfg.azimuth * RAD;
  const n: XY = [Math.sin(A), Math.cos(A)]; // 패널이 바라보는 방향
  const u: XY = [Math.cos(A), -Math.sin(A)]; // 행 방향
  const toST = (p: XY): XY => [p[0] * u[0] + p[1] * u[1], p[0] * n[0] + p[1] * n[1]];
  const toXY = (s: number, t: number): XY => [s * u[0] + t * n[0], s * u[1] + t * n[1]];
  const st = inset.map((r) => r.map(toST));
  let tMin = Infinity,
    tMax = -Infinity;
  for (const r of st)
    for (const p of r) {
      if (p[1] < tMin) tMin = p[1];
      if (p[1] > tMax) tMax = p[1];
    }

  const useSlope = slope && usesTerrainSlope(cfg.siteType) && !cfg.allowGrading;
  let steepArea = 0;
  if (slope && usesTerrainSlope(cfg.siteType)) {
    for (const c of slope.cells) if (c.slope > cfg.maxSlope && pointInRings([c.x, c.y], inset)) steepArea += slope.cell * slope.cell;
  }

  // 테이블 띠(tb ~ tf) 안에서 부지 안인 구간 — 띠의 두 끝과 띠 안의 꼭짓점 바로 위아래에서 잘라 겹친다. 구간의 끝은 꼭짓점 사이에서 곧게
  // 움직이므로 이것이 띠 전체에서 겹친 것과 같다. 그전에는 앞 · 가운데 · 뒤 세 줄만 봐서(주차장 4단이면 4.8m 간격) 그 사이로 빠지는
  // 좁은 홈 · 뾰족한 끝 · 구멍 위에도 모듈이 깔렸다
  const vts = [...new Set(st.flatMap((r) => r.map((p) => p[1])))].sort((a, b) => a - b);
  const eps = 0.01;
  const bandIntervals = (tb: number, tf: number) => {
    let iv = intersectIntervals(scanlineIntervals(st, tf - eps), scanlineIntervals(st, tb + eps));
    let i = 0;
    while (i < vts.length && vts[i] <= tb + eps) i++;
    for (; i < vts.length && vts[i] < tf - eps && iv.length; i++) {
      for (const t of [vts[i] - eps, vts[i] + eps]) if (t > tb + eps && t < tf - eps) iv = intersectIntervals(iv, scanlineIntervals(st, t));
    }
    return iv;
  };

  const run = (offset: number) => {
    const tables: Table[] = [];
    let count = 0,
      rows = 0,
      dropped = 0;
    for (let k = 0; ; k++) {
      const tf = tMax - offset - k * pitch;
      const tb = tf - geom.depth;
      if (tb < tMin) break;
      const iv = bandIntervals(tb, tf);
      let rowHas = false;
      for (const [s0, s1] of iv) {
        const cols = Math.floor((s1 - s0 + 0.02) / geom.colWidth);
        if (cols <= 0) continue;
        const start = s0 + (s1 - s0 - cols * geom.colWidth + 0.02) / 2;
        let runStart = -1;
        let runLen = 0;
        const flush = () => {
          if (runLen > 0) {
            const sa = start + runStart * geom.colWidth;
            const sb = sa + runLen * geom.colWidth - 0.02;
            tables.push({ ring: [toXY(sa, tb), toXY(sb, tb), toXY(sb, tf), toXY(sa, tf)], modules: runLen * cfg.rowsPerTable });
            count += runLen * cfg.rowsPerTable;
            rowHas = true;
          }
          runStart = -1;
          runLen = 0;
        };
        for (let c = 0; c < cols; c++) {
          let ok = true;
          if (useSlope) {
            const sc = start + (c + 0.5) * geom.colWidth;
            const p = toXY(sc, (tf + tb) / 2);
            const sl = slopeAt(slope!, p[0], p[1]);
            if (sl != null && sl > cfg.maxSlope) ok = false;
          }
          if (!ok) {
            dropped += cfg.rowsPerTable;
            flush();
            continue;
          }
          if (runStart < 0) runStart = c;
          runLen++;
          if (runLen >= 24) flush();
        }
        flush();
      }
      if (rowHas) rows++;
    }
    return { tables, count, rows, dropped };
  };

  let best = run(0);
  const tries = Math.min(6, Math.max(1, Math.floor(pitch / 0.5)));
  for (let i = 1; i < tries; i++) {
    const r = run((pitch * i) / tries);
    if (r.count > best.count) best = r;
  }
  const moduleArea = best.count * module.length * module.width * Math.cos(cfg.tilt * RAD);
  return {
    tables: best.tables,
    moduleCount: best.count,
    capacityKw: (best.count * module.watt) / 1000,
    pitch,
    geom,
    rowCount: best.rows,
    usableArea,
    steepDropped: best.dropped,
    steepArea,
    gcr: usableArea ? moduleArea / usableArea : 0,
  };
}
