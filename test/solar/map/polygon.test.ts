/**
 * 사업성 검토 — 다각형 셈(lib/solar-map/polygon): 필지 합치기 · 이격 안쪽 · 점 판정 · 둘레 상자.
 * 원형은 turf 를 썼다. 여기서는 polyclip-ts 로 같은 결과를 내는지 넓이로 견준다.
 */
import { describe, expect, it } from 'vitest';
import { LocalProjection, geometryToRings, ringsArea, type Ring } from '@/lib/solar-map/geo';
import { bboxOf, expandBbox, insetGeometry, pointInGeometry, unionGeometries, vertexMean, type PolygonGeometry } from '@/lib/solar-map/polygon';

// 지어낸 기준점 — 광주 광산구 부근(현장 아님)
const LAT = 35.15;
const LON = 126.79;
const proj = new LocalProjection(LON, LAT);
const close = (r: Ring) => [...r, r[0]];
const poly = (...rings: Ring[]): PolygonGeometry => ({ type: 'Polygon', coordinates: rings.map((r) => close(r).map((p) => proj.toLngLat(p) as number[])) });
const rect = (x0: number, y0: number, w: number, h: number): Ring => [
  [x0, y0],
  [x0 + w, y0],
  [x0 + w, y0 + h],
  [x0, y0 + h],
];
const areaOf = (g: PolygonGeometry | null) => (g ? ringsArea(geometryToRings(g, proj)) : 0);

describe('합치기', () => {
  it('붙은 필지 둘은 한 덩이, 넓이는 합', () => {
    const u = unionGeometries([poly(rect(0, 0, 50, 40)), poly(rect(50, 0, 30, 40))]);
    expect(u?.type).toBe('Polygon');
    expect(areaOf(u)).toBeCloseTo(80 * 40, 0);
  });

  it('떨어진 필지는 여러 덩이, 겹친 곳은 한 번만 센다', () => {
    const apart = unionGeometries([poly(rect(0, 0, 20, 20)), poly(rect(100, 0, 20, 20))]);
    expect(apart?.type).toBe('MultiPolygon');
    expect(areaOf(apart)).toBeCloseTo(800, 0);
    const overlap = unionGeometries([poly(rect(0, 0, 20, 20)), poly(rect(10, 0, 20, 20))]);
    expect(areaOf(overlap)).toBeCloseTo(600, 0);
  });
});

describe('이격 안쪽', () => {
  it('직사각형 100×60 에서 5m 안쪽 → 90×50', () => {
    const g = insetGeometry(poly(rect(0, 0, 100, 60)), 5, proj);
    expect(areaOf(g)).toBeCloseTo(90 * 50, -1);
    const rings = geometryToRings(g!, proj);
    for (const r of rings)
      for (const [x, y] of r) {
        expect(x).toBeGreaterThanOrEqual(5 - 0.05);
        expect(x).toBeLessThanOrEqual(95 + 0.05);
        expect(y).toBeGreaterThanOrEqual(5 - 0.05);
        expect(y).toBeLessThanOrEqual(55 + 0.05);
      }
  });

  it('구멍의 변도 경계 — 구멍 둘레가 이격만큼 커진다', () => {
    const g = insetGeometry(poly(rect(0, 0, 100, 100), rect(40, 40, 20, 20)), 5, proj);
    // 바깥 90×90 − (구멍 20×20 을 5m 씩 키운 둥근 사각형: 30×30 − 모서리 넷의 (1 − π/4)·5²)
    const hole = 30 * 30 - 4 * (1 - Math.PI / 4) * 25;
    expect(areaOf(g)).toBeCloseTo(90 * 90 - hole, -1);
    expect(pointInGeometry(proj.toLngLat([50, 50]) as [number, number], g!)).toBe(false);
    expect(pointInGeometry(proj.toLngLat([20, 20]) as [number, number], g!)).toBe(true);
  });

  it('이격이 부지보다 크면 null', () => {
    expect(insetGeometry(poly(rect(0, 0, 8, 8)), 5, proj)).toBeNull();
  });

  it('점이 촘촘한 경계(1,000 꼭짓점)도 빨리 깎는다', () => {
    // 지적도처럼 곧은 변 위에 점이 촘촘하다 — 변마다 250개
    const dense: Ring = [];
    const side = (ax: number, ay: number, bx: number, by: number) => {
      for (let i = 0; i < 250; i++) dense.push([ax + ((bx - ax) * i) / 250, ay + ((by - ay) * i) / 250]);
    };
    side(0, 0, 200, 0);
    side(200, 0, 200, 150);
    side(200, 150, 0, 150);
    side(0, 150, 0, 0);
    const t0 = performance.now();
    const g = insetGeometry(poly(dense), 3, proj);
    const ms = performance.now() - t0;
    expect(areaOf(g)).toBeCloseTo(194 * 144, -1);
    expect(ms).toBeLessThan(2000);
  });
});

describe('점 · 상자', () => {
  it('점이 도형 안인가, 둘레 상자와 꼭짓점 평균', () => {
    const g = poly(rect(0, 0, 100, 60));
    expect(pointInGeometry(proj.toLngLat([10, 10]) as [number, number], g)).toBe(true);
    expect(pointInGeometry(proj.toLngLat([110, 10]) as [number, number], g)).toBe(false);
    const [w, s, e, n] = bboxOf(g);
    expect(w).toBeCloseTo(LON, 9);
    expect(s).toBeCloseTo(LAT, 9);
    const ne = proj.toXY([e, n]);
    expect(ne[0]).toBeCloseTo(100, 3);
    expect(ne[1]).toBeCloseTo(60, 3);
    const c = proj.toXY(vertexMean(g));
    expect(c[0]).toBeCloseTo(50, 3);
    expect(c[1]).toBeCloseTo(30, 3);
    const big = expandBbox([w, s, e, n], 350);
    const sw = proj.toXY([big[0], big[1]]);
    expect(sw[0]).toBeCloseTo(-350, -1);
    expect(sw[1]).toBeCloseTo(-350, -1);
  });
});
