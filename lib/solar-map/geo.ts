// 좁은 범위(수 km 이내)에서 경위도 ↔ 미터 좌표를 다루는 유틸
export type LngLat = [number, number];
export type XY = [number, number];
export type Ring = XY[];

const RAD = Math.PI / 180;

/** 부지 중심 기준 국소 평면 좌표(x=동쪽 m, y=북쪽 m) */
export class LocalProjection {
  readonly kx: number;
  readonly ky: number;
  readonly lon0: number;
  readonly lat0: number;
  constructor(lon0: number, lat0: number) {
    this.lon0 = lon0;
    this.lat0 = lat0;
    const p = lat0 * RAD;
    this.kx = 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p);
    this.ky = 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p);
  }
  toXY(ll: LngLat | number[]): XY {
    return [(ll[0] - this.lon0) * this.kx, (ll[1] - this.lat0) * this.ky];
  }
  toLngLat(p: XY | number[]): LngLat {
    return [this.lon0 + p[0] / this.kx, this.lat0 + p[1] / this.ky];
  }
}

/** 신발끈 공식 — 부호 있는 면적 (반시계 +) */
export function signedArea(ring: Ring): number {
  let a = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % n];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

/** 여러 링(외곽+구멍, 또는 멀티폴리곤 전체)에 대한 even-odd 내부 판정 */
export function pointInRings(p: XY, rings: Ring[]): boolean {
  let inside = false;
  const [px, py] = p;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

export interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function ringsBBox(rings: Ring[]): BBox {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const r of rings)
    for (const [x, y] of r) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  return { minX, minY, maxX, maxY };
}

/** GeoJSON Polygon/MultiPolygon 좌표 → 국소 좌표 링 배열 (닫힘점 제거) */
export function geometryToRings(
  geom: { type: string; coordinates: unknown },
  proj: LocalProjection,
): Ring[] {
  const rings: Ring[] = [];
  const pushRing = (r: number[][]) => {
    const pts = r.map((c) => proj.toXY(c));
    if (pts.length > 1) {
      const a = pts[0];
      const b = pts[pts.length - 1];
      if (a[0] === b[0] && a[1] === b[1]) pts.pop();
    }
    if (pts.length >= 3) rings.push(pts);
  };
  if (geom.type === 'Polygon') (geom.coordinates as number[][][]).forEach(pushRing);
  else if (geom.type === 'MultiPolygon')
    (geom.coordinates as number[][][][]).forEach((poly) => poly.forEach(pushRing));
  return rings;
}

export function ringsArea(rings: Ring[]): number {
  // even-odd 구조라 가정: 외곽 링 면적 - 구멍 면적 ≈ |Σ 부호면적| 은 방향이 섞일 수 있어 직접 판정
  let total = 0;
  for (const r of rings) {
    const a = Math.abs(signedArea(r));
    // 링의 한 점이 다른 링 안에 홀수 번 들어있으면 구멍
    const others = rings.filter((o) => o !== r);
    const probe = r[0];
    total += pointInRings(probe, others) ? -a : a;
  }
  return Math.max(0, total);
}

/**
 * 수평선 y=c 와 링들의 교차 구간(내부 구간) — even-odd 스캔라인
 * 반환: [x시작, x끝] 구간 목록 (오름차순)
 */
export function scanlineIntervals(rings: Ring[], c: number): [number, number][] {
  const xs: number[] = [];
  for (const ring of rings) {
    for (let i = 0, n = ring.length; i < n; i++) {
      const [x1, y1] = ring[i];
      const [x2, y2] = ring[(i + 1) % n];
      if (y1 > c !== y2 > c) xs.push(x1 + ((c - y1) * (x2 - x1)) / (y2 - y1));
    }
  }
  xs.sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] > xs[i]) out.push([xs[i], xs[i + 1]]);
  return out;
}

/** 두 구간 목록의 교집합 */
export function intersectIntervals(a: [number, number][], b: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let i = 0,
    j = 0;
  while (i < a.length && j < b.length) {
    const s = Math.max(a[i][0], b[j][0]);
    const e = Math.min(a[i][1], b[j][1]);
    if (e > s) out.push([s, e]);
    if (a[i][1] < b[j][1]) i++;
    else j++;
  }
  return out;
}

/** 좌표 회전 (각도 rad, 반시계) */
export function rotate([x, y]: XY, ang: number): XY {
  const c = Math.cos(ang),
    s = Math.sin(ang);
  return [x * c - y * s, x * s + y * c];
}

/** 점들의 볼록 껍질 (Andrew monotone chain) */
export function convexHull(points: XY[]): XY[] {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length <= 2) return pts;
  const cross = (o: XY, a: XY, b: XY) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: XY[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: XY[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/** 국소 좌표 링 → GeoJSON 좌표 링(닫힘) */
export function ringToLngLat(ring: Ring, proj: LocalProjection): number[][] {
  const out = ring.map((p) => proj.toLngLat(p) as number[]);
  if (out.length) out.push(out[0]);
  return out;
}

export function formatArea(m2: number): string {
  const py = m2 / 3.305785;
  return `${Math.round(m2).toLocaleString('ko-KR')}㎡ (${Math.round(py).toLocaleString('ko-KR')}평)`;
}
