import { describe, expect, it } from 'vitest';
import { MODULE } from '@/lib/solar/assumptions';
import { projector, unprojector, type LngLat } from '@/lib/solar/geo';
import {
  carportPanels,
  cleanRing,
  kwOfArea,
  moveVertex,
  moveZone,
  selfCrosses,
  zoneArea,
  zoneBlocker,
  zoneCenter,
  zoneCorner,
  type Zone,
} from '@/lib/solar/ground-zones';

const O: LngLat = [127.1, 36.7];
const toLL = unprojector(O);
const toM = projector(O);
const dist = (a: LngLat, b: LngLat) => {
  const [ax, ay] = toM(a);
  const [bx, by] = toM(b);
  return Math.hypot(ax - bx, ay - by);
};
const zone = (pts: [number, number][]): Zone => ({ id: 't', ring: pts.map(toLL) });
/** 가운데 (0,0) · 폭 w · 높이 h · d° 돌린 네모 — 예전 네모와 견준다 */
const rect = (w: number, h: number, d = 0): Zone => {
  const a = (d * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return zone(
    (
      [
        [-w / 2, -h / 2],
        [w / 2, -h / 2],
        [w / 2, h / 2],
        [-w / 2, h / 2],
      ] as [number, number][]
    ).map(([x, y]) => [x * c - y * s, x * s + y * c]),
  );
};
const L = zone([
  [0, 0],
  [40, 0],
  [40, 10],
  [10, 10],
  [10, 30],
  [0, 30],
]);

describe('넓이 · 자리', () => {
  it('네모 50 × 5m 는 250㎡ — 돌려도 같다', () => {
    expect(zoneArea(rect(50, 5))).toBeCloseTo(250, 1);
    expect(zoneArea(rect(50, 5, 33))).toBeCloseTo(250, 1);
  });
  it('ㄱ자(40 × 10 + 10 × 20)는 600㎡ — 네모로는 못 그리던 모양', () => expect(zoneArea(L)).toBeCloseTo(600, 1));
  it('글자 자리는 넓이 중심 — 네모면 가운데', () => expect(dist(zoneCenter(rect(20, 10, 20)), toLL([0, 0]))).toBeLessThan(0.01));
  it('× 자리는 오른쪽 위 꼭짓점', () => expect(dist(zoneCorner(L), toLL([40, 10]))).toBeLessThan(0.01));
});

describe('찍은 점 다듬기 · 닫을 수 있나', () => {
  it('두 번 누르면 같은 자리에 찍힌 점은 하나 · 처음 점으로 돌아와 찍은 끝 점은 뺀다', () => {
    const pts = [[0, 0], [20, 0], [20, 10], [20.1, 10.05], [0, 10], [0.1, 0]].map((p) => toLL(p as [number, number]));
    expect(cleanRing(pts)).toHaveLength(4);
  });
  it('꼭짓점 둘이면 「꼭짓점 3개부터」', () => expect(zoneBlocker([toLL([0, 0]), toLL([10, 0])])).toBe('꼭짓점 3개부터'));
  it('같은 자리 점 셋은 셋이 아니다', () => expect(zoneBlocker([toLL([0, 0]), toLL([0.1, 0]), toLL([0, 0.1])])).toBe('꼭짓점 3개부터'));
  it('나비 모양(차례를 엇갈려 찍음)은 「변이 엇갈림」', () => {
    const bow = [[0, 0], [20, 10], [20, 0], [0, 10]].map((p) => toLL(p as [number, number]));
    expect(selfCrosses(bow)).toBe(true);
    expect(zoneBlocker(bow)).toBe('변이 엇갈림');
  });
  it('ㄱ자처럼 오목해도 엇갈리지 않으면 닫는다', () => {
    expect(selfCrosses(L.ring)).toBe(false);
    expect(zoneBlocker(L.ring)).toBeNull();
  });
  it('한 줄로 늘어선 점(넓이 0)은 닫지 않는다', () =>
    expect(zoneBlocker([toLL([0, 0]), toLL([10, 0]), toLL([20, 0])])).toMatch(/변이 엇갈림|미만/));
});

describe('고치기 — 꼭짓점 끌기 · 옮기기', () => {
  it('꼭짓점을 끌면 그 점만 옮겨진다', () => {
    const z = moveVertex(rect(20, 10), 2, toLL([15, 8]));
    expect(dist(z.ring[2], toLL([15, 8]))).toBeLessThan(0.01);
    expect(dist(z.ring[0], rect(20, 10).ring[0])).toBeLessThan(0.01);
  });
  it('변이 엇갈리게 끌면 그대로 둔다', () => {
    const z = rect(20, 10);
    expect(moveVertex(z, 2, toLL([0, -15]))).toBe(z);
  });
  it('가운데 글자를 끌면 끈 만큼 통째로 옮긴다', () => {
    const z = moveZone(rect(20, 10), toLL([3, 3]), toLL([13, -2]));
    expect(dist(zoneCenter(z), toLL([10, -5]))).toBeLessThan(0.01);
    expect(zoneArea(z)).toBeCloseTo(200, 1);
  });
});

describe('주차장 캐노피 — 구역을 캐노피 지붕으로 보고 645W 를 빈틈없이', () => {
  it('주차면 20면 한 줄(50 × 5m): 43장 × 2줄 = 86장 · 1면에 약 2.8kW · 넓이의 93% (네모일 때와 같다)', () => {
    const l = carportPanels(rect(50, 5), O[1]);
    expect(l.count).toBe(86);
    expect(l.kw / 20).toBeCloseTo(2.77, 2);
    expect((l.count * MODULE.lengthM * MODULE.widthM) / 250).toBeCloseTo(0.93, 2);
  });
  it('돌려 놓아도 같은 장수 — 구역의 긴 변을 따라 깐다', () =>
    expect(carportPanels(rect(50, 5, 33), O[1]).count).toBe(carportPanels(rect(50, 5), O[1]).count));
  it('ㄱ자에도 깐다 — 두 날개의 넓이만큼', () => {
    const l = carportPanels(L, O[1]);
    expect(l.count).toBeGreaterThan(0);
    expect(l.count * MODULE.lengthM * MODULE.widthM).toBeLessThanOrEqual(600);
  });
  it('땅에 세움은 넓이 ÷ 13㎡ — 5,000㎡ 는 384.6kW', () => expect(kwOfArea(5000)).toBe(384.6));
});
