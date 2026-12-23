/**
 * 돈 계산 — 기성(운영사에게 받는 것)과 지급 회차(협력사에게 주는 것).
 *
 * ★여기가 틀리면 조용히 틀린다★ — 화면은 숫자를 그대로 보여줄 뿐이고, 잘못된 금액도
 * 그럴듯해 보인다. 분배·끝수·잔액처럼 반올림이 끼는 자리를 못 박아 둔다.
 */
import { describe, expect, it } from 'vitest';
import {
  adjustEntriesOf, checkPayoutEntry, isPassThroughSite, payoutMilestonesOf,
  payoutPrerequisiteBlockersOf, payoutUnitOf,
  payoutReleaseOf,
  checkSettlementSteps, followedSettlementRule, payInstallments, payoutStepGapsOf, payoutStepsOf, stepAmounts, stepUnits,
  settlementRuleIdOf, settlementRuleNameOf, settlementStepsKeyOf, siteRuleOf, triggerLabel, triggerSource, turnkeyUnit, viewerUnitsOf,
} from '@/lib/settlement';
import type { PayoutMilestones, SettlementRule, SettlementStepRule } from '@/types/project';

const env4060: SettlementStepRule[] = [
  { trigger: '환경부 승인', basis: { kind: '비율', ratio: 0.4 } },
  { trigger: '준공마감', basis: { kind: '잔액' } },
];
const sk2step: SettlementStepRule[] = [
  { trigger: '착공', basis: { kind: '고정', unit: 800_000 } },
  { trigger: '준공마감', basis: { kind: '잔액' } },
];

describe('stepUnits — 단계별 대당 금액', () => {
  it('비율 뒤 잔액이면 합이 받는 단가와 정확히 같다 (에버온 40/60, 220만)', () => {
    const units = stepUnits(env4060, 2_200_000);
    expect(units).toEqual([880_000, 1_320_000]);
    expect(units[0] + units[1]).toBe(2_200_000);
  });

  it('★반올림이 생겨도 잔액이 흡수한다★ — 나누어떨어지지 않는 단가', () => {
    const units = stepUnits(env4060, 2_100_001);
    expect(units[0] + units[1]).toBe(2_100_001);
  });

  it('고정 뒤 잔액 (SK 착공 80만)', () => {
    expect(stepUnits(sk2step, 1_500_000)).toEqual([800_000, 700_000]);
  });

  it('고정이 단가를 넘으면 잔액은 음수가 아니라 0이다', () => {
    expect(stepUnits(sk2step, 500_000)).toEqual([800_000, 0]);
  });
});

describe('stepAmounts — 대수를 곱한다', () => {
  it('대당 금액 × 대수', () => {
    const rule = { steps: env4060 } as SettlementRule;
    expect(stepAmounts(rule, 2_200_000, 5)).toEqual([4_400_000, 6_600_000]);
  });
});

describe('checkSettlementSteps — 저장 전 검산', () => {
  it('합이 받는 단가와 같으면 통과', () => {
    expect(checkSettlementSteps(env4060, 2_200_000)).toEqual([]);
  });

  it('★합이 안 맞으면 막는다★ — 비율만 둘이면 잔액이 없다', () => {
    const bad: SettlementStepRule[] = [
      { trigger: '환경부 승인', basis: { kind: '비율', ratio: 0.4 } },
      { trigger: '준공마감', basis: { kind: '비율', ratio: 0.5 } },
    ];
    expect(checkSettlementSteps(bad, 2_200_000).join()).toMatch(/합.*다릅니다/);
  });

  it('잔액은 마지막 차수에만 둘 수 있다', () => {
    const bad: SettlementStepRule[] = [
      { trigger: '착공', basis: { kind: '잔액' } },
      { trigger: '준공마감', basis: { kind: '고정', unit: 100 } },
    ];
    expect(checkSettlementSteps(bad, 1_000).join()).toMatch(/마지막 차수/);
  });

  it('기성이 미정(빈 배열)인 것은 오류가 아니다 — 자체투자가 그렇다', () => {
    expect(checkSettlementSteps([], 1_400_000)).toEqual([]);
  });

  it('트리거는 받는 것 셋뿐이다 — 지급 트리거를 넣으면 막는다', () => {
    const bad = [{ trigger: '개통완료', basis: { kind: '잔액' } }] as unknown as SettlementStepRule[];
    expect(checkSettlementSteps(bad, 1_000).join()).toMatch(/트리거/);
  });
});

describe('payInstallments · payoutStepsOf — 협력사 지급 회차 (70/30)', () => {
  it('끝수는 1차가 가져간다', () => {
    expect(payInstallments(1_000_001)).toEqual([700_001, 300_000]);
  });

  /**
   * 원장 요약 만들기 — 회차를 안 정한 조정(adj0)만 주면 옛 호출과 같은 뜻이다.
   * 이 도우미가 곧 「무엇이 안 바뀌었나」의 선이다.
   */
  const side = (
    adjust: number,
    paid: number,
    opts: { by?: [number, number, number]; ledger?: [number | null, number | null] } = {}
  ) => ({
    adjust,
    adjustBy: opts.by ?? ([adjust, 0, 0] as [number, number, number]),
    paid,
    ledger: opts.ledger ?? ([null, null] as [number | null, number | null]),
  });

  it('아무것도 안 준 상태면 1차가 열린다', () => {
    const s = payoutStepsOf(1_000_000, side(0, 0));
    expect(s.due).toBe(1_000_000);
    expect(s.parts).toEqual([700_000, 300_000]);
    expect(s.open).toEqual({ no: 1, amount: 700_000 });
    expect(s.step1Done).toBe(false);
  });

  it('1차를 다 주면 2차가 열린다', () => {
    const s = payoutStepsOf(1_000_000, side(0, 700_000));
    expect(s.step1Done).toBe(true);
    expect(s.open).toEqual({ no: 2, amount: 300_000 });
  });

  it('★원장에 선금·차액으로 나뉘어 있어도 문턱으로 센다★ — 이중 지급이 안 생긴다', () => {
    const s = payoutStepsOf(1_000_000, side(0, 1_000_000));
    expect(s.step2Done).toBe(true);
    expect(s.open).toBeNull();
  });

  it('조정(감액)이 총액을 0 이하로 만들면 열리는 회차가 없다', () => {
    expect(payoutStepsOf(1_000_000, side(-1_000_000, 0)).open).toBeNull();
  });

  /*
   * ★회차별 조정★ (한백 지시 2026-09-04 「영업비 1,2차 시공비 1차,2차 각각 영역에서 차감」).
   * 회차를 안 고르면 옛 식과 한 자리도 다르지 않아야 한다 — 그것이 이관의 안전선이다.
   */
  it('회차를 안 고른 조정은 예전처럼 70/30 으로 갈라진다', () => {
    const s = payoutStepsOf(10_000_000, side(-1_260_000, 0));
    expect(s.due).toBe(8_740_000);
    expect(s.parts).toEqual([6_118_000, 2_622_000]);
    expect(s.open).toEqual({ no: 1, amount: 6_118_000 });
  });

  it('★1차분 차감은 1차에서만 빠진다★ — 2차 기준액이 안 흔들린다', () => {
    const s = payoutStepsOf(10_000_000, side(-1_260_000, 0, { by: [0, -1_260_000, 0] }));
    expect(s.due).toBe(8_740_000);
    expect(s.parts).toEqual([5_740_000, 3_000_000]);
    expect(s.open).toEqual({ no: 1, amount: 5_740_000 });
  });

  it('2차분 차감은 1차를 그대로 두고 2차에서만 빠진다', () => {
    const s = payoutStepsOf(10_000_000, side(-1_260_000, 0, { by: [0, 0, -1_260_000] }));
    expect(s.parts).toEqual([7_000_000, 1_740_000]);
    expect(s.open).toEqual({ no: 1, amount: 7_000_000 });
  });

  it('회차 기준액의 합은 언제나 총액이다 — 1차분 차감이 1차보다 커도', () => {
    const s = payoutStepsOf(10_000_000, side(-8_000_000, 0, { by: [0, -8_000_000, 0] }));
    expect(s.parts).toEqual([0, 2_000_000]);
    expect(s.parts[0] + s.parts[1]).toBe(s.due);
  });

  it('★나간 회차는 원장이 정본이다★ — 증액 조정에 1차가 되열리지 않는다', () => {
    const s = payoutStepsOf(10_000_000, side(2_000_000, 7_000_000, {
      by: [0, 2_000_000, 0], ledger: [7_000_000, null],
    }));
    expect(s.step1Done).toBe(true);
    expect(s.open).toEqual({ no: 2, amount: 5_000_000 });
    // 확정 뒤에 붙은 몫은 2차 잔액에 그대로 들어간다 — 계획 30% 300만이 아니라 500만이다
    expect(s.parts).toEqual([9_000_000, 3_000_000]);
  });

  it('1차가 나간 뒤의 1차분 차감은 2차에서 상계된다 — 금액은 총액이 정한다', () => {
    const s = payoutStepsOf(10_000_000, side(-1_260_000, 7_000_000, {
      by: [0, -1_260_000, 0], ledger: [7_000_000, null],
    }));
    expect(s.open).toEqual({ no: 2, amount: 1_740_000 });
    // 1차 기준액은 574만으로 내려갔지만 원장 700만은 그대로다 — 차액은 2차에서 상계된다
    expect(s.parts).toEqual([5_740_000, 3_000_000]);
  });

  it('★지급 전에 깎으면 그 금액이 그대로 1차로 나간다★ — 화면이 「부족」이라 할 일이 없다', () => {
    const before = payoutStepsOf(7_500_000, side(-600_000, 0, { by: [0, -600_000, 0] }));
    expect(before.open).toEqual({ no: 1, amount: 4_650_000 });
    // 그 금액으로 확정하면 원장 = 기준액이라 어긋남이 없다
    const after = payoutStepsOf(7_500_000, side(-600_000, 4_650_000, {
      by: [0, -600_000, 0], ledger: [4_650_000, null],
    }));
    expect(after.parts[0]).toBe(4_650_000);
    expect(after.open).toEqual({ no: 2, amount: 2_250_000 });
  });

  it('1차분 차감이 1차를 다 먹으면 전액이 2차로 밀린다', () => {
    const s = payoutStepsOf(10_000_000, side(-7_000_000, 0, { by: [0, -7_000_000, 0] }));
    expect(s.parts).toEqual([0, 3_000_000]);
    expect(s.step1Done).toBe(true);
    expect(s.open).toEqual({ no: 2, amount: 3_000_000 });
  });

  it('열린 회차 금액은 언제나 양수다 — 음수 지급이 확정될 길이 없다', () => {
    for (const [adjust, paid] of [[-9_000_000, 0], [-5_000_000, 7_000_000], [0, 999_999]] as const) {
      const s = payoutStepsOf(10_000_000, side(adjust, paid));
      if (s.open) expect(s.open.amount).toBeGreaterThan(0);
    }
  });
});

/*
 * 회차 칸의 「계획 · 초과/부족」 (한백 2026-11-24 「일송아파트만 그렇게」). 금액은 지어낸 것이다 —
 * 실제 현장의 지급액은 저장소(공개)에 적지 않는다.
 */
describe('payoutStepGapsOf — 회차 칸의 초과/부족', () => {
  it('1차가 옛 단가로 나가고 오른 몫을 2차 잔금이 다 받았으면 둘 다 적지 않는다', () => {
    /* 총액 1,000만 → 1,100만(대당 인상) · 1차는 옛 700만 · 2차 = 1,100만 − 700만 */
    expect(payoutStepGapsOf({ paid: [7_000_000, 4_000_000], base: [7_700_000, 3_300_000] })).toEqual([0, 0]);
  });

  it('2차가 아직이면 1차의 부족은 아직 받을 돈이라 그대로 적는다', () => {
    expect(payoutStepGapsOf({ paid: [2_100_000, null], base: [2_520_000, 1_080_000] })).toEqual([-420_000, 0]);
  });

  it('1차 초과는 그대로 적는다 — 2차가 없거나 2차가 계획대로면', () => {
    expect(payoutStepGapsOf({ paid: [1_785_000, null], base: [1_050_000, 450_000] })).toEqual([735_000, 0]);
    expect(payoutStepGapsOf({ paid: [1_785_000, 450_000], base: [1_050_000, 450_000] })).toEqual([735_000, 0]);
  });

  it('2차가 1차의 부족을 다 메우지 못했거나 넘게 메웠으면 둘 다 적는다', () => {
    expect(payoutStepGapsOf({ paid: [7_000_000, 3_700_000], base: [7_700_000, 3_300_000] })).toEqual([-700_000, 400_000]);
    expect(payoutStepGapsOf({ paid: [7_000_000, 4_200_000], base: [7_700_000, 3_300_000] })).toEqual([-700_000, 900_000]);
  });

  it('계획대로 나갔거나 아직 안 나갔으면 0 이다', () => {
    expect(payoutStepGapsOf({ paid: [700_000, 300_000], base: [700_000, 300_000] })).toEqual([0, 0]);
    expect(payoutStepGapsOf({ paid: [null, null], base: [700_000, 300_000] })).toEqual([0, 0]);
  });

  it('1차가 맞고 2차만 어긋나면 2차만 적는다', () => {
    expect(payoutStepGapsOf({ paid: [700_000, 350_000], base: [700_000, 300_000] })).toEqual([0, 50_000]);
  });
});

describe('규칙 이름·키 — 같은 모양이면 같은 규칙이다', () => {
  it('이름은 단계에서 유도한다', () => {
    expect(settlementRuleNameOf(env4060)).toBe('기후부 승인 40% → 준공마감 잔액');
  });

  /*
   * ★저장값은 「환경부 승인」, 화면은 「기후부 승인」★ (한백 2026-11-17 「기후부로 바꿔」). 규칙의 id 가 단계(트리거 글자)의
   * 해시라 저장값을 바꾸면 현장에 걸린 규칙을 못 찾는다 — 그래서 id · 키는 옛 글자로 그대로여야 한다.
   */
  it('트리거는 화면에만 「기후부 승인」이다 — 키와 id 는 저장값 그대로', () => {
    expect(triggerLabel('환경부 승인')).toBe('기후부 승인');
    expect(triggerLabel('착공')).toBe('착공');
    expect(triggerSource('환경부 승인')).toBe('기후부 승인일');
    expect(settlementStepsKeyOf(env4060)).toContain('환경부 승인|비율|0.4');
    expect(settlementRuleIdOf(env4060)).toBe(settlementRuleIdOf([
      { trigger: '환경부 승인', basis: { kind: '비율', ratio: 0.4 } },
      { trigger: '준공마감', basis: { kind: '잔액' } },
    ]));
  });

  it('트리거·방식·금액이 같으면 키가 같다', () => {
    expect(settlementStepsKeyOf(env4060)).toBe(settlementStepsKeyOf([...env4060]));
  });

  it('금액이 다르면 키가 다르다', () => {
    const other: SettlementStepRule[] = [
      { trigger: '착공', basis: { kind: '고정', unit: 900_000 } },
      { trigger: '준공마감', basis: { kind: '잔액' } },
    ];
    expect(settlementStepsKeyOf(sk2step)).not.toBe(settlementStepsKeyOf(other));
  });
});

describe('turnkeyUnit — 받는 단가 = 영업 + 시공 + 마진', () => {
  it('셋을 더한다', () => {
    expect(turnkeyUnit({ salesUnit: 1_000_000, consUnit: 1_000_000, margin: 200_000 })).toBe(2_200_000);
  });
});

describe('adjustEntriesOf — 조정 한 건이 원장에 남기는 줄', () => {
  const base = { amount: 300_000, at: '2026-08-29', note: '전기 인입 추가' } as const;

  it('차감은 한 줄, 음수 — 사람은 양수만 적는다', () => {
    expect(adjustEntriesOf({ ...base, category: '차감', kind: '영업비' })).toEqual([
      { kind: '영업비', category: '차감', amount: -300_000, at: '2026-08-29', note: '전기 인입 추가', step: null },
    ]);
  });

  it('자재비는 나가는 돈이라 양수다', () => {
    const [e] = adjustEntriesOf({ ...base, category: '자재비', kind: '시공비' });
    expect(e.amount).toBe(300_000);
  });

  it('★추가공사비는 영업비에서 빼서 시공비로 넘긴다★ — 한 사실이 두 줄', () => {
    const rows = adjustEntriesOf({ ...base, category: '추가공사비', kind: '영업비' });
    expect(rows).toEqual([
      { kind: '영업비', category: '차감', amount: -300_000, at: '2026-08-29', note: '추가공사비 · 전기 인입 추가', step: null },
      { kind: '시공비', category: '추가공사비', amount: 300_000, at: '2026-08-29', note: '전기 인입 추가', step: null },
    ]);
  });

  it('두 줄의 합은 0 — 한백의 마진은 그대로다', () => {
    const rows = adjustEntriesOf({ ...base, category: '추가공사비', kind: '영업비' });
    expect(rows.reduce((n, e) => n + e.amount, 0)).toBe(0);
  });

  it('사유가 없어도 빼는 줄은 까닭을 적는다 — 명목이 「차감」이라 안 적으면 알 수 없다', () => {
    const [minus] = adjustEntriesOf({ ...base, note: null, category: '추가공사비', kind: '영업비' });
    expect(minus.note).toBe('추가공사비');
  });

  it('한백이 안으면 빼는 줄이 없다 — 시공비 한 줄(마진이 그만큼 줄어든다)', () => {
    expect(adjustEntriesOf({ ...base, category: '추가공사비', kind: '영업비', hanbaekBears: true }))
      .toEqual([
        { kind: '시공비', category: '추가공사비', amount: 300_000, at: '2026-08-29', note: '전기 인입 추가', step: null },
      ]);
  });

  it('★고른 회차는 갈라진 두 줄에 같이 실린다★ — 한 사실이라 서로 다른 회차일 수 없다', () => {
    const rows = adjustEntriesOf({ ...base, category: '추가공사비', kind: '영업비', step: 2 });
    expect(rows.map((e) => e.step)).toEqual([2, 2]);
  });

  it('회차를 안 고르면 null 이다 — 예전처럼 총액에 붙는다', () => {
    const [e] = adjustEntriesOf({ ...base, category: '차감', kind: '영업비' });
    expect(e.step).toBeNull();
  });

  it('시공비에서 빼서 시공비로 줄 수는 없다 — 한백이 안는 것과 같다', () => {
    expect(adjustEntriesOf({ ...base, category: '추가공사비', kind: '시공비' })).toHaveLength(1);
  });

  it('재정산만 방향을 받는다', () => {
    const [down] = adjustEntriesOf({ ...base, category: '재정산', kind: '영업비', minus: true });
    const [up] = adjustEntriesOf({ ...base, category: '재정산', kind: '영업비', minus: false });
    expect(down.amount).toBe(-300_000);
    expect(up.amount).toBe(300_000);
  });

  it('★나온 줄은 서버 검사를 통과한다★ — 부호 규칙이 둘로 갈리면 저장에서 막힌다', () => {
    for (const category of ['차감', '자재비', '추가공사비', '프로모션 비용 차감', '재정산'] as const) {
      for (const rows of [
        adjustEntriesOf({ ...base, category, kind: '영업비' }),
        adjustEntriesOf({ ...base, category, kind: '시공비' }),
      ]) {
        for (const row of rows) {
          expect(checkPayoutEntry(row, { manualOnly: true })).toBeNull();
        }
      }
    }
  });
});

describe('payoutReleaseOf — 영업비 70% 를 여는 사실 (한백 지시 2026-09-17)', () => {
  const ms = (over: Partial<PayoutMilestones> = {}): PayoutMilestones => ({
    contractSubmittedAt: null, installCompletedAt: null, completedAt: null, ...over,
  });

  /*
   * ★확인이 아니라 접수다★ — 확인은 한백의 일이라, 협력사는 낼 것을 다 내고도 우리 손이
   * 갈 때까지 70% 가 안 열렸다.
   */
  it('접수가 찍히면 영업비 1차가 열린다', () => {
    const r = payoutReleaseOf('영업비', 1, ms({ contractSubmittedAt: '2026-09-10' }));
    expect(r.trigger).toBe('계약서류 접수');
    expect(r.metAt).toBe('2026-09-10');
    expect(r.met).toBe(true);
  });

  it('접수 전에는 닫혀 있다 — 막는 말도 그 이름이다', () => {
    const r = payoutReleaseOf('영업비', 1, ms());
    expect(r.met).toBe(false);
    expect(`${r.trigger} 대기`).toBe('계약서류 접수 대기');
  });

  it('시공비 1차는 그대로 설치완료다 — 이 지시가 건드리지 않은 쪽이다', () => {
    expect(payoutReleaseOf('시공비', 1, ms({ contractSubmittedAt: '2026-09-10' })).met).toBe(false);
    expect(payoutReleaseOf('시공비', 1, ms({ installCompletedAt: '2026-09-11' })).met).toBe(true);
  });

  it('2차는 둘 다 준공완료다', () => {
    for (const kind of ['영업비', '시공비'] as const) {
      expect(payoutReleaseOf(kind, 2, ms({ completedAt: '2026-09-12' })).trigger).toBe('준공완료');
    }
  });
  /*
   * ★2차 조기 지급★ (한백 지시 2026-12-22 — HB-2026-183 영업비 2차만 준공 전에). 준공완료일을 찍지 않고 지급만 연다.
   */
  it('조기 지급 날이 적힌 구분만 준공완료 없이 2차가 열린다', () => {
    const m = ms({ step2EarlyAt: { 영업비: '2026-12-22', 시공비: null } });
    expect(payoutReleaseOf('영업비', 2, m)).toEqual({ trigger: '조기 지급', metAt: '2026-12-22', met: true });
    const cons = payoutReleaseOf('시공비', 2, m);
    expect(cons.met).toBe(false);
    expect(`${cons.trigger} 대기`).toBe('준공완료 대기');
  });

  it('1차는 조기 지급 칸을 보지 않는다', () => {
    const m = ms({ step2EarlyAt: { 영업비: '2026-12-22', 시공비: '2026-12-22' } });
    expect(payoutReleaseOf('영업비', 1, m).met).toBe(false);
    expect(payoutReleaseOf('시공비', 1, m).met).toBe(false);
  });

  it('준공완료가 찍히면 원래 트리거로 말한다', () => {
    const m = ms({ completedAt: '2027-01-05', step2EarlyAt: { 영업비: '2026-12-22', 시공비: null } });
    expect(payoutReleaseOf('영업비', 2, m)).toEqual({ trigger: '준공완료', metAt: '2027-01-05', met: true });
  });
});

describe('payoutMilestonesOf — 회차를 여는 세 사실은 한 자리에서 모은다', () => {
  const proc = { installConfirmedAt: null, completeDoneAt: null };

  it('2차 조기 지급 날을 구분마다 싣는다 — 안 적힌 현장은 둘 다 비었다', () => {
    expect(payoutMilestonesOf(
      { contractSubmittedAt: null, contractConfirmedAt: null, salesStep2EarlyAt: '2026-12-22', consStep2EarlyAt: null }, proc
    ).step2EarlyAt).toEqual({ 영업비: '2026-12-22', 시공비: null });
    expect(payoutMilestonesOf({ contractSubmittedAt: null, contractConfirmedAt: null }, proc).step2EarlyAt)
      .toEqual({ 영업비: null, 시공비: null });
  });

  it('접수일이 있으면 그것이다', () => {
    expect(payoutMilestonesOf(
      { contractSubmittedAt: '2026-09-10', contractConfirmedAt: '2026-09-12' }, proc
    ).contractSubmittedAt).toBe('2026-09-10');
  });

  /*
   * ★확인일로 받친다★ — 접수 없이 확인만 찍힌 현장이 있다(노션 이관분·한백이 직접 채운 현장).
   * 안 받치면 배포되는 순간 그 현장들의 70% 가 「접수 대기」로 닫힌다 — 이미 지급 가능하던
   * 돈이 화면에서 사라지는 것이다.
   */
  it('접수가 없고 확인만 있으면 확인일로 받친다', () => {
    expect(payoutMilestonesOf(
      { contractSubmittedAt: null, contractConfirmedAt: '2026-09-12' }, proc
    ).contractSubmittedAt).toBe('2026-09-12');
  });

  it('둘 다 없으면 null 이다 — 없는 날짜를 지어내지 않는다', () => {
    expect(payoutMilestonesOf(
      { contractSubmittedAt: null, contractConfirmedAt: null }, proc
    ).contractSubmittedAt).toBeNull();
  });
});

describe('payoutPrerequisiteBlockersOf — 지급조건은 「모든 필수 서류」다 (2026-08-31)', () => {
  const base = {
    kind: '영업비' as const, org: '엘앤에스', unpriced: 0,
    payoutDocsMissing: [] as string[], docsRejected: 0,
  };

  /*
   * ★반려가 살아 있는 계약에는 영업비가 안 나간다★ (2026-09-17 설계검증). 미제출 서류로는
   * 못 잡는 자리다 — 이관 현장은 그 셈이 면제고, 필수가 아닌 칸의 반려는 거기 안 든다.
   */
  it('반려된 계약 서류가 있으면 영업비를 막는다', () => {
    expect(payoutPrerequisiteBlockersOf({ ...base, docsRejected: 3 }))
      .toEqual(['계약 서류 반려 3건 — 보완 후 지급']);
  });

  it('미제출 서류가 0건이어도 막는다 — 이관 현장이 새던 자리다', () => {
    const b = payoutPrerequisiteBlockersOf({ ...base, payoutDocsMissing: [], docsRejected: 1 });
    expect(b).toHaveLength(1);
  });

  it('시공비는 이 사유를 받지 않는다 — 그쪽은 설치완료가 여는 돈이다', () => {
    expect(payoutPrerequisiteBlockersOf({ ...base, kind: '시공비', docsRejected: 3 })).toEqual([]);
  });


  it('★건수를 앞에 적고 이름은 세 개까지★ — 표의 한 칸에 들어가야 한다', () => {
    const b = payoutPrerequisiteBlockersOf({
      ...base,
      payoutDocsMissing: ['계약서', '회의록', '실사보고서 (사진대지)', '건축물대장', '사업자등록증'],
    });
    expect(b).toEqual(['지급조건 서류 5건 미제출: 계약서 · 회의록 · 실사보고서 (사진대지) 외 2건']);
  });

  it('세 개 이하면 「외 N건」을 붙이지 않는다', () => {
    expect(payoutPrerequisiteBlockersOf({ ...base, payoutDocsMissing: ['계약서'] }))
      .toEqual(['지급조건 서류 1건 미제출: 계약서']);
  });

  it('이관 현장은 빈 배열로 와서 안 막는다 — 계약 확인이 이미 면제한다', () => {
    expect(payoutPrerequisiteBlockersOf(base)).toEqual([]);
  });

  it('시공비에는 아직 묻지 않는다', () => {
    expect(payoutPrerequisiteBlockersOf({ ...base, kind: '시공비', payoutDocsMissing: ['계약서'] }))
      .toEqual([]);
  });

  it('단가·송금 대상은 그대로 본다', () => {
    expect(payoutPrerequisiteBlockersOf({ ...base, org: null, unpriced: 2 })).toEqual([
      '단가 미지정 2건 — 지급 금액 확정 불가',
      '송금 대상 미지정',
    ]);
  });
});

/*
 * ★받은 것을 그대로 내려준다★ (한백 지시 2026-09-22 「화두에너지솔루션은 우리 하도급사라기
 * 보다는 협업사라서 우리가 받은 금액을 그대로 내려줘. 화두에너지솔루션만 그렇게 결정」).
 *
 * 한백이 손으로 하던 일이다 — 의정부 호원동롯데 원장에 「시공비 재정산 +600,000 — 턴키비용
 * 1기당 240만원 정산 > 1기당 20만원 추가」가 적혀 있다. 그 손일을 계산이 대신한다.
 */
describe('패스스루 협업사 — 받은 것을 그대로 내려준다', () => {
  const rule = { salesUnit: 1_200_000, consUnit: 1_000_000, margin: 200_000 };

  it('그 회사가 영업·시공을 다 맡은 현장만 패스스루다', () => {
    expect(isPassThroughSite({ salesOrg: '화두에너지솔루션', gcOrg: '화두에너지솔루션' })).toBe(true);
    /* 한쪽만 맡으면 우리가 중개만 한 것이 아니다 — 마진을 딴 회사에게 주는 꼴이 된다 */
    expect(isPassThroughSite({ salesOrg: '화두에너지솔루션', gcOrg: '대상전력' })).toBe(false);
    expect(isPassThroughSite({ salesOrg: '대상전력', gcOrg: '화두에너지솔루션' })).toBe(false);
    expect(isPassThroughSite({ salesOrg: '대상전력', gcOrg: '대상전력' })).toBe(false);
    /* 둘 다 비어 있는 현장을 패스스루로 보면 안 된다 */
    expect(isPassThroughSite({ salesOrg: null, gcOrg: null })).toBe(false);
  });

  it('마진은 시공비 줄에 얹힌다 — 합이 턴키가 된다', () => {
    expect(payoutUnitOf(rule, '영업비', true)).toBe(1_200_000);
    expect(payoutUnitOf(rule, '시공비', true)).toBe(1_200_000); // 100만 + 마진 20만
    const turnkey = turnkeyUnit(rule);
    expect(payoutUnitOf(rule, '영업비', true)! + payoutUnitOf(rule, '시공비', true)!).toBe(turnkey);
  });

  it('패스스루가 아니면 예전 그대로다 — 다른 협력사는 하나도 안 바뀐다', () => {
    expect(payoutUnitOf(rule, '영업비', false)).toBe(1_200_000);
    expect(payoutUnitOf(rule, '시공비', false)).toBe(1_000_000);
  });

  /* 단가가 안 붙은 라인은 계획을 셀 수 없다 — 0 으로 지어내지 않는다 */
  it('단가가 없으면 null 이다', () => {
    expect(payoutUnitOf(null, '시공비', true)).toBeNull();
    expect(payoutUnitOf({ salesUnit: 1, consUnit: null, margin: 2 }, '시공비', true)).toBeNull();
  });

  /* 실제 두 현장으로 검산한다 (2026-09-23 프로덕션 실측) */
  it('의정부 호원동롯데 — 3대, 기성 720만과 지급 계획이 같아진다', () => {
    const qty = 3;
    const 기성 = 2_400_000 * qty;
    const 지급 = (payoutUnitOf(rule, '영업비', true)! + payoutUnitOf(rule, '시공비', true)!) * qty;
    expect(지급).toBe(기성);
  });

  it('대구 진천역현대2차 — 4대, 기성 920만과 같아진다', () => {
    const hec = { salesUnit: 1_000_000, consUnit: 1_100_000, margin: 200_000 };
    const qty = 4;
    expect((payoutUnitOf(hec, '영업비', true)! + payoutUnitOf(hec, '시공비', true)!) * qty)
      .toBe(2_300_000 * qty);
  });

  /*
   * ★협력사 화면도 같은 금액이다★ (2026-12-10 한백 「문래역대우미래사랑3차 — 패스스루인데 20만원이 차감되어서 정산되려고
   * 하네」). 저장소가 협력사에게 보낼 때 마진을 지우는데, 그 뒤에 payoutUnitOf 가 마진을 0 으로 세어 화두 계정의 시공비가
   * 100만/기(5대 500만)로 보였다 — 한백 화면은 120만/기(600만). 그래서 지우기 전에 시공비에 얹는다(viewerUnitsOf).
   */
  describe('협력사에게 보내는 금액(viewerUnitsOf)', () => {
    const 한백 = { sales: true, cons: true, cost: true };
    const 턴키업체 = { sales: true, cons: true, cost: false };
    const 시공사 = { sales: false, cons: true, cost: false };

    it('화두(턴키업체)는 마진 없이 마진이 얹힌 시공비를 받는다 — 한백 화면과 같은 금액', () => {
      const sent = viewerUnitsOf(rule, 턴키업체, true);
      expect(sent).toEqual({ salesUnit: 1_200_000, consUnit: 1_200_000, margin: null });
      for (const kind of ['영업비', '시공비'] as const) {
        expect(payoutUnitOf(sent, kind, true)).toBe(payoutUnitOf(rule, kind, true));
      }
      /* 문래역대우미래사랑3차 5대 — 시공비 600만 · 합 1,200만 = 기성(턴키 240만 × 5) */
      expect(payoutUnitOf(sent, '시공비', true)! * 5).toBe(6_000_000);
      expect((payoutUnitOf(sent, '영업비', true)! + payoutUnitOf(sent, '시공비', true)!) * 5).toBe(turnkeyUnit(rule)! * 5);
    });

    it('두 번 지나도 같다 — 마진이 이미 지워졌으면 더할 것이 없다', () => {
      const once = viewerUnitsOf(rule, 턴키업체, true);
      expect(viewerUnitsOf(once, 턴키업체, true)).toEqual(once);
    });

    it('시공비만 보는 계정도 마진이 얹힌 시공비 · 영업비는 안 간다', () => {
      expect(viewerUnitsOf(rule, 시공사, true)).toEqual({ salesUnit: null, consUnit: 1_200_000, margin: null });
    });

    it('한백은 케이스 그대로 — 화면이 payoutUnitOf 로 마진을 얹는다', () => {
      expect(viewerUnitsOf(rule, 한백, true)).toEqual(rule);
    });

    it('패스스루가 아닌 현장의 협력사는 예전 그대로 — 케이스의 시공비', () => {
      expect(viewerUnitsOf(rule, 턴키업체, false)).toEqual({ salesUnit: 1_200_000, consUnit: 1_000_000, margin: null });
    });
  });
});

describe('현장 대당 금액 — 케이스는 그대로, 이 현장만 값으로 (한백 지시 2026-10-20)', () => {
  const rule = { id: 'r', salesUnit: 1_200_000, consUnit: 1_100_000, margin: 200_000 };
  it('적힌 것이 없거나 케이스와 같으면 케이스 그대로 — 같은 물건을 돌려준다', () => {
    expect(siteRuleOf(rule, { salesUnitOverride: null, consUnitOverride: null })).toBe(rule);
    expect(siteRuleOf(rule, { salesUnitOverride: 1_200_000, consUnitOverride: null })).toBe(rule);
    expect(siteRuleOf(null, { salesUnitOverride: 1_300_000, consUnitOverride: null })).toBeNull();
  });
  it('군산 디오션시티 — 영업비 130만: 마진 10만, 운영사에게 받는 턴키는 그대로', () => {
    const r = siteRuleOf(rule, { salesUnitOverride: 1_300_000, consUnitOverride: null })!;
    expect(r).toEqual({ id: 'r', salesUnit: 1_300_000, consUnit: 1_100_000, margin: 100_000 });
    expect(turnkeyUnit(r)).toBe(turnkeyUnit(rule));
    expect(payoutUnitOf(r, '영업비', false)).toBe(1_300_000);
  });
  it('시공비도, 낮추는 것도 같다', () => {
    const r = siteRuleOf(rule, { salesUnitOverride: 1_150_000, consUnitOverride: 1_130_000 })!;
    expect(r).toMatchObject({ salesUnit: 1_150_000, consUnit: 1_130_000, margin: 220_000 });
    expect(turnkeyUnit(r)).toBe(2_500_000);
  });
});

/*
 * 케이스를 바꾸면 현장의 정산 규칙이 따라간다 (한백 2026-12-23 「응 배포해」) — HB-2026-345 가 SK 자체투자 케이스(준공마감 100%)로
 * 옮겼는데 기성이 기후부 것(착공 고정액 → 준공마감 잔액)으로 남았다. 규칙 이름은 지어낸 것이다.
 */
describe('followedSettlementRule — 케이스를 바꾸면 기성 규칙이 따라간다', () => {
  const OLD = 'st-old';
  const NEW = 'st-new';

  it('지금 규칙이 옛 케이스의 기성 그대로면 새 케이스의 기성으로', () => {
    expect(followedSettlementRule({ current: OLD, oldDefault: OLD, newDefault: NEW, lineDefaults: [NEW] })).toBe(NEW);
  });

  it('★손으로 고른 규칙은 덮지 않는다★ — 옛 케이스의 기성이 아니면 그대로', () => {
    expect(followedSettlementRule({ current: 'st-picked', oldDefault: OLD, newDefault: NEW, lineDefaults: [NEW] })).toBeNull();
  });

  it('규칙이 비었으면 채운다 — 처음 붙일 때(예전 그대로)', () => {
    expect(followedSettlementRule({ current: null, oldDefault: null, newDefault: NEW, lineDefaults: [NEW] })).toBe(NEW);
    expect(followedSettlementRule({ current: null, oldDefault: OLD, newDefault: NEW, lineDefaults: [NEW, OLD] })).toBe(NEW);
  });

  it('옛 케이스를 모르면(붙인 적 없는 라인) 있는 규칙은 그대로', () => {
    expect(followedSettlementRule({ current: OLD, oldDefault: null, newDefault: NEW, lineDefaults: [NEW] })).toBeNull();
  });

  it('★라인들의 기성이 갈리면 고르지 않는다★ — 묶음을 하나씩 옮기면 마지막 묶음에서 따라간다', () => {
    expect(followedSettlementRule({ current: OLD, oldDefault: OLD, newDefault: NEW, lineDefaults: [NEW, OLD] })).toBeNull();
    expect(followedSettlementRule({ current: OLD, oldDefault: OLD, newDefault: NEW, lineDefaults: [NEW, NEW] })).toBe(NEW);
    // 단가가 풀린 라인(축 변경)은 세지 않는다 — 저장소가 빼고 넘긴다
    expect(followedSettlementRule({ current: OLD, oldDefault: OLD, newDefault: NEW, lineDefaults: [NEW] })).toBe(NEW);
  });

  it('새 케이스에 기성이 없거나 이미 같은 규칙이면 그대로', () => {
    expect(followedSettlementRule({ current: OLD, oldDefault: OLD, newDefault: null, lineDefaults: [null] })).toBeNull();
    expect(followedSettlementRule({ current: NEW, oldDefault: OLD, newDefault: NEW, lineDefaults: [NEW] })).toBeNull();
  });
});
