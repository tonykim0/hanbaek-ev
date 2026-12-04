/**
 * 시공 진행현황의 흐름과 전이 조건.
 *
 * 상태를 자유롭게 바꿀 수 있게 두면 화면이 실제 현장과 어긋난다.
 * 「설치완료인데 설치완료 사진이 없는 현장」 같은 것이 생기고, 그때 무엇이 진짜인지
 * 알 방법이 없어진다. 그래서 넘어가는 데 필요한 것을 여기 한 곳에 못 박는다.
 *
 * 조건이 없는 상태는 사람이 판단하는 것이다 — 없는 규칙을 만들어 넣지 않는다.
 *
 * 착공·준공마감은 상태가 아니라 날짜다. 기성 트리거가 실착공일·준공마감일에서 직접
 * 판정하므로(lib/settlement.ts) 같은 사실을 상태로 한 번 더 두지 않는다.
 */
import type { BizType, Court, CpoName, PowerType, ProcessInfo, ProjectDocument, ProcessStatus } from '@/types/project';
import { processDocsFor, type ProcessDocKey } from '@/lib/doc-rules';
import { PROCESS_STATUSES, subsidized } from '@/types/project';
import { canWrite, isHanbaek, normalizeOrg, type Role } from '@/lib/roles';

/**
 * 없는 것 하나.
 *
 * `key` 는 화면이 「이건 지금 내가 선언할 것이라 뺀다」를 가릴 때 쓰고(advanceBlockers),
 * `label` 은 사람에게 그대로 나간다.
 */
export interface Blocker {
  key: string;
  label: string;
}

/**
 * 그 칸에 들어가려면 무엇이 있어야 하나 — ★없는 것만★ 담아 돌려준다.
 *
 * ★「됐나(boolean)」가 아니라 목록인 이유★ (2026-08-27) — 예전에는 `met: () => boolean` 과
 * 사람이 읽는 `need` 문자열이 따로 있었고, 화면(ConstructionTab 의 진행 단추)이 같은 조건을
 * 한 번 더 손으로 적었다. 두 벌이니 어긋났다: 충전기 발주 조건을 넣을 때 모뎀 발주 수량을
 * 화면 쪽에만 빠뜨렸다(2026-08-26). 목록으로 돌려주면 화면은 판정하지 않고 첫 항목만 적는다.
 */
export type StatusGate = (process: ProcessInfo, ctx: GateContext) => Blocker[];

/**
 * 게이트가 보는 현장 사정 — 공정의 값이 아니라서 따로 받는다.
 *
 * ProcessInfo 에 끼워 넣지 않는다: 그것은 「이 현장의 공정이 어디까지 갔나」이고
 * 사업구분은 계약의 값이다. 섞어 두면 다음 사람이 공정 화면에서 사업구분을 고치려 든다.
 */
export interface GateContext {
  /**
   * 환경부 보조 사업인가 (types/project subsidized).
   *
   * ★자체투자·연동은 환경부 승인도 대기번호도 없다★ (한백 2026-08-28) — 그런데
   * 「충전기 발주」가 승인일을 요구해서 자체투자 17건 중 16건이 행위신고에 갇혀 있었다
   * (전남 무안 전남개발공사에서 나왔다). 없는 서류를 기다리게 두면 안 넘어간다.
   */
  subsidized: boolean;
  /**
   * 준공에 받는 서류가 현장마다 갈린다 — 전기안전관리자 선임신고증명서는 한전불입만이다.
   * 어느 서류를 받는지는 doc-rules 의 정의가 정하고(processDocsFor), 여기는 그 판정에
   * 필요한 현장 사정을 실어 나른다.
   */
  powerType: PowerType | null;
  bizType: BizType | null;
  /** 운영사 — 전기안전점검수수료 영수증을 받는 곳이 갈린다(lib/settlement SAFETY_FEE_CPOS) */
  cpo: CpoName | null;
}

/**
 * 현장에서 게이트 사정을 뽑는다 — 부르는 자리마다 손으로 세면 판정이 갈린다.
 * 게이트를 부르는 모든 자리가 이것을 거친다(저장소 · 요약 · 시공 탭).
 */
export function gateContextOf(
  project: { bizType: BizType | null; powerType?: PowerType | null; cpo?: CpoName | null }
): GateContext {
  return {
    subsidized: subsidized(project.bizType),
    powerType: project.powerType ?? null,
    bizType: project.bizType,
    cpo: project.cpo ?? null,
  };
}

/** 없는 것만 남긴다 — 조건마다 `조건 && {key,label}` 로 적고 여기서 거른다 */
const missing = (list: Array<Blocker | false | null | undefined>): Blocker[] =>
  list.filter((b): b is Blocker => Boolean(b));

const docApproved = (process: ProcessInfo, key: string): boolean =>
  process.docs.some((d) => d.kind === key && (d.status === 'uploaded' || d.status === 'approved'));

/**
 * 상태별 전이 조건 (2026-08-19 한백 확인).
 *
 * Record 로 선언했으므로 상태를 추가하면 여기서 컴파일이 깨진다 —
 * 조건을 정하지 않은 상태가 조용히 생기는 것을 막는다.
 */
export const STATUS_GATES: Record<ProcessStatus, StatusGate | null> = {
  '계약완료': null,   // 서류·단가가 다 차고 한백이 확인하면 여기서 시작한다
  /*
   * 우리가 운영사에 계약서를 냈는가. 우리가 하는 일이라 통보를 기다릴 것이 없다.
   *
   * 낸 뒤로는 운영사 쪽이 알아서 승인·접수하고(형식이다), 환경부 대기번호가 나오기를
   * 기다린다. 이 칸이 없던 동안은 「안 낸 현장」과 「내고 환경부를 기다리는 현장」이
   * 계약완료에 같이 있었다 — 그 둘은 할 일이 다르다.
   *
   * ★조건이 없다 — 넘기는 것이 곧 선언이다(한백 지시 2026-08-25).★
   * 「제출 체크」를 조건으로 두었더니 같은 사실을 두 번 말해야 했다: 상세에서 체크해야
   * 보드에 넘기기가 뜨고, 그걸 또 눌러야 옮겨졌다. 다른 게이트는 밖에서 오는 값을
   * 지킨다(환경부 승인일·착공일) — 이 칸만은 우리 선언이라 지킬 바깥 사실이 없다.
   * 한 화면에 같은 값을 두 번 두지 않는다(화면 규칙 5).
   *
   * 낸 날은 저장소가 넘길 때 찍는다(cpoSubmitDate) — 화면은 제출됨/미제출만 보여준다.
   */
  '계약서 제출': null,
  /*
   * ★환경부 승인일이 있어야 선다★ (한백 지시 2026-11-17 「기후부 승인 단계를 하나 더 — 행위신고 전에」).
   * 승인일은 한백만 적는 칸이고(HANBAEK_ONLY_PROCESS_FIELDS), 적는 것이 곧 이 칸으로 오는 일이다 —
   * 「계약서 제출」에 서 있으면 저장소가 그 자리에서 옮긴다(store/process followApproval). 지우면 되돌아간다.
   * 자체투자·기설치 연동은 이 칸을 안 지나므로(stepsOf) 여기서 묻지 않는다 — 그래도 한 번 더 가른다.
   */
  '기후부 승인': (p, ctx) => missing([
    ctx.subsidized && !p.envApprovalDate && { key: 'envApprovalDate', label: '기후부 승인일 (한백 입력)' },
  ]),
  // 승인이 났으면(자체투자는 계약서를 냈으면) 시작할 수 있다 — 행위신고 접수를 언제 넣을지는 시공팀 판단이라 조건이 없다
  '행위신고': null,
  /*
   * 환경부 승인일과 행위신고 완료 체크 — 둘 다 있어야 한다 (그 한 칸이 운영사
   * 시공승인도 겸한다, 한백 2026-08-27).
   * 행위신고는 승인을 기다리는 동안 미리 해놓는 일이고(1~2주), 끝나지 않았으면
   * 시공을 시작할 수 없다(한백 확인). 파일이 있다고 통과가 아니라 사람이 완료를 선언한다.
   */
  '충전기 발주':
    /*
     * 행위신고는 ★했거나 대상이 아니거나★ 둘 중 하나면 된다 (한백 지시 2026-08-26).
     * 신고 없이 시공으로 가는 현장이 있는데, 그 현장이 「완료」밖에 없으면 안 한 일을
     * 했다고 체크해야 넘어갔다 — 두 값을 따로 두고 여기서 합친다(types notifySkippedAt).
     * 화면은 「대상 여부」를 먼저 고르게 하고, 대상이면 신고일·파일이 다 차야 진행
     * 단추가 열린다(ConstructionTab 의 advance).
     */
    /*
     * 환경부 승인일 한 칸이 운영사 시공승인도 겸한다 (한백 2026-08-27) —
     * 전에는 cpoApprovalDate 를 봤다. 두 날짜를 같은 날로 보기로 했고, 남은 칸이
     * envApprovalDate 다(기성 트리거의 근거이자 한백 전용 칸).
     */
    (p, ctx) => missing([
      // 자체투자·연동에는 환경부 승인이 없다 — 없는 것을 기다리게 두지 않는다
      ctx.subsidized && !p.envApprovalDate && { key: 'envApprovalDate', label: '기후부 승인일 (한백 입력)' },
      !p.notifyDoneAt && !p.notifySkippedAt
        && { key: 'notifyDoneAt', label: '행위신고 대상 여부' },
    ]),
  /*
   * ★발주와 수령을 두 칸으로 갈랐다★ (한백 지시 2026-08-26) — 한 칸에 두면 차례를 넘길
   * 자리가 없다. 발주는 한백이 하고 수령은 현장이 확인하는데, 같은 칸에 있으면 「누가
   * 다음 일을 하는가」가 칸으로 드러나지 않았다.
   *
   * 그래서 조건도 한 칸씩 내려왔다: 수령 칸에 들어가는 조건은 발주가 끝난 것이고,
   * 착공 칸에 들어가는 조건은 수령이 끝난 것이다. 착공일은 착공 칸에서 적는다.
   *
   * ★충전기 출고일은 조건이 아니다★ (2026-12-05 직원 요청 「충전기출고일이 공란이어도 다음단계 갈 수 있도록」) —
   * 출고일은 운영사·제조사에게서 늦게 오거나 안 오는 날짜라, 그것을 기다리느라 수령으로 못 넘어갔다.
   * 칸은 그대로 두고 적으면 남는다(기록만).
   */
  '충전기 수령': (p) => missing([
    !p.chargerOrderDate && { key: 'chargerOrderDate', label: '충전기 발주일' },
    !p.chargerModelId && { key: 'chargerModelId', label: '충전기 모델' },
    p.chargerOrderQty == null && { key: 'chargerOrderQty', label: '충전기 발주 수량' },
    p.modemOrderQty == null && { key: 'modemOrderQty', label: '모뎀 발주 수량' },
  ]),
  /*
   * 충전기가 현장에 왔다 — 수령 완료 체크가 그 선언이다.
   *
   * ★기설치 연동은 그 선언을 찍을 자리가 없다★ — 수령 칸을 안 지난다(stepsOf). 그래서
   * 그 사업구분에는 앞 칸인 행위신고의 선언을 묻는다. 조건을 아예 비우지 않는 이유는
   * 신고도 안 한 현장이 착공에 서면 안 되기 때문이다.
   */
  '착공': (p, ctx) => missing(
    ctx.bizType === '기설치 연동'
      ? [!p.notifyDoneAt && !p.notifySkippedAt
          && { key: 'notifyDoneAt', label: '행위신고 대상 여부' }]
      : [!p.chargerDoneAt && { key: 'chargerDoneAt', label: '충전기 수령 완료' }]
  ),
  // 공사가 돌았다 — 착공일은 착공 칸에서 적고, 설치 사진과 완료 선언이 이 칸을 연다
  '개통 및 통신확인': (p) => missing([
    !p.startActualDate && { key: 'startActualDate', label: '착공일' },
    !docApproved(p, 'photoDone') && { key: 'photoDone', label: '설치완료 사진' },
    !p.installConfirmedAt && { key: 'installConfirmedAt', label: '설치 완료 선언' },
  ]),
  /*
   * ★개통 조건이 여기로 왔다★ (한백 지시 2026-08-31, 「개통완료」 칸을 걷으면서).
   * 개통 상자가 이 칸을 곧바로 열므로, 개통완료가 지키던 조건(통신완료일·개통 완료 선언)을
   * 이 칸이 대신 지킨다 — 같이 걷으면 개통도 안 한 현장이 준공서류로 넘어간다.
   *
   * ★들어오는 조건에서 「설치완료확인서(환경부)」를 뺐다.★ 2026-08-27 에 그것을 접수의
   * 표지로 삼았는데, 그 서류를 올리는 자리가 ★이 칸 안★이다 — 앞 칸(개통완료)이 있을
   * 때는 거기 서서 올릴 수 있었지만, 그 칸을 걷으면 들어가야 올릴 수 있고 올려야
   * 들어가는 교착이 된다. 준공서류가 다 왔는지는 ★나갈 때★ 이미 지킨다
   * (CHECK_REQUIRES.completionSubmitAt → missingCompletionDocs). 한 사실을 두 번 막지 않는다.
   */
  '준공서류 접수/검토': (p) => missing([
    !p.commDoneDate && { key: 'commDoneDate', label: '통신완료일' },
    !p.openDoneAt && { key: 'openDoneAt', label: '개통 완료 선언' },
  ]),
  /*
   * 검토 결과 보완이 필요하다는 한백의 판단.
   *
   * ★「준공서류 제출 완료」 선언을 요구하지 않는다★ (한백 지시 2026-08-31). 그전에는
   * 시공사가 다 냈다고 선언해야만 반려할 수 있었다 — 잘못된 서류가 이미 올라와 있어도
   * 선언 전에는 한백이 아무 말도 못 하고, 선언을 안 하고 두면 그대로 멈춰 있었다.
   * ★반려는 언제든, 승인은 다 낸 뒤에★ 다 — 검수를 「예외를 걸러내는 방식」으로 둔 것과
   * 같은 결이다(제출된 것은 기본이 통과, 문제 있는 것만 돌려보낸다).
   *
   * 대신 개통 조건은 지킨다 — 개통도 안 한 현장을 준공보완에 세울 이유가 없다.
   */
  '준공보완': (p) => missing([
    !p.commDoneDate && { key: 'commDoneDate', label: '통신완료일' },
    !p.openDoneAt && { key: 'openDoneAt', label: '개통 완료 선언' },
  ]),
  /*
   * ★준공서류가 다 와야 준공한다★ (한백 지시 2026-09-04, 감사에서 나온 구멍).
   *
   * 여기가 null 이었다. 준공서류를 세는 자리는 「준공서류 제출 완료」 선언 하나뿐인데
   * (CHECK_REQUIRES.completionSubmitAt), ★상태를 직접 옮기는 길은 그 선언을 안 지난다★ —
   * 보드의 「넘기기」, 표의 단계 고르기, 스테퍼가 전부 canEnter 만 본다. 개통완료 칸이
   * 있던 동안은 그 칸이 중간에서 막았는데 걷어내면서(0048) 길이 뚫렸다: 준공서류
   * 0장인 현장을 두 번 눌러 준공완료로 보낼 수 있었고, 그 순간 completeDoneAt 이
   * 찍혀 ★영업비·시공비 2차 지급(30%)이 열렸다★(lib/settlement payoutReleaseOf).
   *
   * 선언(completionSubmitAt)은 요구하지 않는다 — 그것은 접수/검토로 ★들어오는★ 길이고
   * 여기서 지킬 것은 서류 그 자체다. 선언까지 걸면 시공사가 안 누른 채 서류만 다 온
   * 현장을 한백이 못 넘긴다. 이관 현장은 옛 한 칸으로 갈음된다(missingCompletionDocs).
   */
  '준공완료': (p, ctx) =>
    missing(missingCompletionDocs(p, ctx).map((name) => ({ key: 'completionDocs', label: name }))),
};

/**
 * 환경부 승인일을 지울 수 있나 — 안 되면 그 까닭 (한백 지시 2026-11-17 「승인일 잘못 입력해서 승인나지 않았는데
 * 취소해야할 경우가 있어」). 저장소가 저장 전에 묻는다(store/process — 승인 취소).
 *
 * 승인일은 두 가지를 연다: 「기후부 승인」 뒤의 단계와 기성의 「환경부 승인」 차수(lib/settlement triggerDate).
 * 그 둘이 이미 움직였으면 날짜만 지워서는 안 된다 —
 *   · 행위신고 뒤로 간 현장: 승인 없이 지나간 현장이 남는다(canEnter 는 지나온 자리를 다시 묻지 않는다).
 *     단계를 먼저 「기후부 승인」까지 되돌린다. 자체투자·기설치 연동은 승인이 조건이 아니라 묻지 않는다.
 *   · 그 차수를 청구했거나 수금한 현장: 조건이 사라진 청구·수금이 남아 미수금이 거짓이 된다. 그쪽을 먼저 되돌린다.
 * 날짜를 ★고치는★ 것은 여기 오지 않는다 — 잘못 적은 날을 바로잡는 길은 늘 열려 있다.
 */
export function approvalCancelBlock(
  cur: ProcessStatus,
  ctx: Pick<GateContext, 'subsidized'>,
  steps: ReadonlyArray<{ no: number; trigger: string; state: string }>
): string | null {
  if (ctx.subsidized && statusIndex(cur) > statusIndex(APPROVED_STATUS)) {
    return `이미 ${cur} 까지 진행돼 기후부 승인일을 지울 수 없습니다 — 단계를 ${APPROVED_STATUS} 까지 먼저 되돌리세요.`;
  }
  const used = steps.find((st) => st.trigger === '환경부 승인' && (st.state === 'claimed' || st.state === 'collected'));
  if (!used) return null;
  return used.state === 'collected'
    ? `기성 ${used.no}차(기후부 승인)를 이미 수금했습니다 — 수금과 청구를 먼저 되돌려야 승인일을 지울 수 있습니다.`
    : `기성 ${used.no}차(기후부 승인)를 이미 청구했습니다 — 청구를 먼저 취소해야 승인일을 지울 수 있습니다.`;
}

/**
 * 저장된 문자열을 진행현황으로 좁힌다.
 *
 * 상태 목록이 바뀌면 DB 에는 이제 없는 값이 남는다. 그걸 그대로 통과시키면
 * 그 현장은 보드의 어느 칸에도 속하지 않아 화면에서 조용히 사라진다.
 * 사라지는 것보다 첫 칸에 서 있는 편이 낫다 — 눈에 보이면 고칠 수 있다.
 */
export function asProcessStatus(value: string | null | undefined): ProcessStatus {
  const now = LEGACY_STATUS[value ?? ''] ?? value;
  return (PROCESS_STATUSES as readonly string[]).includes(now ?? '')
    ? (now as ProcessStatus)
    : PROCESS_STATUSES[0];
}

/**
 * 이름이 바뀐 칸의 옛 저장값 — 읽을 때 지금 이름으로 받는다.
 *
 * 저장값은 마이그레이션이 옮기지만(0133), 마이그레이션은 새 코드보다 먼저 돈다 — 그 사이 1~2분은 옛 코드가 살아 있어
 * 옛 이름으로 다시 적을 수 있다. 그 줄을 「모르는 값」으로 보면 현장이 공정 맨 앞(계약완료)으로 튕긴다.
 */
const LEGACY_STATUS: Record<string, ProcessStatus> = {
  '운영사 계약서 제출': '계약서 제출',
};

export function statusIndex(status: ProcessStatus): number {
  return PROCESS_STATUSES.indexOf(status);
}

/* ── 사업구분마다 지나는 칸이 다르다 ──────────────────────────────────
 * (한백 지시 2026-09-07 「기설치 연동은 환경부 승인부터 착공까지 내용이 없다」)
 *
 * 칸 목록(PROCESS_STATUSES)은 하나다 — 사업구분마다 목록을 따로 두면 보드·할 일·
 * 게이트가 두 벌이 된다. 대신 현장마다 ★지나는 칸의 부분집합★을 고른다. 두 흐름 다
 * 같은 순서로 올라가므로 한 줄기로 표현된다:
 *
 *   환경부        계약서 제출 → 기후부 승인 → 행위신고 → 발주 → 수령 → 착공 → 개통 → 준공…
 *   자체투자      계약서 제출 →              행위신고 → 발주 → 수령 → 착공 → 개통 → 준공…
 *   기설치 연동   계약서 제출 →              행위신고 →              착공 → 개통 → 준공…
 *
 * 「다음 칸」을 +1 로 세지 않는 이유가 이것이다 — 건너뛰는 칸이 있으면 +1 이 없는 칸을
 * 가리킨다. 이웃은 nextStatusOf·prevStatusOf 로만 구한다.
 */

/**
 * 기설치 연동이 지나지 않는 칸 — ★충전기가 이미 깔려 있다★.
 *
 * 발주·수령만이다. ★착공은 남는다★ (한백 정정 2026-09-07) — 전기사용신청이 그 칸의
 * 설치 상자에서 이뤄진다(전기사용신청 접수증). 전기안전점검도 새 칸이 아니다:
 * 준공서류 칸의 사용전점검/검사 필증이 그것이다. 절차를 칸으로 새로 만들었다가 걷었다 —
 * 이미 있는 자리에 있는 일을 칸으로 또 세우면 같은 일을 두 번 적게 된다.
 */
const NOT_FOR_LINK: readonly ProcessStatus[] = ['충전기 발주', '충전기 수령'];

/**
 * ★앞으로 가는 길에 없는 칸★ — 반려로만 들어가고 서류를 고치면 나온다
 * (한백 확인 2026-09-08 「준공서류 접수/검토에서 반려된 준공보완이야. 준공서류가 다
 * 완료되어야만 준공완료로 넘어가」).
 *
 * 목록에서는 준공서류 접수/검토 바로 다음 자리에 있지만 정상 걸음이 아니다 — 한백의
 * 검토 판정이 보내는 갈래이고, 반려가 다 풀리면 저장소가 접수/검토로 되돌린다
 * (lib/data/store/docs.ts). 그래서 「다음 칸」을 셀 때 건너뛴다: 접수/검토에 선 현장의
 * 다음은 ★준공완료★이고, 카드도 그 칸의 조건(준공서류 여섯)을 적어야 한다.
 *
 * stepsOf 에서는 빼지 않는다 — 반려로 실제로 들어가는 칸이라 canEnter 가 허락해야 한다.
 */
const BRANCH_ONLY: readonly ProcessStatus[] = ['준공보완'];

/**
 * 기후부(환경부) 승인이 난 자리 — 환경부 사업만 지난다 (한백 지시 2026-11-17).
 *
 * ★자체투자·기설치 연동은 받을 승인이 없다★ (types/project subsidized) — 그 현장은 「계약서 제출」에서 바로 행위신고로 간다.
 * 칸을 세워 두면 없는 승인을 기다리는 자리가 된다(자체투자 16건이 「충전기 발주」의 승인일 조건에 갇혔던 것과 같은 일).
 */
export const APPROVED_STATUS = '기후부 승인' as const satisfies ProcessStatus;

/** 이 현장이 지나는 칸 — 순서는 PROCESS_STATUSES 그대로다 */
export function stepsOf(ctx: Pick<GateContext, 'bizType'>): ProcessStatus[] {
  const link = ctx.bizType === '기설치 연동';
  const approval = subsidized(ctx.bizType);
  return PROCESS_STATUSES.filter(
    (st) => !(link && NOT_FOR_LINK.includes(st)) && !(st === APPROVED_STATUS && !approval)
  );
}

/** 이 현장에서 그 칸 다음 — 없으면 null(마지막) */
export function nextStatusOf(cur: ProcessStatus, ctx: Pick<GateContext, 'bizType'>): ProcessStatus | null {
  /* 갈래 칸은 「다음」이 될 수 없다 — 지금 그 칸에 서 있는 경우는 뺀다(나가는 길이 필요하다) */
  const steps = stepsOf(ctx).filter((st) => st === cur || !BRANCH_ONLY.includes(st));
  const i = steps.indexOf(cur);
  /* 안 지나는 칸에 서 있으면(옛 데이터·사업구분 변경) 전역 순서에서 다음을 찾는다 */
  if (i < 0) return steps.find((st) => statusIndex(st) > statusIndex(cur)) ?? null;
  return steps[i + 1] ?? null;
}

/** 이 현장에서 그 칸 앞 — 없으면 null(처음) */
export function prevStatusOf(cur: ProcessStatus, ctx: Pick<GateContext, 'bizType'>): ProcessStatus | null {
  const steps = stepsOf(ctx).filter((st) => st === cur || !BRANCH_ONLY.includes(st));
  const i = steps.indexOf(cur);
  if (i < 0) return [...steps].reverse().find((st) => statusIndex(st) < statusIndex(cur)) ?? null;
  return i > 0 ? steps[i - 1] : null;
}

/**
 * 계약 서류가 잠기는 자리 — ★운영사에 계약서를 낸 뒤★ (한백 지시 2026-08-29).
 *
 * 낸 서류가 정본이다. 그 뒤에 협력사가 파일을 갈아 끼우면 운영사가 들고 있는 것과 우리
 * 화면이 달라지고, 무엇을 냈는지 아무도 답할 수 없게 된다. 한백은 계속 바꿀 수 있다 —
 * 운영사가 반려해 다시 내는 길이 있어야 하고, 그때 고치는 것은 한백의 일이다.
 */
export const CONTRACT_DOCS_LOCK_AT: ProcessStatus = '계약서 제출';

/**
 * 계약 서류(계약 묶음·기설치 조사)를 지금 바꿀 수 있나.
 *
 * 공정 서류는 이 잠금과 무관하다 — 시공사가 착공 뒤에도 계속 올리는 것들이다.
 * 판정을 한 곳에 두는 이유: 저장소가 막고 화면이 그 판정으로 단추를 감춘다. 두 벌이면
 * 「단추는 있는데 눌리지 않는」 자리가 생긴다.
 */
export function canChangeContractDocs(
  role: Role,
  status: ProcessStatus,
  /**
   * 계약이 확인된 상태인가. ★반려·보완요청이 걸리면 풀린다★ — 저장소가
   * contractConfirmedAt 을 null 로 만든다(applyAskSideEffects).
   *
   * 안 주면 확인된 것으로 본다 — 빠뜨렸을 때 열리는 쪽이 아니라 잠기는 쪽이어야 한다.
   */
  contractConfirmed = true,
  /**
   * 그 칸이 비어 있는가(파일 0장). ★빈 칸은 잠근 뒤에도 채울 수 있다★ (한백 지시
   * 2026-09-03 「행위신고로 넘어가서 계약서류에 파일업로드 안 된 곳에는 업로드하게」).
   *
   * 잠금의 근거는 「낸 서류가 정본이다」— 운영사가 들고 있는 것과 우리 화면이 갈리면
   * 안 된다는 것이다. 빈 칸은 낸 것이 없어 그 근거가 미치지 않는다: 채우는 것은
   * 정본을 바꾸는 게 아니라 없던 것을 더하는 것이다(선택·조건부 서류가 뒤늦게 온다).
   * 한번 채우면 그 칸도 잠긴다 — 잘못 올린 것은 한백이 지운다.
   *
   * 안 주면 차 있는 것으로 본다 — 빠뜨렸을 때 잠기는 쪽이어야 한다(위와 같은 이유).
   */
  slotEmpty = false
): boolean {
  if (!canWrite(role)) return false;
  if (isHanbaek(role)) return true;
  /*
   * ★고쳐 오라고 해 놓고 고칠 자리를 잠가 두지 않는다★ (한백 지적 2026-08-31
   * 「협력사에 반려해서 보완요청했는데 협력사는 파일 추가가 안 돼」).
   *
   * 잠금의 근거는 「낸 서류가 정본이다」인데, 우리가 반려했다는 것은 스스로 「그것은
   * 정본이 아니다」라고 한 것이다 — 근거가 사라진 자리에 자물쇠만 남아 있었다.
   * 반려는 공정 단계를 건드리지 않아서(계약 확인만 푼다) 단계로만 재면 계속 잠겨 있다.
   * 프로덕션 실측(2026-08-31): 그렇게 갇힌 현장이 2건이었다.
   *
   * ★이 검사가 아래 착공 검사보다 앞에 온다★ — 확인이 없다는 것은 계약이 다시 열렸다는
   * 뜻이고(deriveStage 가 intake 로 유도해 현장이 계약 보드로 내려간다), 그때 협력사가
   * 고치는 것이 맞다. 착공 뒤라도 한백이 「확인 취소」를 누르면 그렇게 된다 — 이 줄이
   * 뒤에 있으면 계약보완 칸에 선 현장을 협력사가 못 고치는 새 교착이 생긴다(반박 검토
   * 2026-09-05 에서 걸림). 착공 뒤 반려는 확인을 지우지 않으므로(applyReviewSideEffects)
   * 보통은 아래 착공 검사가 그대로 문을 닫는다.
   */
  if (!contractConfirmed) return true;
  /*
   * ★착공 뒤에는 협력사가 계약 서류를 못 바꾼다★ (한백 지시 2026-09-05 「착공 뒤에는
   * 협력사 수정 없이 우리만 수정할 수 있고, 필요하면 서류만 따로 받아서 올리는 방식으로」).
   *
   * 그 전에 한 번 다른 길을 갔다(2026-09-04 아침): 착공 뒤 반려된 칸을 협력사가 다시
   * 올릴 수 있게 「반려된 칸」 예외를 넣었다. 그런데 그 예외는 첫 장을 넣는 순간 사라져
   * (칸이 「제출됨」이 되므로) 두 장짜리 스캔이 반쪽으로 잠겼다(감사 M12). 예외를 더
   * 정교하게 만드는 대신 한백이 문을 닫기로 했다 — 공사가 도는 현장의 서류는 한백이
   * 받아서 올린다. 빈 칸 예외도 여기서 같이 닫힌다 — 착공 전 구간에서만 산다.
   */
  if (statusIndex(status) >= statusIndex(PARTNER_DOCS_CLOSED_AT)) return false;
  if (slotEmpty) return true;
  return statusIndex(status) < statusIndex(CONTRACT_DOCS_LOCK_AT);
}

/**
 * 협력사의 계약 서류 손이 완전히 닫히는 자리 — ★착공★ (한백 지시 2026-09-05).
 *
 * 운영사 제출(CONTRACT_DOCS_LOCK_AT)부터 여기까지는 예외가 있다(확인이 풀린 칸·빈 칸).
 * 여기서부터는 없다 — 공사가 도는 현장의 서류는 한백이 받아서 올린다. 반려도 협력사에게
 * 공을 넘기지 않는다(store/docs applyReviewSideEffects).
 */
export const PARTNER_DOCS_CLOSED_AT: ProcessStatus = '착공';

/**
 * 못 바꾸는 이유 — 저장소와 화면이 같은 문장을 쓴다. 구간에 따라 말이 다르다:
 * 착공 전에는 「빈 칸에는 올릴 수 있다」가 참이고, 착공 뒤에는 「한백에 보내라」가 답이다.
 * 한 문장으로 뭉치면 협력사가 안 되는 길을 시도하거나(착공 뒤 빈 칸) 되는 길을 모른다.
 */
export function contractDocsLockedWhy(status: ProcessStatus): string {
  return statusIndex(status) >= statusIndex(PARTNER_DOCS_CLOSED_AT)
    ? '착공 뒤로는 협력사가 계약 서류를 바꿀 수 없습니다 — 고칠 서류가 있으면 한백에 파일을 보내주세요. 한백이 올립니다.'
    : '운영사에 계약서를 낸 뒤로는 이미 낸 서류를 바꿀 수 없습니다 — 빈 칸에는 올릴 수 있고, 고칠 것이 있으면 진행현황에 남겨주세요.';
}

/**
 * 지금 넘어갈 수 있는 상태들.
 *
 * 보드가 카드를 끌기 전에 놓을 수 없는 칸을 미리 흐리게 하려고 쓴다 —
 * 끌어다 놓고 나서 거절당하는 것보다 못 놓는다는 걸 먼저 보여주는 편이 낫다.
 */
export function entryOkOf(process: ProcessInfo, ctx: GateContext): ProcessStatus[] {
  /*
   * ★그 현장이 지나는 칸만 후보다★ (검증에서 나온 구멍) — 전역 목록을 걸렀더니 기설치
   * 연동의 후보에 「충전기 발주·수령」이 들어갔다(연동은 환경부 승인을 안 물어 그 칸의
   * 게이트가 통과한다). 보드·표가 이 목록으로 고를 수 있는 칸을 그리므로, 건너뛰어야
   * 할 칸이 고를 수 있는 자리로 제시됐다.
   */
  return stepsOf(ctx).filter((s) => canEnter(s, process, ctx).ok);
}

/**
 * 이 상태로 넘어갈 수 있는가. 막고 있는 조건을 함께 돌려준다.
 *
 * ★그 상태의 조건만 보지 않는다.★ 지금 자리에서 목표까지 건너는 단계의 조건을 전부 본다.
 * '준공보완'·'준공' 처럼 조건이 없는 상태로 곧장 건너뛰면 「준공서류가 없는 준공」이
 * 만들어진다 — 표·보드에서 단계를 직접 고를 수 있게 되면서 실제로 열린 구멍이다.
 *
 * ★지금 서 있는 자리까지는 지난 것으로 친다.★ 처음부터 전부 검사했더니, 이미
 * 접수/검토에 서 있는 현장이 옛 칸(계약서 제출 체크 등)이 비어 있다고 준공으로 못
 * 갔다 — 시드·이관 데이터는 단계가 값보다 앞서 있을 수 있고, 그 자리는 사람이
 * 이미 통과시킨 것이다.
 *
 * 되돌리는 것은 막지 않는다 — 뒤 단계에서 앞 단계로 내려오는 길은 늘 열려 있다.
 */
export function canEnter(
  status: ProcessStatus,
  process: ProcessInfo,
  ctx: GateContext
): { ok: true } | { ok: false; blockedBy: string } {
  const from = statusIndex(process.status);
  const to = statusIndex(status);
  /*
   * ★안 지나는 칸은 앞으로든 뒤로든 목표가 될 수 없다★ — 전에는 이 검사가 to <= from
   * 단축 뒤에 있어서, 뒤로 가는 길로는 건너뛰는 칸에 세울 수 있었다(2026-09-07 검증).
   * 화면은 그 칸을 안 내밀지만 상태 라우트는 열 개 중 아무 값이나 받는다.
   */
  if (!stepsOf(ctx).includes(status)) {
    return { ok: false, blockedBy: `${status} 는 이 사업구분이 지나지 않는 단계입니다` };
  }
  if (to <= from) return { ok: true };
  /*
   * ★그 현장이 지나는 칸만 묻는다★ (한백 지적 2026-09-07 뒤 검증에서 나온 구멍).
   *
   * 전에는 PROCESS_STATUSES 를 그대로 잘라서, 기설치 연동 현장이 행위신고에서 착공으로
   * 가려 하면 건너뛰는 칸(충전기 발주·수령)의 게이트까지 물었다 — 이미 깔린 충전기라
   * 없는 발주일·출고일·모델·수량을 요구해 앞으로 갈 길이 아예 없었다. 상태를 옮기는
   * 모든 길이 이 판정을 지나므로(setProcessStatus·advanceAfterCheck·스테퍼·보드) 우회로도
   * 없었다. 표준 흐름에서는 stepsOf 가 전역 목록과 같아 한 글자도 안 바뀐다.
   */
  /*
   * 갈래 칸(준공보완)은 지나는 길에 없다 — 목표일 때만 그 게이트를 묻는다.
   * 안 그러면 접수/검토 → 준공완료 로 갈 때 반려 칸의 조건이 길을 막는 것처럼 보인다.
   */
  const steps = stepsOf(ctx).filter((st) => st === status || !BRANCH_ONLY.includes(st));
  for (const st of steps.filter((x) => statusIndex(x) > from && statusIndex(x) <= to)) {
    const blockers = STATUS_GATES[st]?.(process, ctx) ?? [];
    if (blockers.length > 0) {
      return { ok: false, blockedBy: blockers.map((b) => b.label).join(' · ') };
    }
  }
  return { ok: true };
}

// ── 공정 입력 권한 ──────────────────────────────────────────────
/**
 * 한백만 적는 공정 칸.
 *
 * 나머지 날짜·메모는 그 현장의 시공사가 직접 적는다 — 실착공·설치완료는 현장이 아는
 * 값이라, 잠겨 있으면 전화·카톡으로 받아 한백이 대신 적게 된다. 이 플랫폼으로 소통하는
 * 것이 양사의 목적이므로(노션 공정관리의 방식) 예외만 잠근다:
 *   환경부 승인일 — 환경부가 한백에 통보하는 값이다(운영사 시공승인도 이 한 칸이
 *     겸한다, 2026-08-27).
 *     지급을 여는 날짜라(기성 「환경부 승인」 트리거) 더욱 시공사가 적을 자리가 아니다.
 *   충전기 발주일·출고일 — 발주는 한백이 하고, 출고도 한백이 통보받는다.
 *   계약서 제출 — 한백이 내는 것이다. 이제 화면에서 적는 자리가 없다(보드에서
 *     넘길 때 저장소가 찍는다). 잠금은 남겨 둔다 — 경로가 열려 있는 한 판정도 있어야 한다.
 * 수령일부터는 현장의 일이다 — 시공사가 적는다 (한백 확인, 2026-08-21).
 */
export const HANBAEK_ONLY_PROCESS_FIELDS = [
  'envApprovalDate', 'chargerOrderDate', 'chargerShipDate', 'cpoSubmitDate',
  /*
   * 발주는 한백이 한다 — 수량도 발주한 쪽이 적는다(한백 지시 2026-08-26). 수령 수량
   * (chargerQty·modemQty)은 현장에서 세는 값이라 시공사 칸이다.
   * 충전기 모델도 한백이 정한다 — 운영사와의 계약에 딸린 값이다.
   */
  'chargerOrderQty', 'modemOrderQty', 'chargerModelId',
] as const;

const HANBAEK_ONLY_LABEL: Record<(typeof HANBAEK_ONLY_PROCESS_FIELDS)[number], string> = {
  envApprovalDate: '기후부 승인일',
  chargerOrderDate: '충전기 발주일',
  chargerShipDate: '충전기 출고일',
  cpoSubmitDate: '계약서 제출',
  chargerOrderQty: '발주 충전기 수량',
  modemOrderQty: '발주 모뎀 수량',
  chargerModelId: '충전기 모델',
};

/** 화면이 칸을 잠글 때 쓰는 판정 — 저장소(assertProcessWrite)와 같은 기준이어야 한다 */
export function isHanbaekOnlyProcessField(field: string): boolean {
  return (HANBAEK_ONLY_PROCESS_FIELDS as readonly string[]).includes(field);
}

/** 이 사람이 공정을 얼마나 고칠 수 있나 — 서버(page)가 세션으로 정해서 화면에 내려보낸다 */
export type ProcessEdit = 'all' | 'partner' | 'none';

/**
 * 한전 외선공사 · 계량기 부설이 있는 현장인가 — 한전불입이 든 현장이다(한백 공정 설명 2026-11-05: 모자분리는 큰 외선공사가
 * 없고 아파트 배선으로 쓴다). 수전방식을 모르면 있다고 본다 — 칸을 숨기면 빠뜨린 것이 안 보인다.
 * 시공 탭의 줄과 표의 「해당없음」이 같이 본다.
 */
export function hasKepcoWork(powerType: PowerType | null | undefined): boolean {
  return !powerType || powerType.includes('한전불입');
}

/**
 * 그 현장의 공정을 이 사람이 얼마나 고치나 — 한백 관리자는 전부, 그 현장의 시공사는 한백 전용 칸을 뺀 전부.
 *
 * 현장 상세의 시공 탭과 시공관리 표(날짜 칸)가 같이 본다 — 두 자리가 따로 정하면 한쪽에서만 열린다.
 * 실제 판정은 저장소(assertProcessWrite)가 다시 한다. 이 값은 화면이 칸을 잠그는 데만 쓴다.
 */
export function processEditOf(
  actor: { role: string; org: string | null },
  gcOrg: string | null
): ProcessEdit {
  if (actor.role === 'admin') return 'all';
  const gc = normalizeOrg(gcOrg);
  const isGcHere =
    (actor.role === 'cons' || actor.role === 'salesCons') && gc !== null && normalizeOrg(actor.org) === gc;
  return isGcHere ? 'partner' : 'none';
}

/**
 * 완료 체크가 여는 단계 — 체크하는 순간 그 단계의 조건이 차 있으면 저절로 넘어간다
 * (한백 확인). 체크는 「이 구간 끝났다」는 선언이라 전이까지가 그 뜻이다.
 *
 * ★날짜 입력은 전이가 아니다★ — 잘못 적은 하루가 현장을 밀면 안 된다. 자동은
 * 체크 다섯 개뿐이고, 지금 단계의 바로 다음 한 걸음만 간다 — 뛰어넘기와 판단
 * 단계(준공보완·준공) 자동 진입은 없다. 조건이 아직 안 찼으면(예: 행위신고 체크는
 * 됐는데 환경부 승인일이 없음) 체크만 남고, 조건이 차면 보드 카드의 넘기기가 민다.
 */
export const CHECK_ADVANCES = {
  notifyDoneAt: '충전기 발주',
  // 불필요도 같은 걸음이다 — 「이 구간 끝났다」는 선언인 것은 같다
  notifySkippedAt: '충전기 발주',
  // 수령 완료는 「착공」을 연다 — 수령 칸에 서서 수령을 확인하고 넘어간다
  chargerDoneAt: '착공',
  installConfirmedAt: '개통 및 통신확인',
  /* 개통 상자가 곧바로 준공서류 칸을 연다 — 「개통완료」 칸을 걷었다(2026-08-31) */
  openDoneAt: '준공서류 접수/검토',
  completionSubmitAt: '준공서류 접수/검토',
} as const satisfies Record<string, ProcessStatus>;

/**
 * 그 선언을 ★어느 칸에 서서★ 누르는가 (한백 지시 2026-09-07, 기설치 연동 흐름).
 *
 * CHECK_ADVANCES 는 「무엇이 열리는가」인데 그 답이 사업구분마다 다르다 — 행위신고를
 * 끝내면 환경부는 「충전기 발주」로, 기설치 연동은 「착공」으로 간다(발주·수령을 건너뛴다).
 * 그래서 여는 칸을 고정값으로 두지 않고 ★서 있는 칸에서 흐름으로 유도★한다
 * (advanceTargetOf → nextStatusOf). CHECK_ADVANCES 는 표준 흐름의 답으로 남는다 —
 * 되돌림(retreatAfterUncheck)이 그것을 보고, 시험이 그 값을 못 박는다.
 *
 * ★completionSubmitAt 은 여기 없다★ — 그 선언은 칸을 닫지 않는다. 「준공서류 접수/검토」에
 * 서서 「다 냈다」고 말하는 것이고, 그 칸을 닫는 것은 한백의 검토 판정이다(CompletionReview).
 * 여기 넣으면 시공사의 선언 한 번에 현장이 준공보완으로 넘어간다.
 */
export const CHECK_AT = {
  notifyDoneAt: '행위신고',
  notifySkippedAt: '행위신고',
  chargerDoneAt: '충전기 수령',
  installConfirmedAt: '착공',
  openDoneAt: '개통 및 통신확인',
} as const satisfies Record<string, ProcessStatus>;

/**
 * 그 선언이 ★사는 칸★ — 여는지와 무관하다.
 *
 * CHECK_AT 은 「칸을 닫는 선언」만 담는다(그것으로 다음 칸을 유도한다). 하지만
 * 「어느 칸에 서서 누르는가」는 칸을 닫지 않는 선언에도 있다 — completionSubmitAt 이
 * 그것이고, 준공서류 접수/검토에 서서 「다 냈다」고 말하는 자리다.
 *
 * ★이 지도가 없으면 그 창이 사라진다★ (2026-09-07 검증) — checkStepWindow 를 CHECK_AT
 * 으로 옮기면서 그 키가 없어 검사를 그냥 지나갔고, 시공사가 착공에서 준공서류 제출
 * 완료를 찍을 수 있게 됐다(그 선언이 한백의 준공 승인 단추를 연다).
 */
export const CHECK_HOME = {
  ...CHECK_AT,
  completionSubmitAt: '준공서류 접수/검토',
} as const satisfies Record<string, ProcessStatus>;

/** 그 선언이 여는 칸 — 사업구분이 정한다. 칸을 닫지 않는 선언이면 null */
export function advanceTargetOf(
  field: string, ctx: Pick<GateContext, 'bizType'>
): ProcessStatus | null {
  const at = (CHECK_AT as Record<string, ProcessStatus | undefined>)[field];
  return at ? nextStatusOf(at, ctx) : null;
}

/**
 * 완료 선언을 하려면 무엇이 있어야 하나 — 없는 것만 담아 돌려준다.
 *
 * 게이트(STATUS_GATES)는 「선언이 있는가」를 보고, 이쪽은 「그 선언을 할 수 있는가」를 본다.
 * 화면의 진행 단추가 누르는 순간 선언을 찍으므로, 단추를 막는 것은 이 목록이다.
 * 두 곳에 나눠 적으면 또 어긋나므로 게이트 옆에 둔다.
 */
const CHECK_REQUIRES: Partial<Record<string, (p: ProcessInfo, ctx: GateContext) => string[]>> = {
  notifyDoneAt: (p) => missingLabels([
    !p.notifyRequiredAt && !p.notifySkippedAt && '행위신고 대상 여부 선택',
    Boolean(p.notifyRequiredAt) && !p.notifyDate && '행위신고일',
    Boolean(p.notifyRequiredAt) && !docApproved(p, 'notify') && '신고 파일',
  ]),
  chargerDoneAt: (p) => missingLabels([
    !p.chargerRecvDate && '충전기 수령일',
    p.chargerQty == null && '충전기 수령 수량',
    p.modemQty == null && '모뎀 수령 수량',
  ]),
  installConfirmedAt: (p) => missingLabels([
    !p.installDoneDate && '설치완료일',
    !docApproved(p, 'photoDone') && '설치완료 사진',
  ]),
  openDoneAt: (p) => missingLabels([
    !p.commDoneDate && '통신완료일',
    !p.openDate && '개통완료일',
  ]),
  completionSubmitAt: (p, ctx) => missingCompletionDocs(p, ctx),
};

const missingLabels = (list: Array<string | false | null | undefined>): string[] =>
  list.filter((x): x is string => Boolean(x));

/**
 * 준공에 받는 서류 — 시공 탭의 준공 상자가 그리는 것과 같은 목록이다.
 *
 * ★옛 「준공서류」 한 칸에 걸려 있었다 (2026-08-29 흐름 워크스루에서 잡았다).★
 * 준공서류를 세부 칸 여섯으로 가르면서(2026-08-27) 그 칸은 「이미 올린 현장에만」
 * 그리기로 했는데, 완료 선언의 조건은 그대로 옛 칸을 보고 있었다. 그래서 새 현장은
 * 세부 칸을 다 채워도 「준공서류 미제출 — 완료 불가」에서 멈췄다 — 콘솔로는 준공을
 * 끝낼 수 없었다. 조건이 화면에 없는 칸을 가리키면 그건 막다른 길이다.
 */
/**
 * ★준공 조건 서류인가★ — 반려가 단계를 움직이는 것도, 준공보완 탈출을 막는 것도
 * 이 목록에 든 서류만이다(2026-09-08). 그 밖의 칸(전기안전점검수수료 영수증 — 준공
 * 「뒤에」 오는 서류)이 단계를 움직이면 조건이 아닌 것이 조건처럼 구는 것이다.
 */
export function isCompletionDoc(kind: string): boolean {
  return (COMPLETION_DOCS as readonly string[]).includes(kind);
}

/** 위 판정을 SQL 에서 쓸 때 — 저장소가 반려 수를 셀 때 본다 */
export const COMPLETION_DOC_KEYS: readonly string[] = [
  'completeConfirm', 'costSurvey', 'safety', 'safetyMgr', 'useInspect', 'asBuilt',
];

const COMPLETION_DOCS: readonly ProcessDocKey[] = [
  'completeConfirm', 'costSurvey', 'safety', 'safetyMgr', 'useInspect', 'asBuilt',
  // SK일렉링크만 — 조건은 정의 옆에 있고(doc-rules 의 only) processDocsFor 가 걸러 준다
  'promoStart',
];

/** 준공서류 중 아직 안 온 것 — 옛 한 칸으로 낸 현장(이관분)은 그것으로 갈음한다 */
export function missingCompletionDocs(p: ProcessInfo, ctx: GateContext): string[] {
  if (docApproved(p, 'completion')) return [];
  return processDocsFor(COMPLETION_DOCS, {
    powerType: ctx.powerType, bizType: ctx.bizType, cpo: ctx.cpo,
  })
    .filter((d) => !docApproved(p, d.key))
    .map((d) => d.name);
}

/**
 * 완료 선언 하나를 지금 찍을 수 있나 — 없는 것만 돌려준다. ★서버가 부른다.★
 *
 * CHECK_REQUIRES 는 화면(advanceBlockers)만 보고 있었다. 그래서 단추는 막혀도 라우트를
 * 직접 두드리면 그대로 찍혔다 — 설치완료 선언은 ★시공비 1차 지급 트리거★이고
 * (lib/settlement payoutReleaseOf), 그 현장의 시공사가 쓸 수 있는 칸이다. 사진도 착공일도
 * 없이 지급 조건이 열렸다(감사 2026-09-04 H2).
 *
 * 게이트(canEnter)와 짝이다: 게이트는 「선언이 있는가」를, 이쪽은 「그 선언을 할 수
 * 있는가」를 본다. 판정은 CHECK_REQUIRES 한 곳이라 화면과 서버가 갈릴 수 없다.
 */
export function declarationBlockers(
  field: string,
  process: ProcessInfo,
  ctx: GateContext
): string[] {
  return CHECK_REQUIRES[field]?.(process, ctx) ?? [];
}

/**
 * 선행조건이 안 찼는데도 그 선언을 찍을 수 있는가 (한백 지시 2026-09-14
 * 「이거 없이 한백이 강제로 버튼을 누를 수 있게 해줘」).
 *
 * ★준공서류 제출 완료 하나뿐이고, 한백만이다.★
 *   그 선언은 ★단계를 옮기지 않는다★ — 「준공서류 접수/검토」에 서서 「다 받았다」고 말해
 *   한백 자신의 검토 판정(CompletionReview)을 여는 자리다(CHECK_AT 에 이 값이 없는 까닭).
 *   종이 한 장이 늦게 오는 현장에서 한백이 자기 판단으로 검토를 시작할 수 있어야 한다.
 *
 * ★나머지는 그대로 막는다.★ 설치완료·개통완료 선언은 지급 트리거라(payoutReleaseOf)
 * 강제로 찍으면 사진도 착공일도 없이 돈이 열린다 — 감사 2026-09-04 H2 가 그 자리다.
 * ★준공완료로 넘어가는 문도 그대로다★ — 거기서 같은 서류를 다시 묻는다(canEnter).
 * 2차 지급 30% 가 열리는 문이라 이 강제가 거기까지 가지 않는다.
 *
 * ★시공사에게는 주지 않는다★ — 안 내고 「냈다」고 말할 수 있으면 그 선언이 뜻을 잃는다.
 * 판정을 여기 두는 이유는 화면·서버가 같은 것을 봐야 하고, 시험이 닿아야 해서다.
 */
export function mayForceDeclaration(field: string, role: Role): boolean {
  return field === 'completionSubmitAt' && role === 'admin';
}

/**
 * 조건이 안 찼는데도 그 칸으로 넘길 수 있는가 (한백 지시 2026-09-15 「준공완료 해도
 * 어차피 취소 가능해」).
 *
 * ★준공완료 하나뿐이고, 한백만이다.★ 준공서류 제출 완료를 강행해도 여기서 같은 서류를
 * 다시 물어(missingCompletionDocs) 문이 안 열렸다 — 종이 한 장이 늦는 현장이 준공을 못
 * 끝냈다. 한백이 자기 판단으로 끝낼 수 있게 한다.
 *
 * ★되돌릴 수 있어서 연다★ — 준공완료에서 내려오면 completeDoneAt 이 지워진다
 * (lib/data/store/process 의 setProcessStatus). 다만 그 사이에 2차 지급을 ★확정★했으면
 * 원장 줄은 남는다 — 되돌아가는 것은 단계지 나간 돈이 아니다.
 *
 * ★나머지 칸은 그대로 막는다★ — 착공·설치완료 같은 앞 칸의 조건은 그 칸에서 할 일이
 * 실제로 끝났는지를 묻는 것이고, 건너뛰면 날짜도 선언도 없이 뒤 칸이 열린다.
 */
export function mayForceStatus(status: ProcessStatus, role: Role): boolean {
  return status === '준공완료' && role === 'admin';
}

/**
 * 협력사가 손으로 옮기는 걸음 — 「기후부 승인 → 행위신고」 하나뿐이다 (한백 지시 2026-11-19 「기후부 승인에 있는 것들은
 * 협력사들도 행위신고로 넘길게 있게 해줘」).
 *
 * 진행 단계를 손으로 옮기는 것(보드 · 표 · 계약 탭의 「… 로 넘기기」)은 한백의 일이다 — 협력사의 걸음은 완료 선언이 옮긴다
 * (CHECK_ADVANCES). 이 걸음만 예외인 까닭: 승인은 이미 났고(승인일은 한백만 적는다 — 그것이 이 칸의 조건이다) 다음 일인
 * 행위신고는 현장이 하는 일이라, 승인 소식을 들은 협력사가 한백이 넘겨 주기를 기다릴 이유가 없다.
 *
 * ★앞으로 한 걸음만이다★ — 되돌리기(행위신고 → 기후부 승인)는 한백이다: 잘못 넘겼으면 한백이 되돌린다.
 * 누가: 그 현장의 협력사(영업사 · 시공사 · 턴키 — 소속이 현장의 영업사나 시공사). 열람 전용은 손이 없다.
 * 판정은 여기 한 곳 — 저장소(setProcessStatus)가 부르고 화면은 단추를 세울지만 묻는다.
 */
export function partnerMayMove(from: ProcessStatus, to: ProcessStatus): boolean {
  return from === APPROVED_STATUS && to === '행위신고';
}

/** 이 사람이 이 현장을 from → to 로 손으로 옮길 수 있는가 — 한백 관리자는 늘(조건은 canEnter 가 따로 본다) */
export function mayMoveStatus(
  actor: { role: Role; org: string | null },
  project: { salesOrg: string | null; gcOrg: string | null },
  from: ProcessStatus,
  to: ProcessStatus
): boolean {
  if (actor.role === 'admin') return true;
  if (isHanbaek(actor.role) || !canWrite(actor.role)) return false;
  const org = normalizeOrg(actor.org);
  if (!org) return false;
  const mine = org === normalizeOrg(project.salesOrg) || org === normalizeOrg(project.gcOrg);
  return mine && partnerMayMove(from, to);
}

/**
 * 화면의 「다음 단계로 진행」 단추를 막는 것들 — 없으면 빈 배열이고, 그때 단추가 열린다.
 *
 * ★화면은 판정하지 않는다★ — 조건을 화면에도 적으면 두 벌이 되고 어긋난다(2026-08-26 에
 * 모뎀 발주 수량을 화면 쪽에만 빠뜨렸다). 화면은 이 목록의 첫 항목을 단추 이름에 적는다.
 *
 * @param target  이 단추가 여는 칸
 * @param declares 누르는 순간 찍히는 선언 칸 — 그 항목은 「지금 하는 일」이라 목록에서 뺀다
 */
export function advanceBlockers(
  target: ProcessStatus,
  declares: string | null,
  process: ProcessInfo,
  ctx: GateContext
): string[] {
  const fromDeclaration = declares ? CHECK_REQUIRES[declares]?.(process, ctx) ?? [] : [];
  const fromGate = (STATUS_GATES[target]?.(process, ctx) ?? [])
    .filter((b) => b.key !== declares)
    .map((b) => b.label);
  // 선언 조건이 먼저다 — 그것이 이 화면에서 채울 것이고, 게이트는 딴 화면의 값일 수 있다
  return [...new Set([...fromDeclaration, ...fromGate])];
}

/**
 * 상태를 옮기면 차례(court)도 따라 넘어간다.
 *
 * 옮겼다는 것은 그 단계의 확인이 끝났고 다음 사람이 움직일 차례라는 뜻이다. 이게 없으면
 * 설치완료 검토를 끝내고도 차례가 한백에 남아, 준공서류를 준비할 시공사가 자기 차례인 줄
 * 모른다. 손 넘기기(setCourt)는 그대로 있다 — 전화로 결정 난 현장은 따로 넘긴다.
 */
export const COURT_AFTER_STATUS: Record<ProcessStatus, Court> = {
  '계약완료': '한백',             // 다음 일: 운영사에 계약서 제출 — 한백이 한다
  '계약서 제출': '운영사',       // 기후부 승인 회신을 기다린다 — 우리 손 밖이다
  '기후부 승인': '한백',         // 승인이 났다 — 시공으로 넘길 차례(행위신고로 넘기기 — 그 현장의 협력사도 한다, partnerMayMove)
  '행위신고': '시공사',           // 시공팀이 접수한다 (1~2주)
  '충전기 발주': '한백',          // 발주·출고·모델·발주 수량은 한백이 적는다
  '충전기 수령': '시공사',        // 충전기를 받고 수량을 세는 것은 현장이다
  '착공': '시공사',               // 공사 중
  '개통 및 통신확인': '시공사',     // 통신·개통을 현장이 확인한다
  '준공서류 접수/검토': '한백',
  '준공보완': '시공사',
  '준공완료': '한백',             // 준공마감·정산 처리
};

/**
 * 공정 쓰기 권한 — 한백은 전부, 그 현장의 시공사는 한백 전용 칸을 뺀 전부.
 *
 * 라우트는 로그인만 본다(sessionWrite). 누가 어느 칸을 적는지는 여기 한 곳이고
 * 저장소(pg-store)가 그 판정을 부른다 — 화면에서만 잠그면 라우트를 직접 불러 뚫린다.
 * 소속 비교는 normalizeOrg — 「에코일렉」과 「에코일렉 」이 갈리면 그 시공사는 자기
 * 현장에 아무것도 못 적는다.
 */
export function assertProcessWrite(
  actor: { role: string; org: string | null },
  gcOrg: string | null,
  fields: ReadonlyArray<string>
): void {
  if (actor.role === 'admin') return;
  const isGc =
    (actor.role === 'cons' || actor.role === 'salesCons') &&
    actor.org !== null &&
    gcOrg !== null &&
    normalizeOrg(actor.org) === normalizeOrg(gcOrg);
  if (!isGc) {
    throw new Error('공정 입력은 한백 관리자와 그 현장의 시공사만 할 수 있습니다.');
  }
  const blocked = fields.find(isHanbaekOnlyProcessField);
  if (blocked) {
    throw new Error(
      `${HANBAEK_ONLY_LABEL[blocked as (typeof HANBAEK_ONLY_PROCESS_FIELDS)[number]]}은 한백이 적는 칸입니다.`
    );
  }
}
