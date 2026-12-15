// 다각형 셈 — 필지 여럿을 한 부지로 합치기 · 설치 구역 빼기 · 자르기 · 경계에서 이격만큼 안쪽 · 그림자 합치기 · 점이 도형 안인가 · 둘레 상자.
// 합치기 · 빼기는 polyclip-ts(turf v7 의 union 이 쓰는 그 라이브러리)다. 원형(hanbaek-solar-map)은 turf 를 통째로 썼는데
// 음의 버퍼(turf buffer)가 JSTS 를 끌고 와 무겁고, 쓰는 것은 이 다섯뿐이라 여기서 짓는다.
import { difference, intersection, union } from 'polyclip-ts';
import { convexHull, pointInRings, type LocalProjection, type XY } from './geo';

export type PolygonGeometry =
  | { type: 'Polygon'; coordinates: number[][][] }
  | { type: 'MultiPolygon'; coordinates: number[][][][] };

type PcRing = [number, number][];
type PcPoly = PcRing[];

const RAD = Math.PI / 180;

function polysOf(g: PolygonGeometry): PcPoly[] {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  return polys.map((poly) => poly.map((ring) => ring.map((p) => [p[0], p[1]] as [number, number])));
}

function geometryOf(polys: PcPoly[]): PolygonGeometry | null {
  const kept = polys.filter((p) => p.length && p[0].length >= 4);
  if (!kept.length) return null;
  return kept.length === 1 ? { type: 'Polygon', coordinates: kept[0] } : { type: 'MultiPolygon', coordinates: kept };
}

/** 도형 여럿을 하나로 — 필지 여럿을 한 부지로 · 그림자 여럿을 한 덩이로. 셈이 틀어지면 null(부르는 쪽이 정한다) */
export function unionGeometries(gs: PolygonGeometry[]): PolygonGeometry | null {
  if (!gs.length) return null;
  if (gs.length === 1) return gs[0];
  const [first, ...rest] = gs.map(polysOf);
  try {
    return geometryOf(union(first, ...rest));
  } catch {
    return null;
  }
}

/**
 * a 에서 bs 를 뺀다 — 설치 구역에서 건물 · 제외 구역을 뺄 때(lib/solar-map/install-area). 다 빠지면 null.
 * ★셈이 틀어지면 던진다★ — 「다 빠짐」(null)과 섞이면 못 뺀 것이 0㎡ 로 읽힌다. 부르는 쪽이 잡아 「못 뺌」으로 적는다
 */
export function differenceGeometry(a: PolygonGeometry, bs: PolygonGeometry[]): PolygonGeometry | null {
  if (!bs.length) return a;
  return geometryOf(difference(polysOf(a), ...bs.map(polysOf)));
}

/** a 와 b 가 겹친 곳 — 그린 설치 구역을 부지 안으로 자를 때. 안 겹치면 null, 셈이 틀어지면 던진다(differenceGeometry 와 같은 까닭) */
export function intersectGeometry(a: PolygonGeometry, b: PolygonGeometry): PolygonGeometry | null {
  return geometryOf(intersection(polysOf(a), polysOf(b)));
}

/** 점에서 선분 a–b 까지의 거리 */
function segDist(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 < 1e-18 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** 더글러스–포이커 — 열린 선을 줄이고 걷은 점이 남은 선에서 가장 먼 거리를 err[0] 에 쌓는다(두 끝은 남긴다) */
function douglasPeucker(pts: XY[], tol: number, err: number[]): XY[] {
  if (pts.length < 3) return pts;
  const a = pts[0];
  const b = pts[pts.length - 1];
  let at = -1;
  let far = -1;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = segDist(pts[i], a, b);
    if (d > far) {
      far = d;
      at = i;
    }
  }
  if (far <= tol) {
    if (far > err[0]) err[0] = far;
    return [a, b];
  }
  const left = douglasPeucker(pts.slice(0, at + 1), tol, err);
  return [...left.slice(0, -1), ...douglasPeucker(pts.slice(at), tol, err)];
}

/**
 * 닫힌 링을 줄인다 — 지적도의 곧은 경계는 점이 촘촘해 변마다 만드는 캡슐이 불어난다. 닫는 점은 뗀다.
 * err[0] 에 줄이며 생긴 가장 큰 어긋남(m)을 쌓는다 — 원래 경계의 모든 점이 줄인 경계에서 그 안이다.
 */
function simplifyRing(ring: XY[], tol: number, err: number[]): XY[] {
  const pts = ring.slice();
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  if (pts.length <= 4) return pts;
  let k = 1;
  for (let i = 2; i < pts.length; i++) if (Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]) > Math.hypot(pts[k][0] - pts[0][0], pts[k][1] - pts[0][1])) k = i;
  const mine = [0];
  const one = douglasPeucker(pts.slice(0, k + 1), tol, mine);
  const two = douglasPeucker([...pts.slice(k), pts[0]], tol, mine);
  const out = [...one.slice(0, -1), ...two.slice(0, -1)];
  if (out.length < 3) return pts;
  if (mine[0] > err[0]) err[0] = mine[0];
  return out;
}

const CAP_SIDES = 12; // 끝 원을 감싸는 12각형 — 짝수라야 변의 가운데가 선분의 양옆 수직 방향에 선다

/**
 * 선분 a–b 에서 d 안의 영역(캡슐)을 덮는 볼록 다각형 — 두 끝 원에 외접하는 정다각형의 볼록 껍질.
 * 다각형의 변 가운데가 선분의 수직 방향에 서서 긴 변은 정확히 d 에 서고, 둥근 끝만 원보다 조금(≤ 3.5%) 크다
 * — 그래서 이격은 덜 깎이는 일 없이 늘 d 이상이다(오목한 꺾임에서만 조금 더 깎인다).
 */
function capsule(a: XY, b: XY, d: number): PcRing {
  const base = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2 + Math.PI / CAP_SIDES;
  const r = d / Math.cos(Math.PI / CAP_SIDES);
  const pts: XY[] = [];
  for (let k = 0; k < CAP_SIDES; k++) {
    const t = base + (k * 2 * Math.PI) / CAP_SIDES;
    const ox = Math.cos(t) * r;
    const oy = Math.sin(t) * r;
    pts.push([a[0] + ox, a[1] + oy], [b[0] + ox, b[1] + oy]);
  }
  const hull = convexHull(pts);
  const ring = hull.map((p) => [p[0], p[1]] as [number, number]);
  ring.push([hull[0][0], hull[0][1]]);
  return ring;
}

/**
 * 경계에서 d(m) 안쪽만 남긴다 — 부지에서 「경계로부터 d 안의 곳」을 뺀다(모서리가 둥근 음의 버퍼와 같다).
 * 셈은 부지 중심의 미터 좌표에서 하고 경위도로 돌려준다. 구멍의 변도 경계다. 다 깎이면 null.
 * 촘촘한 경계는 먼저 줄이고, 줄이며 생긴 어긋남만큼 더 깎는다 — 남는 곳은 원래 경계에서 늘 d 이상 떨어져 있다.
 */
export function insetGeometry(g: PolygonGeometry, d: number, proj: LocalProjection): PolygonGeometry | null {
  if (!(d > 0)) return g;
  const err = [0];
  const tol = Math.min(0.15, d / 25);
  const polys = polysOf(g)
    .map((poly) => poly.map((ring) => simplifyRing(ring.map((p) => proj.toXY(p)), tol, err)).filter((r) => r.length >= 3))
    .filter((poly) => poly.length);
  const subject: PcPoly[] = polys.map((poly) => poly.map((r) => [...r.map((p) => [p[0], p[1]] as [number, number]), [r[0][0], r[0][1]] as [number, number]]));
  const reach = d + err[0];
  const cuts: PcPoly[] = [];
  for (const poly of polys)
    for (const ring of poly)
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) continue;
        cuts.push([capsule(a, b, reach)]);
      }
  if (!subject.length) return null;
  try {
    const left = difference(subject, ...cuts);
    const back = left.map((poly) => poly.map((ring) => ring.map((p) => proj.toLngLat(p) as [number, number])));
    return geometryOf(back);
  } catch {
    return null;
  }
}

/** 모든 꼭짓점(닫는 점 빼고) */
function vertices(g: PolygonGeometry): number[][] {
  const out: number[][] = [];
  for (const poly of polysOf(g))
    for (const ring of poly) {
      const n = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.length - 1 : ring.length;
      for (let i = 0; i < n; i++) out.push(ring[i]);
    }
  return out;
}

/** 꼭짓점 평균(turf centroid 와 같다) — 부지의 기준점 */
export function vertexMean(g: PolygonGeometry): [number, number] {
  const vs = vertices(g);
  if (!vs.length) return [0, 0];
  let x = 0;
  let y = 0;
  for (const v of vs) {
    x += v[0];
    y += v[1];
  }
  return [x / vs.length, y / vs.length];
}

/** 둘레 상자 [서, 남, 동, 북] */
export function bboxOf(g: PolygonGeometry): [number, number, number, number] {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const [x, y] of vertices(g)) {
    if (x < w) w = x;
    if (y < s) s = y;
    if (x > e) e = x;
    if (y > n) n = y;
  }
  return [w, s, e, n];
}

/** 상자를 사방으로 m 미터 넓힌다 */
export function expandBbox(b: [number, number, number, number], m: number): [number, number, number, number] {
  const lat = (b[1] + b[3]) / 2;
  const dLat = m / 110_574;
  const dLng = m / (111_320 * Math.cos(lat * RAD));
  return [b[0] - dLng, b[1] - dLat, b[2] + dLng, b[3] + dLat];
}

/** 경위도 점이 도형 안인가(짝홀 판정 — 구멍은 밖) */
export function pointInGeometry(p: [number, number], g: PolygonGeometry): boolean {
  const rings = polysOf(g).flat() as XY[][];
  return pointInRings(p, rings);
}
