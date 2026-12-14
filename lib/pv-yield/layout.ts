/**
 * 태양광 발전시간 — 모듈 배치 수량(5.12) · 오목한 면 나누기(5.12b) · 동·서향 박공 용마루 넘김(5.14b).
 * 참조 구현 scripts/layout_ref.py(기획서 동봉)를 그대로 옮겼다 — 숫자가 어긋나면 그 파일과 줄마다 견준다.
 * 좌표: 평면 m, x 동 · y 북. 방위 γ: 정남 0 · 동 −90 · 서 +90 · 북 180.
 */
import { PV_DESIGN } from './design';
import { railPlan, shadeAngle, winterPitch } from './geometry';
import { rad } from './sun';
import type { EdgeKind, InstallType } from './types';

export type Pt = [number, number];

export interface LayoutCfg {
  MODULE_L_M: number; MODULE_W_M: number; MODULE_GAP_M: number; MODULE_WP: number;
  EDGE_SETBACK_M: number; RAIL_H_M: number; MIN_POST_M: number; MAX_EAVE_HEIGHT_M: number; H_TOP_WORK_M: number;
  ALLOW_WORK_PLATFORM: boolean; PHASE_STEP_M: number; VENT_CLEAR_M: number; FLAT_RULE_MAX_PITCH: number;
}
export const LAYOUT_CFG: LayoutCfg = {
  MODULE_L_M: PV_DESIGN.MODULE_L_M, MODULE_W_M: PV_DESIGN.MODULE_W_M, MODULE_GAP_M: PV_DESIGN.MODULE_GAP_M, MODULE_WP: PV_DESIGN.MODULE_WP,
  EDGE_SETBACK_M: PV_DESIGN.EDGE_SETBACK_M, RAIL_H_M: PV_DESIGN.RAIL_H_M, MIN_POST_M: PV_DESIGN.MIN_POST_M,
  MAX_EAVE_HEIGHT_M: PV_DESIGN.MAX_EAVE_HEIGHT_M, H_TOP_WORK_M: PV_DESIGN.H_TOP_WORK_M, ALLOW_WORK_PLATFORM: PV_DESIGN.ALLOW_WORK_PLATFORM,
  PHASE_STEP_M: PV_DESIGN.PHASE_STEP_M, VENT_CLEAR_M: PV_DESIGN.VENT_CLEAR_M, FLAT_RULE_MAX_PITCH: PV_DESIGN.FLAT_RULE_MAX_PITCH,
};

const rnd = (v: number, n: number) => {
  const f = 10 ** n;
  return Math.round(v * f) / f;
};

// ---------------------------------------------------------------- 다각형 도구
/** 방위 γ 쪽 평면 단위벡터 */
export const dirv = (g: number): Pt => [-Math.sin(rad(g)), -Math.cos(rad(g))];
export function area(P: Pt[]): number {
  let s = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i];
    const b = P[(i + 1) % P.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}
/** 반평면 a·x + b·y + c ≥ 0 으로 자르기(Sutherland–Hodgman) */
export function clip(P: Pt[], a: number, b: number, c: number): Pt[] {
  const out: Pt[] = [];
  const n = P.length;
  for (let i = 0; i < n; i++) {
    const A = P[i];
    const B = P[(i + 1) % n];
    const fa = a * A[0] + b * A[1] + c;
    const fb = a * B[0] + b * B[1] + c;
    if (fa >= 0) out.push(A);
    if ((fa >= 0) !== (fb >= 0)) {
      const t = fa / (fa - fb);
      out.push([A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])]);
    }
  }
  return out;
}
/** 높이 v 에서 도형 단면의 u 구간들 */
function cross(P: Pt[], v: number): [number, number][] {
  const xs: number[] = [];
  const n = P.length;
  for (let i = 0; i < n; i++) {
    const [u1, v1] = P[i];
    const [u2, v2] = P[(i + 1) % n];
    if ((v1 <= v && v < v2) || (v2 <= v && v < v1)) xs.push(u1 + ((v - v1) * (u2 - u1)) / (v2 - v1));
  }
  xs.sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i], xs[i + 1]]);
  return out;
}
function inter(A: [number, number][], B: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [a0, a1] of A) for (const [b0, b1] of B) if (Math.min(a1, b1) > Math.max(a0, b0)) out.push([Math.max(a0, b0), Math.min(a1, b1)]);
  return out;
}
/** 띠 [va, vb] 가 도형 안에 온전히 드는 u 구간 */
function fit(P: Pt[], va: number, vb: number): [number, number][] {
  const eps = 1e-9;
  let I: [number, number][] | null = null;
  const vs = [va + eps, vb - eps, ...P.filter((q) => va < q[1] && q[1] < vb).map((q) => q[1])];
  for (const v of vs) {
    const c = cross(P, v);
    I = I == null ? c : inter(I, c);
    if (!I.length) return [];
  }
  return I ?? [];
}
const nAcross = (length: number, w: number, g: number) => Math.max(0, Math.floor((length + g) / (w + g) + 1e-9));
/** 지붕면 따라 잰 이격 s → 평면 이격 */
function planOffset(s: number, no: Pt, slopeDir: Pt, p: number): number {
  if (p < 0.5) return s;
  const c = no[0] * slopeDir[0] + no[1] * slopeDir[1];
  return s / Math.sqrt((c * c) / Math.cos(rad(p)) ** 2 + (1 - c * c));
}

// ---------------------------------------------------------------- 5.12 배치 수량
export interface LayoutRow { offsetM: number; orient: 'P' | 'L'; count: number; frontPostM?: number }
/**
 * 평면도 한 조각 — 그리기만 한다(수량은 위의 셈 그대로). 좌표는 평면 m(x 동 · y 북).
 * outline 은 배치에 쓴 도형(반시계로 맞춘 것 — setbacksM[i] 가 outline[i] → outline[i+1] 변의 이격이다) · inset 은 이격 뒤 남은 면 ·
 * spans 는 모듈이 들어간 구간(네 귀퉁이 · 가로로 n 장 · 줄 방향으로 tiers 단). 오목한 면을 나누면 조각마다 하나다.
 */
export interface PlanPiece {
  outline: Pt[];
  inset: Pt[];
  setbacksM: number[];
  spans: { c: [Pt, Pt, Pt, Pt]; n: number; tiers: number; orient: 'P' | 'L' }[];
}
export interface LayoutOut {
  modules: number;
  portrait: number;
  landscape: number;
  kw: number;
  tiers: number;
  rows: LayoutRow[];
  /** 줄 간격 — 평행형 · 인삼밭형은 지붕면 따라. 0장이면 null */
  pitchM: number | null;
  setbacksM: number[];
  railShadowM: (number | null)[];
  maxHeightM?: number;
  /** 수평 · 완경사 가대 깊이 한도(지붕 가장 높은 곳에서 내림 방향 평면) · 가대가 지붕과 나란하면 null */
  depthLimitM?: number | null;
  moduleTiltDeg: number | null;
  moduleAzimuthDeg: number | null;
  shadeAngleDeg: number | null;
  warnings: string[];
  /** 평면도(화면이 그린다) — 비교 후보에서는 화면으로 보낼 때 뺀다(calc wireResult) */
  draw?: PlanPiece[];
}
export interface LayoutOpts {
  beta?: number;
  /** 모듈 방위 γ_m(수평 가대형 · 지상형) */
  face?: number;
  lat: number;
  cfg?: Partial<LayoutCfg>;
  edgeKinds?: EdgeKind[];
  fillLandscape?: boolean;
  platform?: number;
  postH?: number;
  tiers?: number;
}

export function layout(polyIn: Pt[], roofAz: number, p: number, install: InstallType, o: LayoutOpts): LayoutOut {
  const C: LayoutCfg = { ...LAYOUT_CFG, ...o.cfg };
  const L1 = C.MODULE_L_M;
  const W = C.MODULE_W_M;
  const g = C.MODULE_GAP_M;
  let tiers = o.tiers ?? 1;
  const platform = o.platform ?? 0;
  const fillLandscape = o.fillLandscape ?? true;
  let L = tiers * L1 + (tiers - 1) * g;
  const Hp = o.postH ?? C.MIN_POST_M;
  const Hlim = C.ALLOW_WORK_PLATFORM || p < C.FLAT_RULE_MAX_PITCH ? C.MAX_EAVE_HEIGHT_M : C.H_TOP_WORK_M;
  let poly: Pt[] = polyIn.map((q) => [q[0], q[1]]);
  let edgeKinds = o.edgeKinds;
  if (area(poly) < 0) {
    poly = poly.reverse();
    if (edgeKinds) {
      const ek = edgeKinds;
      const n0 = poly.length;
      edgeKinds = poly.map((_, i) => ek[(((n0 - 2 - i) % n0) + n0) % n0]);
    }
  }
  const follow = install === 'roof_parallel' || install === 'roof_tilted';
  let face = o.face;
  let beta = o.beta;
  if (follow) {
    face = roofAz;
    beta = install === 'roof_parallel' ? p : beta;
  }
  if (face == null || beta == null) throw new Error('배치: 모듈 각도 · 방위 없음');
  const angles = {
    moduleTiltDeg: rnd(beta, 1),
    moduleAzimuthDeg: rnd(face, 1),
    shadeAngleDeg: install === 'roof_parallel' ? null : rnd(shadeAngle(o.lat, face), 1),
  };
  const f = dirv(face);
  const vh: Pt = [-f[0], -f[1]];
  const uh: Pt = [vh[1], -vh[0]];
  const sc = follow ? 1 / Math.cos(rad(p)) : 1;
  const T = (q: Pt): Pt => [q[0] * uh[0] + q[1] * uh[1], (q[0] * vh[0] + q[1] * vh[1]) * sc];
  /** T 의 거꾸로 — 평면도를 그릴 때만 쓴다(uh · vh 는 서로 수직인 단위벡터) */
  const back = (q: Pt): Pt => [rnd(q[0] * uh[0] + (q[1] / sc) * vh[0], 3), rnd(q[0] * uh[1] + (q[1] / sc) * vh[1], 3)];
  const n = poly.length;
  const dslope = dirv(roofAz);
  const offs: number[] = [];
  const rail: (number | null)[] = [];
  const warns: string[] = [];
  const flatRules = p < C.FLAT_RULE_MAX_PITCH;
  const pRack = follow ? p : install === 'roof_leveled' ? platform : 0;
  const dTop = Math.min(...poly.map((q) => q[0] * dslope[0] + q[1] * dslope[1]));
  for (let i = 0; i < n; i++) {
    const A = poly[i];
    const B = poly[(i + 1) % n];
    const dx = B[0] - A[0];
    const dy = B[1] - A[1];
    const ln = Math.hypot(dx, dy);
    const no: Pt = [dy / ln, -dx / ln];
    const kind = edgeKinds ? edgeKinds[i] : 'edge';
    if (kind === 'cut') {
      offs.push(0);
      rail.push(null);
      continue;
    }
    const s = C.EDGE_SETBACK_M;
    let off = follow ? s : planOffset(s, no, dslope, p);
    let rc: number | null = null;
    const c = no[0] * dslope[0] + no[1] * dslope[1];
    const hasRail = flatRules || c > -Math.cos(rad(45)) + 1e-9;
    if (hasRail && install !== 'ground' && C.RAIL_H_M > 0) {
      let lift = 0;
      if (install === 'roof_leveled' && p >= 0.5) {
        const dEdge = Math.min(A[0] * dslope[0] + A[1] * dslope[1], B[0] * dslope[0] + B[1] * dslope[1]) - dTop;
        lift = Math.max(0, dEdge) * (Math.tan(rad(p)) - Math.tan(rad(platform)));
      }
      const dh = C.RAIL_H_M - Hp - lift;
      const x = railPlan(o.lat, no, dslope, pRack, dh);
      rc = follow ? x * Math.sqrt((c * c) / Math.cos(rad(p)) ** 2 + 1 - c * c) : x;
      off = Math.max(off, rc);
    }
    offs.push(off);
    rail.push(rc);
  }
  const Q = poly.map(T);
  let work: Pt[] = Q.slice();
  for (let i = 0; i < n; i++) {
    const A = Q[i];
    const B = Q[(i + 1) % n];
    const dx = B[0] - A[0];
    const dy = B[1] - A[1];
    const ln = Math.hypot(dx, dy);
    const ni: Pt = [-dy / ln, dx / ln];
    if (offs[i] > 0) work = clip(work, ni[0], ni[1], -(ni[0] * A[0] + ni[1] * A[1]) - offs[i]);
    if (!work.length) break;
  }
  let Dmax: number | null = null;
  const sinB = Math.sin(rad(beta));
  const cosB = Math.cos(rad(beta));
  if (install === 'roof_tilted' && work.length) {
    const Ht = Hp + L * (sinB - cosB * Math.tan(rad(p)));
    if (Ht > Hlim + 1e-9) {
      warns.push(`모듈 상단 ${Ht.toFixed(2)}m > ${Hlim.toFixed(1)}m — 이 각도·단수는 배치 안 함`);
      work = [];
    }
  }
  if (install === 'roof_leveled' && p < 0.5 && work.length) {
    if (Hp + L * sinB > Hlim + 1e-9) {
      warns.push(`모듈 상단 ${(Hp + L * sinB).toFixed(2)}m > ${Hlim.toFixed(1)}m — 이 각도·단수는 배치 안 함`);
      work = [];
    }
  }
  const dvec: Pt = [dslope[0] * uh[0] + dslope[1] * uh[1], dslope[0] * vh[0] + dslope[1] * vh[1]];
  if (install === 'roof_leveled' && p >= 0.5 && work.length) {
    const d0 = Math.min(...poly.map((q) => q[0] * dslope[0] + q[1] * dslope[1]));
    const tp = Math.tan(rad(p));
    const tpp = Math.tan(rad(platform));
    const dStart = Math.min(...work.map((q) => q[0] * dvec[0] + q[1] * dvec[1])) - d0;
    if (platform > 0) {
      const num = Hlim - Hp - L * sinB - L * cosB * tp;
      const dkMax = tp > tpp ? num / (tp - tpp) : num >= 0 ? 1e9 : -1e9;
      Dmax = dStart + dkMax + L * cosB;
    } else {
      Dmax = dStart + (Hlim - Hp - L * sinB) / tp;
    }
    work = Dmax > dStart ? clip(work, -dvec[0], -dvec[1], d0 + Dmax) : [];
  }
  const base = {
    tiers, setbacksM: offs.map((v) => rnd(v, 3)), railShadowM: rail.map((v) => (v == null ? null : rnd(v, 3))), ...angles,
  };
  const outline = poly.map((q) => [rnd(q[0], 3), rnd(q[1], 3)] as Pt);
  if (!work.length || Math.abs(area(work)) < 1e-6) {
    return {
      modules: 0, portrait: 0, landscape: 0, kw: 0, rows: [], pitchM: null, warnings: warns, ...base,
      draw: [{ outline, inset: [], setbacksM: base.setbacksM, spans: [] }],
    };
  }
  let depth: number;
  let pitch: number;
  let depthLs: number | null;
  if (install === 'roof_parallel') {
    depth = L1;
    pitch = L1 + g;
    depthLs = W;
  } else if (install === 'roof_tilted') {
    const rel = beta - p;
    depth = L * Math.cos(rad(rel));
    pitch = winterPitch(o.lat, L, rel, 180 + face, 180 + face, p);
    depthLs = tiers === 1 ? W * Math.cos(rad(rel)) : null;
  } else if (install === 'roof_leveled') {
    depth = L * cosB;
    pitch = platform > 0
      ? winterPitch(o.lat, L, beta + platform, 180 + face, (((180 + roofAz) % 360) + 360) % 360, platform) * Math.cos(rad(platform))
      : winterPitch(o.lat, L, beta, 180 + face);
    depthLs = tiers === 1 ? W * cosB : null;
  } else {
    if (tiers === 1) tiers = 2;
    L = tiers * L1 + (tiers - 1) * g;
    depth = L * cosB;
    pitch = winterPitch(o.lat, L, beta, 180 + face);
    depthLs = null;
  }
  const vmin = Math.min(...work.map((q) => q[1]));
  const vmax = Math.max(...work.map((q) => q[1]));
  /** va · dep · I · w 는 평면도를 그릴 때만 쓴다(줄 머리 v · 깊이 · 들어간 u 구간 · 가로 한 장 폭) */
  type RawRow = { v: number; orient: 'P' | 'L'; n: number; frontPostM?: number; va: number; dep: number; I: [number, number][]; w: number };
  let best: { tot: number; rows: RawRow[] } | null = null;
  const steps = Math.trunc(pitch / C.PHASE_STEP_M) + 1;
  for (let s = 0; s < steps; s++) {
    const v0 = vmin + s * C.PHASE_STEP_M;
    const rows: RawRow[] = [];
    let k = 0;
    for (;;) {
      const va = v0 + k * pitch;
      const vb = va + depth;
      if (vb > vmax + 1e-9) break;
      const I = fit(work, va, vb);
      rows.push({ v: rnd(va - vmin, 3), orient: 'P', n: tiers * I.reduce((t, [a, b]) => t + nAcross(b - a, W, g), 0), va, dep: depth, I, w: W });
      k++;
    }
    if (fillLandscape && depthLs != null) {
      const va = rows.length ? v0 + k * pitch : v0;
      const vb = va + depthLs;
      if (vb <= vmax + 1e-9) {
        const IL = fit(work, va, vb);
        const ls = IL.reduce((t, [a, b]) => t + nAcross(b - a, L1, g), 0);
        if (ls) rows.push({ v: rnd(va - vmin, 3), orient: 'L', n: ls, va, dep: depthLs, I: IL, w: L1 });
      }
    }
    const tot = rows.reduce((t, r) => t + r.n, 0);
    if (best == null || tot > best.tot) best = { tot, rows };
  }
  const { tot, rows } = best!;
  const res: LayoutOut = {
    modules: tot,
    portrait: rows.filter((r) => r.orient === 'P').reduce((t, r) => t + r.n, 0),
    landscape: rows.filter((r) => r.orient === 'L').reduce((t, r) => t + r.n, 0),
    kw: rnd((tot * C.MODULE_WP) / 1000, 2),
    rows: [],
    pitchM: rnd(pitch, 3),
    warnings: warns,
    ...base,
    tiers,
  };
  if (install === 'roof_leveled' && p < 0.5 && tot) res.maxHeightM = rnd(Hp + L * sinB, 2);
  if (Dmax != null) {
    res.depthLimitM = Dmax < 1e6 ? rnd(Dmax, 2) : null;
    const tp = Math.tan(rad(p));
    const tpp = Math.tan(rad(platform));
    const live = rows.filter((r) => r.n > 0);
    if (live.length && platform > 0) {
      const hs = live.map((r) => {
        const dk = r.v;
        const dep = r.orient === 'P' ? depth : (depthLs ?? depth);
        r.frontPostM = rnd(Hp + dk * (tp - tpp), 2);
        return Hp + (dk + dep) * tp - dk * tpp + L * sinB;
      });
      res.maxHeightM = rnd(Math.max(...hs), 2);
    } else if (live.length) {
      const vbAbs = vmin + Math.max(...live.map((r) => r.v + (r.orient === 'P' ? depth : (depthLs ?? depth))));
      const band = clip(work, 0, -1, vbAbs);
      const dHi = Math.min(...work.map((q) => q[0] * dvec[0] + q[1] * dvec[1]));
      const dm = Math.max(...band.map((q) => q[0] * dvec[0] + q[1] * dvec[1])) - dHi;
      res.maxHeightM = rnd(Hp + dm * tp + L * sinB, 2);
    }
  }
  res.rows = rows.map((r) => ({ offsetM: r.v, orient: r.orient, count: r.n, ...(r.frontPostM != null ? { frontPostM: r.frontPostM } : {}) }));
  // 평면도 — 구간마다 들어간 장수만큼의 폭을 구간 가운데에 둔다(셈은 구간 길이로만 하므로 어디 두든 장수는 같다)
  const spans: PlanPiece['spans'] = [];
  for (const r of rows) {
    for (const [a, b] of r.I) {
      const k = nAcross(b - a, r.w, g);
      if (!k) continue;
      const len = k * (r.w + g) - g;
      const u0 = a + (b - a - len) / 2;
      const u1 = u0 + len;
      spans.push({
        c: [back([u0, r.va]), back([u1, r.va]), back([u1, r.va + r.dep]), back([u0, r.va + r.dep])],
        n: k,
        tiers: r.orient === 'P' ? tiers : 1,
        orient: r.orient,
      });
    }
  }
  res.draw = [{ outline, inset: work.map(back), setbacksM: base.setbacksM, spans }];
  return res;
}

// ---------------------------------------------------------------- 5.12b 오목한 면 나누기
function reflex(P: Pt[]): number[] {
  const n = P.length;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = P[(i - 1 + n) % n];
    const b = P[i];
    const c = P[(i + 1) % n];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < -1e-9) out.push(i);
  }
  return out;
}
function rayHit(P: Pt[], i: number, d: Pt): { t: number; j: number; X: Pt } | null {
  const o = P[i];
  const n = P.length;
  let best: { t: number; j: number; X: Pt } | null = null;
  for (let j = 0; j < n; j++) {
    if (j === i || (j + 1) % n === i) continue;
    const A = P[j];
    const B = P[(j + 1) % n];
    const ex = B[0] - A[0];
    const ey = B[1] - A[1];
    const den = d[0] * ey - d[1] * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((A[0] - o[0]) * ey - (A[1] - o[1]) * ex) / den;
    const u = ((A[0] - o[0]) * d[1] - (A[1] - o[1]) * d[0]) / den;
    if (t > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 && (best == null || t < best.t)) best = { t, j, X: [o[0] + t * d[0], o[1] + t * d[1]] };
  }
  return best;
}
type Piece = { P: Pt[]; K: EdgeKind[] };
function split(P: Pt[], K: EdgeKind[], i: number, d: Pt): [Piece, Piece] | null {
  const hit = rayHit(P, i, d);
  if (!hit) return null;
  const { j, X } = hit;
  const n = P.length;
  const A: Pt[] = [];
  const KA: EdgeKind[] = [];
  let k = i;
  for (;;) {
    A.push(P[k]);
    KA.push(K[k]);
    if (k === j) break;
    k = (k + 1) % n;
  }
  A.push(X);
  KA.push('cut');
  const B: Pt[] = [X];
  const KB: EdgeKind[] = [K[j]];
  k = (j + 1) % n;
  for (;;) {
    B.push(P[k]);
    KB.push(k !== i ? K[k] : 'cut');
    if (k === i) break;
    k = (k + 1) % n;
  }
  KB[KB.length - 1] = 'cut';
  const clean = (Qs: Pt[], KQ: EdgeKind[]): Piece => {
    const keep = Qs.map((q, idx) => Math.hypot(q[0] - Qs[(idx - 1 + Qs.length) % Qs.length][0], q[1] - Qs[(idx - 1 + Qs.length) % Qs.length][1]) > 1e-9);
    return { P: Qs.filter((_, idx) => keep[idx]), K: KQ.filter((_, idx) => keep[idx]) };
  };
  return [clean(A, KA), clean(B, KB)];
}
/** 볼록 조각들로 나누는 방법 전부(반사각 꼭짓점마다 두 변을 연장해 자르기) */
export function decompositions(Pin: Pt[], Kin?: EdgeKind[], depth = 0): Piece[][] {
  let P: Pt[] = Pin.map((q) => [q[0], q[1]]);
  let K = Kin;
  if (area(P) < 0) {
    P = P.reverse();
    K = K ? K.slice().reverse() : undefined;
  }
  const KK: EdgeKind[] = K ?? P.map(() => 'edge');
  const R = reflex(P);
  if (!R.length || depth > 6) return [[{ P, K: KK }]];
  const out: Piece[][] = [];
  const seen = new Set<string>();
  const i = R[0];
  const n = P.length;
  for (const [prev, cur] of [[P[(i - 1 + n) % n], P[i]], [P[(i + 1) % n], P[i]]] as [Pt, Pt][]) {
    const dd: Pt = [cur[0] - prev[0], cur[1] - prev[1]];
    const ln = Math.hypot(dd[0], dd[1]);
    const parts = split(P, KK, i, [dd[0] / ln, dd[1] / ln]);
    if (!parts) continue;
    const subs = parts.map((q) => decompositions(q.P, q.K, depth + 1));
    for (const a of subs[0]) {
      for (const b of subs[1]) {
        const key = [...a, ...b].map((q) => q.P.flatMap((pt) => pt.map((x) => rnd(x, 3))).join(',')).sort().join('|');
        if (!seen.has(key)) {
          seen.add(key);
          out.push([...a, ...b]);
        }
      }
    }
  }
  return out;
}
export interface SplitOption { pieces: Pt[][]; modules: number; kw: number; byPiece: number[]; layouts: LayoutOut[] }
/** 나누는 방법마다 조각별 배치 합 → 매수 최대(같으면 조각 수 적은 쪽) */
export function bestSplit(poly: Pt[], roofAz: number, p: number, install: InstallType, o: LayoutOpts): { pick: SplitOption; options: SplitOption[] } {
  const res: SplitOption[] = decompositions(poly).map((dec) => {
    const parts = dec.map((q) => layout(q.P, roofAz, p, install, { ...o, edgeKinds: q.K }));
    return {
      pieces: dec.map((q) => q.P.map((pt) => [rnd(pt[0], 3), rnd(pt[1], 3)] as Pt)),
      modules: parts.reduce((t, r) => t + r.modules, 0),
      kw: rnd(parts.reduce((t, r) => t + r.kw, 0), 2),
      byPiece: parts.map((r) => r.modules),
      layouts: parts,
    };
  });
  const sorted = res.slice().sort((a, b) => b.modules - a.modules || a.pieces.length - b.pieces.length);
  return { pick: sorted[0], options: sorted };
}
export const isConcave = (poly: Pt[]): boolean => reflex(area(poly) < 0 ? poly.slice().reverse() : poly).length > 0;

// ---------------------------------------------------------------- 5.14b 동·서향 경사지붕
export interface EwPlanOut {
  tiers: number; tiltDeg: number; crossRidge: boolean; ridgePostM: number; bandM: number[]; southSetbackM: number;
  perRow: number; rows: number; pitchM: number; modules: number; kw: number;
}
/** 직사각형 박공지붕(용마루 남북) · 모듈 정남. 면마다 따로(용마루 쪽도 이격) · 넘김(용마루 쪽 포스트 = max(0.7, 벤츄레이터 + 여유)) */
export function ewPlan(ridgeLen: number, slopeLen: number, p: number, lat: number, tiers: number, beta: number, crossRidge: boolean, ventH = 0, cfg?: Partial<LayoutCfg>): EwPlanOut {
  const C: LayoutCfg = { ...LAYOUT_CFG, ...cfg };
  const L1 = C.MODULE_L_M;
  const W = C.MODULE_W_M;
  const G = C.MODULE_GAP_M;
  const hlim = C.ALLOW_WORK_PLATFORM ? C.MAX_EAVE_HEIGHT_M : C.H_TOP_WORK_M;
  const Ls = tiers * L1 + (tiers - 1) * G;
  const stack = Ls * Math.sin(rad(beta));
  const tp = Math.tan(rad(p));
  const planFace = slopeLen * Math.cos(rad(p));
  const e = C.EDGE_SETBACK_M * Math.cos(rad(p));
  let h0: number;
  let band: number[];
  if (crossRidge) {
    h0 = Math.max(C.MIN_POST_M, ventH + C.VENT_CLEAR_M);
    const half = Math.min((hlim - h0 - stack) / tp, planFace - e);
    band = half > 0 ? [2 * half] : [];
  } else {
    h0 = C.MIN_POST_M;
    const w = Math.min((hlim - h0 - stack) / tp, planFace - 2 * e);
    band = w > 0 ? [w, w] : [];
  }
  const perRow = band.reduce((t, b) => t + nAcross(b, W, G), 0) * tiers;
  const depth = Ls * Math.cos(rad(beta));
  const pitch = winterPitch(lat, Ls, beta, 180);
  const sSouth = Math.max(C.EDGE_SETBACK_M, railPlan(lat, [0, -1], [1, 0], 0, C.RAIL_H_M - C.MIN_POST_M));
  const avail = ridgeLen - C.EDGE_SETBACK_M - sSouth;
  const rows = avail >= depth && perRow ? Math.floor((avail - depth) / pitch + 1e-9) + 1 : 0;
  const modules = perRow * rows;
  return {
    tiers, tiltDeg: beta, crossRidge, ridgePostM: rnd(h0, 2), bandM: band.map((b) => rnd(b, 2)), southSetbackM: rnd(sSouth, 2),
    perRow, rows, pitchM: rnd(pitch, 2), modules, kw: rnd((modules * C.MODULE_WP) / 1000, 2),
  };
}
/** 후보 전부 → hours(β)가 있으면 연간 발전량 최대, 없으면 매수 최대. 같으면 1단 · 면마다 따로 */
export function bestEw(ridgeLen: number, slopeLen: number, p: number, lat: number, ventH: number | undefined, tilts: readonly number[] = PV_DESIGN.LEVELED_TILT_CANDIDATES, cfg?: Partial<LayoutCfg>, hours?: (beta: number) => number): { pick: EwPlanOut; candidates: EwPlanOut[] } {
  const c: EwPlanOut[] = [];
  for (const t of [1, 2]) for (const b of tilts) for (const x of [false, true]) {
    if (x && ventH == null) continue; // 벤츄레이터 높이를 모르면 넘김 안은 세지 않는다
    c.push(ewPlan(ridgeLen, slopeLen, p, lat, t, b, x, ventH ?? 0, cfg));
  }
  const key = (r: EwPlanOut) => (hours ? r.kw * hours(r.tiltDeg) : r.modules);
  c.sort((a, b) => key(b) - key(a) || a.tiers - b.tiers || Number(a.crossRidge) - Number(b.crossRidge));
  return { pick: c[0], candidates: c };
}
