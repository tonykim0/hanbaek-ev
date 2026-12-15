/**
 * 설치 구역(lib/solar-map/install-area) · 옥상 배치(roof-layout) — 부지는 경계, 모듈을 까는 곳은 따로(2026-12-15).
 * 좌표는 지어낸 것이다(현장 아님).
 */
import { describe, expect, it } from 'vitest';
import { LocalProjection, ringsArea, geometryToRings, type Ring } from '@/lib/solar-map/geo';
import { defaultConfig, MODULES } from '@/lib/solar-map/layout';
import { groundArea, type DrawnRing } from '@/lib/solar-map/install-area';
import { computeRoofLayout, roofStyleOf } from '@/lib/solar-map/roof-layout';
import type { PolygonGeometry } from '@/lib/solar-map/polygon';
import { facingAzimuth, layoutRoof } from '@/lib/solar/layout';
import type { PolygonCoords } from '@/lib/solar/geo';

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
