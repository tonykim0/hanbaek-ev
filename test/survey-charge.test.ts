/**
 * 실사 비용 — 실사 결과의 추가공사비 · 자재비는 영업비에서 빼서 시공비로 넘긴다(한백 2026-12-02 「yes」).
 *
 * 원장에 적지 않고 센다(lib/settlement surveyShiftOf · payoutSidesOf). 지급관리 표와 확정이 같은 금액을 원장에 박는지는
 * test/db/survey-charge.test.ts 가 본다. 금액은 지어낸 것이다.
 */
import { describe, expect, it } from 'vitest';
import { manualAdjustOf, payoutSidesOf, payoutStepsOf, surveyShiftOf } from '@/lib/settlement';
import { surveyChargeOf } from '@/lib/site-survey';
import { workOf, type PayoutRowInput } from '@/lib/payout-board';
import type { PayoutCategory, PayoutEntry, PayoutKind, SurveyCharge } from '@/types/project';

let n = 0;
const e = (kind: PayoutKind, category: PayoutCategory, amount: number, step: 1 | 2 | null, at = '2026-12-10'): PayoutEntry =>
  ({ id: `e${++n}`, projectId: 'p', kind, category, amount, step, at, note: null, createdAt: at });

const charge = (extra: number, material: number): SurveyCharge => ({ surveyId: 'SV-2026-001', extra, material });
const split = { salesOrg: '네이비인프라', gcOrg: '대상전력' };

describe('surveyChargeOf — 실사 결과에서 센다', () => {
  const lines = (...xs: Array<[number, number]>) => xs.map(([qty, unit], i) => ({ id: `l${i}`, name: `품목${i}`, qty, unit }));

  it('설치 가능 · 조건부 가능의 추가공사비 · 자재비 합 — 소수 수량(m)은 줄마다 원 단위로', () => {
    const s = { id: 'SV-2026-001', result: '설치 가능', extraLines: lines([1, 300_000], [12.5, 15_001]), materialLines: lines([2, 150_000]) };
    // 12.5 × 15,001 = 187,512.5 → 187,513
    expect(surveyChargeOf(s)).toEqual({ surveyId: 'SV-2026-001', extra: 487_513, material: 300_000 });
    expect(surveyChargeOf({ ...s, result: '조건부 가능' })?.extra).toBe(487_513);
  });

  it('계약으로 못 가는 결과 · 결과 전 · 비용 0 원은 null', () => {
    const base = { id: 'SV-2026-001', extraLines: lines([1, 100_000]), materialLines: [] };
    expect(surveyChargeOf({ ...base, result: '설치 불가' })).toBeNull();
    expect(surveyChargeOf({ ...base, result: '실사 거부' })).toBeNull();
    expect(surveyChargeOf({ ...base, result: null })).toBeNull();
    expect(surveyChargeOf({ ...base, result: '설치 가능', extraLines: [] })).toBeNull();
  });

  it('DB 의 줄이 깨져 있어도 던지지 않는다 — 현장 목록을 읽는 자리에서 부른다', () => {
    const s = { id: 'SV-2026-001', result: '설치 가능', extraLines: [null, { qty: '3', unit: 1 }, { qty: -1, unit: 5 }, { qty: 2, unit: 10_000 }], materialLines: 'x' };
    expect(surveyChargeOf(s)).toEqual({ surveyId: 'SV-2026-001', extra: 20_000, material: 0 });
  });
});

describe('surveyShiftOf — 영업 · 시공이 다른 회사일 때만 넘긴다', () => {
  it('다른 회사면 추가공사비 + 자재비', () => {
    expect(surveyShiftOf(split, charge(300_000, 200_000))).toBe(500_000);
  });
  it('실사에서 온 현장이 아니면 0', () => {
    expect(surveyShiftOf(split, null)).toBe(0);
    expect(surveyShiftOf(split, undefined)).toBe(0);
  });
  it('턴키(같은 회사)는 0 — 영업비에서 빼서 같은 회사의 시공비로 주면 오갈 돈이 없다', () => {
    expect(surveyShiftOf({ salesOrg: '에코일렉', gcOrg: '에코일렉' }, charge(300_000, 0))).toBe(0);
    // 이름의 사소한 차이(빈칸)는 normalizeOrg 가 흡수한다
    expect(surveyShiftOf({ salesOrg: '에코일렉 ', gcOrg: '에코일렉' }, charge(300_000, 0))).toBe(0);
  });
  it('지급처로 견준다 — 이브이솔루션 (시공)의 돈은 (영업)이 받아 같은 회사다', () => {
    expect(surveyShiftOf({ salesOrg: '이브이솔루션 (영업)', gcOrg: '이브이솔루션 (시공)' }, charge(300_000, 0))).toBe(0);
  });
});

describe('payoutSidesOf — 영업비 −X · 시공비 +X, 두 쪽 다 미귀속(70/30)', () => {
  const plan = { 영업비: 2_400_000, 시공비: 2_000_000 };
  const sidesOf = (entries: PayoutEntry[], cost: number, over: Partial<{ salesPlan: number | null; consPlan: number | null; turnkey: boolean }> = {}) =>
    payoutSidesOf(entries, { turnkey: false, salesPlan: plan.영업비, consPlan: plan.시공비, surveyCost: cost, ...over });

  it('영업비는 실사 비용을 뺀 금액의 70% 가 1차 — 에코일렉 앱의 「비율은 실지급액에 건다」', () => {
    const sides = sidesOf([], 300_000);
    expect(sides.영업비.survey).toBe(-300_000);
    expect(sides.영업비.adjustBy).toEqual([-300_000, 0, 0]);
    const sales = payoutStepsOf(plan.영업비, sides.영업비);
    expect(sales.due).toBe(2_100_000);
    expect(sales.parts).toEqual([1_470_000, 630_000]);
    expect(sales.open).toEqual({ no: 1, amount: 1_470_000 });
  });

  it('시공비는 같은 금액을 더해 70/30', () => {
    const sides = sidesOf([], 300_000);
    expect(sides.시공비.survey).toBe(300_000);
    const cons = payoutStepsOf(plan.시공비, sides.시공비);
    expect(cons.due).toBe(2_300_000);
    expect(cons.parts).toEqual([1_610_000, 690_000]);
  });

  it('한백 몫은 그대로다 — 영업비에서 뺀 만큼 시공비로 나간다', () => {
    const sides = sidesOf([], 300_000);
    const total = payoutStepsOf(plan.영업비, sides.영업비).due + payoutStepsOf(plan.시공비, sides.시공비).due;
    expect(total).toBe(plan.영업비 + plan.시공비);
  });

  it('실사 비용이 없으면 예전과 한 자리도 다르지 않다', () => {
    const entries = [e('영업비', '차감', -50_000, 1)];
    const with0 = sidesOf(entries, 0);
    expect(with0.영업비.survey).toBe(0);
    expect(with0.영업비.adjustBy).toEqual([0, -50_000, 0]);
    expect(with0.시공비.adjust).toBe(0);
  });

  it('턴키 · 단가 미지정인 쪽에는 얹지 않는다 — 계획이 0 으로 세어지면 없는 「초과」가 빨갛게 선다', () => {
    expect(sidesOf([], 300_000, { turnkey: true }).영업비.survey).toBe(0);
    const unpricedSales = sidesOf([], 300_000, { salesPlan: null });
    expect(unpricedSales.영업비.survey).toBe(0);
    expect(unpricedSales.영업비.adjust).toBe(0);
    expect(unpricedSales.시공비.survey).toBe(300_000);
  });

  it('사람이 적은 조정은 따로 — 화면의 「조정 N 포함」에 실사 비용이 섞이지 않는다', () => {
    const sides = sidesOf([e('영업비', '차감', -50_000, 1), e('시공비', '자재비', 70_000, null)], 300_000);
    expect(manualAdjustOf({ kind: '영업비', ...sides.영업비 })).toEqual({ adjust: -50_000, adjustBy: [0, -50_000, 0] });
    expect(manualAdjustOf({ kind: '시공비', ...sides.시공비 })).toEqual({ adjust: 70_000, adjustBy: [70_000, 0, 0] });
    // 회차는 둘을 다 본다 — 1차 = (240만 − 30만) × 70% − 5만
    expect(payoutStepsOf(plan.영업비, sides.영업비).parts[0]).toBe(1_420_000);
  });

  it('1차가 이미 나간 뒤에 붙으면 잔금이 다 받는다 — 나간 회차는 원장이 정본', () => {
    const sides = sidesOf([e('영업비', '1차', 1_680_000, 1)], 300_000);
    const steps = payoutStepsOf(plan.영업비, sides.영업비);
    expect(steps.step1Done).toBe(true);
    expect(steps.open).toEqual({ no: 2, amount: 420_000 });
  });
});

describe('workOf — 실사 비용이 영업비보다 크면', () => {
  const row = (over: Partial<PayoutRowInput>): PayoutRowInput => ({
    key: 'p|영업비', projectId: 'p', projectName: '시험현장', cpo: '나이스인프라',
    kind: '영업비', org: '네이비인프라', plan: 200_000, adjust: 0, adjustBy: [0, 0, 0], confirmed: 0,
    ledger: [null, null], unpriced: 0, holdState: null, passThrough: false,
    milestones: { contractSubmittedAt: '2026-12-01', installCompletedAt: null, completedAt: null },
    payoutDocsMissing: [], docsRejected: 0,
    step1At: null, step2At: null, step1EntryId: null, step2EntryId: null, crossOffset: 0, surveyCost: 0,
    ...over,
  });

  it('나간 돈이 없어도 「초과」 — 영업사가 질 돈이 남았다는 말로(없는 지급을 말하지 않는다)', () => {
    const sides = payoutSidesOf([], { turnkey: false, salesPlan: 200_000, consPlan: 2_000_000, surveyCost: 300_000 });
    const w = workOf(row({ adjust: sides.영업비.adjust, adjustBy: sides.영업비.adjustBy, surveyCost: sides.영업비.survey }));
    expect(w.state).toBe('초과');
    expect(w.open).toBeNull();
    expect(w.blockers).toEqual(['실사 비용이 영업비를 100,000원 넘음 — 회수·차감 필요']);
  });

  it('실사 비용이 없는 초과는 예전 말 그대로', () => {
    const w = workOf(row({ confirmed: 300_000, ledger: [300_000, null] }));
    expect(w.blockers).toEqual(['초과 지급 100,000원 — 회수·차감 필요']);
  });
});
