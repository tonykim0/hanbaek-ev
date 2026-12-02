/**
 * 현장 보드의 칸.
 *
 * 축은 「누구 차례」가 아니라 「어느 단계」다. 이 화면이 답할 질문은
 * "어떤 현장이 어디까지 왔나" 하나뿐이다.
 *
 * 칸은 두 축을 이어 붙인 한 줄이다:
 *
 *   계약(유도값 stage) → 공정 8단계(저장값 process.status)
 *
 * 계약이 끝나지 않은 현장은 '계약완료' 칸에 넣지 않는다. 섞으면 「계약이 안 끝난 현장」과
 * 「계약은 끝났는데 아직 공정이 안 도는 현장」이 한 칸에서 구분되지 않는다.
 * 138건이 되면 그 칸만 봐도 무엇을 해야 하는지 알 수 없게 된다.
 *
 * 정산은 칸이 아니다. 기성은 공정과 나란히 도는 축이라(환경부 승인·착공에서 열린다)
 * 이 줄에 끼워 넣으면 한 현장이 두 칸에 있어야 한다.
 */
import type { Court, HoldState, ProcessStatus, Stage } from '@/types/project';
import { APPROVED_STATUS, COURT_AFTER_STATUS } from '@/lib/process';
import { daysSince } from '@/lib/date';
import { isHanbaek, type Role } from '@/lib/roles';
import { PROCESS_STATUSES } from '@/types/project';

/** 공정에 들어가기 전(계약)과 흐름에서 빠진 것(계약중단)은 공정 상태로 표현할 수 없어 따로 둔다 */
export type BoardColumn = '계약접수' | '계약검토' | '계약보완' | ProcessStatus | '계약중단';

/** 칸을 묶는 띠 — 11칸이 한 줄로 늘어서면 눈이 구역을 못 찾는다 */
export type BoardBand = '계약' | '시공' | '멈춤';

/**
 * 띠의 말투 — 배지 색은 부품(components/ui)의 Tone 이름으로 부른다.
 *
 * 여기 한 곳에 두는 이유: 같은 띠 색을 보드·표·현장 상세가 각자 적고 있었고,
 * 현장 상세만 생클래스(bg-slate-800)여서 뜻이 아니라 색으로 굳어 있었다.
 * 색을 바꿀 일이 생기면 여기만 고친다.
 */
export const BAND_TONE = {
  계약: 'stage',
  시공: 'ok',
  멈춤: 'hold',
} as const satisfies Record<BoardBand, string>;

export interface BoardColumnDef {
  key: BoardColumn;
  label: string;
  band: BoardBand;
  /** 카드를 끌어다 놓을 수 있는 칸인가 */
  droppable: boolean;
  /** 놓을 수 없는 칸에 왜 그런지 */
  why?: string;
  /**
   * 다른 보드에도 서는 칸 — 그쪽에서 부르는 이름과 함께.
   *
   * ★계약의 끝이 곧 시공의 시작인 칸이 둘 있다★ (한백 지시 2026-08-29 · 2026-11-17):
   * 「계약서 제출」과 「기후부 승인」. 앞 칸은 계약 쪽에서 「우리가 냈다」는 뜻이고 시공 쪽에서는
   * 「기후부 승인을 기다리는 중」이다 — 같은 자리를 양쪽에서 다르게 본다. 뒤 칸은 양쪽이 같은 이름이다
   * (승인이 났다 — 시공으로 넘길 차례). 한쪽에만 세워 두면 다른 쪽 보드에서는 현장이 통째로 사라진다.
   */
  alsoOn?: { band: BoardBand; label: string };
}

/**
 * 계약완료·계약서 제출·기후부 승인까지가 계약이다(한백 확인 · 2026-11-17 「계약관리 칸반에 기후부 승인」) —
 * 운영사에 내고 승인을 받는 것까지가 계약 일의 끝이고, 시공은 그 뒤에 시작한다. 페이지를 가르는 판정
 * (phaseOfProject)도 이 매핑을 따른다 — stage 로만 가르면 계약완료 현장이 시공 페이지로
 * 넘어가 버린다.
 */
const BAND_OF_STATUS: Record<ProcessStatus, BoardBand> = {
  '계약완료': '계약',
  '계약서 제출': '계약',
  '기후부 승인': '계약',
  '행위신고': '시공',   // 시공팀의 첫 일 — 시공 보드의 첫 칸이다
  '충전기 발주': '시공',
  '충전기 수령': '시공',
  '착공': '시공',
  '개통 및 통신확인': '시공',
  '준공서류 접수/검토': '시공',
  '준공보완': '시공',
  '준공완료': '시공',
};

/**
 * 이 현장이 계약·시공 어느 국면인가 — 계약/시공 페이지가 이걸로 인구를 가른다.
 * 멈춘 현장도 국면을 따라간다(계약중단 칸은 양쪽 페이지에 각자 선다).
 */
export function phaseOfProject(p: { stage: Stage; status: ProcessStatus }): '계약' | '시공' {
  if (p.stage === 'intake') return '계약';
  return BAND_OF_STATUS[p.status] === '계약' ? '계약' : '시공';
}

/**
 * 계약과 시공이 맞물리는 첫 칸 — 시공 보드·스테퍼가 여기서 시작한다.
 *
 * 우리가 운영사에 계약서를 낸 뒤의 일은 우리 손 밖이다: 운영사가 기후부(환경부)에 접수하고,
 * 기후부가 승인해 운영사에 알리고, 운영사가 승인일과 함께 우리에게 알려준다(한백 설명).
 * 그 기다림이 계약 보드의 끝자락이자 시공 보드의 첫 칸이다.
 */
export const HANDOFF_STATUS = '계약서 제출' as const;

/**
 * 양쪽 보드에 서는 칸 — 계약서를 낸 자리와 승인이 난 자리 (한백 지시 2026-11-17).
 *
 * 승인이 난 현장을 계약 보드에만 두면, 시공 보드에서는 「승인 대기」에 서 있던 카드가 승인이 나는 순간 사라졌다가
 * 한백이 행위신고로 넘겨야 다시 나타난다 — 시공 쪽이 가장 궁금한 때(승인이 났다)에 화면에 없다.
 */
export const HANDOFF_STATUSES: readonly ProcessStatus[] = [HANDOFF_STATUS, APPROVED_STATUS];

/**
 * 시공 쪽에서 부르는 이름 — 냈다(계약)와 기다린다(시공)는 같은 자리의 두 얼굴이다.
 * 「환경부 승인 대기」였다 — 바로 옆에 「기후부 승인」 칸이 서면서 같은 기관을 두 이름으로 부르게 되어 맞췄다(2026-11-17).
 */
const CONSTRUCTION_LABEL: Partial<Record<ProcessStatus, string>> = {
  '계약서 제출': '기후부 승인 대기',
};

/**
 * 화면에서 부르는 칸 이름 — ★저장값은 그대로 두고 이름만 바꾼 칸이다★. 거르는 열쇠 · 주소 · 저장한 필터 · 감사기록 · 판정은
 * 저장값(「계약완료」)을 그대로 본다.
 *
 * 「계약완료」 → 「계약 확인 완료」(한백 2026-12-02 「계약관리에 있는건 계약 확인 완료」 — 실사관리의 「계약 체결 완료」(아파트와 계약을
 * 맺었다는 영업사의 알림 · lib/site-survey)와 가르려고. 한백이 서류를 보고 누르는 단추 이름과 같은 말이다). 저장값을 옮기지 않은 것은
 * 공정 단계의 기본값(lib/db/schema) · 게이트 · 차례 · 할 일 · 시험 · 마이그레이션 쉰 곳 넘게가 그 글자를 보기 때문이다
 * (「기후부」 표기와 같은 길 — types/project bizLabel).
 * ★칸 이름을 화면에 날것으로 찍지 않는다★ — 이것을, 시공 쪽은 constructionLabelOf 를 거친다.
 */
const COLUMN_LABEL: Partial<Record<BoardColumn, string>> = {
  '계약완료': '계약 확인 완료',
};

/** 계약관리 · 현장 머리말 · 표 · 필터 · 엑셀 · 단추에서 부르는 칸 이름 */
export function columnLabelOf(key: BoardColumn): string {
  return COLUMN_LABEL[key] ?? key;
}

/** 시공 화면에서 부르는 칸 이름 — 스테퍼도 보드도 같은 말을 쓴다(따로 부르는 이름이 없는 칸은 columnLabelOf 그대로) */
export function constructionLabelOf(status: ProcessStatus): string {
  return CONSTRUCTION_LABEL[status] ?? columnLabelOf(status);
}

/**
 * 이 현장이 그 보드에 서는가 — 사는 국면 하나에, 맞물리는 칸이면 양쪽에.
 *
 * 예전에는 국면 하나로만 갈랐다. 그래서 계약서를 낸 현장이 시공 보드에서 통째로 사라지고,
 * 시공 탭을 열면 첫 구간이 「오지 않은 구간」이라 무엇을 기다리는지 화면에 없었다
 * (2026-08-29 흐름 워크스루).
 */
export function showsOnBoard(
  p: { stage: Stage; status: ProcessStatus; holdState?: string | null }, band: '계약' | '시공'
): boolean {
  /*
   * ★계약중단 칸은 하나다 — 계약 보드에 모은다★ (한백 지시 2026-10-12 「계약중단 칸을 하나로 통합하자」).
   * 멈춘 현장도 국면을 따라 갈렸었다: 행위신고까지 간 뒤 멈춘 에코메트로 타워 A동은 시공 보드의 계약중단 칸에만
   * 서서, 계약관리에서 찾던 한백에게 「지워졌나」로 보였다. 국면과 상관없이 계약 보드 한 칸에 서고 시공 보드에는
   * 그 칸이 없다 — 같은 현장이 두 칸에 두 번 세어지던 일(감사 L4)도 같이 닫힌다.
   */
  if (p.holdState) return band === '계약';
  if (phaseOfProject(p) === band) return true;
  return HANDOFF_STATUSES.includes(p.status) && band === '시공' && p.stage !== 'intake';
}

export const BOARD_COLUMNS: BoardColumnDef[] = [
  {
    key: '계약접수',
    label: '계약접수',
    band: '계약',
    droppable: false,
    // 화면에서 옮길 수 있게 만들면 실제 서류와 어긋난 단계가 생긴다
    why: '필수 서류가 다 차면 검토로 넘어갑니다',
  },
  {
    key: '계약검토',
    label: '계약검토',
    band: '계약',
    droppable: false,
    why: '한백이 계약 확인을 누르면 넘어갑니다',
  },
  {
    key: '계약보완',
    label: '계약보완',
    band: '계약',
    droppable: false,
    why: '반려를 풀면 저절로 빠집니다',
  },
  ...PROCESS_STATUSES.map((s): BoardColumnDef => ({
    key: s,
    label: columnLabelOf(s),
    band: BAND_OF_STATUS[s],
    droppable: true,
    ...(HANDOFF_STATUSES.includes(s)
      ? { alsoOn: { band: '시공' as const, label: constructionLabelOf(s) } }
      : {}),
  })),
  /*
   * 계약이 무산된 현장 — 맨 끝 칸이다. 지우지 않고 여기 세워 둔다(기록이 남아야 한다).
   * ★멈춤 칸은 이 하나다★ (한백 2026-08-31) — 「보류」 칸을 걷었다. 두 칸이 하는 일이
   * 같았다: 흐름에서 빼고, 할 일에서 지우고, 보드 끝에 세운다.
   */
  {
    key: '계약중단',
    label: '계약중단',
    band: '멈춤',
    droppable: false,
    why: '계약중단은 카드의 「중단」이나 현장 상세에서 겁니다',
  },
];

/** 그 칸이 어느 띠에 속하는가 (계약 · 시공 · 멈춤) */
export function bandOfColumn(key: BoardColumn): BoardBand {
  return BOARD_COLUMNS.find((c) => c.key === key)?.band ?? '계약';
}

/**
 * 이 칸은 누구 차례인가 — ★칸이 담당을 정한다★ (한백 지적 2026-09-04 「할 일 29개가
 * 맞나? 계약검토랑 계약완료만 내가 할 일인데」).
 *
 * ★왜 유도하는가★ 담당(projects.court)은 저장값이고, 여기저기서 따로 찍혔다 —
 * 서류를 올리면 한백, 반려하면 영업사, 접수 선언하면 한백, 단계를 옮기면
 * COURT_AFTER_STATUS. 그러다 보니 ★칸과 담당이 서로 다른 말★을 했다. 프로덕션에서
 * 계약 할 일 29건 중 10건이 그랬다(2026-09-04 실측):
 *   · 계약서 제출(그때 이름 「운영사 계약서 제출」) 6건 — 계약이 끝난 뒤 견적서·실사보고서를 올렸더니 담당이
 *     한백으로 넘어왔다. 그 칸은 운영사·환경부를 기다리는 자리다.
 *   · 계약보완 3건 — 반려가 남았는데 협력사가 접수 선언을 눌러 담당만 한백이 됐다.
 *
 * 단계(stage)를 저장하지 않고 서류·단가에서 유도하는 것과 같은 판단이다(CLAUDE.md).
 * 칸은 이미 「지금 무엇이 막고 있나」를 알고 있으므로, 담당은 그 답에서 나온다.
 * 저장된 court 는 그대로 두되(고치는 API 가 따로 있다) 할 일은 이것을 본다.
 */
export function courtOfColumn(key: BoardColumn): Court {
  /* 계약 칸 셋은 ProcessStatus 가 아니라 서류에서 유도된 자리다 */
  if (key === '계약검토') return '한백'; // 낸 것을 볼 차례
  if (key === '계약접수') return '영업사'; // 아직 모으는 중
  if (key === '계약보완') return '영업사'; // 반려를 고칠 차례
  if (key === '계약중단') return '한백'; // 멈춘 현장 — 할 일에서는 이미 걸러진다
  return COURT_AFTER_STATUS[key];
}

/**
 * 이 역할이 맡는 담당 — 「지금 내 차례인가」를 보드가 묻는 자리 (한백 지시 2026-09-10
 * 「한백 그리고 협력사가 칸반에서 어떤 부분을 처리해야하는지 Highlight」).
 *
 * ★칸마다 담당이 하나다★(courtOfColumn) — 그래서 강조는 카드가 아니라 ★칸★에 붙인다.
 * 카드마다 붙이면 같은 칸의 모든 카드에 같은 표시가 반복돼 아무것도 도드라지지 않는다.
 *
 * 턴키는 영업과 시공을 다 한다 — 두 담당을 다 맡는다. 「운영사」는 아무의 차례도 아니다:
 * 우리 손 밖이라 기다리는 자리다(계약서 제출).
 */
export function courtsOfRole(role: Role): readonly Court[] {
  if (isHanbaek(role)) return ['한백'];
  if (role === 'salesCons') return ['영업사', '시공사'];
  if (role === 'cons') return ['시공사'];
  if (role === 'sales') return ['영업사'];
  return [];
}

/** 이 칸이 그 역할의 차례인가 */
export function isMyCourt(key: BoardColumn, role: Role): boolean {
  return courtsOfRole(role).includes(courtOfColumn(key));
}

/**
 * 이 카드가 무엇을 기다린 지 며칠인가 — 「반려 이후 또는 검토 요청 이후」
 * (한백 지시 2026-09-10).
 *
 * ★stalledDays 로는 못 답한다★ — 그것은 「마지막 움직임 후」라, 반려는 그대로인데
 * 협력사가 파일 한 장만 올려도 0 이 된다. 여기서 세는 것은 ★그 판정 자체★의 시각이다:
 *   계약보완·준공보완 — 한백이 반려한 날부터 (협력사가 안 고치고 있는 기간)
 *   계약검토        — 협력사가 낸 날부터   (한백이 안 보고 있는 기간)
 *
 * 다른 칸에는 안 적는다. 「기다린다」가 아니라 「하는 중」인 자리(착공·개통)에 날짜를
 * 붙이면 늦었다는 말로 읽힌다 — 그 자리의 지연은 정체일(stalledDays)이 이미 말한다.
 *
 * 반려 시각이 없으면(옛 현장·파일 저장소) 아무것도 안 적는다 — 0 일로 적으면 오늘
 * 반려한 것처럼 보인다(화면 규칙 10: 없는 것과 0 은 다른 말이다).
 */
export function waitingSinceOf(
  key: BoardColumn,
  p: { rejectedAt: string | null; submittedAt: string | null; rejectedDocs: number },
  now: Date = new Date()
): { label: string; days: number } | null {
  const at = key === '계약검토' ? p.submittedAt
    : (key === '계약보완' || key === '준공보완') && p.rejectedDocs > 0 ? p.rejectedAt
    : null;
  if (!at) return null;
  return {
    label: key === '계약검토' ? '검토 요청' : '반려',
    days: daysSince(at.slice(0, 10), now),
  };
}

/**
 * 이 현장이 서는 칸. 반드시 한 칸이다 — 두 칸에 걸치면 세는 순간 합이 안 맞는다.
 *
 * 순서가 곧 우선순위다. 멈춘 현장은 진행 칸에 두지 않고, 계약이 안 끝났으면
 * 저장된 공정 상태가 무엇이든 계약 칸에 둔다(계약이 먼저다).
 */
export function boardColumnOf(p: {
  stage: Stage;
  status: ProcessStatus;
  holdState: HoldState | null;
  rejectedDocs: number;
  docsFilled: boolean;
  /** 협력사가 「계약서 접수하기」·「계약 재검토 요청하기」를 눌렀는가 */
  submitted: boolean;
  /** 한백이 보완요청을 한 적이 있는가 — 접수와 재검토요청을 가른다 */
  fixAsked: boolean;
}): BoardColumn {
  if (p.holdState) return p.holdState; // 계약중단이 곧 칸 이름이다
  if (p.stage === 'intake') {
    /*
     * 계약 안에서 세 칸으로 갈린다. 순서가 곧 우선순위다.
     *
     *   반려가 있으면                    → 계약보완  (협력사가 고칠 차례)
     *     ★기설치 조사 반려도 여기 든다★ — 그 문을 걷고 기설치 두 칸의 반려로
     *     합쳤기 때문에(2026-09-03) rejectedDocs 하나가 전부를 본다.
     *   접수했거나 보완요청을 받은 적 있으면 → 계약검토  (한백이 볼 차례 — 단가·계약 확인)
     *   그 외(처음 모으는 중)             → 계약접수
     *
     * ★검토로 넘기는 것은 협력사의 선언이다★ (한백 지시 2026-08-24). 예전에는 필수
     * 서류 칸이 차는 순간(docsFilled) 저절로 넘어갔는데, 그러면 협력사가 아직 고치는
     * 중인 것이 한백의 검토 칸에 서고 「다 냈다」고 말할 자리가 없었다.
     *
     * ★접수는 처음 모으는 동안만 서는 자리다★ (한백 지시 2026-08-25). 반려를 다 풀면
     * 접수로 떨어져서, 계약완료까지 갔던 현장이 처음 접수하는 현장과 한 칸에 섰다.
     * 보완요청을 받은 적이 있는 현장(contractFixAskedAt)은 접수로 돌아가지 않는다.
     * ★그 이력은 판이 끝나면 닫힌다★ (2026-10-08) — 한백이 계약을 확인하거나 접수를 무르면 지운다(store/contract).
     * 한 달 전에 끝난 보완이 오늘 한백이 무른 접수를 계약보완으로 끌고 간 일이 있었다(마리나베이101 2·3블럭).
     *
     * ★반려를 다 풀어도 「계약 재검토 요청」을 눌러야 검토에 선다★ (한백 지시 2026-09-08
     * 「반려한 항목들을 다 채우고 계약 재검토 요청을 눌러야만 계약검토 단계로」).
     * 2026-08-25 에는 보완이 풀리면 요청 없이도 검토에 세웠다 — 그러자 협력사가 파일만
     * 갈아 끼운 채 아직 손보는 중인 계약이 한백 칸에 서고, 담당(court)은 영업사인데 칸은
     * 검토라 둘이 다른 말을 했다. 요청을 누르기 전까지는 ★계약보완★에 남는다 — 고치는
     * 중이라는 뜻이 그 칸이다. 반려·보완요청이 접수 선언을 지우므로(lib/data/store 의
     * applyReviewSideEffects·applyAskSideEffects) 협력사는 반드시 다시 눌러야 한다.
     */
    if (p.rejectedDocs > 0) return '계약보완';
    if (p.submitted) return '계약검토';
    return p.fixAsked ? '계약보완' : '계약접수';
  }
  return p.status;
}

/**
 * 협력사가 볼 다음 걸음 — 내 차례가 아닐 때는 조작이 아니라 기다리는 대상을 적는다.
 *
 * 「다음: 제출 체크」는 한백이 자기 화면에서 누를 것의 이름이다(한백 지시 2026-08-24).
 * 협력사에게 그 말을 보여주면 자기가 무엇을 체크해야 하는 줄 읽는다 — 실제로 할 일이
 * 없는 구간이라, 무엇을 기다리는 중인지가 맞는 말이다.
 *
 * null 이면 그 단계는 협력사의 일이다 — 그때는 게이트의 need 를 그대로 보여준다.
 */
const PARTNER_WAITING: Partial<Record<ProcessStatus, string>> = {
  /*
   * 계약완료에 서 있는 현장의 다음 걸음이다 — 그 제출은 ★한백이 한다★.
   * 「운영사 접수 대기 중」이라고 적어 두었는데, 아직 내지도 않은 것을 운영사가 받기를
   * 기다린다고 말하는 셈이었다(한백 지시 2026-08-25 — 계약완료면 협력사는 할 게 없다).
   */
  '계약서 제출': '한백 제출 대기 중',
  /*
   * ★「준공서류 접수/검토」 항목을 지웠다★ (2026-09-08 검증) — 그 칸을 여는 것은
   * 시공사가 개통 상자에서 누르는 「다음 단계로 진행」(openDoneAt)이다. 한백 일이 아닌데
   * 「한백 검토 대기 중」이라 적어서, 개통 및 통신확인에 선 시공사가 자기 일(통신완료일·
   * 개통 완료 선언)을 앞에 두고 기다리라는 말을 읽었다.
   */
  '준공완료': '한백 준공마감 대기 중',
};

export function partnerWaitingOf(next: ProcessStatus): string | null {
  return PARTNER_WAITING[next] ?? null;
}
