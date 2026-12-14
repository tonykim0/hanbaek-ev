// 건물·지형 음영 분석 (2.5D: 건물 = 바닥 폴리곤 × 높이 각기둥)
import type { Dem } from './dem';
import {
  type BBox,
  type LocalProjection,
  type Ring,
  type XY,
  convexHull,
  geometryToRings,
  pointInRings,
  ringsArea,
  ringsBBox,
  signedArea,
} from './geo';
import { type SunPos, annualSamples, planeIrradiance } from './sun';

const RAD = Math.PI / 180;

export interface BuildingFeatureProps {
  height: number;
  floors?: number | null;
  name?: string | null;
  estimated?: boolean;
}
export interface BuildingFeature {
  type: 'Feature';
  id?: string | number;
  properties: BuildingFeatureProps;
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown };
}

export interface Building {
  rings: Ring[];
  outer: Ring;
  height: number;
  bbox: BBox;
}

export function prepareBuildings(features: BuildingFeature[], proj: LocalProjection): Building[] {
  const out: Building[] = [];
  for (const f of features) {
    const rings = geometryToRings(f.geometry, proj);
    if (!rings.length || !(f.properties.height > 0)) continue;
    let outer = rings[0];
    for (const r of rings) if (Math.abs(signedArea(r)) > Math.abs(signedArea(outer))) outer = r;
    out.push({ rings, outer, height: f.properties.height, bbox: ringsBBox(rings) });
  }
  return out;
}

/** 점 p(높이 h0)에서 태양 방향 광선이 건물에 막히는지 */
export function buildingBlocks(p: XY, h0: number, sun: SunPos, buildings: Building[], maxDist = 800): boolean {
  if (sun.altitude <= 0) return true;
  const tanA = Math.tan(sun.altitude * RAD);
  const dx = Math.sin(sun.azimuth * RAD);
  const dy = Math.cos(sun.azimuth * RAD);
  for (const b of buildings) {
    if (b.height <= h0 + 0.05) continue;
    const L = Math.min(maxDist, (b.height - h0) / tanA);
    const ex = p[0] + dx * L,
      ey = p[1] + dy * L;
    if (Math.max(p[0], ex) < b.bbox.minX || Math.min(p[0], ex) > b.bbox.maxX) continue;
    if (Math.max(p[1], ey) < b.bbox.minY || Math.min(p[1], ey) > b.bbox.maxY) continue;
    // 점이 그 건물 안(옥상 등)이면 그 건물은 제외
    if (pointInRings(p, b.rings)) continue;
    for (const ring of b.rings) {
      for (let i = 0, n = ring.length; i < n; i++) {
        const a = ring[i],
          c = ring[(i + 1) % n];
        const ux = c[0] - a[0],
          uy = c[1] - a[1];
        const den = dx * uy - dy * ux;
        if (Math.abs(den) < 1e-12) continue;
        const wx = a[0] - p[0],
          wy = a[1] - p[1];
        const t = (wx * uy - wy * ux) / den; // 광선 방향 거리
        const s = (wx * dy - wy * dx) / den; // 변 위 위치
        if (t > 1e-6 && t <= L && s >= 0 && s <= 1) return true;
      }
    }
  }
  return false;
}

export const HORIZON_BINS = 72; // 5° 간격

/** 지형 수평선 고도각(°) 프로파일 — 방위 72개 */
export function computeHorizon(p: XY, z0: number, dem: Dem, proj: LocalProjection, maxDist = 6000): Float32Array {
  const out = new Float32Array(HORIZON_BINS);
  for (let k = 0; k < HORIZON_BINS; k++) {
    const az = k * (360 / HORIZON_BINS) * RAD;
    const dx = Math.sin(az),
      dy = Math.cos(az);
    let best = -90;
    for (let d = 30; d <= maxDist; d += Math.max(30, d * 0.04)) {
      const ll = proj.toLngLat([p[0] + dx * d, p[1] + dy * d]);
      const e = dem.elevation(ll[0], ll[1]);
      if (e == null) continue;
      const ang = Math.atan2(e - z0, d) / RAD;
      if (ang > best) best = ang;
    }
    out[k] = best;
  }
  return out;
}

export function horizonAt(h: Float32Array, azimuth: number): number {
  const f = (((azimuth % 360) + 360) % 360) / (360 / HORIZON_BINS);
  const i = Math.floor(f) % HORIZON_BINS;
  const j = (i + 1) % HORIZON_BINS;
  const w = f - Math.floor(f);
  return h[i] * (1 - w) + h[j] * w;
}

/** 링 내부 격자 샘플점 */
export function gridSamples(rings: Ring[], maxPoints: number): XY[] {
  const area = ringsArea(rings);
  if (area <= 0) return [];
  const bb = ringsBBox(rings);
  let step = Math.max(0.5, Math.sqrt(area / maxPoints));
  for (let iter = 0; iter < 6; iter++) {
    const pts: XY[] = [];
    for (let y = bb.minY + step / 2; y < bb.maxY; y += step)
      for (let x = bb.minX + step / 2; x < bb.maxX; x += step) if (pointInRings([x, y], rings)) pts.push([x, y]);
    if (pts.length <= maxPoints * 1.3 || iter === 5) {
      if (pts.length === 0) {
        // 아주 얇은 부지: 링 꼭짓점 평균이라도
        const r = rings[0];
        const cx = r.reduce((s, q) => s + q[0], 0) / r.length;
        const cy = r.reduce((s, q) => s + q[1], 0) / r.length;
        return [[cx, cy]];
      }
      return pts;
    }
    step *= 1.2;
  }
  return [];
}

export interface ShadingContext {
  samples: XY[];
  /** 각 샘플점의 분석 높이(지면/옥상 기준 m) */
  h0: number;
  buildings: Building[];
  horizons: Float32Array[];
  horizonIndex: number[];
}

export function buildShadingContext(opts: {
  rings: Ring[];
  h0: number;
  buildings: Building[];
  dem: Dem;
  proj: LocalProjection;
  maxSamples?: number;
  /** 지형 기준 높이(지면 위 패널 높이 등) */
  terrainOffset?: number;
}): ShadingContext {
  const samples = gridSamples(opts.rings, opts.maxSamples ?? 220);
  const hp = gridSamples(opts.rings, 12);
  const horizons = hp.map((p) => {
    const ll = opts.proj.toLngLat(p);
    const z = (opts.dem.elevation(ll[0], ll[1]) ?? 0) + (opts.terrainOffset ?? opts.h0);
    return computeHorizon(p, z, opts.dem, opts.proj);
  });
  const horizonIndex = samples.map((s) => {
    let bi = 0,
      bd = Infinity;
    hp.forEach((q, i) => {
      const d = (q[0] - s[0]) ** 2 + (q[1] - s[1]) ** 2;
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    return bi;
  });
  return { samples, h0: opts.h0, buildings: opts.buildings, horizons, horizonIndex };
}

/** 0=햇빛, 1=건물음영, 2=지형음영, 3=둘다 */
export function pointState(ctx: ShadingContext, i: number, sun: SunPos): number {
  const h = ctx.horizons[ctx.horizonIndex[i]];
  const terrain = h ? sun.altitude < horizonAt(h, sun.azimuth) : false;
  const bld = buildingBlocks(ctx.samples[i], ctx.h0, sun, ctx.buildings);
  return (bld ? 1 : 0) | (terrain ? 2 : 0);
}

export interface InstantShading {
  states: Uint8Array;
  buildingPct: number;
  terrainPct: number;
  totalPct: number;
  sunUp: boolean;
}

export function instantShading(ctx: ShadingContext, sun: SunPos): InstantShading {
  const n = ctx.samples.length;
  const states = new Uint8Array(n);
  if (sun.altitude <= 0 || n === 0) {
    states.fill(3);
    return { states, buildingPct: 0, terrainPct: 0, totalPct: 100, sunUp: false };
  }
  let b = 0,
    t = 0,
    any = 0;
  for (let i = 0; i < n; i++) {
    const s = pointState(ctx, i, sun);
    states[i] = s;
    if (s & 1) b++;
    if (s & 2) t++;
    if (s) any++;
  }
  return { states, buildingPct: (b / n) * 100, terrainPct: (t / n) * 100, totalPct: (any / n) * 100, sunUp: true };
}

export interface AnnualShading {
  /** 연간 경사면 일사량 대비 음영 손실 비율(0~1) */
  loss: number;
  lossBuilding: number;
  lossTerrain: number;
  samples: number;
  steps: number;
}

/** 연간 음영 손실 — 직달 성분만 차단된다고 가정 */
export async function annualShading(
  ctx: ShadingContext,
  lat: number,
  lon: number,
  tilt: number,
  panelAz: number,
  onProgress?: (f: number) => void,
  isCancelled?: () => boolean,
): Promise<AnnualShading> {
  const steps = annualSamples(lat, lon);
  const n = ctx.samples.length || 1;
  let total = 0,
    lossAny = 0,
    lossB = 0,
    lossT = 0;
  for (let k = 0; k < steps.length; k++) {
    const { sun } = steps[k];
    const irr = planeIrradiance(sun, tilt, panelAz);
    total += irr.beam + irr.diffuse;
    if (irr.beam > 0) {
      let a = 0,
        b = 0,
        t = 0;
      for (let i = 0; i < ctx.samples.length; i++) {
        const s = pointState(ctx, i, sun);
        if (s) a++;
        if (s & 1) b++;
        if (s & 2) t++;
      }
      lossAny += (irr.beam * a) / n;
      lossB += (irr.beam * b) / n;
      lossT += (irr.beam * t) / n;
    }
    if (k % 40 === 39) {
      onProgress?.(k / steps.length);
      await new Promise((r) => setTimeout(r, 0));
      if (isCancelled?.()) throw new Error('cancelled');
    }
  }
  onProgress?.(1);
  return {
    loss: total ? lossAny / total : 0,
    lossBuilding: total ? lossB / total : 0,
    lossTerrain: total ? lossT / total : 0,
    samples: ctx.samples.length,
    steps: steps.length,
  };
}

/** 표시용 그림자 다각형(기준면 높이 base) — 건물별 볼록 껍질 */
export function shadowRings(buildings: Building[], sun: SunPos, base = 0, maxLen = 600): Ring[] {
  if (sun.altitude <= 0.5) return [];
  const tanA = Math.tan(sun.altitude * RAD);
  const dx = -Math.sin(sun.azimuth * RAD),
    dy = -Math.cos(sun.azimuth * RAD);
  const out: Ring[] = [];
  for (const b of buildings) {
    const h = b.height - base;
    if (h <= 0.1) continue;
    const L = Math.min(maxLen, h / tanA);
    const pts: XY[] = [];
    for (const p of b.outer) {
      pts.push(p);
      pts.push([p[0] + dx * L, p[1] + dy * L]);
    }
    const hull = convexHull(pts);
    if (hull.length >= 3) out.push(hull);
  }
  return out;
}
