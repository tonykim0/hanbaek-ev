/**
 * 사업성 검토(lib/solar-map) — 원형(hanbaek-solar-map)의 tests/core.test.ts 를 vitest 로 옮겼다.
 * 좌표 · 태양 위치 · 배치 · 건물 · 지형 음영 · DEM 디코딩 · REC 가중치.
 */
import { describe, expect, it } from 'vitest';
import { LocalProjection, pointInRings, ringsArea, scanlineIntervals, type Ring } from '@/lib/solar-map/geo';
import { kstDate, orientationFactor, solarNoonMinutes, sunPosition } from '@/lib/solar-map/sun';
import { MODULES, computeLayout, computeSlopeGrid, defaultConfig, winterDesignSuns } from '@/lib/solar-map/layout';
import { annualShading, buildShadingContext, buildingBlocks, instantShading, prepareBuildings, shadowRings } from '@/lib/solar-map/shading';
import { autoRecWeight, defaultFinance, parseJimok, saleSummary, unitPrice } from '@/lib/solar-map/finance';
import { FlatDem, FunctionDem, TerrariumDem, decodeTerrarium } from '@/lib/solar-map/dem';

// 지어낸 기준점 — 광주 광산구 부근(현장 아님)
const LAT = 35.15;
const LON = 126.79;
const proj = new LocalProjection(LON, LAT);
const square = (x0: number, y0: number, w: number, h: number): Ring => [
  [x0, y0],
  [x0 + w, y0],
  [x0 + w, y0 + h],
  [x0, y0 + h],
];
const toLL = (r: Ring) => [r.map((p) => proj.toLngLat(p) as number[]).concat([proj.toLngLat(r[0]) as number[]])];
const building = (r: Ring, height: number) => ({ type: 'Feature' as const, properties: { height }, geometry: { type: 'Polygon' as const, coordinates: toLL(r) } });

describe('좌표 · 태양', () => {
  it('국소 좌표 왕복과 축척', () => {
    const p = proj.toXY([LON + 0.01, LAT + 0.01]);
    expect(Math.abs(p[0] - 911)).toBeLessThan(5); // 0.01° 경도 ≈ 911m @35°
    expect(Math.abs(p[1] - 1109)).toBeLessThan(5);
    const back = proj.toLngLat(p);
    expect(Math.abs(back[0] - LON - 0.01)).toBeLessThan(1e-9);
  });

  it('구멍 있는 스캔라인 구간', () => {
    const outer = square(0, 0, 10, 10);
    const hole = square(4, 4, 2, 2);
    expect(scanlineIntervals([outer, hole], 5)).toEqual([
      [0, 4],
      [6, 10],
    ]);
    expect(Math.round(ringsArea([outer, hole]))).toBe(96);
  });

  it('하지 남중 고도 ≈ 90 − 위도 + 23.44', () => {
    const noon = solarNoonMinutes(2026, 6, 21, LAT, LON);
    expect(noon).toBeGreaterThan(12 * 60); // 동경 126.8° → 약 12:30
    expect(noon).toBeLessThan(12 * 60 + 50);
    const s = sunPosition(kstDate(2026, 6, 21, noon), LAT, LON);
    expect(Math.abs(s.altitude - (90 - LAT + 23.44))).toBeLessThan(0.6);
    expect(Math.abs(s.azimuth - 180)).toBeLessThan(2);
  });

  it('경사 · 방위 보정: 정남 30° = 1, 수평 < 1, 북향은 더 작다', () => {
    expect(Math.abs(orientationFactor(LAT, LON, 30, 180) - 1)).toBeLessThan(1e-9);
    const flat = orientationFactor(LAT, LON, 0, 180);
    const north = orientationFactor(LAT, LON, 30, 0);
    expect(flat).toBeGreaterThan(0.82);
    expect(flat).toBeLessThan(0.97);
    expect(north).toBeLessThan(flat);
  });
});

describe('배치', () => {
  it('1ha 평지 노지 → 약 1MW 내외, 테이블은 다 부지 안', () => {
    const cfg = defaultConfig('ground');
    const r = computeLayout({ inset: [square(0, 0, 100, 100)], cfg, module: MODULES[0], slope: null, designSuns: winterDesignSuns(LAT, LON) });
    expect(r.pitch).toBeGreaterThan(8);
    expect(r.pitch).toBeLessThan(13);
    expect(r.capacityKw).toBeGreaterThan(800);
    expect(r.capacityKw).toBeLessThan(1400);
    for (const t of r.tables) for (const [x, y] of t.ring) expect(x >= -1e-6 && x <= 100 + 1e-6 && y >= -1e-6 && y <= 100 + 1e-6).toBe(true);
    expect(r.tables.reduce((s, t) => s + t.modules, 0)).toBe(r.moduleCount);
  });

  it('좁은 홈 · 구멍 위에는 모듈을 깔지 않는다 — 테이블 띠 사이로 빠지는 모양도', () => {
    // 60×40 m 의 동쪽 변에서 깊이 20m · 폭 0.8m 로 들어온 홈(줄 방향과 나란하다) — 주차장 4단 테이블의 앞 · 가운데 · 뒤 세 줄(4.8m 간격)
    // 사이로 빠져 그 위에 모듈이 깔리던 모양. 0.8m 높이의 작은 구멍도 같다
    const notched: Ring = [
      [0, 0],
      [60, 0],
      [60, 19.6],
      [40, 19.6],
      [40, 20.4],
      [60, 20.4],
      [60, 40],
      [0, 40],
    ];
    const hole: Ring = square(8, 8.6, 20, 0.8).reverse();
    const cfg = { ...defaultConfig('parking'), setback: 0 };
    const rings = [notched, hole];
    const r = computeLayout({ inset: rings, cfg, module: MODULES[0], slope: null, designSuns: winterDesignSuns(LAT, LON) });
    expect(r.moduleCount).toBeGreaterThan(0);
    let outside = 0;
    for (const t of r.tables) {
      const [a, b, , d] = t.ring;
      // 테이블 안쪽 점(가장자리는 부지 경계에 붙어 있어 안팎이 갈리지 않는다)
      for (let i = 0; i < 20; i++)
        for (let j = 0; j < 20; j++) {
          const fi = (i + 0.5) / 20,
            fj = (j + 0.5) / 20;
          const p: [number, number] = [a[0] + (b[0] - a[0]) * fi + (d[0] - a[0]) * fj, a[1] + (b[1] - a[1]) * fi + (d[1] - a[1]) * fj];
          if (!pointInRings(p, rings)) outside++;
        }
    }
    expect(outside).toBe(0);
  });

  it('경사 초과 구역은 빠지고, 정지(절성토)면 다시 깐다', () => {
    // 서쪽 절반 급경사(30°), 동쪽 절반 평지
    const dem = new FunctionDem((lon) => {
      const x = proj.toXY([lon, LAT])[0];
      return x < 50 ? (50 - x) * Math.tan((30 * Math.PI) / 180) : 0;
    });
    const rings = [square(0, 0, 100, 100)];
    const slope = computeSlopeGrid(rings, dem, proj)!;
    expect(slope.max).toBeGreaterThan(25);
    const cfg = defaultConfig('ground');
    const suns = winterDesignSuns(LAT, LON);
    const base = computeLayout({ inset: rings, cfg, module: MODULES[0], slope: null, designSuns: suns });
    const r = computeLayout({ inset: rings, cfg, module: MODULES[0], slope, designSuns: suns });
    expect(r.moduleCount).toBeLessThan(base.moduleCount * 0.62);
    expect(r.moduleCount).toBeGreaterThan(base.moduleCount * 0.4);
    expect(r.steepArea).toBeGreaterThan(4000);
    const graded = computeLayout({ inset: rings, cfg: { ...cfg, allowGrading: true }, module: MODULES[0], slope, designSuns: suns });
    expect(graded.moduleCount).toBe(base.moduleCount);
  });
});

describe('음영', () => {
  it('남쪽 20m 건물은 동지 정오에 가리고, 북쪽 건물은 안 가린다', () => {
    const south = building(square(-20, -30, 40, 15), 20);
    const north = building(square(-20, 15, 40, 15), 20);
    const noon = solarNoonMinutes(2026, 12, 22, LAT, LON);
    const sun = sunPosition(kstDate(2026, 12, 22, noon), LAT, LON);
    expect(buildingBlocks([0, 0], 1, sun, prepareBuildings([south], proj))).toBe(true);
    expect(buildingBlocks([0, 0], 1, sun, prepareBuildings([north], proj))).toBe(false);
    // 하지에는 남쪽 건물 그림자(20/tan(78°) ≈ 4m)가 15m 떨어진 점에 닿지 않는다
    const sSun = sunPosition(kstDate(2026, 6, 21, solarNoonMinutes(2026, 6, 21, LAT, LON)), LAT, LON);
    expect(buildingBlocks([0, 0], 1, sSun, prepareBuildings([south], proj))).toBe(false);
    expect(shadowRings(prepareBuildings([south], proj), sun)).toHaveLength(1);
  });

  it('순간 · 연간 음영 집계', async () => {
    const tall = building(square(-50, -40, 100, 20), 30);
    const ctx = buildShadingContext({ rings: [square(-30, 0, 60, 40)], h0: 1, buildings: prepareBuildings([tall], proj), dem: new FlatDem(), proj, maxSamples: 120 });
    expect(ctx.samples.length).toBeGreaterThan(60);
    const noon = solarNoonMinutes(2026, 12, 22, LAT, LON);
    const w = instantShading(ctx, sunPosition(kstDate(2026, 12, 22, noon), LAT, LON));
    // 30m 건물 그림자: (30-1)/tan(31.4°) ≈ 47m → 건물 북측 20m 기준 y≈27m 까지 → 약 2/3
    expect(w.buildingPct).toBeGreaterThan(55);
    expect(w.buildingPct).toBeLessThan(80);
    expect(w.terrainPct).toBe(0);
    const a = await annualShading(ctx, LAT, LON, 30, 180);
    expect(a.loss).toBeGreaterThan(0.04); // 겨울 위주 음영 → 연간 약 10%
    expect(a.loss).toBeLessThan(0.3);
    const none = await annualShading({ ...ctx, buildings: [] }, LAT, LON, 30, 180);
    expect(none.loss).toBe(0);
  });

  it('남쪽 산이 있으면 지형 음영', () => {
    // 남쪽 500m 지점부터 높이 400m 능선 → 수평선 고도 38.7° > 동지 남중고도 31.4°
    const dem = new FunctionDem((lon, lat) => {
      const y = proj.toXY([lon, lat])[1];
      return y < -500 && y > -1500 ? 400 : 0;
    });
    const ctx = buildShadingContext({ rings: [square(-20, -20, 40, 40)], h0: 1, buildings: [], dem, proj, maxSamples: 30 });
    const noon = solarNoonMinutes(2026, 12, 22, LAT, LON);
    expect(instantShading(ctx, sunPosition(kstDate(2026, 12, 22, noon), LAT, LON)).terrainPct).toBeGreaterThan(90);
    expect(instantShading(ctx, sunPosition(kstDate(2026, 6, 21, noon), LAT, LON)).terrainPct).toBe(0); // 하지 정오(78°)엔 햇빛
  });
});

describe('DEM · 판매단가', () => {
  it('terrarium 디코딩 · 쌍선형', async () => {
    expect(decodeTerrarium(new Uint8Array([128, 0, 0, 255]))[0]).toBe(0);
    const tile = new Float32Array(256 * 256).fill(123);
    const dem = new TerrariumDem(14, async () => tile);
    await dem.load(LON - 0.001, LAT - 0.001, LON + 0.001, LAT + 0.001);
    expect(dem.tileCount).toBeGreaterThanOrEqual(1);
    expect(Math.round(dem.elevation(LON, LAT)!)).toBe(123);
  });

  it('REC 가중치 · 단가 · 지목', () => {
    expect(Math.abs(autoRecWeight('ground', 150).weight - (100 * 1.2 + 50) / 150)).toBeLessThan(1e-9);
    expect(autoRecWeight('ground', 80, '임').weight).toBe(0.5);
    expect(autoRecWeight('rooftop', 2000).weight).toBe(1.5);
    // 2027년부터는 계약시장이 기본 — 가중치 · SMP 와 상관없이 입찰가 + 우대가격
    const c = defaultFinance();
    expect(c.saleMode).toBe('contract');
    expect(unitPrice(c, 1.5)).toBeCloseTo(146.915, 9);
    expect(unitPrice({ ...c, smp: 200, bonusPrice: 16 }, 1.5)).toBeCloseTo(162.915, 9);
    expect(unitPrice({ ...c, saleMode: 'smp' }, 1.5)).toBe(110);
    expect(saleSummary({ ...c, termYears: 20 }, 1, 25)).toContain('21년차부터 SMP');
    // 기존 RPS 고정가격(SMP + 1REC)
    const f = { ...c, saleMode: 'rps' as const, rpsMode: 'fixed' as const };
    expect(Math.abs(unitPrice(f, 1) - 146.92)).toBeLessThan(1e-9);
    expect(unitPrice(f, 1.2)).toBeGreaterThan(146.92);
    // SMP 가 계약 단가를 넘으면 REC 몫은 0 — SMP 를 그대로 받는다
    expect(unitPrice({ ...f, smp: 160 }, 1.5)).toBe(160);
    expect(parseJimok('123-4 대')).toBe('대');
    expect(parseJimok('산12임')).toBe('임');
  });
});
