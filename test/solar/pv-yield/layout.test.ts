/**
 * 태양광 발전시간 — 모듈 배치 수량(9장 H · Q · R) · 오목한 면 나누기(P) · 동·서향 박공(O).
 * 기대값은 기획서 v3.0 tests/expected_cases.json(참조 구현 scripts/layout_ref.py 로 낸 값)이다.
 */
import { describe, expect, it } from 'vitest';
import { bestEw, bestSplit, ewPlan, layout, type LayoutCfg, type Pt } from '@/lib/pv-yield/layout';
import type { InstallType } from '@/lib/pv-yield/types';
import cases from './expected-cases.json';

type Case = {
  id: string;
  lat: number;
  polygon: number[][];
  roof_azimuth: number;
  roof_pitch: number;
  install: string;
  tilt: number;
  face: number | null;
  platform_slope?: number;
  post_h?: number;
  tiers?: number;
  config?: Record<string, unknown>;
  fill_landscape?: boolean;
  expected_modules: number;
  expected_kw?: number;
  expected_rows?: [string, number][];
  expected_pitch_m: number | null;
  expected_offsets_m?: number[];
  expected_depth_limit_m?: number | null;
  expected_max_top_m: number | null;
  expected_front_posts?: number[] | null;
  tol_m?: number;
};

const run = (c: Case) =>
  layout(c.polygon as Pt[], c.roof_azimuth, c.roof_pitch, c.install as InstallType, {
    beta: c.tilt,
    face: c.face ?? undefined,
    lat: c.lat,
    cfg: (c.config ?? {}) as Partial<LayoutCfg>,
    fillLandscape: c.fill_landscape ?? true,
    platform: c.platform_slope ?? 0,
    postH: c.post_h ?? 0.7,
    tiers: c.tiers ?? 1,
  });

function check(c: Case) {
  const r = run(c);
  const tol = c.tol_m ?? 0.02;
  expect(r.modules, `${c.id} 매수`).toBe(c.expected_modules);
  if (c.expected_kw != null) expect(r.kw, `${c.id} kW`).toBeCloseTo(c.expected_kw, 2);
  if (c.expected_rows) expect(r.rows.filter((x) => x.count > 0).map((x) => [x.orient, x.count]), `${c.id} 줄`).toEqual(c.expected_rows);
  if (c.expected_pitch_m == null) expect(r.pitchM, `${c.id} 줄 간격`).toBeNull();
  else expect(Math.abs((r.pitchM ?? 0) - c.expected_pitch_m), `${c.id} 줄 간격 ${r.pitchM}`).toBeLessThanOrEqual(tol);
  if (c.expected_offsets_m) {
    c.expected_offsets_m.forEach((v, i) => expect(Math.abs(r.setbacksM[i] - v), `${c.id} 이격 ${i}: ${r.setbacksM}`).toBeLessThanOrEqual(tol));
  }
  if (c.expected_depth_limit_m !== undefined) {
    if (c.expected_depth_limit_m == null) expect(r.depthLimitM ?? null, `${c.id} 깊이 한도`).toBeNull();
    else expect(Math.abs((r.depthLimitM ?? 0) - c.expected_depth_limit_m), `${c.id} 깊이 한도 ${r.depthLimitM}`).toBeLessThanOrEqual(tol);
  }
  if (c.expected_max_top_m == null) {
    if (c.install !== 'roof_leveled') expect(r.maxHeightM, `${c.id} 상단`).toBeUndefined();
  } else expect(Math.abs((r.maxHeightM ?? 0) - c.expected_max_top_m), `${c.id} 상단 ${r.maxHeightM}`).toBeLessThanOrEqual(tol);
  if (c.expected_front_posts) {
    const fp = r.rows.filter((x) => x.frontPostM != null).map((x) => x.frontPostM!);
    expect(fp.length, `${c.id} 앞 포스트 ${fp}`).toBe(c.expected_front_posts.length);
    c.expected_front_posts.forEach((v, i) => expect(Math.abs(fp[i] - v), `${c.id} 앞 포스트 ${i}`).toBeLessThanOrEqual(tol));
  }
}

describe('H 배치 수량', () => {
  for (const c of cases.layout as unknown as Case[]) it(c.id, () => check(c));
});

describe('Q 지붕 경사 3 · 5 · 18°', () => {
  for (const c of cases.roof_pitch_presets.layouts as unknown as Case[]) it(c.id, () => check(c));
});

describe('R 단수 · 띠', () => {
  for (const c of cases.tiers_and_bands as unknown as Case[]) it(`${c.id} ${c.install} ${c.tilt}° ${c.tiers}단`, () => check(c));
});

describe('5.12 검산표(대전 40m × 15m)', () => {
  const R0: Pt[] = [[-20, -7.336], [20, -7.336], [20, 7.336], [-20, 7.336]];
  const L = (roofAz: number, p: number, install: InstallType, beta: number, extra: Partial<Parameters<typeof layout>[4]> = {}) =>
    layout(R0, roofAz, p, install, { beta, face: install === 'roof_leveled' ? 0 : undefined, lat: 36.35, ...extra }).modules;
  it.each([
    ['평행형 12°', () => L(0, 12, 'roof_parallel', 12), 180],
    ['인삼밭형 15°', () => L(0, 12, 'roof_tilted', 15), 165],
    ['인삼밭형 20°', () => L(0, 12, 'roof_tilted', 20), 147],
    ['북향 수평 가대 15°', () => L(180, 12, 'roof_leveled', 15), 33],
    ['북향 완경사 10° · 모듈 10°', () => L(180, 12, 'roof_leveled', 10, { platform: 10 }), 64],
    ['북향 수평 가대 15° · 작업발판', () => L(180, 12, 'roof_leveled', 15, { cfg: { ALLOW_WORK_PLATFORM: true } }), 114],
    ['평지붕 1단 · 난간 1.0', () => L(0, 0, 'roof_leveled', 15), 114],
    ['평지붕 2단 · 난간 1.0', () => L(0, 0, 'roof_leveled', 15, { tiers: 2 }), 132],
    ['평지붕 1단 · 파라펫 1.2', () => L(0, 0, 'roof_leveled', 15, { cfg: { RAIL_H_M: 1.2 } }), 96],
    ['평지붕 2단 · 파라펫 1.2', () => L(0, 0, 'roof_leveled', 15, { tiers: 2, cfg: { RAIL_H_M: 1.2 } }), 128],
  ] as [string, () => number, number][])('%s', (_n, f, want) => expect(f()).toBe(want));
});

describe('P 오목한 면 나누기', () => {
  for (const c of cases.concave_split) {
    it(c.id, () => {
      const r = bestSplit(c.polygon as Pt[], c.roof_azimuth, c.roof_pitch, c.install as InstallType, {
        beta: c.tilt,
        face: c.face ?? undefined,
        lat: c.lat,
      });
      expect(r.pick.modules).toBe(c.expected_best.modules);
      expect(r.pick.kw).toBeCloseTo(c.expected_best.kw, 2);
      const got = r.options.map((o) => o.modules).sort((a, b) => b - a);
      expect(got).toEqual(c.options.map((o) => o.modules).sort((a, b) => b - a));
      // 고른 방법의 조각별 매수(조각 차례는 같다)
      const want = c.options.find((o) => o.modules === c.expected_best.modules)!;
      expect(r.pick.byPiece.slice().sort()).toEqual(want.by_piece.slice().sort());
    });
  }
});

describe('O 동·서향 박공 — 1단·2단 · 용마루 넘김', () => {
  for (const c of cases.ew_roof) {
    it(c.id, () => {
      for (const [k, want] of Object.entries(c.by_option_15deg)) {
        const tiers = k.startsWith('2') ? 2 : 1;
        const cross = k.endsWith('넘김');
        const r = ewPlan(c.ridge_len_m, c.slope_len_m, c.roof_pitch, c.lat, tiers, 15, cross, c.vent_h_m);
        expect({ m: r.modules, pr: r.perRow, rows: r.rows, post: r.ridgePostM }, `${c.id} ${k}`).toEqual({
          m: want.modules, pr: want.per_row, rows: want.rows, post: want.ridge_post_m,
        });
      }
      const best = bestEw(c.ridge_len_m, c.slope_len_m, c.roof_pitch, c.lat, c.vent_h_m).pick;
      const e = c.expected_best_by_modules;
      expect({ t: best.tiers, b: best.tiltDeg, x: best.crossRidge, m: best.modules }).toEqual({ t: e.tiers, b: e.beta, x: e.cross, m: e.modules });
    });
  }
});
