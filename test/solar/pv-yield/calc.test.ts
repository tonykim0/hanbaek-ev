/**
 * 태양광 발전시간 — 입력 검증(8장)과 계산 한 번(7장 calcPvYield). 9장의 기대값을 계산 한 번으로 다시 견준다:
 * 3.6h 설계안 표(5.10)의 평행형 · 수평 가대형 · 지상형, 매입 평가 K(5.16), 시간대별 발전량(5.17).
 */
import { describe, expect, it } from 'vitest';
import cases from './expected-cases.json';
import { loadPvData } from '@/lib/pv-yield/load';
import { calcPvYield, wireResult, type PvResult } from '@/lib/pv-yield/calc';
import { LUT_MISSING, MONTH_DAYS } from '@/lib/pv-yield/factor';
import { round2 } from '@/lib/pv-yield/recommend';
import { validateInput, warningText } from '@/lib/pv-yield/validate';
import type { CompanyRuleWarning, PvInput, PvWarning } from '@/lib/pv-yield/types';

const d = loadPvData();
const near = (got: number, exp: number, tol: number, what = '') => expect(Math.abs(got - exp), `${what} ${got} vs ${exp}`).toBeLessThanOrEqual(tol + 1e-9);
const sidoOf = (name: string) => (name.startsWith('경기') ? '경기' : name);
const texts = (ws: PvWarning[]) => ws.map(warningText).join(' | ');
const rulesOf = (ws: PvWarning[]) => ws.filter((w): w is CompanyRuleWarning => typeof w !== 'string').map((w) => w.rule);

// 지어낸 현장 — 대전 어딘가
const at = { lat: 36.35, lon: 127.38, address: '대전 1' };
const roof = (o: Partial<PvInput> = {}): PvInput => ({
  ...at, installType: 'roof_parallel', roofPitchDeg: 12, roofAzimuthDeg: 0, azimuthDeg: 0, tiltDeg: 12, postHeightM: 0.7,
  bifacial: true, mode: 'design', railHeightM: 1, ...o,
});
const ground = (o: Partial<PvInput> = {}): PvInput => ({
  ...at, installType: 'ground', azimuthDeg: 0, tiltDeg: 15, postHeightM: 1, bifacial: true, mode: 'design', ...o,
});
const ok = (r: ReturnType<typeof calcPvYield>): PvResult => {
  if (!r.ok) throw new Error(r.errors.join(' · '));
  return r.result;
};

describe('8장 입력 검증', () => {
  it('β > 20° — 신규 설계는 오류, 매입 평가는 회사 기준 경고로 40°까지', () => {
    expect(validateInput(ground({ tiltDeg: 25 })).errors).toContain('회사 설계기준 최대 20° 초과');
    const a = validateInput(ground({ tiltDeg: 30, reviewMode: 'acquisition' }));
    expect(a.errors).toEqual([]);
    expect(a.warnings).toContainEqual(expect.objectContaining({ code: 'COMPANY_RULE', rule: 'MAX_TILT', value: 30, limit: 20 }));
    expect(validateInput(ground({ tiltDeg: 45, reviewMode: 'acquisition' })).errors.join()).toMatch(/40° 초과/);
  });
  it('인삼밭형인데 β ≤ p — 평행형으로', () => {
    expect(validateInput(roof({ installType: 'roof_tilted', tiltDeg: 12 })).errors.join()).toMatch(/평행형으로/);
  });
  it('동 · 서 · 북향 지붕의 평행형 · 인삼밭형 — 신규 설계 오류, 매입 평가 경고', () => {
    expect(validateInput(roof({ roofAzimuthDeg: -90 })).errors).toContain('동·서·북향 지붕은 지붕 따라 설치하지 않음 — 수평 가대형');
    expect(rulesOf(validateInput(roof({ roofAzimuthDeg: -90, reviewMode: 'acquisition' })).warnings)).toContain('ROOF_FACING');
  });
  it('포스트 0.7m 미만 — 부착형 금지 · 매입 평가는 경고 · 권장값 미만은 경고', () => {
    expect(validateInput(ground({ postHeightM: 0.5 })).errors).toContain('부착형 금지 — 포스트 0.7m 이상');
    expect(rulesOf(validateInput(ground({ postHeightM: 0.5, reviewMode: 'acquisition' })).warnings)).toContain('MIN_POST');
    expect(texts(validateInput(ground({ postHeightM: 0.8 })).warnings)).toMatch(/포스트 권장값 1m 미만/);
  });
  it('삼각대(인삼밭형 · 수평 가대형)의 포스트는 무시하고 권장값으로', () => {
    const v = validateInput(roof({ installType: 'roof_tilted', tiltDeg: 20, postHeightM: 1.2 }));
    expect(v.input.postHeightM).toBe(0.7);
    expect(v.notes.join()).toMatch(/삼각대는 각도로 높이가 정해짐/);
    expect(validateInput(roof({ installType: 'roof_leveled', tiltDeg: 15, heavySnow: true })).input.postHeightM).toBe(1);
  });
  it('난간 — 비우면 1.0m 로 계산 · 0.9m 미만 경고 · 0~3m 밖 오류', () => {
    const blank = validateInput(roof({ railHeightM: undefined }));
    expect(blank.input.railHeightM).toBe(1);
    expect(blank.notes.join()).toMatch(/1\.0m\(안전난간 표준\)/);
    expect(texts(validateInput(roof({ railHeightM: 0.5 })).warnings)).toMatch(/법정 안전난간 0\.9m 미만/);
    expect(validateInput(roof({ railHeightM: 4 })).errors).toContain('난간 높이 0~3m');
    expect(validateInput(roof({ railHeightM: 0 })).warnings).toEqual([]);
  });
  it('지상형 β < 12° · 국내 밖 좌표', () => {
    expect(texts(validateInput(ground({ tiltDeg: 10 })).warnings)).toMatch(/최소 12°/);
    expect(validateInput(ground({ lat: 30, lon: 100 })).errors).toContain('국내 좌표만 지원');
  });
  it('경사지붕 모듈 상단 2.0m 초과 — 배치 제외(작업발판을 허용하면 경고)', () => {
    const two = roof({ installType: 'roof_leveled', tiltDeg: 20, tiers: 2 });
    expect(validateInput(two).errors.join()).toMatch(/배치에서 제외/);
    const allowed = validateInput({ ...two, allowWorkPlatform: true });
    expect(allowed.errors).toEqual([]);
    expect(texts(allowed.warnings)).toMatch(/작업발판·구조 검토 필요/);
  });
  it('완경사 가대 p′ > p · 내림 반대가 아닌 모듈', () => {
    const base = roof({ installType: 'roof_leveled', roofAzimuthDeg: 180, tiltDeg: 15 });
    expect(validateInput({ ...base, leveledPlan: { faceDeg: 0, tiltDeg: 15, platformSlopeDeg: 15 } }).errors.join()).toMatch(/가대 기울기/);
    expect(validateInput({ ...base, leveledPlan: { faceDeg: 180, tiltDeg: 15, platformSlopeDeg: 6 } }).errors.join()).toMatch(/반대를 보는/);
    expect(validateInput({ ...base, leveledPlan: { faceDeg: 0, tiltDeg: 15, platformSlopeDeg: 6 } }).errors).toEqual([]);
  });
});

describe('7장 calcPvYield — 3.6h 설계안 표(9장)를 계산 한 번으로', () => {
  for (const c of cases.recommend_design) {
    const lon = d.points[c.region].lon;
    const where = { lat: c.lat, lon, address: `${sidoOf(c.region)} 1`, skipLocalRules: c.skip_local_rules };
    if (c.site === 'roof' && Math.abs(c.azimuth) <= 45) {
      it(`${c.region} 지붕 γ${c.azimuth} 평행형 ${c.expected_base_hours}h · 설계안 ${c.expected_type} ${c.expected_tilt}°`, () => {
        const r = ok(calcPvYield(d, roof({ ...where, roofAzimuthDeg: c.azimuth, azimuthDeg: c.azimuth })));
        near(round2(r.hoursPerDay), c.expected_base_hours, c.tolerance_hours, 'h');
        expect(r.capacityRatio).toBe(1);
        expect(r.recommendation?.status).toBe(c.expected_status);
        expect(r.recommendation?.pick.installType).toBe(c.expected_install);
        expect(r.recommendation?.pick.tiltDeg).toBe(c.expected_tilt);
        near(round2(r.recommendation!.pick.hoursPerDay), c.expected_hours, c.tolerance_hours, '설계안 h');
      });
    } else {
      it(`${c.region} ${c.site === 'ground' ? '지상' : `지붕 γ${c.azimuth}`} ${c.expected_type} ${c.expected_tilt}° = ${c.expected_hours}h`, () => {
        const input = c.site === 'ground'
          ? ground({ ...where, tiltDeg: c.expected_tilt, postHeightM: c.expected_post_h })
          : roof({ ...where, installType: 'roof_leveled', roofAzimuthDeg: c.azimuth, azimuthDeg: c.azimuth, tiltDeg: c.expected_tilt });
        const r = ok(calcPvYield(d, input));
        expect(r.design.faceDeg).toBe(c.expected_face);
        near(round2(r.hoursPerDay), c.expected_hours, c.tolerance_hours, 'h');
        near(r.capacityRatio, c.expected_capacity_ratio, 0.005, '용량비');
        expect(r.meetsTarget).toBe(c.expected_status === 'OK');
      });
    }
  }
  it('결과의 성질 — 월별 가중 평균 = h · 정오 입사각 셋 · 최적 대비 ≤ 1 · 연간 = h × 365', () => {
    const r = ok(calcPvYield(d, ground({ tiltDeg: 15, capacityKw: 100 })));
    near(r.monthlyHours.reduce((s, v, m) => s + v * MONTH_DAYS[m], 0) / 365, r.hoursPerDay, 1e-4);
    expect(r.noon).toHaveLength(3);
    expect(r.vsOptimal).toBeLessThanOrEqual(1 + 1e-9);
    near(r.annualKwhPerKw, r.hoursPerDay * 365, 1e-9);
    near(r.annualKwh!, r.hoursPerDay * 365 * 100, 1e-6);
    expect(r.capacityFrom).toBe('input');
  });
  it('평행형 β 는 지붕 경사 · 인삼밭형 뒤 포스트는 각도가 정한다', () => {
    expect(ok(calcPvYield(d, roof({ roofPitchDeg: 18, tiltDeg: 5 }))).design.tiltDeg).toBe(18);
    const t = ok(calcPvYield(d, roof({ installType: 'roof_tilted', tiltDeg: 20 })));
    expect(t.postBackM!).toBeGreaterThan(0.7);
    near(t.postBackM!, t.topHeightM, 1e-3, '인삼밭형 최상단 = 뒤 포스트 위');
  });
  it('입력 오류면 계산하지 않는다 · LUT 가 없으면 그 말', () => {
    const bad = calcPvYield(d, ground({ tiltDeg: 25 }));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors).toContain('회사 설계기준 최대 20° 초과');
    const none = calcPvYield({ ...d, lut: null }, ground());
    expect(none.ok).toBe(false);
    if (!none.ok) expect(none.errors).toEqual([LUT_MISSING]);
  });
});

describe('7장 calcPvYield — 매입 평가 K(5.16) · 시간대별 발전량(5.17)', () => {
  for (const c of cases.acquisition_eval) {
    it(`${c.id} 지상 ${c.tilt}° ${c.bifacial ? '양면' : '단면'} → 매입 ${c.expected_hAcq}h`, () => {
      const r = ok(calcPvYield(d, ground({
        lat: c.lat, lon: c.lon, address: `${c.sido} ${c.sigungu} 1`, tiltDeg: c.tilt, postHeightM: c.post_h, bifacial: c.bifacial,
        reviewMode: 'acquisition',
      })));
      near(r.acquisition!.hAcq, c.expected_hAcq, c.tolerance_hours, 'hAcq');
      near(r.pitchM, c.expected_pitch_m, 0.01, 'pitch');
      near(r.topHeightM, c.expected_top_height_m, 0.005, 'top');
      expect(rulesOf(r.warnings)).toEqual(c.expected_company_rule_warnings);
      expect(r.recommendation).toBeUndefined();
    });
  }
  it('설비용량을 넣으면 시간대별 — 연간 = 용량 × h × 365 × (1 − 잘림)', () => {
    const r = ok(calcPvYield(d, ground({ capacityKw: 100, dcAcRatio: 1.25 })));
    const h = r.hourly!;
    expect(h.dcKwp).toBe(100);
    near(h.acKw, 80, 1e-9);
    near(h.hTarget, r.hoursPerDay, 1e-12);
    near(h.annualKwh, 100 * r.hoursPerDay * 365 * (1 - h.clipPct / 100), 1e-6);
    expect(h.kwTable).toHaveLength(12);
    expect(Math.max(...h.kwTable.flat())).toBeLessThanOrEqual(80 + 1e-9);
  });
  it('매입 평가의 시간대별 기준은 hAcq', () => {
    const r = ok(calcPvYield(d, ground({ tiltDeg: 20, capacityKw: 50, reviewMode: 'acquisition' })));
    near(r.hourly!.hTarget, r.acquisition!.hAcq, 1e-12);
  });
});

describe('화면으로 보낼 모양', () => {
  it('후보의 줄 배치 · 지자체 행을 걷는다 — 계산한 설계의 배치는 그대로', () => {
    const face = { polygon: [[0, 0], [40, 0], [40, 25], [0, 25]] as [number, number][] };
    const r = ok(calcPvYield(d, roof({ installType: 'roof_leveled', roofAzimuthDeg: 180, tiltDeg: 15, face })));
    expect(r.layout?.modules).toBeGreaterThan(0);
    const w = wireResult(r);
    expect(w.layout?.rows.length).toBe(r.layout!.rows.length);
    for (const c of w.recommendation!.candidates) expect(c.layout?.rows ?? []).toEqual([]);
    expect(JSON.stringify(w).length).toBeLessThan(JSON.stringify(r).length);
  });
});
