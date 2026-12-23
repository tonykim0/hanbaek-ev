/**
 * 공정 → 정산 트리거.
 *
 * 정산 규칙은 현장 단위로 적용되고, 단가는 계약 라인 단위다.
 * 그래서 금액은 라인별로 계산해 차수끼리 합친다 — 라인마다 턴키와 대수가 다르기 때문이다.
 *
 * ★트리거 3종의 성격이 다르다★
 *   착공        — 우리 공정(실착공일). 시공사가 입력하면 자동으로 열린다.
 *   환경부 승인  — 외부 통보를 날짜 필드에 입력하면 열린다.
 *   준공마감     — 한백이 판단해 지정한다. 공정 일정에서 유도하지 않는다.
 */
import type {
  ContractLineView, CpoName, DocStatus, NewPayoutEntry, PayoutCategory, PayoutEntry, PayoutKind, PayoutMilestones,
  PricingRule, ProcessInfo, ProcessStatus,
  SettlementRule, SettlementStep, SettlementStepRule, StepBasis, StepState, SurveyCharge, Trigger,
} from '@/types/project';
import { PAYOUT_CATEGORIES, PAYOUT_KINDS } from '@/types/project';
import { normalizeOrg, payeeOf } from '@/lib/roles';
import { monthShift, today as todayOf } from '@/lib/date';

/** 턴키 = 영업비 + 시공비 + 한백마진. 매트릭스 28행 전부 검산됨. */
/**
 * 턴키 = 영업비 + 시공비 + 마진.
 *
 * 셋 중 하나라도 가려져 있으면(null) 계산하지 않고 null 을 돌려준다.
 * 없는 값을 0 으로 두면 「턴키 0원」이 화면에 찍혀서, 가려진 것인지 정말 0 인지 구분되지 않는다.
 */
export function turnkeyUnit(rule: MoneyParts): number | null {
  if (rule.salesUnit === null || rule.consUnit === null || rule.margin === null) return null;
  return rule.salesUnit + rule.consUnit + rule.margin;
}

/** 협력사 배포단가 = 영업비 + 시공비 */
export function distributionUnit(rule: MoneyParts): number | null {
  if (rule.salesUnit === null || rule.consUnit === null) return null;
  return rule.salesUnit + rule.consUnit;
}

/** 가려질 수 있는 금액 셋. PricingRule 과 PricingRuleView 둘 다 받는다. */
interface MoneyParts {
  salesUnit: number | null;
  consUnit: number | null;
  margin: number | null;
}

/**
 * 조건이 찬 날 — 안 찼으면 null.
 *
 * ★날짜가 정본이고 「찼나」는 그 유무다.★ 예전에는 triggerMet 이 참·거짓만 답했다.
 * 언제 찼는지가 필요해졌다(할 일의 급함 — 받을 수 있게 된 지 며칠인가). 판정을 둘로
 * 갈라 두면 「열렸다는데 날짜가 없다」가 생기므로 한 함수에서 낸다.
 */
export function triggerDate(
  trigger: Trigger,
  process: ProcessInfo,
  closeDate: string | null
): string | null {
  switch (trigger) {
    /*
     * 화면에서는 「기후부 승인일」 한 칸이다 (한백 2026-08-27 · 이름은 2026-11-17 까지 「환경부 승인일」) — 운영사
     * 시공승인도 같은 날로 본다. 트리거의 저장값은 그대로 둔다: 정산 규칙에 글자로 저장돼 있어서 이름을
     * 바꾸면 이미 걸린 규칙이 어느 트리거인지 못 찾는다. 화면에는 triggerLabel 로 적는다.
     */
    case '환경부 승인':
      return process.envApprovalDate || null;
    case '착공':
      return process.startActualDate || null;
    case '준공마감':
      return closeDate || null;
    case '해당없음':
      return null;
  }
}

/** 조건이 찼나 — 날짜가 있으면 찬 것이다 */
export function triggerMet(
  trigger: Trigger,
  process: ProcessInfo,
  closeDate: string | null
): boolean {
  return triggerDate(trigger, process, closeDate) !== null;
}

/**
 * 트리거를 화면에 적는 이름 — ★저장값은 「환경부 승인」 그대로고 화면만 「기후부 승인」이다★ (한백 2026-11-17 「기후부로 바꿔」).
 * 저장값을 못 바꾸는 까닭: 정산 규칙의 id 가 단계(트리거 글자 포함)의 해시다(settlementRuleIdOf) — 글자를 바꾸면 같은 규칙이
 * 다른 id 가 되어 현장에 걸린 규칙을 못 찾는다. 그래서 화면 · 문구 · 규칙 이름은 전부 이 함수를 거친다.
 */
export function triggerLabel(trigger: Trigger): string {
  return trigger === '환경부 승인' ? '기후부 승인' : trigger;
}

/** 트리거의 근거가 어디서 오는지 — 화면 설명용 */
export function triggerSource(trigger: Trigger): string {
  switch (trigger) {
    case '환경부 승인': return '기후부 승인일';
    case '착공': return '실착공일';
    case '준공마감': return '준공마감일 (한백 지정)';
    case '해당없음': return '—';
  }
}

export function basisLabel(basis: StepBasis): string {
  if (basis.kind === '고정') return '고정';
  if (basis.kind === '비율') return `턴키 ${Math.round(basis.ratio * 1000) / 10}%`;
  return '잔액';
}

/** 기성 단계에 쓸 수 있는 트리거 — '해당없음' 은 빈 차수 표시용이라 정의에는 못 쓴다 */
export const RECEIVE_TRIGGERS: readonly Trigger[] = ['환경부 승인', '착공', '준공마감'];

/**
 * ── 전기안전점검수수료 — 운영사에게서 ★따로 받는★ 돈 (한백 지시 2026-09-06) ──────
 *
 * 기성 차수와 별개다. 차수에 얹을 수 없다: 차수 합은 받는 단가와 정확히 같아야 하고
 * (checkSettlementSteps) 그 항등이 「한백 마진 = 받을 기성 − 내려줄 지급」을 지탱한다.
 * 그래서 현장 단위 별 칸으로 받고, 받을 돈 합계와 마진에 같이 든다.
 *
 * ★수전방식과 무관하다★ — 처음 지시가 「모자분리 현장에 한함」이었는데 곧 정정됐다
 * (「한전불입 현장들도 다 받아야 해」). 남은 축은 운영사 하나다.
 *
 * 플러그링크·에버온은 해당없음 — 「따로 우리가 운영사로부터 안 받아서」(한백 2026-09-06).
 * 플러그링크 케이스가 safetyFeeBearer 를 「한백 부담」으로 적어 둔 것과 같은 사실이다.
 * ★에버온은 그 칸이 아예 비어 있다(미지정)★ — 근거는 한백의 그 한 줄뿐이다.
 * 현대엔지니어링의 「안전공사 검사·점검비(준공 시 정산)」가 이 돈이다(한백 확인) —
 * migrations/0039 가 정책표에서 걷어낸 그 항목이고, 이제 현장마다 이 칸이 받는다.
 */
export const SAFETY_FEE_CPOS: ReadonlySet<CpoName> = new Set([
  'SK일렉링크', '나이스인프라', '현대엔지니어링',
]);

/** 이 운영사 현장에서 전기안전점검수수료를 따로 받는가 — 판정은 이 함수 하나다 */
export function safetyFeeApplies(cpo: CpoName): boolean {
  return SAFETY_FEE_CPOS.has(cpo);
}

/** 수수료 셋 — 금액·청구일·수금일. 금액이 없으면 이 현장은 아직 청구액을 안 적은 것이다 */
export interface SafetyFeePair {
  safetyFee: number | null;
  safetyFeeClaimedAt: string | null;
  safetyFeeCollectedAt: string | null;
}

/**
 * 수수료의 자리 — 차수(StepState)와 같은 말을 쓴다. 금액이 없으면 'none'.
 *
 * 기성 차수와 달리 트리거가 없다: ★금액을 적은 순간부터 청구할 수 있다★(익월 규칙도 없다 —
 * 한백 2026-11-02, 조건이 차는 사건이 없는 돈이다). 그 뒤는 차수와 같다 — 청구일을 적으면
 * 미수, 수금일을 적으면 수금 완료. 옛 기록은 청구일 없이 수금일만 있을 수 있다(그때는 청구를
 * 기록하지 않았다) — 수금일이 먼저 이긴다.
 */
export type SafetyFeeState = 'none' | 'open' | 'claimed' | 'collected';
export function safetyFeeStateOf(s: SafetyFeePair): SafetyFeeState {
  if (s.safetyFee === null) return 'none';
  if (s.safetyFeeCollectedAt !== null) return 'collected';
  if (s.safetyFeeClaimedAt !== null) return 'claimed';
  return 'open';
}

/** 청구할 수 있는데 아직 청구하지 않은 수수료 — 「청구 가능」·수주잔고에 드는 몫 */
export function safetyFeeOpen(s: SafetyFeePair): number {
  return safetyFeeStateOf(s) === 'open' ? s.safetyFee ?? 0 : 0;
}

/** 청구했는데 아직 안 들어온 수수료 — 미수금에 드는 몫 */
export function safetyFeeClaimed(s: SafetyFeePair): number {
  return safetyFeeStateOf(s) === 'claimed' ? s.safetyFee ?? 0 : 0;
}

/** 이미 받은 수수료 — 수금 완료에 드는 몫 */
export function safetyFeeCollected(s: SafetyFeePair): number {
  return safetyFeeStateOf(s) === 'collected' ? s.safetyFee ?? 0 : 0;
}

/**
 * 청구액을 적을 때가 됐나 — ★준공 정산이라 준공완료 전에는 금액을 모른다★.
 *
 * 현대엔지니어링의 이 돈은 정책표에 「안전공사 검사·점검비(준공 시 정산)」로 적혀 있었다
 * (한백 확인 2026-09-06: 그것과 같은 돈이다). 그래서 준공 전 빈 값은 「아직 올 때가 아님」
 * (「—」)이고 준공완료 뒤 빈 값은 「미지정」(노랑)이다 — 화면 규칙 10 의 두 빈 값이 갈리는
 * 자리다. 안 가르면 대상 현장 116곳이 접수 직후부터 내내 노랑으로 서서, 「청구액을 빠뜨린
 * 현장」과 「아직 청구할 때가 아닌 현장」이 같아 보인다.
 */
export function safetyFeeDue(status: ProcessStatus): boolean {
  return status === '준공완료';
}

/**
 * 준공마감일을 기다리는 차수 — ★그 날짜 하나가 막고 있는 돈★.
 *
 * 준공마감은 운영사가 통보해야 서는 날이다(한백 2026-09-15 「운영사가 통보해줘야
 * 준공마감인거야」). 날짜가 들어오면 그 차수는 곧바로 열리므로, 아직 waiting 인 것은
 * 통보가 안 왔거나 받아 놓고 안 적은 것이다.
 */
export function closingSteps(steps: SettlementStep[]): SettlementStep[] {
  return steps.filter((s) => s.trigger === '준공마감' && s.state === 'waiting');
}

/**
 * 지금 준공마감일을 넣어야 하는 현장인가 — ★판정은 이 함수 하나다.★
 *
 * 할 일 카드와 기성관리 표의 꼬리표·거르는 축이 같은 답을 봐야 한다(2026-09-15):
 * 할 일에는 서는데 표에서는 그 줄을 못 찾는 것이 이 자리의 지적이었다.
 *
 * 준공 전에는 세우지 않는다 — 아직 통보가 올 때가 아니라, 그때 띄우면 준공까지 내내
 * 걸려 있다. 날짜를 조건에 넣지 않는 이유는 그것이 들어오는 순간 차수가 열려서
 * (waiting → open) closingSteps 가 비기 때문이다.
 */
export function closeDateNeeded(status: ProcessStatus, steps: SettlementStep[]): boolean {
  return status === '준공완료' && closingSteps(steps).length > 0;
}

/**
 * 저장 전 검사 — 라우트와 저장소가 같은 규칙을 봐야 한다.
 *
 * ★「수금은 청구 뒤에」는 여기서 보지 않는다★ — 옛 기록은 청구일 없이 수금일만 있어서, 금액만
 * 고치는 요청까지 거절하게 된다. 그 순서는 저장소가 「수금일을 새로 적을 때」만 본다(setSafetyFee).
 */
export function checkSafetyFee(
  amount: number | null, claimedAt: string | null, collectedAt: string | null
): string[] {
  const bad: string[] = [];
  if (amount !== null && (!Number.isInteger(amount) || amount <= 0)) {
    bad.push('전기안전점검수수료는 0 보다 큰 원 단위 정수여야 합니다.');
  }
  if (claimedAt !== null && !/^\d{4}-\d{2}-\d{2}$/.test(claimedAt)) {
    bad.push('청구일은 YYYY-MM-DD 형식이어야 합니다.');
  }
  if (collectedAt !== null && !/^\d{4}-\d{2}-\d{2}$/.test(collectedAt)) {
    bad.push('수금일은 YYYY-MM-DD 형식이어야 합니다.');
  }
  /* 금액 없이 청구·수금만 있으면 「얼마를 청구했는지 모르는 청구」가 남는다 */
  if (amount === null && claimedAt !== null) {
    bad.push('금액을 먼저 적어야 청구일을 기록할 수 있습니다.');
  }
  if (amount === null && collectedAt !== null) {
    bad.push('금액을 먼저 적어야 수금일을 기록할 수 있습니다.');
  }
  if (claimedAt !== null && collectedAt !== null && collectedAt < claimedAt) {
    bad.push(`수금일(${collectedAt})이 청구일(${claimedAt})보다 앞설 수 없습니다.`);
  }
  return bad;
}

/**
 * 그 수수료 영수증이 ★청구 근거로 서 있는가★ — 판정은 이 함수 하나다.
 *
 * 세 값이다: 안 왔다(none) · 돌려보냈다(rejected) · 와 있다(arrived).
 *
 * ★반려된 한 장은 안 온 것과 같다★ (2026-09-08 설계검증) — 표와 기성 탭이 장수만 세어서
 * 반려한 영수증이 「영수증 1장」, 곧 근거가 도착한 것으로 읽혔다. 그 파일로는 운영사에
 * 청구할 수 없다. 반려는 파일을 지우지 않으므로(store/docs: 파일을 다 빼도 반려로 남긴다)
 * ★장수로는 못 가른다★ — 상태를 같이 봐야 한다.
 *
 * 반려를 「미제출」로 뭉개지도 않는다: 협력사가 할 일이 다르다(내라 / 고쳐서 다시 내라).
 * 안 낸 것과 퇴짜 맞은 것을 가르는 것은 서류 쪽에서 이미 쓰는 셈이다(rejectedEmpty).
 *
 * 검수 전(uploaded)은 와 있는 것으로 본다 — 계약·공정 서류가 「제출됐으면 통과로 본다」와
 * 같은 자리다(components/project/parts docState). 한백이 반려하지 않는 한 청구를 막지 않는다.
 */
export type ReceiptState = 'none' | 'rejected' | 'arrived';
export function safetyFeeReceiptState(status: DocStatus, count: number): ReceiptState {
  if (status === 'rejected') return 'rejected';
  return count > 0 ? 'arrived' : 'none';
}

/**
 * 단계 정의를 턴키(받는 단가)에 적용한 대당 금액.
 *   고정 = 대당금액 그대로 · 비율 = 턴키 × 비율 · 잔액 = 턴키 − 앞단계 합
 */
export function stepUnits(steps: SettlementStepRule[], turnkey: number): number[] {
  let used = 0;
  return steps.map((step) => {
    let unit: number;
    if (step.basis.kind === '고정') unit = step.basis.unit;
    else if (step.basis.kind === '비율') unit = Math.round(turnkey * step.basis.ratio);
    else unit = Math.max(0, turnkey - used);
    used += unit;
    return unit;
  });
}

/**
 * 규칙을 턴키에 적용해 단계별 총액을 낸다 — 대당 금액(stepUnits) × 대수.
 */
export function stepAmounts(rule: SettlementRule, turnkey: number, qty: number): number[] {
  return stepUnits(rule.steps, turnkey).map((unit) => unit * qty);
}

/**
 * 규칙 이름은 단계에서 만든다 — 「환경부 승인 40% → 준공마감 잔액」.
 *
 * 손으로 적게 두면 운영사 이름·줄임말이 박혀서 같은 모양의 규칙이 이름만 다르게 쌓인다.
 * 이름은 표시용이고, 같은 규칙인지는 settlementStepsKeyOf 로 본다.
 */
export function settlementRuleNameOf(steps: SettlementStepRule[]): string {
  return steps
    .map((s) => {
      const b = s.basis;
      const amount =
        b.kind === '고정' ? `${b.unit.toLocaleString('ko-KR')}원`
          : b.kind === '비율' ? `${Math.round(b.ratio * 1000) / 10}%`
            : '잔액';
      return `${triggerLabel(s.trigger)} ${amount}`;
    })
    .join(' → ');
}

/** 단계가 같은 규칙인가를 견주는 값 — 트리거·방식·금액이 전부 같아야 같은 규칙이다 */
export function settlementStepsKeyOf(steps: SettlementStepRule[]): string {
  return steps
    .map((s) =>
      s.basis.kind === '고정' ? `${s.trigger}|고정|${s.basis.unit}`
        : s.basis.kind === '비율' ? `${s.trigger}|비율|${s.basis.ratio}`
          : `${s.trigger}|잔액`
    )
    .join('→');
}

/** 단계에서 규칙 id 를 만든다 — 같은 단계면 같은 id 라 동시 생성도 한 행으로 모인다 */
export function settlementRuleIdOf(steps: SettlementStepRule[]): string {
  const key = settlementStepsKeyOf(steps);
  let h = 0x811c9dc5; // FNV-1a
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `st-${h.toString(36)}`;
}

/**
 * 라인의 단가 케이스를 바꿀 때 현장의 정산 규칙(기성 단계)이 갈 곳 — 그대로 두면 null.
 *
 * ★케이스를 바꾸면 기성 규칙도 따라간다★ (한백 2026-12-23 「응 배포해」). 그전에는 케이스의 기성이 현장에 규칙이
 * 없을 때(처음 붙일 때)만 들어가서, 케이스를 갈아 끼운 현장은 옛 케이스의 기성으로 남았다 — HB-2026-345 가 SK 자체투자
 * 케이스(준공마감 100%)로 옮겼는데 기후부 기성(착공 고정액 → 준공마감 잔액)이 그대로라 기성 탭에 받지 않을 착공 차수가 섰다.
 *
 * 따라가는 것은 지금 규칙이 ★옛 케이스의 기성 그대로일 때★뿐이다 — 손으로 고른 규칙은 사람이 정한 값이라 덮지 않는다.
 * 현장의 규칙은 하나라, 바꾼 뒤 단가가 붙은 라인들의 기성이 갈리면 고르지 않는다(묶음을 하나씩 옮기는 중이면 마지막
 * 묶음을 옮길 때 따라간다). 단가가 풀렸던 라인(축 · 연수 변경 · 해제)은 마지막으로 붙였던 케이스가 옛 케이스다(저장소가
 * 감사기록에서 읽는다). 처음 붙이는 라인은 규칙이 비었을 때만 채운다 — 예전 그대로.
 */
export function followedSettlementRule(input: {
  /** 현장의 지금 정산 규칙 */
  current: string | null;
  /** 바꾸기 전 케이스의 기성 — 라인이 케이스를 붙인 적이 없으면 null */
  oldDefault: string | null;
  /** 새 케이스의 기성 */
  newDefault: string | null;
  /** 바꾼 뒤 단가가 붙은 라인들의 케이스 기성(바꾼 라인 포함 · 단가 없는 라인은 뺀다) */
  lineDefaults: Array<string | null>;
}): string | null {
  const { current, oldDefault, newDefault, lineDefaults } = input;
  if (!newDefault) return null;
  if (current === null) return newDefault;
  if (current === newDefault) return null;
  if (oldDefault === null || current !== oldDefault) return null;
  return lineDefaults.every((d) => d === newDefault) ? newDefault : null;
}

/**
 * 기성 단계 정의가 앞뒤 맞는가 — 케이스 저장 전에 본다. 화면과 저장소가 같이 쓴다.
 *
 * 빈 배열은 통과다(기성 미정 — 규칙이 아직 안 정해진 운영사가 실제로 있다).
 * 단계가 있으면 합이 받는 단가(턴키)와 정확히 맞아야 한다 — 기성은 턴키를 나눠 받는
 * 것이지 더 받거나 덜 받는 것이 아니다. 마지막 차수를 잔액으로 두면 항상 맞아떨어진다.
 */
export function checkSettlementSteps(steps: SettlementStepRule[], turnkey: number): string[] {
  if (!Array.isArray(steps)) return ['기성 단계가 올바르지 않습니다.'];
  if (steps.length === 0) return [];
  const bad: string[] = [];
  if (steps.length > 3) bad.push('기성은 3차까지입니다.');
  steps.forEach((s, i) => {
    const no = `${i + 1}차`;
    if (!s || !RECEIVE_TRIGGERS.includes(s.trigger)) {
      bad.push(`${no} 트리거는 ${RECEIVE_TRIGGERS.map(triggerLabel).join(' · ')} 중 하나여야 합니다.`);
      return;
    }
    const b = s.basis;
    if (!b || !['고정', '비율', '잔액'].includes(b.kind)) {
      bad.push(`${no} 방식이 올바르지 않습니다.`);
      return;
    }
    if (b.kind === '고정' && (!Number.isInteger(b.unit) || b.unit <= 0)) {
      bad.push(`${no} 고정 금액은 0 보다 큰 원 단위 정수여야 합니다.`);
    }
    if (b.kind === '비율' && !(typeof b.ratio === 'number' && b.ratio > 0 && b.ratio <= 1)) {
      bad.push(`${no} 비율은 0 초과 100% 이하여야 합니다.`);
    }
    if (b.kind === '잔액' && i !== steps.length - 1) {
      bad.push('잔액은 마지막 차수에만 둘 수 있습니다.');
    }
  });
  if (bad.length === 0 && Number.isInteger(turnkey) && turnkey > 0) {
    const total = stepUnits(steps, turnkey).reduce((a, b) => a + b, 0);
    if (total !== turnkey) {
      bad.push(
        `기성 단계 합(${total.toLocaleString('ko-KR')}원)이 받는 단가(${turnkey.toLocaleString('ko-KR')}원)와 다릅니다 — 마지막 차수를 잔액으로 두면 맞아떨어집니다.`
      );
    }
  }
  return bad;
}

/**
 * 기성 차수 상태의 이름과 말투 — 두 화면이 같은 말을 쓰게 여기 한 벌만 둔다.
 *
 * 예전에는 현장 상세(SettlementTab)와 기성관리 표(ReceivableBoard)가 각자 들고 있어서
 * 같은 상태가 「회수 완료」와 「회수」로 갈리고 색도 amber-200·amber-100 으로 달랐다.
 *
 * ★「회수」를 쓰지 않는다★ (한백 확인 2026-08-23)
 * 이 저장소에서 그 말이 두 뜻으로 쓰이고 있었다 — 여기서는 운영사에게서 돈이 들어온 것이고,
 * 지급 원장(PAYOUT_KINDS)의 「회수」는 협력사에게 잘못 준 돈을 돌려받는 음수 지급이다.
 * 방향이 정반대인데 글자가 같으면 어느 쪽 이야기인지 매번 따져야 한다. 들어오는 쪽을
 * 「수금」으로 바꾼다. 지급 원장 쪽은 그대로 둔다 — 그쪽이 원래 뜻에 맞다.
 *
 * na 는 배지가 아니다 — 규칙상 없는 것은 빈 값(`<Empty kind="na">`)으로 보인다.
 * 그래서 말투에는 na 가 없다.
 */
/**
 * 차수의 상태 이름.
 *
 * ★「트리거 대기」를 「조건 대기」로 바꿨다★ (한백 지시 2026-08-28) — 「트리거」는 우리끼리
 * 쓰는 말이다. 실제로 「착공 트리거가 뭐냐」는 물음이 나왔다(2026-08-28). 지급 쪽은 같은 뜻을
 * 이미 「조건 대기」로 쓰고 있다(payout-board 의 WorkState) — 같은 개념에 같은 말을 쓴다.
 * 무엇을 기다리는지는 차수 칸의 부기가 적는다(「660,000 · 준공마감」).
 *
 * ★말은 회계 말을 쓴다★ (한백 지시 2026-11-02) — 한백은 운영사에 기성을 실제로 청구한다.
 * 그래서 차수의 자리와 기성관리의 합계가 같은 낱말로 짝을 이룬다:
 *   청구 가능 ↔ 청구 가능 · 미수 ↔ 미수금 · 수금 완료 ↔ 수금 완료,
 *   조건 대기 + 청구 예정 + 청구 가능 = 수주잔고(아직 청구하지 않은 돈).
 * 예전 말(받을 수 있음 · 받을 수 있는 돈 · 총 받아야 할 돈)은 청구를 기록하지 않던 때의 것이다 —
 * 그때 「미수금」은 아직 조건도 안 찬 돈까지 담고 있어서 회계 뜻과 달랐다.
 */
export const STEP_LABEL: Record<StepState, string> = {
  na: '해당없음',
  waiting: '조건 대기',
  scheduled: '청구 예정',
  open: '청구 가능',
  claimed: '미수',
  collected: '수금 완료',
};

export const STEP_TONE = {
  waiting: 'mute',
  scheduled: 'mute',
  open: 'warn',
  claimed: 'stage',
  collected: 'ok',
} as const satisfies Record<Exclude<StepState, 'na'>, string>;

/**
 * 청구할 수 있는 첫날 — ★조건이 찬 달의 다음 달 1일★ (한백 2026-11-02 「조건이 차면 익월에 기성을
 * 청구할 수 있음」). 10월 15일 착공이면 11월 1일부터다. 판정은 이 함수 하나다 — 차수의 자리·
 * 청구 단추·저장소의 거절이 같은 날을 본다.
 */
export function claimableFromOf(openedAt: string): string {
  return `${monthShift(openedAt.slice(0, 7), 1)}-01`;
}

/** 「2026-12-01」 → 「12월」 — 청구 예정 차수가 언제부터인지 말할 때 */
export const claimMonthLabel = (day: string): string => `${Number(day.slice(5, 7))}월`;

/**
 * 이 차수에 청구일을 적을 수 있나 — 안 되면 그 이유(단추 이름·저장소 거절이 같은 말을 쓴다).
 *
 * 이미 청구한 차수의 날을 고치는 것은 받는다(잘못 찍은 날 바로잡기). 수금된 차수는 수금을 먼저
 * 되돌린다 — 청구일만 바꾸면 수금일이 청구일보다 앞서는 기록이 생길 수 있다.
 */
export function stepClaimBlock(
  step: Pick<SettlementStep, 'no' | 'state' | 'trigger' | 'claimableFrom'> | undefined,
  at: string,
  today: string
): string | null {
  if (!step || step.state === 'na') return `${step?.no ?? ''}차는 이 현장의 정산 규칙에 없습니다.`;
  if (step.state === 'collected') return `${step.no}차는 이미 수금됐습니다 — 수금을 되돌린 뒤 청구일을 고치세요.`;
  if (step.state === 'waiting' || !step.claimableFrom) {
    return `${step.no}차(${triggerLabel(step.trigger)})는 아직 조건이 차지 않았습니다.`;
  }
  if (at < step.claimableFrom) {
    return `${step.no}차는 ${step.claimableFrom}부터 청구할 수 있습니다 — 조건이 찬 다음 달부터입니다.`;
  }
  if (at > today) return '앞으로 올 날짜로는 청구를 기록할 수 없습니다.';
  return null;
}

/**
 * 이 차수에 수금을 적을 수 있나 — ★청구한 차수에만★ (한백 결정 2026-11-02). 그래야 미수금(청구했는데
 * 안 들어온 돈)이 맞는다. 이미 수금된 차수를 다시 적는 것(금액·날 고치기)은 받는다 — 옛 수금은
 * 청구일이 없으므로 그때는 날의 앞뒤를 보지 않는다.
 */
export function stepCollectBlock(
  step: Pick<SettlementStep, 'no' | 'state' | 'trigger' | 'claimedAt'> | undefined,
  at: string
): string | null {
  if (!step || step.state === 'na') return `${step?.no ?? ''}차는 이 현장의 정산 규칙에 없습니다.`;
  if (step.state === 'waiting') return `${step.no}차(${triggerLabel(step.trigger)})는 아직 조건이 차지 않았습니다.`;
  if (step.state === 'scheduled' || step.state === 'open') {
    return `${step.no}차는 청구를 먼저 기록해야 수금을 적을 수 있습니다.`;
  }
  if (step.claimedAt && at < step.claimedAt) {
    return `수금일(${at})이 청구일(${step.claimedAt})보다 앞설 수 없습니다.`;
  }
  return null;
}

/**
 * 차수 하나의 자리 — 기록(청구일·수금일)이 먼저 이기고, 없으면 조건과 오늘로 정한다.
 * 옛 수금 기록은 청구일이 없어도 수금 완료다(그때는 청구를 기록하지 않았다).
 */
export function stepStateOf(input: {
  openedAt: string | null;
  claimedAt: string | null;
  collectedAt: string | null;
  today: string;
}): Exclude<StepState, 'na'> {
  if (input.collectedAt) return 'collected';
  if (input.claimedAt) return 'claimed';
  if (!input.openedAt) return 'waiting';
  return input.today >= claimableFromOf(input.openedAt) ? 'open' : 'scheduled';
}

const EMPTY_STEP = (no: 1 | 2 | 3): SettlementStep => ({
  no,
  trigger: '해당없음',
  basisLabel: '해당없음',
  planAmount: null,
  state: 'na',
  openedAt: null,
  claimableFrom: null,
  claimedAt: null,
  collectedAt: null,
  collectedAmount: null,
});

/**
 * 현장의 기성 3단계.
 * 정산 규칙이 없거나 단가가 지정된 라인이 없으면 금액이 나오지 않는다.
 */
export function settlementForProject(
  lines: ContractLineView[],
  rule: SettlementRule | null,
  process: ProcessInfo,
  closeDate: string | null,
  /** 차수별 수금 기록 — 날짜와 실수금액은 한 사실이라 같이 온다 */
  collected: Partial<Record<1 | 2 | 3, { at: string; amount: number | null }>> = {},
  /** 차수별 청구일 (2026-11-02) */
  claimed: Partial<Record<1 | 2 | 3, string>> = {},
  /** 오늘(한국 달력) — 청구 예정과 청구 가능을 가른다. 시험이 날을 고정할 수 있게 받는다 */
  today: string = todayOf()
): SettlementStep[] {
  const steps: SettlementStep[] = [EMPTY_STEP(1), EMPTY_STEP(2), EMPTY_STEP(3)];
  if (!rule) return steps;

  const priced = lines.filter((l) => l.rule !== null);

  rule.steps.slice(0, 3).forEach((stepRule, i) => {
    const no = (i + 1) as 1 | 2 | 3;
    const amount = priced.reduce((sum, l) => {
      const turnkey = turnkeyUnit(l.rule!);
      // 금액이 가려진 라인은 계산에서 뺀다. 실제로는 여기까지 오지 않는다 —
      // 기성 계산은 지우기 전에 돌고, 지운 뒤에는 계획액 자체가 null 이 된다.
      if (turnkey === null) return sum;
      return sum + stepAmounts(rule, turnkey, l.qty)[i];
    }, 0);
    const got = collected[no] ?? null;
    const collectedAt = got?.at ?? null;
    /* 조건이 찬 날 — 수금했더라도 남긴다. 언제부터 받을 수 있었는지가 사실이다 */
    const openedAt = triggerDate(stepRule.trigger, process, closeDate);
    const claimedAt = claimed[no] ?? null;
    const state: StepState = stepStateOf({ openedAt, claimedAt, collectedAt, today });

    steps[i] = {
      no,
      trigger: stepRule.trigger,
      basisLabel: basisLabel(stepRule.basis),
      planAmount: priced.length > 0 ? amount : null,
      state,
      openedAt,
      claimableFrom: openedAt ? claimableFromOf(openedAt) : null,
      claimedAt,
      collectedAt,
      collectedAmount: got?.amount ?? null,
    };
  });

  return steps;
}

/**
 * ── 패스스루 협업사 — ★받은 것을 그대로 내려준다★ (한백 지시 2026-09-22) ──────────
 *
 * 「화두에너지솔루션은 우리 하도급사라기 보다는 협업사라서 우리가 받은 금액을 그대로
 * 내려줘. 화두에너지솔루션만 그렇게 결정.」
 *
 * 보통은 우리가 운영사에게 턴키로 받아 영업비·시공비를 내려주고 마진을 남긴다. 이 회사는
 * 현장을 물어오고 공사까지 다 하므로, 우리는 운영사 계약의 그릇만 빌려준다 — 그래서 그
 * 현장에서 한백 몫이 0 이고, 받은 기성이 그대로 내려간다.
 *
 * ★한백이 손으로 하던 일이다★ — 의정부 호원동롯데(HB-2026-169) 원장에 2026-09-15 자로
 * 「시공비 재정산 +600,000 — 턴키비용 1기당 240만원 정산 > 1기당 20만원 추가」가 적혀 있다.
 * 마진 20만×3대를 시공비에 얹어 총액을 턴키에 맞춘 것이다. 그 손일을 계산이 대신한다.
 *
 * ★양쪽을 다 맡은 현장에서만 선다.★ 영업만 맡고 시공은 딴 회사가 하는 현장이라면 우리가
 * 중개만 한 것이 아니므로 패스스루가 성립하지 않는다 — 그때는 마진을 그 딴 회사에게
 * 내려주는 꼴이 된다. 그래서 두 자리가 같은 회사일 때만 본다.
 *
 * ★마진은 시공비 줄에 얹는다★ — 한백이 손으로 적을 때 그렇게 적었다(위 원장). 어느 줄에
 * 얹든 그 회사에게 가는 총액은 같지만, 적는 자리가 사람이 하던 것과 같아야 원장을 읽을 때
 * 같은 이야기로 읽힌다.
 *
 * 시점(회차를 기성 차수에 맞추는 것)은 여기서 손대지 않는다 — 「시점은 나중에 따로 정하자」
 * (한백 2026-09-23). 지금 바뀌는 것은 금액뿐이다.
 */
export const PASS_THROUGH_ORGS: ReadonlySet<string> = new Set(['화두에너지솔루션']);

/** 그 회사가 패스스루 협업사인가 — 이름의 사소한 차이는 normalizeOrg 가 흡수한다 */
export function isPassThroughOrg(org: string | null | undefined): boolean {
  const n = normalizeOrg(org);
  return n !== null && PASS_THROUGH_ORGS.has(n);
}

/** 이 현장이 패스스루인가 — 한 패스스루 회사가 영업·시공을 다 맡았을 때만 */
export function isPassThroughSite(p: { salesOrg: string | null; gcOrg: string | null }): boolean {
  const sales = normalizeOrg(payeeOf(p.salesOrg));
  return sales !== null && sales === normalizeOrg(payeeOf(p.gcOrg)) && isPassThroughOrg(sales);
}

/**
 * 그 구분으로 내려줄 대당 금액 — ★화면과 서버가 같은 함수를 봐야 한다.★
 *
 * 계획을 두 곳에서 각자 세고 있었다(payout-board 의 payoutsOfDetail · store/payouts 의
 * openStepFor). 한쪽만 고치면 표에 적힌 금액과 확정이 원장에 박는 금액이 달라진다 —
 * 사람은 표를 보고 누르는데 나가는 돈은 다른 값이 된다.
 */
export function payoutUnitOf(
  rule: { salesUnit: number | null; consUnit: number | null; margin: number | null } | null,
  kind: PayoutKind,
  passThrough: boolean
): number | null {
  if (!rule) return null;
  if (kind === '영업비') return rule.salesUnit;
  if (rule.consUnit === null) return null;
  /* 마진까지 얹어야 합이 턴키가 된다 — 받은 것을 그대로 내려주는 뜻이 이것이다 */
  return passThrough ? rule.consUnit + (rule.margin ?? 0) : rule.consUnit;
}

/**
 * 보는 사람에게 보내는 라인의 대당 금액 셋 — 저장소가 협력사에게 보낼 때 지우는 자리(assemble redactForViewer)가 거친다.
 *
 * 자기 쪽(영업 · 시공)만 남기고 마진은 원가를 보는 눈(vis.cost)에만 준다. ★패스스루 현장은 마진이 시공비로 내려간다★
 * (payoutUnitOf) — 마진을 지운 뒤에 협력사 화면이 payoutUnitOf 로 시공비를 세면 마진이 0 으로 세어져 시공비가 마진만큼
 * 적게 보였다(2026-12-10 한백 「문래역대우미래사랑3차 — 패스스루인데 20만원이 차감되어서 정산되려고 하네」 — 화두 계정에서
 * 시공비 100만/기 · 한백 화면 120만/기). 그래서 지우기 전에 시공비 칸에 내려주는 금액을 적는다 — 마진은 그대로 null 이고,
 * 협력사는 제가 받는 돈만 본다. 두 번 지나도 같다(마진이 null 이면 더할 것이 없다).
 */
export function viewerUnitsOf(
  rule: { salesUnit: number | null; consUnit: number | null; margin: number | null },
  vis: { sales: boolean; cons: boolean; cost: boolean },
  passThrough: boolean,
): { salesUnit: number | null; consUnit: number | null; margin: number | null } {
  return {
    salesUnit: vis.sales ? rule.salesUnit : null,
    consUnit: !vis.cons ? null : vis.cost ? rule.consUnit : payoutUnitOf(rule, '시공비', passThrough),
    margin: vis.cost ? rule.margin : null,
  };
}

/**
 * ★현장 대당 영업비·시공비★ — 이 현장만 케이스와 다른 값을 준다 (한백 지시 2026-10-20 「개별적으로 수정해야 할 케이스가
 * 생기니까 케이스별로 수정 필요」 · 「가감 말고 그냥 130 으로」 · 첫 현장: 군산 더샵 디오션시티 영업비 130만).
 *
 * 케이스는 여러 현장이 같이 쓴다(디오션시티의 케이스는 13곳) — 그래서 케이스 값을 고치지 않고, 현장에 적은 대당 금액
 * (Project.salesUnitOverride·consUnitOverride)이 있으면 케이스 값 대신 그것을 쓴다. ★운영사에게 받는 대당 금액(턴키)은
 * 그대로다★ — 더 내려주는 만큼 한백 마진이 준다. 라인에 케이스를 붙이는 자리가 둘이라(assemble toDetail · store/payouts
 * openStepFor) 둘 다 이것을 거친다 — 한쪽만 거치면 표의 금액과 확정이 원장에 박는 금액이 갈린다(payoutUnitOf 와 같은 까닭).
 */
export function siteRuleOf<R extends { salesUnit: number; consUnit: number; margin: number }>(
  rule: R | null,
  site: { salesUnitOverride: number | null; consUnitOverride: number | null }
): R | null {
  if (!rule) return null;
  const sales = site.salesUnitOverride ?? rule.salesUnit;
  const cons = site.consUnitOverride ?? rule.consUnit;
  if (sales === rule.salesUnit && cons === rule.consUnit) return rule;
  return { ...rule, salesUnit: sales, consUnit: cons, margin: rule.margin - (sales - rule.salesUnit) - (cons - rule.consUnit) };
}

/**
 * 협력사 지급 회차 비율 — 1차 70%, 2차 30%.
 *
 * 매트릭스에서 나오는 값이 아니라 관행이다. 그래서 한 곳에만 두고 화면들이 같이 쓴다 —
 * 상세와 목록이 각자 0.7 을 적어두면 한쪽만 고쳐졌을 때 두 화면이 다른 금액을 말한다.
 */
export const PAY_SPLIT = [0.7, 0.3] as const;

/**
 * 회차를 여는 세 사실을 모은다 — ★적는 자리는 여기 하나다.★
 *
 * 조립(assemble payoutMilestonesFor)과 상세(payout-board payoutsOfDetail)가 같은 목록을 각자
 * 들고 있었다. 2026-09-17 에 영업비 1차를 접수일로 옮기면서 한쪽만 고쳤다면 표와 현장 상세가
 * 서로 다른 날짜로 같은 회차를 열고 닫았을 것이다 — 계약 판정이 두 벌이어서 깨졌던 자리와
 * 같은 모양이다(assemble 의 contractStateFor 주석).
 */
export function payoutMilestonesOf(
  project: {
    contractSubmittedAt: string | null;
    contractConfirmedAt: string | null;
    /* 2차 조기 지급(migrations/0157) — 시험의 작은 현장 모양은 안 적어도 된다 */
    salesStep2EarlyAt?: string | null;
    consStep2EarlyAt?: string | null;
  },
  process: { installConfirmedAt: string | null; completeDoneAt: string | null }
): PayoutMilestones {
  return {
    /*
     * ★확인일로 받쳐 둔다★ — 접수 없이 확인만 찍힌 현장이 있다(노션 이관분, 그리고 한백이
     * 직접 서류를 채워 확인한 현장). 접수만 보면 그 현장들의 영업비 70% 가 배포되는 순간
     * 「계약서류 접수 대기」로 닫힌다 — 이미 지급 가능하던 돈이 화면에서 사라지는 것이다.
     * 확인은 접수보다 뒤의 사실이라, 확인이 찍혔으면 낼 것은 이미 다 낸 것이다.
     * 반려·보완요청이 접수를 지울 때 확인도 같이 지우므로(store/contract·store/docs) 닫히는
     * 길도 그대로다.
     */
    contractSubmittedAt: project.contractSubmittedAt ?? project.contractConfirmedAt,
    installCompletedAt: process.installConfirmedAt,
    completedAt: process.completeDoneAt,
    step2EarlyAt: { 영업비: project.salesStep2EarlyAt ?? null, 시공비: project.consStep2EarlyAt ?? null },
  };
}

/**
 * 하도급사 지급 회차를 여는 업무 사실.
 *
 * 금액 진행(payoutStepsOf)과 업무 조건을 섞지 않는다. 금액상 2차 차례여도 개통이 끝나지
 * 않았으면 지급 대상이 아니다. 화면과 두 저장소가 이 함수를 같이 봐야 API를 직접 불러도
 * 같은 조건으로 막힌다.
 */
export function payoutReleaseOf(
  kind: PayoutKind,
  no: 1 | 2,
  milestones: PayoutMilestones
): { trigger: '계약서류 접수' | '설치완료' | '준공완료' | '조기 지급'; metAt: string | null; met: boolean } {
  /*
   * ★영업비 1차는 「계약서류 접수」다★ (한백 지시 2026-09-17 「계약서류 확인 완료시 70%가
   * 아니라 계약서류 접수 시 70%」). 그전에는 한백이 확인을 마친 날이었다(2026-09-02 에
   * 이름을 「계약완료」에서 「계약서류 확인 완료」로 고쳤던 그 값이다).
   *
   * 확인은 한백의 일이라, 협력사는 낼 것을 다 내고도 우리 손이 갈 때까지 70% 가 안 열렸다.
   * 접수는 협력사가 자기 힘으로 끝내는 사실이고, 접수하려면 필수 서류가 이미 다 차 있어야
   * 한다(store/contract 의 docsFilled). 되돌아가는 길도 있다 — 계약보완을 걸거나 서류를
   * 반려하면 접수 선언이 지워져(착공 전) 이 트리거가 도로 닫힌다.
   */
  /*
   * ★2차는 준공완료다★ (한백 지시 2026-08-31) — 개통완료였다. 개통은 됐어도 준공서류가
   * 안 끝난 현장에 잔금이 나갈 수 있었고, 실제로 우리가 운영사에게 받는 기성도 준공을
   * 본다. 내려주는 돈과 받는 돈이 같은 사실을 보게 맞춘다.
   */
  /*
   * ★한백이 2차를 일찍 열 수 있다★ (한백 지시 2026-12-22 「영업비2차 잔액만 조금 일찍 지급해야해서 지급가능으로 설정해줘」 —
   * HB-2026-183). 준공완료일을 손으로 찍으면 단계 · 기성 · 준공서류가 같이 움직이므로 지급만 따로 연다(Project.salesStep2EarlyAt ·
   * consStep2EarlyAt — 구분마다). 준공완료가 찍혔으면 그쪽이 이긴다 — 열리는 것은 같고, 말이 원래 트리거로 돌아온다.
   * 회차가 나간 뒤에 칸을 비워도 닫히지 않는다(나간 회차는 원장이 정본 — payoutStepsOf).
   */
  const early = milestones.step2EarlyAt?.[kind] ?? null;
  if (no === 2 && milestones.completedAt === null && early !== null) {
    return { trigger: '조기 지급', metAt: early, met: true };
  }
  if (no === 2) {
    return {
      trigger: '준공완료',
      metAt: milestones.completedAt,
      met: milestones.completedAt !== null,
    };
  }
  if (kind === '영업비') {
    return {
      trigger: '계약서류 접수',
      metAt: milestones.contractSubmittedAt,
      met: milestones.contractSubmittedAt !== null,
    };
  }
  return {
    trigger: '설치완료',
    metAt: milestones.installCompletedAt,
    met: milestones.installCompletedAt !== null,
  };
}

/** 지급 회차와 무관하게 먼저 갖춰야 하는 값. */
export function payoutPrerequisiteBlockersOf(input: {
  kind: PayoutKind;
  org: string | null;
  unpriced: number;
  /** 지급을 막는 미제출 필수 서류 — 이관 현장은 비어서 온다(contractStateOf 가 면제) */
  payoutDocsMissing: string[];
  /** 반려된 계약 서류 수 — 영업비만 본다(시공비는 0 으로 온다) */
  docsRejected: number;
}): string[] {
  const blockers: string[] = [];
  if (input.unpriced > 0) blockers.push(`단가 미지정 ${input.unpriced}건 — 지급 금액 확정 불가`);
  if (!input.org) blockers.push('송금 대상 미지정');
  /*
   * ★모든 필수 서류가 지급조건이다★ (한백 2026-08-31). 넓히면 이름이 여럿이라
   * 건수를 앞에 적고 이름은 세 개까지만 — 표의 한 칸에 들어가야 한다.
   * 아직 영업비에만 묻는다: 시공비도 물을지는 정하지 않았다.
   */
  /*
   * ★돌려보낸 계약에는 영업비가 나가지 않는다★ (2026-09-17 설계검증).
   *
   * 70% 를 여는 사실을 「한백 확인」에서 「협력사 접수」로 옮기면서 열린 구멍이다. 확인은
   * 반려 0건일 때만 찍히지만(stage.ts 의 ready) 접수는 반려를 보지 않는다(store/contract:
   * 「반려는 막지 않는다」) — 한백이 방금 돌려보낸 계약도 협력사가 「계약 재검토 요청」을
   * 누르면 그 자리에서 70% 가 「지급 가능」으로 섰다. 표에는 반려를 적는 칸이 없어서
   * 체크 → 가확정 → 확정으로 그대로 나갈 수 있었다.
   *
   * 미제출 서류로는 못 잡는다: 이관 현장은 그 셈이 통째로 면제고(docsExempt), 필수가 아닌
   * 칸의 반려는 애초에 그 목록에 안 든다. 그래서 반려 수를 따로 본다.
   * 접수를 막지는 않는다 — 반려된 칸을 다시 올리면 그 순간 반려가 풀리고, 그때 다시 내는
   * 것이 보완의 끝이다. 여기서 막는 것은 ★돈★ 하나다.
   */
  if (input.kind === '영업비' && input.docsRejected > 0) {
    blockers.push(`계약 서류 반려 ${input.docsRejected}건 — 보완 후 지급`);
  }
  const docs = input.payoutDocsMissing;
  if (input.kind === '영업비' && docs.length > 0) {
    const head = docs.slice(0, 3).join(' · ');
    blockers.push(
      `지급조건 서류 ${docs.length}건 미제출: ${head}${docs.length > 3 ? ` 외 ${docs.length - 3}건` : ''}`
    );
  }
  return blockers;
}

/** 총액을 회차로 쪼갠다. 끝수는 1차에 붙인다 — 합이 총액과 어긋나면 안 된다. */
export function payInstallments(total: number): number[] {
  const later = PAY_SPLIT.slice(1).map((r) => Math.round(total * r));
  return [total - later.reduce((a, b) => a + b, 0), ...later];
}

// ── 하도급사 지급 원장 ───────────────────────────────────────────
const CATEGORY_BY_KEY = new Map(PAYOUT_CATEGORIES.map((c) => [c.key, c]));

export function entryTypeOf(category: PayoutCategory): '지급' | '조정' {
  return CATEGORY_BY_KEY.get(category)!.type;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 원장 입력 검사 — 저장소 세 벌이 같은 것을 봐야 하므로 여기 한 곳에 둔다.
 * 명목이 부호를 정한다: 회수·차감은 음수, 재정산만 양쪽 다 된다.
 *
 * manualOnly — 사람이 적는 길(조정·회수)인가. 1차·2차 회차 금액은 정해져 있어
 * 수기로 못 적는다: 지급 확정(runPayoutBatch)이 계산해 넣는다.
 */
export function checkPayoutEntry(input: {
  kind: unknown; category: unknown; amount: unknown; at: unknown; note?: unknown; step?: unknown;
}, opts: { manualOnly?: boolean } = {}): string | null {
  if (!PAYOUT_KINDS.includes(input.kind as PayoutKind)) return '구분(영업비/시공비)이 올바르지 않습니다.';
  const cat = CATEGORY_BY_KEY.get(input.category as PayoutCategory);
  if (!cat) return '명목이 올바르지 않습니다.';
  if (opts.manualOnly && !cat.manual) {
    return `${cat.key}은(는) 금액이 정해져 있어 손으로 적지 않습니다 — 지급 확정에서 기록됩니다.`;
  }
  if (typeof input.amount !== 'number' || !Number.isInteger(input.amount) || input.amount === 0) {
    return '금액은 0 이 아닌 원 단위 정수여야 합니다.';
  }
  if (cat.sign > 0 && input.amount < 0) return `${cat.key}은(는) 나가는 돈이라 양수여야 합니다.`;
  if (cat.sign < 0 && input.amount > 0) return `${cat.key}은(는) 빼는 돈이라 음수여야 합니다.`;
  /* 회차는 1·2 아니면 안 정한 것(null) 뿐이다 — 조정에서 사람이 고른다 */
  if (input.step !== undefined && input.step !== null && input.step !== 1 && input.step !== 2) {
    return '귀속 회차는 1차·2차 중 하나이거나 미지정이어야 합니다.';
  }
  if (typeof input.at !== 'string' || !DATE_RE.test(input.at)) return '날짜는 YYYY-MM-DD 형식이어야 합니다.';
  if (input.note !== undefined && input.note !== null && typeof input.note !== 'string') {
    return '메모가 올바르지 않습니다.';
  }
  return null;
}

/**
 * 회차 진행 — 금액은 정해져 있고 사람은 「언제 줬는가」만 정한다.
 *
 * 지급할 총액 = 계획(단가×대수) + 조정. 그 총액을 1차 70% · 2차 잔액으로 가른다.
 *
 * ★조정에 회차가 붙으면 그 회차에 통째로 얹는다★ (한백 지시 2026-09-04 「영업비 1,2차
 * 시공비 1차,2차 각각 영역에서 차감」). 예전에는 조정이 총액에만 붙어 70/30 으로
 * 갈라졌다 — 「1차에서만 126만 빼기」가 1차 88만·2차 38만이 되어, 사람이 말한 것과
 * 화면이 하는 일이 달랐다. 그래서 비례로 나누는 대상을 ★계획 + 회차를 안 정한 조정★
 * 으로 좁히고, 회차가 붙은 조정은 그 회차 기준액에 그대로 더한다.
 *   base = 계획 + 미귀속 조정 → 70/30 으로 가른다
 *   1차 = base 의 70% + 1차분 조정 · 2차 = 총액 − 1차   ★합은 언제나 총액이다★
 * 회차를 아무도 안 골랐으면 base 가 곧 총액이라 ★옛 식과 한 자리도 다르지 않다★.
 *
 * ★나간 회차는 원장이 정본이다★ — 원장에 그 회차 지급 줄이 있으면 뒤늦게 조정이 붙어도
 * 다시 열리지 않는다. 예전에는 문턱(paid ≥ 기준액)만 봐서, 증액 조정 하나에 확정된 1차가
 * 「지급 가능」으로 되살아나고 누르면 중복 회차로 그날 배치가 통째로 섰다.
 * 나머지 문턱 판정은 그대로 둔다 — 원장 전의 기록(선금·차액)이 섞여도 이중 지급이 안 난다.
 */
export function payoutStepsOf(plan: number, side: {
  adjust: number;
  adjustBy: readonly [number, number, number];
  paid: number;
  ledger: readonly [number | null, number | null];
}): {
  /** 지급할 총액 = 계획 + 조정 (뜻은 예전과 같다) */
  due: number;
  /** [1차, 2차] 기준액 — 합은 언제나 총액이다 */
  parts: [number, number];
  /** 지금 지급할 회차. null 이면 다 나갔거나(잔액 0·음수) 지급할 것이 없다. */
  open: { no: 1 | 2; amount: number } | null;
  step1Done: boolean;
  step2Done: boolean;
} {
  const [adj0, adj1, adj2] = side.adjustBy;
  const { paid, ledger } = side;
  const base = plan + adj0;
  const [b1] = base > 0 ? payInstallments(base) : [0, 0];
  const due = plan + side.adjust;
  /*
   * 1차를 [0, 총액] 으로 자른다 — 1차분 차감이 1차 기준액보다 크면 넘친 몫이 2차로 흐르고,
   * 그래도 ★1차 + 2차 = 총액★ 은 안 깨진다. 이 불변식이 깨지면 보드의 초과 판정과
   * 정산 현황의 잔액이 서로 다른 말을 한다.
   */
  const cap = Math.max(due, 0);
  const a1 = Math.min(Math.max(b1 + adj1, 0), cap);
  const a2 = cap - a1;
  const has1 = ledger[0] !== null;
  const has2 = ledger[1] !== null;
  const step1Done = has1 || (due > 0 && paid >= a1);
  const step2Done = has2 || (due > 0 && paid >= due);
  let open: { no: 1 | 2; amount: number } | null = null;
  if (due > 0) {
    if (!step1Done) open = { no: 1, amount: a1 - paid };
    else if (!step2Done) open = { no: 2, amount: due - paid };
  }
  /*
   * 「뒤늦게 붙은 몫」은 여기서 내지 않는다 — 기준액 − 원장은 조정이 아닌 이유로 벌어진
   * 차이(진짜 초과 지급)까지 조정 몫으로 세어 버린다. 그 판정은 조정 줄의 날짜를 보는
   * 화면의 일이다(components/project/SettlementTab.tsx 의 adjAfter).
   */
  return { due, parts: [a1, a2], open, step1Done, step2Done };
}

/**
 * 회차 칸의 「계획 · 초과/부족」 — [1차, 2차] 마다 실제 나간 돈 − 그때 나갔어야 할 돈(+ 초과 · − 부족 · 0 이면 적지 않는다).
 * 기준(base)은 부르는 쪽이 센다 — 그 회차의 지금 기준액에서 지급 뒤에 붙은 그 회차 몫 조정을 되돌린 것이다
 * (components/project/SettlementTab 의 주석).
 *
 * ★두 회차가 다 원장에 있고 합이 맞으면 둘 다 적지 않는다★ (한백 2026-11-24 일송아파트 1차의 「계획 … · 부족 …」을 「이 내용
 * 빼줘」 → 「일송아파트만 그렇게」). 1차가 나간 뒤에 대당 금액이 오르면 1차는 옛 70% 그대로고, 오른 몫은 잔금
 * (2차 = 총액 − 나간 1차)이 다 받는다. 그때 1차의 「부족」과 2차의 「초과」는 회차 사이로 옮겨 간 같은 돈을 두 번 빨갛게
 * 적는 것이다. 2차가 아직 원장에 없으면 그 부족은 아직 받을 돈이라 그대로 적는다(양동그린파크 · ES아뜨리움 보조 — 노션 시절
 * 1차가 대당 70만).
 */
export function payoutStepGapsOf(p: {
  paid: readonly [number | null, number | null];
  base: readonly [number, number];
}): [number, number] {
  const [p1, p2] = p.paid;
  const g1 = p1 === null ? 0 : p1 - p.base[0];
  const g2 = p2 === null ? 0 : p2 - p.base[1];
  if (p1 !== null && p2 !== null && g1 !== 0 && g1 + g2 === 0) return [0, 0];
  return [g1, g2];
}

/**
 * 조정 한 건이 원장에 남기는 줄 — ★한 사실이 두 줄일 수 있다.★
 *
 * ★추가공사비는 영업비에서 빼서 시공비로 넘긴다★ (한백 지시 2026-08-29). 시공사가 더
 * 받는 돈이고 그 돈은 영업비에서 나온다 — 한 줄만 적으면 시공비는 늘었는데 그 돈이
 * 어디서 왔는지가 원장에 없다. 그래서 두 줄이다: 영업비 −X(차감) · 시공비 +X(추가공사비).
 * 한백이 안고 가는 현장은 시공비 한 줄뿐이다(마진이 그만큼 줄어드는 것이 사실이다).
 *
 * 부호는 명목이 정한다(PAYOUT_CATEGORIES.sign) — 부르는 쪽은 ★양수만★ 준다. 방향이
 * 정해지지 않은 명목(재정산)만 minus 로 받는다.
 *
 * 두 줄은 한 트랜잭션으로 들어가야 한다(addPayoutEntries) — 뒤가 실패하면 영업비만
 * 깎인 현장이 남는다.
 */
export function adjustEntriesOf(input: {
  category: PayoutCategory;
  /** 어느 쪽 돈인가. 추가공사비에서는 ★어디서 빼는가★다 */
  kind: PayoutKind;
  /** 양수 */
  amount: number;
  at: string;
  note: string | null;
  /** 어느 회차 몫인가 — 안 고르면 예전처럼 총액에 붙는다 */
  step?: 1 | 2 | null;
  /** 방향 없는 명목(재정산)에서 빼는 것인가 */
  minus?: boolean;
  /** 추가공사비를 한백이 안고 가나 — 그러면 빼는 줄이 없다 */
  hanbaekBears?: boolean;
}): NewPayoutEntry[] {
  const { category, kind, amount, at, note } = input;
  /* 회차는 두 줄에 같이 실린다 — 한 사실이 갈라진 것이라 서로 다른 회차일 수 없다 */
  const step = input.step ?? null;
  if (category === '추가공사비') {
    const paid: NewPayoutEntry = { kind: '시공비', category: '추가공사비', amount, at, note, step };
    // 시공비에서 빼서 시공비로 줄 수는 없다 — 그때도 한백이 안는 것과 같다
    if (input.hanbaekBears || kind === '시공비') return [paid];
    return [
      /* 명목은 「차감」이고 사유가 그 까닭을 말한다 — 추가공사비는 나가는 돈이라 음수가 못 된다 */
      { kind, category: '차감', amount: -amount, at, note: note ? `추가공사비 · ${note}` : '추가공사비', step },
      paid,
    ];
  }
  const cat = CATEGORY_BY_KEY.get(category)!;
  const sign = cat.sign !== 0 ? cat.sign : input.minus ? -1 : 1;
  return [{ kind, category, amount: sign * amount, at, note, step }];
}

/**
 * 한쪽(영업비/시공비)의 원장 합 — 잔액 = 계획 + adjust − paid.
 *
 * 조정을 회차로도 갈라 낸다(adjustBy) — 회차 기준액을 만드는 재료다(payoutStepsOf).
 * 원장의 회차 지급액(ledger)도 같이 낸다 — 나간 회차를 다시 열지 않는 근거다.
 */
export function payoutSideOf(entries: PayoutEntry[], kind: PayoutKind): {
  adjust: number;
  /** [미귀속, 1차분, 2차분] — 합은 adjust 와 같다 */
  adjustBy: [number, number, number];
  paid: number;
  /** 원장에 박힌 회차 지급액 [1차, 2차] — null 이면 아직 안 나갔다 */
  ledger: [number | null, number | null];
  lastPaidAt: string | null;
} {
  const mine = entries.filter((e) => e.kind === kind);
  const paidRows = mine.filter((e) => entryTypeOf(e.category) === '지급');
  const adjRows = mine.filter((e) => entryTypeOf(e.category) === '조정');
  /* 한 회차에 조정이 여러 줄일 수 있다 — 합쳐서 센다 */
  const adjOf = (step: 1 | 2 | null) =>
    adjRows.filter((e) => (e.step ?? null) === step).reduce((n, e) => n + e.amount, 0);
  const ledgerOf = (category: '1차' | '2차') =>
    paidRows.find((e) => e.category === category)?.amount ?? null;
  return {
    adjust: adjRows.reduce((n, e) => n + e.amount, 0),
    adjustBy: [adjOf(null), adjOf(1), adjOf(2)],
    paid: paidRows.reduce((n, e) => n + e.amount, 0),
    ledger: [ledgerOf('1차'), ledgerOf('2차')],
    lastPaidAt: paidRows.reduce<string | null>((last, e) => (!last || e.at > last ? e.at : last), null),
  };
}

/** 한 쪽(영업비/시공비)의 원장 합 — 실사 비용 · 턴키 상계가 얹힌 뒤의 값이다(payoutSidesOf) */
export type PayoutSide = ReturnType<typeof payoutSideOf> & {
  /**
   * 턴키 상계로 이 쪽에 얹힌 금액 — 영업비는 +(더 나간 만큼 총액을 실제 나간 돈에 맞춘다), 시공비는 −(같은 금액을
   * 잔금에서 뺀다). 없으면 0. ★adjust · adjustBy 에 이미 들어 있다★ — 화면이 「사람이 적은 조정」과 가를 때만 쓴다.
   */
  offset: number;
  /**
   * 실사 비용으로 이 쪽에 얹힌 금액 — 영업비는 −(영업사가 진다), 시공비는 +(시공사가 받는다). 없으면 0.
   * ★adjust · adjustBy(미귀속)에 이미 들어 있다★ — offset 과 같은 까닭으로 따로 둔다.
   */
  survey: number;
};

/**
 * 실사 비용이 영업비에서 시공비로 넘어가는 금액 — ★실사 결과의 추가공사비 · 자재비는 영업비에서 빼서 시공비로 넘긴다★
 * (한백 2026-12-02 「yes」 — 실사관리의 비용 내역을 정산에 잇는다).
 *
 * 규칙은 콘솔에 이미 있던 것이다: 「추가공사비는 영업비에서 빼서 시공비로 넘긴다」(한백 지시 2026-08-29 · adjustEntriesOf) —
 * 영업사가 진 비용이고 그 공사(자재)는 시공사가 한다. 그때는 한백이 정산 탭에 두 줄을 손으로 적었다. 실사관리에서 이어 낸
 * 현장은 그 금액이 실사 결과에 이미 있다 — ★원장에 다시 적지 않고 센다★(정본은 실사 결과 하나 · dual-write 금지 · 규칙으로
 * 정해지는 금액은 사람이 적지 않는다). 에코일렉 앱의 「영업자 실지급 = 영업비 − 추가공사비 − 자재비」와 같은 셈이다.
 *
 * 0 인 때:
 *   · 실사에서 온 현장이 아님 · 실사 비용 0원
 *   · 영업사와 시공사가 같은 회사(턴키 · 패스스루 — 지급처로 견준다, isTurnkeySite) — 영업비에서 빼서 같은 회사의 시공비로
 *     주면 회사 밖으로 오갈 돈이 없다(「턴키 업체는 영업비·시공비 안에서 해결」 — types PAYOUT_CATEGORIES 주석)
 *
 * 부가세 별도 금액이다 — 영업비 · 시공비도 공급가액이라 그대로 뺀다. 실사는 접수로 현장이 생기면 닫혀(lib/site-survey closed)
 * 결과를 못 고치므로 이 금액은 그 뒤로 움직이지 않는다.
 */
export function surveyShiftOf(
  p: { salesOrg: string | null; gcOrg: string | null },
  charge: SurveyCharge | null | undefined,
): number {
  if (!charge || isTurnkeySite(p)) return 0;
  return Math.max(charge.extra + charge.material, 0);
}

/**
 * 영업사와 시공사가 같은 회사인 현장 — 턴키 상계는 여기서만 선다(이름의 사소한 차이는 normalizeOrg 가 흡수한다).
 * 두 쪽 다 돈을 받는 이름(payeeOf)으로 견준다 — 이브이솔루션 (시공) 현장은 (영업)이 시공비를 받아 턴키다.
 */
export function isTurnkeySite(p: { salesOrg: string | null; gcOrg: string | null }): boolean {
  const sales = normalizeOrg(payeeOf(p.salesOrg));
  return sales !== null && sales === normalizeOrg(payeeOf(p.gcOrg));
}

/**
 * 사람이 적은 조정만 — 턴키 상계 · 실사 비용을 뺀 adjust · adjustBy. 화면이 「조정 N 포함」과 「영업비 초과 상계」 ·
 * 「실사 비용」을 갈라 적는다. 둘이 어느 칸에 얹히는지(상계는 영업비 미귀속 · 시공비 2차분, 실사 비용은 두 쪽 다 미귀속)는
 * payoutSidesOf 가 정하고 여기만 그것을 안다.
 */
export function manualAdjustOf(p: {
  kind: PayoutKind; adjust: number; adjustBy: readonly [number, number, number]; offset: number; survey: number;
}): { adjust: number; adjustBy: [number, number, number] } {
  const [a0, a1, a2] = p.adjustBy;
  return p.kind === '영업비'
    ? { adjust: p.adjust - p.offset - p.survey, adjustBy: [a0 - p.offset - p.survey, a1, a2] }
    : { adjust: p.adjust - p.offset - p.survey, adjustBy: [a0 - p.survey, a1, a2 - p.offset] };
}

/**
 * 한 현장의 두 쪽 — 원장에 적지 않고 콘솔이 세는 두 돈이 여기서 얹힌다: ★실사 비용★(실사관리에서 이어 낸 현장의 추가공사비 ·
 * 자재비를 영업비에서 빼서 시공비로 — surveyShiftOf, 2026-12-02)과 ★턴키 상계★(아래). 실사 비용은 영업 · 시공이 다른 회사에만,
 * 상계는 같은 회사에만 서서 한 현장에 둘이 같이 서지 않는다.
 *
 * ★턴키 현장의 영업비 초과는 시공비 잔금에서 뺀다★ (한백 지시 2026-11-10 「턴키업체일 경우, 영업비
 * 초과가 될 경우, 앞으로 시공비에서 차감해」).
 *
 * 영업사와 시공사가 같은 회사면 영업비로 더 나간 돈을 그 현장 시공비에서 빼도 회사 밖으로 오갈 돈이 없다. 사람이 원장에
 * 손으로 적어 왔는데 셋 다 어긋났다(운영 2026-11-10): 반달마을푸르지오는 8/28 에 정해 놓고 안 적혀 시공비 1차가 깎이지
 * 않고 나갔고, 파크밸리동일하이빌(자투)은 9/30 에 초과 176만을 적었는데 10/28 단가가 바뀌어 초과가 396만이 됐고,
 * 신정이펜하우스3단지는 10/2 단가가 바뀌며 생긴 초과 40만을 아무도 몰랐다. 그래서 적지 않고 ★센다★ — 규칙으로 정해지는
 * 금액은 사람이 적지 않는다. 계획이 다시 바뀌면 상계도 따라 바뀐다.
 *
 * 모양은 사람이 적던 두 줄과 같다(화진금봉5차 scripts/fix-hwajin-qty.ts): 영업비는 더 나간 만큼 총액을 올리고(미귀속 —
 * 「초과」가 사라진다), 시공비는 같은 금액을 2차분에서 뺀다(잔금 — 한백이 화진금봉5차에서 고른 자리). 잔금보다 크면
 * payoutStepsOf 가 넘친 몫을 1차에서 뺀다. ★상계하지 않는 때★ — 그때 영업비는 「초과」로 남아 사람이 회수 · 다른 현장
 * 차감을 정한다:
 *   · 턴키가 아님 — 시공비는 딴 회사의 돈이다
 *   · 어느 쪽이든 단가 미지정(plan null) — 계획을 모르면 초과도 모른다
 *   · 시공비가 잔금까지 다 나갔다 — 뺄 돈이 없다
 *   · 시공비에 남은 돈보다 크다 — 남은 만큼만 뺀다
 * 사람이 원장에 두 줄을 적어 초과를 0 으로 만든 현장은 여기서 뺄 것이 없다 — 겹쳐 빠지지 않는다. ★한 줄만 적으면 겹친다★
 * (시공비 차감만 적고 영업비 재정산을 안 적으면 영업비는 여전히 초과라 한 번 더 뺀다) — 그래서 이제 손으로 적지 않는다.
 *
 * ★지급을 세는 자리는 모두 이것을 거친다★ — 지급관리 표(payout-board) · 확정(store/payouts openStepFor) · 현장 상세
 * (SettlementTab) · 정산 요약(assemble). 한 곳만 빠지면 표의 금액과 원장에 박히는 금액이 갈린다.
 */
export function payoutSidesOf(
  entries: PayoutEntry[],
  /** surveyCost — 실사 비용(surveyShiftOf). 부르는 쪽은 그 함수의 값을 그대로 넘긴다 */
  ctx: { turnkey: boolean; salesPlan: number | null; consPlan: number | null; surveyCost: number },
): Record<PayoutKind, PayoutSide> {
  /*
   * ★실사 비용 — 영업비 −X · 시공비 +X, 두 쪽 다 미귀속★(surveyShiftOf). 미귀속이라 70/30 으로 갈린다 — 실사 비용을 뺀
   * 금액의 70% 가 1차다(에코일렉 앱의 「비율은 실지급액에 건다」 · 실사 비용은 접수 전에 정해져 영업비 1차보다 늘 먼저 있다).
   * 1차가 이미 나간 뒤에 붙으면 「나간 회차는 원장이 정본」이라 잔금이 다 받는다(payoutStepsOf).
   * ★단가를 모르는 쪽에는 얹지 않는다★ — 계획이 0 으로 세어지는 동안 영업비에 −X 만 남으면 지급관리 표가 없는 「초과 X」를
   * 빨갛게 적는다(그 쪽은 「단가 미지정」으로 막혀 있어 나갈 돈도 없다). 단가가 붙으면 그때 얹힌다.
   * 턴키는 surveyShiftOf 가 0 을 주지만 여기서도 한 번 더 막는다 — 상계와 실사 비용이 한 현장에 같이 서지 않는다.
   */
  const cost = ctx.turnkey ? 0 : Math.max(ctx.surveyCost, 0);
  const moved = (kind: PayoutKind, plan: number | null, amount: number) => {
    const side = payoutSideOf(entries, kind);
    if (plan === null || amount === 0) return { side, survey: 0 };
    const adjustBy: [number, number, number] = [side.adjustBy[0] + amount, side.adjustBy[1], side.adjustBy[2]];
    return { side: { ...side, adjust: side.adjust + amount, adjustBy }, survey: amount };
  };
  const s = moved('영업비', ctx.salesPlan, -cost);
  const c = moved('시공비', ctx.consPlan, cost);
  const sales = s.side;
  const cons = c.side;
  const plain = {
    영업비: { ...sales, offset: 0, survey: s.survey },
    시공비: { ...cons, offset: 0, survey: c.survey },
  };
  if (!ctx.turnkey || ctx.salesPlan === null || ctx.consPlan === null) return plain;
  const over = sales.paid - (ctx.salesPlan + sales.adjust);
  if (over <= 0) return plain;
  /*
   * 뺄 자리는 시공비에 아직 남은 돈이다(계획 + 조정 − 나감). ★원장의 2차 줄로 가르지 않는다★ — 상계해서 깎인 잔금이
   * 나간 뒤에도 남은 돈은 「뺀 만큼」으로 남아 상계가 그대로 서고(안 그러면 잔금이 나가는 순간 영업비가 다시 「초과」로
   * 뜬다), 상계 전에 잔금까지 다 나간 현장은 남은 돈이 0 이라 뺄 것이 없다.
   */
  const offset = Math.min(over, Math.max(ctx.consPlan + cons.adjust - cons.paid, 0));
  if (offset <= 0) return plain;
  return {
    영업비: {
      ...sales, offset, survey: s.survey,
      adjust: sales.adjust + offset,
      adjustBy: [sales.adjustBy[0] + offset, sales.adjustBy[1], sales.adjustBy[2]],
    },
    시공비: {
      ...cons, offset: -offset, survey: c.survey,
      adjust: cons.adjust - offset,
      adjustBy: [cons.adjustBy[0], cons.adjustBy[1], cons.adjustBy[2] - offset],
    },
  };
}

/**
 * 수금률 = 차수 수금액 ÷ 차수 계획총액 × 100.
 *
 * ★전기안전점검수수료는 여기 안 든다★ (한백 2026-09-06 「수금률에 포함시키지마 — 정액제로
 * 기입해서 나중에 따로 기록해야 하는 곳들이야」). 그 돈은 차수와 성격이 다르다: 준공완료 뒤
 * 협력사에게서 영수증을 받아 그것으로 운영사에 청구하는, 차수 밖의 마지막 한 건이다.
 * 차수 진행률에 섞으면 「기성이 어디까지 왔나」가 흐려진다.
 *
 * 그래서 수수료는 ★받을 돈 합계·미수금·마진·월별 수금★에는 들고 수금률에만 안 든다 —
 * 기성관리 표의 수금률도 같은 규칙을 쓴다(components/settlement/ReceivableBoard).
 */
export function collectionRate(steps: SettlementStep[]): number | null {
  const plan = steps.reduce((s, x) => s + (x.planAmount ?? 0), 0);
  if (plan <= 0) return null;
  const got = steps
  // 실수금액이 있으면 그것이 받은 돈이다 — 협의로 계획액과 다르게 받는 현장이 있다 (감사 M30, 익산 예다음아르띠에)
    .filter((x) => x.state === 'collected')
    .reduce((s, x) => s + (x.collectedAmount ?? x.planAmount ?? 0), 0);
  return Math.round((got / plan) * 1000) / 10;
}


/**
 * ── 운영사 기성의 돈 토막 — 판정은 이 함수 하나다 (한백 지시 2026-11-02) ─────────────
 *
 * 기성관리 표·정산현황 카드·할 일이 같은 셈을 본다. 화면마다 따로 세던 때(기성관리는 표 안에서,
 * 정산현황은 페이지 안에서) 같은 이름이 다른 돈을 가리킨 적이 있다.
 *
 *   총 기성액 = 수주잔고 + 미수금 + 수금 완료
 *   수주잔고  = 아직 청구하지 않은 돈 = 조건 대기 + 청구 예정 + 청구 가능
 *   청구 가능 = 수주잔고 중 지금 청구할 수 있는 돈 (조건이 찬 다음 달부터 · 점검수수료는 금액을 적은 뒤)
 *   미수금    = 청구했는데 아직 안 들어온 돈 + 실수금 차액
 *   수금 완료 = 실제로 받은 돈 (실수금액)
 *
 * 실수금 차액: 계획액보다 적게 받고 수금 완료로 닫은 차수의 모자란 몫 — 청구한 돈 중 못 받은 것이라
 * 미수금에 든다(감사 L13: 「조건 대기」로 부기하면 조건이 이미 찬 돈을 기다리는 돈이라 부르게 된다).
 * 많이 받은 현장(실수금 > 계획)은 그만큼 세 토막의 합이 총 기성액을 넘는다 — ★상계하지 않는다★:
 * 한 차수의 초과분이 다른 돈의 미수를 지우면 미수금이 0 으로 뜬다(감사 때 실제로 그랬다).
 *
 * 안 받는 운영사의 수수료는 0 으로 본다 — 조립도 null 로 보내지만 판정하는 자리마다 cpo 를 같이 본다.
 */
export interface ReceivableMoney {
  /** 총 기성액 — 차수 계획액 전부 + 점검수수료 (받은 것 포함) */
  plan: number;
  /** 수주잔고 — 아직 청구하지 않은 돈 */
  backlog: number;
  /** 청구 가능 — 수주잔고 중 지금 청구할 수 있는 돈 */
  claimable: number;
  /** 청구 예정 — 조건이 이번 달에 차서 다음 달부터 청구할 돈 */
  scheduled: number;
  /** 조건 대기 — 트리거가 아직 안 찬 돈 */
  waiting: number;
  /** 미수금 — 청구했는데 안 들어온 돈 + 실수금 차액 */
  unpaid: number;
  /** 그중 실수금 차액 */
  shortfall: number;
  /** 수금 완료 — 실제로 받은 돈 */
  collected: number;
  /** 청구 가능 중 점검수수료 몫 — 차수가 안 열린 현장에서도 금액이 서는 이유 */
  feeClaimable: number;
  /** 총 기성액 중 점검수수료 몫 — 수금률에서 뺀다 */
  feePlan: number;
  /** 수금 완료 중 점검수수료 몫 */
  feeCollected: number;
}

export function receivableMoneyOf(r: {
  cpo: CpoName;
  steps: SettlementStep[];
  planTotal: number;
  collectedTotal: number;
} & SafetyFeePair): ReceivableMoney {
  const fee: SafetyFeePair = safetyFeeApplies(r.cpo)
    ? r
    : { safetyFee: null, safetyFeeClaimedAt: null, safetyFeeCollectedAt: null };
  const sumOf = (state: StepState) =>
    r.steps.filter((s) => s.state === state).reduce((n, s) => n + (s.planAmount ?? 0), 0);
  const shortfall = r.steps
    .filter((s) => s.state === 'collected' && s.collectedAmount !== null && s.planAmount !== null
      && s.collectedAmount < s.planAmount)
    .reduce((n, s) => n + ((s.planAmount ?? 0) - (s.collectedAmount ?? 0)), 0);
  const waiting = sumOf('waiting');
  const scheduled = sumOf('scheduled');
  const feeClaimable = safetyFeeOpen(fee);
  const claimable = sumOf('open') + feeClaimable;
  return {
    plan: r.planTotal,
    backlog: waiting + scheduled + claimable,
    claimable,
    scheduled,
    waiting,
    unpaid: sumOf('claimed') + safetyFeeClaimed(fee) + shortfall,
    shortfall,
    collected: r.collectedTotal,
    feeClaimable,
    feePlan: fee.safetyFee ?? 0,
    feeCollected: safetyFeeCollected(fee),
  };
}
