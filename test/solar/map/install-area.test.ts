/**
 * 설치 구역(lib/solar-map/install-area) · 옥상 배치(roof-layout) — 부지는 경계, 모듈을 까는 곳은 따로(2026-12-15).
 * 좌표는 지어낸 것이다(현장 아님).
 */
import { describe, expect, it } from 'vitest';
import { LocalProjection, ringsArea, geometryToRings, type Ring } from '@/lib/solar-map/geo';
import { defaultConfig, MODULES } from '@/lib/solar-map/layout';
import { builtShare, groundArea, ROOF_SITE_SHARE, type DrawnRing } from '@/lib/solar-map/install-area';
import { computeRoofLayout, DRAWN_TAKES_OVER, roofPlanOf, roofStyleOf } from '@/lib/solar-map/roof-layout';
import type { PolygonGeometry } from '@/lib/solar-map/polygon';
import { facingAzimuth, layoutRoof } from '@/lib/solar/layout';
import { areaOf, type PolygonCoords } from '@/lib/solar/geo';

const LAT = 36.2;
const LON = 127.1;
const proj = new LocalProjection(LON, LAT);
const sq = (x0: number, y0: number, w: number, h: number): Ring => [
  [x0, y0],
  [x0 + w, y0],
  [x0 + w, y0 + h],
  [x0, y0 + h],
];
const ll = (r: Ring): DrawnRing => r.map((p) => proj.toLngLat(p) as [number, number]);
const poly = (r: Ring): PolygonGeometry => ({ type: 'Polygon', coordinates: [[...ll(r), ll(r)[0]]] });
const area = (g: PolygonGeometry | null) => (g ? ringsArea(geometryToRings(g, proj)) : 0);
/** 가운데를 축으로 deg 만큼(반시계) 돌린 사각형 — 경위도 지붕 */
const rotated = (cx: number, cy: number, w: number, h: number, deg: number): PolygonCoords => {
  const a = (deg * Math.PI) / 180;
  const r = sq(-w / 2, -h / 2, w, h).map(([x, y]) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)] as [number, number]);
  return [[...r, r[0]].map((p) => proj.toLngLat(p) as [number, number])];
};

describe('설치 구역 — 지상', () => {
  const boundary = poly(sq(0, 0, 100, 100));

  it('처음 값은 부지에서 부지 안 건물을 뺀 것이고 개략이다 — 부지 밖 건물은 그대로', () => {
    const a = groundArea({ boundary, zones: [], excludes: [], buildings: [poly(sq(10, 10, 20, 20)), poly(sq(300, 300, 20, 20))] });
    expect(a.rough).toBe(true);
    expect(a.buildings).toBe(1);
    expect(area(a.geometry)).toBeCloseTo(10_000 - 400, -1);
  });

  it('설치 구역을 그리면 그린 곳 ∩ 부지 — 건물은 빼지 않고 개략이 떨어진다', () => {
    const a = groundArea({ boundary, zones: [ll(sq(50, 50, 100, 30))], excludes: [], buildings: [poly(sq(60, 60, 10, 10))] });
    expect(a.rough).toBe(false);
    expect(a.buildings).toBe(0);
    expect(area(a.geometry)).toBeCloseTo(50 * 30, -1); // 부지 밖 절반은 잘린다
  });

  it('제외 구역은 어느 쪽에서든 뺀다 · 다 빠지면 없음', () => {
    const a = groundArea({ boundary, zones: [], excludes: [ll(sq(0, 0, 100, 20))], buildings: [] });
    expect(area(a.geometry)).toBeCloseTo(8_000, -1);
    const none = groundArea({ boundary, zones: [ll(sq(0, 0, 10, 10))], excludes: [ll(sq(-5, -5, 30, 30))], buildings: [] });
    expect(none.geometry).toBeNull();
  });

  it('부지 밖에만 그린 설치 구역은 0', () => {
    const a = groundArea({ boundary, zones: [ll(sq(200, 200, 10, 10))], excludes: [], buildings: [] });
    expect(a.geometry).toBeNull();
    expect(a.rough).toBe(false);
  });
});

describe('옥상 — 부지 검토와 같은 배치', () => {
  const cfg = defaultConfig('rooftop');
  const m645 = MODULES.find((m) => m.id === cfg.moduleId)!;

  it('처음 값(12° · 1m · 645W)이면 부지 검토의 layoutRoof 와 장수가 같다', () => {
    const roof = rotated(0, 0, 60, 30, 0);
    const mine = computeRoofLayout({ roofs: [{ polygons: [roof] }], cuts: [], style: 'tilted', cfg, module: m645, lat: LAT, proj });
    const site = layoutRoof([roof], 'tilted', LAT);
    expect(mine.layout.moduleCount).toBe(site.count);
    expect(mine.layout.capacityKw).toBeCloseTo(site.kw, 6);
    expect(mine.layout.roofs).toBe(1);
    expect(mine.azimuth).toBe(180);
  });

  it('못 까는 곳은 빠지고 · 경사를 바꾸면 다시 깔린다', () => {
    const roof = rotated(0, 0, 60, 30, 0);
    const base = computeRoofLayout({ roofs: [{ polygons: [roof] }], cuts: [], style: 'tilted', cfg, module: m645, lat: LAT, proj });
    const hole = ll(sq(-10, -10, 20, 20));
    const cut = computeRoofLayout({ roofs: [{ polygons: [roof] }], cuts: [[[[...hole, hole[0]]]]], style: 'tilted', cfg, module: m645, lat: LAT, proj });
    expect(cut.layout.moduleCount).toBeLessThan(base.layout.moduleCount);
    const steep = computeRoofLayout({ roofs: [{ polygons: [roof] }], cuts: [], style: 'tilted', cfg: { ...cfg, tilt: 30 }, module: m645, lat: LAT, proj });
    expect(steep.layout.moduleCount).toBeLessThan(base.layout.moduleCount); // 줄 간격이 벌어진다
  });

  it('돌아간 건물은 모듈 방위도 돈다 — 줄이 동서에서 20° 돌면 정남에서 동쪽으로 20°', () => {
    expect(facingAzimuth([rotated(0, 0, 60, 30, 20)], 'tilted')).toBeCloseTo(160, 0);
    expect(facingAzimuth([rotated(0, 0, 60, 30, -20)], 'tilted')).toBeCloseTo(200, 0);
    // 남북으로 긴 건물도 경사고정형은 동서에 가까운 변을 따른다
    expect(facingAzimuth([rotated(0, 0, 30, 60, 10)], 'tilted')).toBeCloseTo(170, 0);
  });

  it('지붕 둘의 방위는 깐 장수로 가중 평균 · 못 깐 지붕은 지붕 수에 안 든다', () => {
    const big = rotated(0, 0, 80, 40, 20);
    const small = rotated(200, 0, 20, 12, -20);
    const tiny = rotated(400, 0, 2, 2, 0);
    const r = computeRoofLayout({ roofs: [{ polygons: [big] }, { polygons: [small] }, { polygons: [tiny] }], cuts: [], style: 'tilted', cfg, module: m645, lat: LAT, proj });
    expect(r.layout.roofs).toBe(2);
    expect(r.azimuth!).toBeGreaterThan(160);
    expect(r.azimuth!).toBeLessThan(180);
  });

  it('배치 방식은 기와가 넓으면 지붕면 부착형', () => {
    expect(roofStyleOf([{ area: 100, kind: '기와' }, { area: 50, kind: '금속' }])).toBe('flush');
    expect(roofStyleOf([{ area: 100, kind: '콘크리트' }, { area: 50, kind: '기와' }])).toBe('tilted');
    expect(roofStyleOf([{ area: 40 }])).toBe('tilted');
  });
});

describe('찾은 부지가 건물 자리인가 — 옥상으로 열기(2026-12-15)', () => {
  const site = poly(sq(0, 0, 100, 100));

  it('부지 안 건물(꼭짓점 평균이 안)의 넓이 몫 — 밖이나 걸쳐 나간 건물은 안 센다', () => {
    expect(builtShare(site, [poly(sq(10, 10, 40, 40))], proj)).toBeCloseTo(0.16, 2);
    expect(builtShare(site, [poly(sq(10, 10, 40, 40)), poly(sq(300, 300, 50, 50)), poly(sq(80, 80, 60, 60))], proj)).toBeCloseTo(0.16, 2);
    expect(builtShare(site, [], proj)).toBe(0);
  });

  it('두 현장의 몫(79% · 47%)은 옥상 · 농지에 선 창고 한 동(5%)은 노지', () => {
    expect(builtShare(site, [poly(sq(5, 5, 89, 89))], proj)).toBeGreaterThan(ROOF_SITE_SHARE);
    expect(builtShare(site, [poly(sq(10, 10, 70, 67))], proj)).toBeGreaterThan(ROOF_SITE_SHARE);
    expect(builtShare(site, [poly(sq(10, 10, 25, 20))], proj)).toBeLessThan(ROOF_SITE_SHARE);
  });
});

describe('옥상 — 그린 지붕이 이긴다(두 번 깔지 않는다)', () => {
  const cfg = defaultConfig('rooftop');
  const m645 = MODULES.find((m) => m.id === cfg.moduleId)!;
  const layoutOf = (pieces: { polygons: PolygonCoords[] }[]) => computeRoofLayout({ roofs: pieces, cuts: [], style: 'tilted', cfg, module: m645, lat: LAT, proj });
  const ai = rotated(0, 0, 60, 30, 0); // 60 × 30
  const drawnOf = (x0: number, y0: number, w: number, h: number): PolygonCoords[] => [[[...ll(sq(x0, y0, w, h)), ll(sq(x0, y0, w, h))[0]]]];

  it('그린 지붕이 없으면 고른 AI 지붕 그대로 — 부지 검토와 같은 장수', () => {
    const plan = roofPlanOf([{ polygons: [ai], on: true }], []);
    expect(plan.pieces).toEqual([{ polygons: [ai] }]);
    expect(plan.replaced).toEqual([false]);
  });

  it(`AI 지붕의 ${DRAWN_TAKES_OVER * 100}% 넘게 덮은 그린 지붕은 그 AI 지붕을 대신한다 — 모듈은 그린 지붕에만`, () => {
    const drawn = drawnOf(-25, -12, 50, 24); // AI 지붕(60 × 30) 안의 50 × 24 — 67%
    const plan = roofPlanOf([{ polygons: [ai], on: true }], [drawn]);
    expect(plan.replaced).toEqual([true]);
    expect(plan.pieces).toHaveLength(1);
    expect(layoutOf(plan.pieces).layout.moduleCount).toBe(layoutOf([{ polygons: drawn }]).layout.moduleCount);
    expect(layoutOf(plan.pieces).roofArea).toBeCloseTo(1_200, -1);
  });

  it('덜 덮였으면 겹친 곳만 AI 지붕에서 뺀다 — 지붕 면적은 합친 넓이, 모듈은 따로 깐 합보다 적다', () => {
    const drawn = drawnOf(20, -10, 30, 20); // 동쪽 끝에 걸친 부속동 — AI 지붕과 10 × 20 이 겹친다
    const plan = roofPlanOf([{ polygons: [ai], on: true }], [drawn]);
    expect(plan.replaced).toEqual([false]);
    expect(plan.pieces).toHaveLength(2);
    const res = layoutOf(plan.pieces);
    expect(res.roofArea).toBeCloseTo(60 * 30 + 30 * 20 - 10 * 20, -1);
    const twice = layoutOf([{ polygons: [ai] }, { polygons: drawn }]);
    expect(res.layout.moduleCount).toBeLessThan(twice.layout.moduleCount);
  });

  it('뺀 AI 지붕(on 아님)은 안 깔고 · 대신 여부는 그대로 센다', () => {
    const drawn = drawnOf(100, 0, 20, 20);
    const plan = roofPlanOf([{ polygons: [ai], on: false }], [drawn]);
    expect(plan.pieces).toEqual([{ polygons: drawn }]);
    expect(plan.replaced).toEqual([false]);
  });

  it('그린 지붕끼리 겹치면 한 지붕으로 합친다 — ㄱ자를 사각형 둘로', () => {
    const a = drawnOf(100, 0, 40, 10);
    const b = drawnOf(130, 0, 10, 40);
    const plan = roofPlanOf([], [a, b]);
    expect(plan.pieces).toHaveLength(1);
    expect(areaOf(plan.pieces[0].polygons)).toBeCloseTo(40 * 10 + 10 * 40 - 10 * 10, -1);
    const apart = roofPlanOf([], [a, drawnOf(300, 0, 10, 10)]);
    expect(apart.pieces).toHaveLength(2);
  });
});
