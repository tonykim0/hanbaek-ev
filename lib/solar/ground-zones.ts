import { AREA_PER_KW, CARPORT } from './assumptions';
import { areaOf, projector, unprojector, type LngLat, type PolygonCoords } from './geo';
import { layoutRoof, type Layout } from './layout';

/**
 * 지상형 설치 영역 — 사람이 지도에 모서리를 차례로 찍어 그린 구역(주차장 · 빈 땅). 지상형은 지붕을 딸 것이 없어 영업에서
 * 쓸 땅을 그려 용량을 잰다(한백). 2026-12-16 사용자 「설치구역 그리는거 사각형이 아니라 점을 여러개 이어서 특정 구역을
 * 설정할 수 있도록 해줘. 그리고 여러 구역 설정가능하게」 — 그전에는 돌릴 수 있는 네모(가운데 · 폭 · 높이 · 기울기)라
 * ㄱ자 주차장 · 비스듬한 땅 끝을 못 그렸다. 사업성 검토(`/solar/feasibility`)의 설치 구역 그리기와 같은 손이다.
 *
 * 꼭짓점은 찍은 차례 그대로이고 고리는 닫지 않는다(첫 점을 끝에 다시 적지 않는다 — 넓이 · 배치에 넘길 때 닫는다).
 */
export type Zone = { id: string; ring: LngLat[] };

/** 이보다 작은 구역은 닫지 않는다(점 몇 개를 한자리에 찍은 것) — ㎡ */
export const MIN_ZONE_M2 = 1;
/** 이보다 가까운 이웃 꼭짓점은 하나로 본다 — 두 번 누르면 같은 자리에 점이 둘 찍힌다 (m) */
export const SAME_POINT_M = 0.3;

const closed = (ring: LngLat[]): LngLat[] => [...ring, ring[0]];

export const zonePolygons = (z: Zone): PolygonCoords[] => [[closed(z.ring)]];

/** 넓이(㎡) */
export const zoneArea = (z: Zone): number => (z.ring.length < 3 ? 0 : areaOf(zonePolygons(z)));

/** 찍은 점 다듬기 — 이웃한 같은 자리 점(두 번 누르기)과 처음 점으로 돌아와 찍은 끝 점을 뺀다 */
export function cleanRing(pts: LngLat[]): LngLat[] {
  if (!pts.length) return [];
  const toM = projector(pts[0]);
  const near = (a: LngLat, b: LngLat) => {
    const [ax, ay] = toM(a);
    const [bx, by] = toM(b);
    return Math.hypot(ax - bx, ay - by) < SAME_POINT_M;
  };
  const out: LngLat[] = [];
  for (const p of pts) if (!out.length || !near(out[out.length - 1], p)) out.push(p);
  while (out.length > 1 && near(out[out.length - 1], out[0])) out.pop();
  return out;
}

type Pt = [number, number];
const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const onSeg = (p: Pt, a: Pt, b: Pt) =>
  Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);

/** 두 선분이 만나는가(끝이 닿아도) */
function segmentsMeet(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  return (d1 === 0 && onSeg(a, c, d)) || (d2 === 0 && onSeg(b, c, d)) || (d3 === 0 && onSeg(c, a, b)) || (d4 === 0 && onSeg(d, a, b));
}

/**
 * 변끼리 엇갈리는가 — 이웃하지 않은 두 변이 만나면 나비 모양이라 넓이가 틀어지고(신발끈 셈이 서로 지운다) 배치도 엉뚱하다.
 * 찍는 차례를 바꿔 지나가면 생긴다.
 */
export function selfCrosses(ring: LngLat[]): boolean {
  const n = ring.length;
  if (n < 4) return false;
  const toM = projector(ring[0]);
  const p = ring.map(toM);
  for (let i = 0; i < n; i++) {
    const a = p[i];
    const b = p[(i + 1) % n];
    for (let j = i + 1; j < n; j++) {
      // 이웃한 변(꼭짓점을 같이 쓰는 변)은 빼고 본다
      if ((j + 1) % n === i || (i + 1) % n === j) continue;
      if (segmentsMeet(a, b, p[j], p[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** 이 점들로 구역을 닫을 수 없는 까닭 — 없으면 null. 단추 이름에 그대로 쓴다(「… — 완료 불가」) */
export function zoneBlocker(pts: LngLat[]): string | null {
  const r = cleanRing(pts);
  if (r.length < 3) return '꼭짓점 3개부터';
  if (selfCrosses(r)) return '변이 엇갈림';
  if (zoneArea({ id: '', ring: r }) < MIN_ZONE_M2) return `넓이 ${MIN_ZONE_M2}㎡ 미만`;
  return null;
}

/** 꼭짓점 i 를 p 로 끈다 — 변이 엇갈리거나 너무 작아지면 그 자리에 둔다 */
export function moveVertex(z: Zone, i: number, p: LngLat): Zone {
  const ring = z.ring.map((q, k) => (k === i ? p : q));
  return selfCrosses(ring) || zoneArea({ id: z.id, ring }) < MIN_ZONE_M2 ? z : { ...z, ring };
}

/** from 에서 to 로 끈 만큼 통째로 옮긴다 */
export function moveZone(z: Zone, from: LngLat, to: LngLat): Zone {
  const toM = projector(from);
  const back = unprojector(from);
  const [dx, dy] = toM(to);
  return {
    ...z,
    ring: z.ring.map((q) => {
      const [x, y] = toM(q);
      return back([x + dx, y + dy]);
    }),
  };
}

/** 넓이 중심 — 가운데 글자 자리. 넓이가 0 이면 꼭짓점 평균 */
export function zoneCenter(z: Zone): LngLat {
  const o = z.ring[0];
  const toM = projector(o);
  const p = z.ring.map(toM);
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const f = p[j][0] * p[i][1] - p[i][0] * p[j][1];
    a += f;
    cx += (p[j][0] + p[i][0]) * f;
    cy += (p[j][1] + p[i][1]) * f;
  }
  if (Math.abs(a) < 1e-9) {
    const n = p.length || 1;
    return unprojector(o)([p.reduce((s, q) => s + q[0], 0) / n, p.reduce((s, q) => s + q[1], 0) / n]);
  }
  return unprojector(o)([cx / (3 * a), cy / (3 * a)]);
}

/** 오른쪽 위 꼭짓점 — 지우기 × 자리(네모일 때 오른쪽 위 모서리였던 자리) */
export function zoneCorner(z: Zone): LngLat {
  const toM = projector(z.ring[0]);
  let best = z.ring[0];
  let score = -Infinity;
  for (const q of z.ring) {
    const [x, y] = toM(q);
    if (x + y > score) {
      score = x + y;
      best = q;
    }
  }
  return best;
}

/* ---------------------------------------------------------- 용량 */

/** 주차장 캐노피(기본) · 땅에 세움 */
export type GroundUse = 'carport' | 'land';

/** 주차장 캐노피 — 구역을 캐노피 지붕으로 보고 모듈을 빈틈없이 깐다(근거는 assumptions CARPORT). 줄은 구역의 긴 변을 따른다 */
export function carportPanels(z: Zone, lat: number): Layout {
  // 캐노피는 한 판 구조물이라 짧은 줄도 깐다(지붕의 토막 빼기 minRun 은 지붕에만)
  return layoutRoof(zonePolygons(z), 'flush', lat, { setbackM: CARPORT.setbackM, aisleEvery: 0, minRun: 1 });
}

/** 땅에 세움 — 넓이 → 예상 용량(kW, 소수 첫째) · 지상형 기준 그대로(땅 AREA_PER_KW.ground ㎡ 당 1kW) */
export const kwOfArea = (area: number): number => Math.round((area / AREA_PER_KW.ground) * 10) / 10;
