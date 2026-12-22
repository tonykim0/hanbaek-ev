/**
 * 저장된 행들을 화면이 받는 ProjectDetail 로 조립한다.
 *
 * 왜 따로 두는가: 파일 저장소와 Postgres 저장소가 같은 판정을 해야 한다.
 * 단계(stage)·정산 단계·서류 필수 판정은 저장된 값이 아니라 유도된 값이라서,
 * 조립 로직이 두 벌로 갈리면 두 저장소가 같은 데이터에 다른 답을 낸다.
 * 여기 한 곳만 두고 양쪽이 부른다.
 */
import type {
  ContractLine,
  ContractLineView,
  Court,
  PayoutMilestones,
  PayoutEntry,
  PayoutPlanRow,
  ProcessInfo,
  Project,
  ProjectDetail,
  ProjectDocument,
  ProjectNote,
  PayoutRow,
  PricingRule,
  ProjectSummary,
  ReplType,
  Settlement,
  SettlementRule,
  PayoutKind,
  SettlementStep,
  SettlementSummary,
  SurveyCharge,
} from '@/types/project';
import { bizTypeOfRepl } from '@/types/project';
import { buildDocContext, DOC_KEYS, evaluateDocs, PROCESS_DOCS, submittedOnOf } from '@/lib/doc-rules';
import {
  isPassThroughSite, isTurnkeySite, payoutMilestonesOf, payoutUnitOf,
  entryTypeOf, payoutSidesOf, safetyFeeApplies, safetyFeeCollected, settlementForProject, siteRuleOf, surveyShiftOf,
  viewerUnitsOf,
} from '@/lib/settlement';
import { contractStateOf, deriveStage, docsOutsideConsole, stalledDaysSince } from '@/lib/stage';
import { canEnter, entryOkOf, gateContextOf, nextStatusOf, type GateContext } from '@/lib/process';
import { PROCESS_STATUSES } from '@/types/project';
import { effectiveVisibility, payeeOf, type Visibility } from '@/lib/roles';
import type { Viewer } from '@/lib/auth/types';
import { payoutsOfDetail } from '@/lib/payout-board';

/**
 * 단가 케이스 표 — 저장소가 넘겨준다.
 *
 * ★왜 넘겨받는가★
 * 예전에는 여기서 시드 파일(seed/pricing-rules.ts)을 직접 읽었다. 그런데 케이스는 DB 에도
 * 있어서 두 곳이 갈렸다 — 단가 지정은 DB 를 보고 검사하는데(pg-store setLinePricing) 화면에
 * 붙일 때는 시드를 봤다. DB 에만 있는 케이스를 지정하면 저장은 되고 화면엔 「단가 미지정」으로
 * 보였다. 원인을 찾을 수 없는 상태다.
 *
 * 게다가 시드는 파일이라 화면에서 케이스를 추가할 수 없다. 정본을 저장소로 옮긴다.
 */
export type RuleMap = Map<string, PricingRule>;

/**
 * 정산 규칙 표 — 단가 케이스와 같은 이유로 저장소가 넘긴다.
 *
 * 예전에는 여기서 시드(seed/settlement-rules.ts)를 직접 읽었다. 그런데 단가 케이스가
 * 기성 단계를 직접 정의하면서 규칙이 화면에서도 생기게 됐다 — 코드에 없는 규칙을 현장에
 * 붙이면 기성이 영구히 「정산 규칙 미적용」이 되는, 케이스 때와 똑같은 갈림이다.
 */
export type SettleMap = Map<string, SettlementRule>;

/**
 * 계약 서류 종류 — ★정의에서 뽑는다★ (감사 2026-09-04 H6).
 *
 * 여기 손으로 한 벌 더 적고 있었고 「SPECS 와 맞춰 둔다」고 주석까지 달아 두었는데,
 * 실제로는 맞춰지지 않았다: 설치승낙서(installConsent)를 SPECS 에 더했을 때 이 목록이
 * 안 따라왔다. 그래서 칸은 화면에 서는데(SPECS 가 그린다) 올리기·빼기가 전부
 * 「서류 종류가 올바르지 않습니다」로 막혔고(isKnownDocKind), 설령 행이 있었어도
 * mergeDocs 가 이 목록만 훑어 화면에서 사라졌다 — 프로덕션에 그 종류의 행이 0개였다.
 *
 * 「맞춰 둔다」는 주석은 지키지 못한다. 뽑아 쓰면 갈릴 수가 없다.
 */
export const ALL_DOC_KEYS = DOC_KEYS;

/** 공정 서류 종류 (PROCESS_DOCS 의 key) */
export const PROCESS_DOC_KEYS: string[] = PROCESS_DOCS.map((d) => d.key);

/**
 * 이 서류는 공정 쪽인가.
 *
 * 계약 서류와 공정 서류는 다른 표에 산다. 종류 이름이 겹치지 않으므로 이름으로 가른다 —
 * 부르는 쪽이 어느 표인지 알아야 하면 화면마다 그 지식이 흩어진다.
 */
export function isProcessDocKind(kind: string): boolean {
  return PROCESS_DOC_KEYS.includes(kind);
}

/** 우리가 아는 서류 종류인가 — 모르는 이름은 저장하지 않는다 */
export function isKnownDocKind(kind: string): boolean {
  return ALL_DOC_KEYS.includes(kind) || PROCESS_DOC_KEYS.includes(kind);
}

export function processDocs(done: string[]): ProjectDocument[] {
  return PROCESS_DOCS.map((d) => ({
    kind: d.key,
    files: [],
    filename: done.includes(d.key) ? `${d.key}.pdf` : null,
    blobUrl: null,
    status: done.includes(d.key) ? 'approved' : 'none',
    rejectReason: null,
    uploadedBy: done.includes(d.key) ? '대상전력' : null,
    uploadedAt: done.includes(d.key) ? '2026-05-14' : null,
  }));
}

/**
 * 저장소가 읽어온 한 현장의 원본 행들.
 * 유도값(stage·stalledDays·정산 단계)은 들어 있지 않다 — toDetail 이 계산한다.
 */
export interface ProjectRecord {
  project: Project;
  lines: ContractLine[];
  documents: ProjectDocument[];
  process: ProcessInfo;
  settlementRaw: Omit<Settlement, 'steps'>;
  collected: Partial<Record<1 | 2 | 3, { at: string; amount: number | null }>>;
  /** 차수별 청구일 (2026-11-02) */
  claimed: Partial<Record<1 | 2 | 3, string>>;
  court: Court;
  lastProgressAt: string;
  /**
   * 마지막 반려 시각 — 감사기록에서 접어 온다(store/shared recordsOf).
   *
   * ★lastProgressAt 과 다른 값이다★ — 저것은 「마지막 움직임」이라 협력사가 파일 한 장만
   * 올려도 0 이 된다. 이것은 반려 그 자체의 시각이라, 반려가 살아 있는 동안 계속 자란다.
   * 지금 반려가 없는 현장에도 값이 있을 수 있다(옛 반려) — 세는 자리에서 반려 건수를 같이 본다.
   * 파일 저장소(mock)에는 감사기록이 없어 늘 null 이다.
   */
  lastRejectedAt?: string | null;
  /**
   * 진행현황. 상세를 열 때만 읽는다 — 목록·보드는 쓰지 않으므로 없으면 빈 배열로 본다.
   */
  notes?: ProjectNote[];
  /** 하도급사 지급 원장. 원장이 생기기 전의 파일에는 없다 — 빈 배열로 본다. */
  payoutEntries?: PayoutEntry[];
  /** 실사관리에서 이어 낸 현장의 실사 비용(추가공사비 · 자재비) — 없으면 null · 파일 저장소에는 없다 */
  survey?: SurveyCharge | null;
}

export const emptyProcess = (projectId: string): ProcessInfo => ({
  projectId,
  envApprovalDate: null,
  completeDoneAt: null,
  cpoSubmitDate: null,
  cpoApprovalDate: null,
  chargerOrderDate: null,
  chargerShipDate: null,
  chargerRecvDate: null,
  startPlanDate: null,
  startActualDate: null,
  installDoneDate: null,
  installedSpots: null,
  installedUnits: null,
  commDoneDate: null,
  openDate: null,
  notifyDate: null,
  notifyCertDate: null,
  preStartSubmitDate: null,
  foundationDate: null,
  chargerInstallDate: null,
  elecApplyDate: null,
  safetyCheckDate: null,
  kepcoLineDate: null,
  meterDate: null,
  useInspectApplyDate: null,
  chargerOrderQty: null,
  modemOrderQty: null,
  chargerQty: null,
  modemQty: null,
  chargerModelId: null,
  recvAddr: null,
  recvName: null,
  recvPhone: null,
  notifyDoneAt: null,
  notifySkippedAt: null,
  notifyRequiredAt: null,
  chargerDoneAt: null,
  installConfirmedAt: null,
  openDoneAt: null,
  completionSubmitAt: null,
  docs: processDocs([]),
  status: '계약완료',
  memo: null,
});

export const emptySettlement = (projectId: string): Omit<Settlement, 'steps'> => ({
  projectId,
  cpoCloseDate: null,
  safetyFee: null,
  safetyFeeClaimedAt: null,
  safetyFeeCollectedAt: null,
  payNote: null,
});

/** 서류 필수 판정에 필요한 현장 조건 — 조립과 계약 확인이 같은 것을 봐야 한다 */
function docCtxOf(r: ProjectRecord) {
  return buildDocContext({
    cpo: r.project.cpo,
    contractParty: r.project.contractParty,
    bldgType: r.project.bldgType,
    projectPowerType: r.project.powerType,
    linePowerTypes: r.lines.map((l) => l.powerType),
    preInstall: r.project.preInstall,
    bizType: r.project.bizType,
    submittedOn: submittedOnOf(r.project),
  });
}

/**
 * 계약 판정 — 저장소가 쓰기를 받아들일지 볼 때 부른다.
 *
 * 화면은 이것을 다시 계산하지 않는다. toDetail 이 같은 값을 detail.contract 로 실어 보내고,
 * 목록 요약도 여기서 뽑는다 — 조건을 여러 곳에 쓰면 「버튼은 눌리는데 저장이 거절되는」
 * 상태가 생긴다.
 */
export function contractStateFor(r: ProjectRecord) {
  return contractStateOf({
    docCtx: docCtxOf(r),
    documents: r.documents,
    lines: r.lines,
    docsExempt: docsOutsideConsole(r.project.mgmtNo),
  });
}

/**
 * 필수인데 파일이 없는 서류 — 「누락 서류 보완요청」이 겨냥하는 칸들.
 *
 * 기설치 구역의 서류(설치이력·증빙)도 같이 본다 — 화면에서 구역이 다른 것과
 * 필수 여부는 별개다. 필수 판정은 lib/doc-rules 한 곳이다.
 */
export function missingRequiredDocs(r: ProjectRecord): Array<{ kind: string; label: string }> {
  const byKind = new Map(r.documents.map((d) => [d.kind, d]));
  return evaluateDocs(docCtxOf(r))
    .filter((d) => d.req === 'm' && !byKind.get(d.key)?.blobUrl)
    .map((d) => ({ kind: d.key, label: d.label }));
}

/** 지급 화면과 저장소 검증이 같이 보는 회차 트리거 날짜. */
export function payoutMilestonesFor(r: ProjectRecord): PayoutMilestones {
  /* 목록은 lib/settlement 하나다 — 여기서 다시 적으면 상세와 표가 다른 날짜를 본다 */
  return payoutMilestonesOf(r.project, r.process);
}

export function toDetail(r: ProjectRecord, rules: RuleMap, settles: SettleMap): ProjectDetail {
  /*
   * 케이스는 불변이라 참조만으로 안전하다 — 값을 복사해 둘 필요가 없다.
   * 현장 대당 금액이 적혀 있으면 그 값으로 바꿔 싣는다(lib/settlement siteRuleOf) — 이 뒤의 계산(계획·회차·마진·기성)이
   * 전부 line.rule 을 보므로 여기 한 곳에서 바꾸면 다 따라온다. 따로 표시하지 않는다(한백 지시) — 바뀐 금액만 나온다.
   */
  const lines: ContractLineView[] = r.lines.map((l) => ({
    ...l,
    rule: siteRuleOf(l.pricingRuleId ? rules.get(l.pricingRuleId) ?? null : null, r.project),
  }));
  const settlementRule = r.project.settlementRuleId
    ? settles.get(r.project.settlementRuleId) ?? null
    : null;

  const steps = settlementForProject(
    lines, settlementRule, r.process, r.settlementRaw.cpoCloseDate, r.collected, r.claimed
  );
  const settlement: Settlement = { ...r.settlementRaw, steps };
  /*
   * ★계약 판정은 부르는 자리를 하나로 둔다.★
   *
   * 같은 인자 목록이 두 벌 있었다 — contractStateFor 와 여기. 조사 반려를 조건에 넣으면서
   * 저쪽에만 적고 여기를 빠뜨렸더니(2026-08-26) 보드가 쓰는 값이 늘 false 였다.
   * 보드도 상세도 summaryOf·toDetail 을 거치므로 화면에 나가는 것은 이쪽이고, 그래서
   * 반려해 놓은 현장이 계약검토에 그대로 서 있었다.
   *
   * 목록이 두 곳에 있으면 다음에도 한쪽만 늘어난다 — 부르는 자리를 하나로 합친다.
   */
  const contract = contractStateFor(r);
  const stage = deriveStage({
    settlement,
    contractConfirmedAt: r.project.contractConfirmedAt,
  });
  /* 영수증 칸은 한 번만 찾는다 — 파일과 검수 상태가 같은 칸에서 와야 갈리지 않는다 */
  const receiptDoc = r.process.docs.find((d) => d.kind === 'safetyFeeReceipt') ?? null;

  return {
    // 진행현황은 조립하지 않는다 — 저장소가 읽어 그대로 실어 보낸다
    notes: r.notes ?? [],
    // 원장은 날짜 오름차순으로 굳혀 보낸다 — 화면마다 제각기 정렬하면 갈린다
    payoutEntries: [...(r.payoutEntries ?? [])].sort(
      (a, b) => a.at.localeCompare(b.at) || a.createdAt.localeCompare(b.createdAt)
    ),
    project: r.project,
    lines,
    documents: r.documents,
    process: r.process,
    surveyCharge: r.survey ?? null,
    // 협력사도 보는 것 — 메모뿐이다
    settlement: { projectId: settlement.projectId, payNote: settlement.payNote },
    // 한백 전용 — 협력사에게 나갈 때 redactForViewer 가 이 키를 통째로 뺀다
    admin: {
      settlementRule,
      steps,
      cpoCloseDate: settlement.cpoCloseDate,
      safetyFee: settlement.safetyFee,
      safetyFeeClaimedAt: settlement.safetyFeeClaimedAt,
      safetyFeeCollectedAt: settlement.safetyFeeCollectedAt,
      /*
       * ★영수증은 협력사가 공정에서 내는 서류다★ (한백 2026-09-06) — settlements 의 칸이
       * 아니라 공정 서류 한 칸(safetyFeeReceipt)이 정본이다. 그 칸에 붙은 파일을 그대로
       * 실어 보낸다: 기성 탭은 그것을 읽기만 하고, 올리고 빼는 것은 시공 탭이 한다
       * (그 현장의 협력사도 한백도 올릴 수 있는 자리다).
       */
      safetyFeeReceipts: receiptDoc?.files ?? [],
      /*
       * 검수 상태도 같이 싣는다 — ★없으면 반려된 한 장이 「근거 도착」으로 읽힌다★
       * (2026-09-08 설계검증). 반려는 파일을 지우지 않아서 장수로는 안 갈린다.
       */
      safetyFeeReceiptStatus: receiptDoc?.status ?? 'none',
      safetyFeeReceiptReason: receiptDoc?.rejectReason ?? null,
    },
    stage,
    // 계약 판정은 여기서 한 번만 한다 — 화면이 다시 세면 조건이 갈린다
    contract,
    court: r.court,
    stalledDays: stalledDaysSince(r.lastProgressAt),
  };
}

/** 목록 카드가 받는 요약. 상세를 조립한 뒤 필요한 것만 추린다. */
export function summaryOf(r: ProjectRecord, rules: RuleMap, settles: SettleMap): ProjectSummary {
  const d = toDetail(r, rules, settles);
  return {
    id: d.project.id,
    mgmtNo: d.project.mgmtNo,
    name: d.project.name,
    addr: d.project.addr,
    cpo: d.project.cpo,
    bldgType: d.project.bldgType,
    bizType: d.project.bizType,
    powerType: d.project.powerType,
    envQueueNo: d.project.envQueueNo,
    createdAt: d.project.createdAt,
    lines: d.lines.map((l) => ({ termYears: l.termYears, qty: l.qty })),
    stage: d.stage,
    status: d.process.status,
    holdState: d.project.holdState,
    salesOrg: d.project.salesOrg,
    gcOrg: d.project.gcOrg,
    court: d.court,
    stalledDays: d.stalledDays,
    /*
     * 카드가 「반려 N일째」·「검토 요청 N일째」를 적는 데 쓴다(lib/board waitingSinceOf).
     * stalledDays 와 다른 값이다 — 저것은 마지막 움직임이고 이것은 반려·요청 그 자체다.
     */
    rejectedAt: r.lastRejectedAt ?? null,
    submittedAt: d.project.contractSubmittedAt,
    // 세 값 모두 d.contract 에서 온다 — 목록이 자기 식으로 다시 세면 보드와 상세가 갈린다
    priced: d.contract.allPriced,
    rejectedDocs: d.contract.rejected,
    rejectedEmptyDocs: d.contract.rejectedEmpty,
    docsFilled: d.contract.docsFilled,
    submitted: d.project.contractSubmittedAt !== null,
    fixAsked: d.project.contractFixAskedAt !== null,
    entryOk: entryOkOf(d.process, gateContextOf(d.project)),
    nextStep: nextStepOf(d.process, gateContextOf(d.project)),
    milestones: {
      envApprovalDate: d.process.envApprovalDate,
      cpoApprovalDate: d.process.cpoApprovalDate,
      notifyDate: d.process.notifyDate,
      notifyDone: d.process.notifyDoneAt !== null,
      notifySkipped: d.process.notifySkippedAt !== null,
      chargerOrderDate: d.process.chargerOrderDate,
      chargerRecvDate: d.process.chargerRecvDate,
      chargerDone: d.process.chargerDoneAt !== null,
      startDate: d.process.startActualDate,
      installDoneDate: d.process.installDoneDate,
      installConfirmed: d.process.installConfirmedAt !== null,
      openDate: d.process.openDate,
      openDone: d.process.openDoneAt !== null,
      completionSubmitAt: d.process.completionSubmitAt,
      notifyCertDate: d.process.notifyCertDate,
      preStartSubmitDate: d.process.preStartSubmitDate,
      foundationDate: d.process.foundationDate,
      chargerInstallDate: d.process.chargerInstallDate,
      elecApplyDate: d.process.elecApplyDate,
      safetyCheckDate: d.process.safetyCheckDate,
      kepcoLineDate: d.process.kepcoLineDate,
      meterDate: d.process.meterDate,
      useInspectApplyDate: d.process.useInspectApplyDate,
    },
  };
}

/**
 * 다음 단계와 그 준비 상태 — 보드 카드가 「다음: 무엇」을 밀어주는 데 쓴다.
 * 마지막 단계(준공)면 null. 조건 문구는 게이트의 need 그대로다 — 따로 적으면 갈린다.
 */
function nextStepOf(
  process: ProjectRecord['process'],
  ctx: GateContext
): ProjectSummary['nextStep'] {
  /*
   * ★미는 쪽도 흐름을 알아야 한다★ (검증에서 나온 구멍) — 전에는 +1 로 세서, 기설치
   * 연동 현장의 카드에 「충전기 발주 로 넘기기 →」가 떴고 눌리면 실제로 그 칸에 들어갔다.
   * 되돌리는 쪽만 prevStatusOf 로 옮기고 미는 쪽을 안 옮긴 탓이다.
   */
  const next = nextStatusOf(process.status, ctx);
  if (!next) return null;
  const entry = canEnter(next, process, ctx);
  return { status: next, ready: entry.ok, need: entry.ok ? null : entry.blockedBy };
}

/**
 * 정산관리 목록이 받는 요약. [한백 전용]
 * 금액이 들어 있으므로 부르는 쪽이 관리자인지 반드시 확인해야 한다.
 */
export function settlementSummaryOf(r: ProjectRecord, rules: RuleMap, settles: SettleMap): SettlementSummary {
  const d = toDetail(r, rules, settles);
  /*
   * ★패스스루 협업사 현장인가★ (한백 지시 2026-09-22) — 받은 것을 그대로 내려주는 현장이다.
   * 시공비 계획에 마진이 얹히므로(payoutUnitOf) 아래 마진 식이 저절로 0 이 된다 — 사실이
   * 그렇다: 그 현장에서 한백이 남기는 것이 없다.
   */
  const pass = isPassThroughSite(r.project);
  const planOf = (kind: PayoutKind) =>
    d.lines.reduce((n, l) => n + (payoutUnitOf(l.rule, kind, pass) ?? 0) * l.qty, 0);
  // 이 요약은 한백 전용이다 — toDetail 이 admin 을 늘 채우므로 여기서는 있다고 본다
  const admin = d.admin!;
  const steps = admin.steps;
  const sum = (list: SettlementStep[]) => list.reduce((n, x) => n + (x.planAmount ?? 0), 0);
  /*
   * ★셈에도 운영사 게이트를 둔다★ — 쓰기 경로만 막으면, 안 받는 운영사 현장에 값이 남는
   * 경우(게이트가 바뀌거나 데이터 정리 SQL 로 들어간 경우) 그 돈이 받을 돈 합계와 마진에
   * 계속 들면서 화면에서는 줄이 안 보여 지울 수도 없다. 여기서 0 으로 보면 그 오염이 없다.
   */
  const applies = safetyFeeApplies(d.project.cpo);
  /*
   * ★null 을 0 으로 누르지 않는다★ — 두 값은 다른 말이다(화면 규칙 10). null 은 「아직
   * 청구액을 안 적었다」이고 0 은 「세었고 없다」다. 눌러 보내면 「미기재」를 찾는 자리가
   * 전부 죽는다: 표의 점검수수료 칸이 「받을 수 있음 · 0」으로 뜨고, 거르는 축 「미기재」와
   * 정산현황 꼬리표와 할 일 카드가 하나도 안 걸린다(전부 safetyFee === null 로 판정한다).
   * 안 받는 운영사도 null 이다 — 값이 남아 있어도 셈에는 안 들고, 화면은 cpo 로 「해당없음」을 안다.
   */
  const fee = {
    safetyFee: applies ? admin.safetyFee : null,
    safetyFeeClaimedAt: applies ? admin.safetyFeeClaimedAt : null,
    safetyFeeCollectedAt: applies ? admin.safetyFeeCollectedAt : null,
  };
  /* 지급관리 표와 같은 셈이다 — 실사 비용은 영업비에서 시공비로, 턴키 현장은 영업비 초과를 시공비 잔금에서 뺀다(lib/settlement payoutSidesOf) */
  const pricedOf = (kind: PayoutKind) => d.lines.every((l) => payoutUnitOf(l.rule, kind, pass) !== null);
  const { 영업비: sales, 시공비: cons } = payoutSidesOf(d.payoutEntries, {
    turnkey: isTurnkeySite(d.project) && !pass,
    salesPlan: pricedOf('영업비') ? planOf('영업비') : null,
    consPlan: pricedOf('시공비') ? planOf('시공비') : null,
    surveyCost: surveyShiftOf(d.project, d.surveyCharge),
  });
  return {
    id: d.project.id,
    name: d.project.name,
    cpo: d.project.cpo,
    qty: d.lines.reduce((n, l) => n + l.qty, 0),
    stage: d.stage,
    status: d.process.status,
    ruleName: admin.settlementRule?.name ?? null,
    steps,
    /*
     * ★전기안전점검수수료가 여기 든다★ (한백 2026-09-06 「운영사로부터 받을 돈 합계에
     * 들어가」). 그래서 planTotal 은 차수 셋의 합보다 클 수 있다 — 화면이 그 차이를
     * 「점검수수료 N 포함」으로 적는다. 차수에 얹지 않는 이유는 lib/settlement 의
     * SAFETY_FEE_CPOS 주석에 있다(차수 합 = 받는 단가 항등을 깨뜨린다).
     */
    planTotal: sum(steps) + (fee.safetyFee ?? 0),
    /*
     * 받은 돈은 ★실수금액이 있으면 그것★이다 — 계획액은 협의로 달라질 수 있다(0034).
     * 옛 기록은 실수금액이 없으므로 계획액을 그대로 쓴다.
     */
    collectedTotal: steps
      .filter((x) => x.state === 'collected')
      .reduce((n, x) => n + (x.collectedAmount ?? x.planAmount ?? 0), 0)
      + safetyFeeCollected(fee),
    cpoCloseDate: admin.cpoCloseDate,
    safetyFee: fee.safetyFee,
    safetyFeeClaimedAt: fee.safetyFeeClaimedAt,
    safetyFeeCollectedAt: fee.safetyFeeCollectedAt,
    /* 표는 장수만 센다 — 파일 목록을 전 현장에 실어 보내면 응답이 통째로 무거워진다 */
    safetyFeeReceiptCount: applies ? admin.safetyFeeReceipts.length : 0,
    /* 장수와 짝이다 — 이것 없이는 반려된 한 장이 표에서 「영수증 1장」으로 선다 */
    safetyFeeReceiptStatus: applies ? admin.safetyFeeReceiptStatus : 'none',
    salesOrg: d.project.salesOrg,
    gcOrg: d.project.gcOrg,
    payoutMilestones: payoutMilestonesFor(r),
    salesPayoutDocsMissing: d.contract.payoutDocsMissing,
    passThrough: pass,
    salesTotal: planOf('영업비'),
    consTotal: planOf('시공비'),
    /*
     * ★한백 몫 = 받을 기성 − 내려줄 지급★ (CLAUDE.md 「돈의 흐름」).
     *
     * 전에는 단가 케이스에 적힌 마진을 그대로 더했다 — ★계획★이다. 그런데 협의로 케이스와
     * 다르게 받는 현장이 있다(익산 예다음아르띠에: 케이스 150만/기인데 실제 190만/기, 22대).
     * 그 차액 40만/기는 협력사 몫이 아니라 ★한백이 더 가져가는 마진★인데, 계획만 세면
     * 장부에 아예 안 나타났다(그 현장만 880만).
     *
     * 이제 받은 차수는 ★실수금액★으로, 아직 안 받은 차수는 계획액으로 센다. 실수금액을
     * 적는 칸은 그 현장 때문에 생겼다(migrations/0034) — 적기만 하면 마진이 따라온다.
     * 점검수수료는 청구액을 적으면 그때부터 한백 몫이다(수금 여부와 무관).
     *
     * ★지금 숫자는 하나도 안 바뀐다★ — 기성 단계의 합은 받는 단가(턴키)와 같게 강제돼
     * 있어서(checkSettlementSteps), 수금이 없으면 이 식이 「마진 × 대수」와 정확히 같다.
     * 프로덕션 173건으로 대조해 전부 일치를 확인했다(2026-09-18).
     */
    marginTotal: steps.reduce(
      (n, x) => n + (x.state === 'collected'
        ? (x.collectedAmount ?? x.planAmount ?? 0)
        : (x.planAmount ?? 0)),
      0
    )
      + (fee.safetyFee ?? 0)
      - planOf('영업비')
      - planOf('시공비'),
    unpricedLines: d.lines.filter((l) => !l.rule).length,
    salesAdjust: sales.adjust,
    salesPaid: sales.paid,
    salesLastPaidAt: sales.lastPaidAt,
    consAdjust: cons.adjust,
    consPaid: cons.paid,
    consLastPaidAt: cons.lastPaidAt,
    salesStep1At: stepAt(d.payoutEntries, '영업비', '1차'),
    salesStep2At: stepAt(d.payoutEntries, '영업비', '2차'),
    consStep1At: stepAt(d.payoutEntries, '시공비', '1차'),
    consStep2At: stepAt(d.payoutEntries, '시공비', '2차'),
    payNote: d.settlement.payNote,
  };
}

/** 회차 지급 기록의 지급일 — 지급 확정(runPayoutBatch)이 남긴 1차·2차 줄에서 읽는다 */
function stepAt(entries: PayoutEntry[], kind: PayoutEntry['kind'], category: '1차' | '2차'): string | null {
  return entries.find((e) => e.kind === kind && e.category === category)?.at ?? null;
}

/**
 * 지급 내역 줄 — 원장에서 송금 대상으로 확정한 지급 한 건이 한 줄이다.
 * 아직 안 나간 몫은 여기서 만들지 않는다 — 잔액은 지급관리(payoutStepsOf)가 센다.
 *
 * ★보는 사람에 따라 줄이 빠진다.★ 영업만 맡은 회사에게 시공비 줄을 주지 않는다.
 * 화면에서 가리는 것이 아니라 여기서 안 만든다 — 서버가 렌더한 값은 브라우저에 통째로 남는다.
 *
 * 조정(자재비·차감…)은 줄이 되지 않는다 — 송금 확정이 아니라 줘야 할 금액의 변화다.
 * 마진·기성은 어느 줄에도 없다. 그것은 한백이 운영사에게서 받는 쪽이고 협력사가 볼 것이 아니다.
 */
/**
 * 지급 계획 줄 — 현장 하나에서 보는 사람 몫(영업비·시공비)만 만든다.
 *
 * 협력사 지급관리(/payouts)가 쓴다. 예전에는 이 줄을 두 길로 만들었다 — 한백은 전 현장
 * 요약(listSettlements)에서, 협력사는 현장마다 상세를 다시 읽어서(N+1). 같은 것을 두
 * 모양으로 조립하면 금액이 갈릴 자리가 생기고, 실제로 그 화면이 죽었다.
 * 이제 저장소가 현장을 한 번 읽고 이 함수를 부른다 — 한백도 협력사도 같은 길이다.
 *
 * 협력사에게 남의 쪽·마진이 안 가는 것은 redactForViewer 가 이미 했다 —
 * 여기서 vis 는 「어느 쪽 줄을 만들 것인가」만 정한다.
 */
export function payoutPlansOf(
  r: ProjectRecord,
  viewer: Viewer,
  rules: RuleMap,
  settles: SettleMap
): PayoutPlanRow[] {
  const detail = toDetail(r, rules, settles);
  const vis = effectiveVisibility(viewer.role, viewer.org, detail.project, viewer.hidePay);
  return payoutsOfDetail(redactForViewer(detail, vis), vis);
}

export function payoutRowsOf(r: ProjectRecord, viewer: Viewer, rules: RuleMap, settles: SettleMap): PayoutRow[] {
  const d = toDetail(r, rules, settles);
  const vis = effectiveVisibility(viewer.role, viewer.org, d.project, viewer.hidePay);

  /*
   * 현장 기본정보 — 거래명세서가 적는다. 라인 여럿을 합친다: 대수는 더하고,
   * 연수·전력인입은 갈리면 여럿을 그대로 둔다(섞여 있다는 사실을 지우지 않는다).
   */
  /*
   * 사업구분은 라인의 교체유형에서 나온다 — 그것이 정본이다(bizTypeOfRepl). 라인에 아직
   * 교체유형이 없으면 현장 대표값으로 내려간다: 접수 직후에는 라인이 비어 있을 수 있다.
   */
  const lineBiz = [...new Set(
    d.lines
      .map((l) => l.replType)
      .filter((v): v is ReplType => v !== null)
      .map(bizTypeOfRepl)
  )];

  const site = {
    bizTypes: lineBiz.length > 0 ? lineBiz : d.project.bizType ? [d.project.bizType] : [],
    termYears: [...new Set(d.lines.map((l) => l.termYears))].sort((a, b) => a - b),
    powerTypes: [...new Set(
      d.lines.map((l) => l.powerType).filter((v): v is '모자분리' | '한전불입' => v !== null)
    )].sort(),
    qty: d.lines.reduce((n, l) => n + l.qty, 0),
  };

  const base = {
    projectId: d.project.id,
    projectName: d.project.name,
    cpo: d.project.cpo,
    site,
  };
  const sides: Array<{ kind: PayoutRow['kind']; org: string | null; show: boolean }> = [
    { kind: '영업비', org: payeeOf(d.project.salesOrg), show: vis.sales },
    { kind: '시공비', org: payeeOf(d.project.gcOrg), show: vis.cons },
  ];

  return sides
    .filter((side) => side.show)
    .flatMap((side) =>
      d.payoutEntries
        .filter((e) => e.kind === side.kind && entryTypeOf(e.category) === '지급')
        .map((e) => ({
          ...base, entryId: e.id, kind: side.kind, org: side.org,
          label: e.category, amount: e.amount, paidAt: e.at, note: e.note,
        }))
    );
}

/** 정체일이 큰 순 — 오래 멈춘 현장이 위로 */
export function byStalled(a: ProjectSummary, b: ProjectSummary): number {
  return b.stalledDays - a.stalledDays;
}

/**
 * 보는 사람에 맞춰 금액을 지운다.
 *
 * ★화면에서 가리는 것으로는 부족하다.★ 서버가 렌더한 데이터는 통째로 브라우저에 실려서,
 * 페이지 소스를 열면 가려둔 값이 그대로 보인다. 실제로 협력사 화면에 마진이 실려 나갔다.
 * 그래서 브라우저로 보내기 전에 이 자리에서 지운다.
 *
 * 기성 계획액도 함께 지운다 — 한백 전용인데 같은 경로로 실려 나간다.
 */
/**
 * 보는 사람 몫만 남긴다.
 *
 * ★한백 전용 묶음(admin)은 지우지 않고 아예 빼낸다.★ 예전에는 금액만 null 로 바꿨는데,
 * 그때 `settlementRule` 이 통째로 새어나갔다 — 규칙 이름이 「환경부 승인 300,000원 →
 * 착공 800,000원 → …」이고 steps.basis.unit 에 전액이 있다(2026-08-22 실측).
 * 값을 지우는 방식은 새 필드가 늘 때마다 지우는 것을 잊는다. 키를 빼면 잊을 자리가 없다.
 *
 * 라인 단가는 남긴다 — 자기 쪽(영업/시공)은 협력사가 알아야 하는 값이고,
 * 남의 쪽과 마진은 null 이 된다(그 값 자체가 안 나간다).
 */
export function redactForViewer(detail: ProjectDetail, vis: Visibility): ProjectDetail {
  const { admin, ...rest } = detail;
  return {
    ...rest,
    // 원가·마진·기성을 보는 사람에게만 그 묶음을 준다
    ...(vis.cost ? { admin } : {}),
    /*
     * ★기성 진행현황은 한백의 것이다★ (한백 지시 2026-09-18) — 운영사에게서 받는 돈
     * 이야기라 협력사에게는 그 탭 자체가 없다. 그런데 진행현황은 admin 묶음이 아니라
     * detail.notes 로 실려 가므로, 빼지 않으면 화면에 안 보이는 채로 페이지 소스에 그대로
     * 나간다(계약 라인의 부담 주체가 그렇게 새던 것과 같은 자리다). 잣대는 마진과 같다.
     */
    notes: vis.cost ? detail.notes : detail.notes.filter((n) => n.scope !== '기성'),
    /*
     * ★협력사 정산관리의 진행현황도 한백의 것이다★ (한백 지시 2026-09-18 「협력사 정산관리
     * 메모 — 우리만 보게해줘」). 회수·상계·단가 정정처럼 우리 사정이 적히는 자리다.
     * 화면에서 가리는 것으로는 부족하다 — 서버가 렌더한 데이터가 브라우저에 통째로 실리므로
     * 여기서 지운다(바로 위 기성 진행현황과 같은 이유·같은 잣대).
     */
    settlement: vis.cost ? detail.settlement : { ...detail.settlement, payNote: null },
    // 원장도 금액이다 — 자기 쪽(영업/시공)이 아닌 줄은 아예 보내지 않는다
    payoutEntries: detail.payoutEntries.filter(
      (e) => (e.kind === '영업비' ? vis.sales : vis.cons)
    ),
    /*
     * 실사 비용은 두 쪽에 같은 금액으로 얹힌다(영업비 − · 시공비 +) — 어느 한 쪽이라도 보면 그 쪽을 세는 데 필요하고, 실사의
     * 비용 내역은 영업사 · 시공팀이 원래 보는 값이다. 정산을 안 보는 계정(영업비도 시공비도 못 봄)에게는 보내지 않는다.
     */
    surveyCharge: vis.sales || vis.cons ? detail.surveyCharge ?? null : null,
    /*
     * 현장 대당 금액을 따로 적었다는 것과 그 사유는 한백의 사정이다 — 협력사는 적용된 대당 금액만 본다(아래 rule).
     * 2차 조기 지급은 날짜는 두고 사유만 지운다 — 날짜는 그 협력사의 돈이 열린 사실이라 지급관리에도 「조기 지급」으로 선다.
     */
    project: vis.cost
      ? detail.project
      : { ...detail.project, salesUnitOverride: null, consUnitOverride: null, unitOverrideNote: null, step2EarlyNote: null },
    lines: detail.lines.map((l) => ({
      ...l,
      rule: l.rule && {
        ...l.rule,
        /* 금액 셋 — 패스스루 현장은 마진을 지우기 전에 시공비에 얹는다(lib/settlement viewerUnitsOf) */
        ...viewerUnitsOf(l.rule, vis, isPassThroughSite(detail.project)),
        /*
         * ★부담 주체도 원가 사정이다★ (한백 지시 2026-09-04, 감사 H5).
         *
         * 금액 셋만 지우고 이 둘은 통과시키고 있었다. 값이 「영업비 차감」·「한백
         * 대납(회수)」·「한백 수령 · 하도급 미지급」이라 우리가 어떻게
         * 떠안고 어디서 빼는지가 그대로 적혀 있다 — 협력사가 자기 현장 상세를 열면
         * 페이지 소스(RSC 페이로드)에 실려 나갔다(실측: 계약 라인 148개).
         * 화면에는 원래 안 나오는 칸인데(폼이 늘 null 을 보낸다) 데이터만 계속 갔다.
         *
         * 원가를 보는 눈(vis.cost)에만 준다 — 마진과 같은 잣대다.
         */
        supervisionBearer: vis.cost ? l.rule.supervisionBearer : null,
        safetyFeeBearer: vis.cost ? l.rule.safetyFeeBearer : null,
        /*
         * 프로모션 연장 차감은 가리지 않는다(한백 확인 2026-08-22) — 협력사도 봐야 하는
         * 조건이다. 새 금액 칸을 더할 때 가려야 하는 것이면 여기 한 줄이 필요하고,
         * 타입은 그것을 안 잡아준다(number 는 number|null 에 대입된다) —
         * `npm run check:leak` 의 값 검사가 잡는다.
         */
      },
    })),
  };
}
