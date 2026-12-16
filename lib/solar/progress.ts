/**
 * 태양광 현장의 진행 — 실사관리 · 시공관리 두 보드의 칸과, 칸을 옮기는 「사람이 한 일」의 규칙 (한백 지시 2026-12-07
 * 「실사관리 계약관리 시공관리로 나눠줘 · 태양광 공정에 맞춰서 다시 설정해줘」 — 칸과 실사 담당은 한백이 골랐다).
 *
 *   실사관리  상담 → 실사 예정 → 실사 완료 → 제안 대기 → 제안 → 계약 체결 | 설치 불가 · 계약 실패
 *   시공관리  사업자 접수 → 발전사업허가 → 계통 접수 → 착공 → 설치 완료 → 사용전검사 → 상업운전
 *
 * ★실사관리가 영업 파이프라인이다 — 계약 체결까지 한 판★(2026-12-16 사용자 「실사관리 페이지를 사실상 파이프라인 관리로 보고싶어 ·
 * 태양광은 호흡이 좀 길다 · 중요한건 영업 파이프라인이 지속되고 이걸 클로징 하는게 실사관리에서의 목적」 → 「응」). 그전에는 계약관리
 * (제안 → 계약 체결 → 사업자 접수 | 계약 실패)가 따로 있어 가장 오래 기다리는 구간(제안 → 고객의 결정 → 계약)이 다른 화면이었다.
 * 계약관리는 걷었고(/solar/contracts 는 실사관리로 보낸다) 사업자 접수부터는 시공관리다 — 전기차 실사관리가 「계약 체결 완료」까지인
 * 것과 같은 꼴이다. 오래 쉬는 영업은 「보류」로 둔다(재접촉일 · 사유 — 아래 hold · 단계는 그대로라 다시 진행하면 제 칸이다).
 *
 * ★칸은 저장하지 않는다★ — 적힌 날짜 · 결과에서 셈한다(stageOf · 전기차 실사관리 lib/site-survey 와 같은 생각). 카드를 끌어 옮기는 일은
 * 없고, 일은 차례대로만 적힌다(앞 일 없이 뒤 일을 못 적는다 · 뒤 일이 적힌 채 앞 일을 못 지운다 — progressPatch).
 *
 * ★실사관리의 칸은 상담 · 실사 체크리스트를 따른다★(2026-12-11 사용자 「실사관리 칸반도 다시 재정비해야할듯 지금 상담,실사내용과 안맞고
 * 전기차쪽에 맞춰져있어」 → 「다섯 칸」). 처음 칸은 전기차 실사관리(요청 → 예정 → 완료)를 본떠, 결과를 올린 현장이 체크리스트를 채우는
 * 중이든 다 채워 한백의 제안만 기다리든 한 칸(「실사 완료」)에 섞였다. 지금: 실사 완료 = 결과는 올렸고 체크리스트가 남음(답이 빈 쪽의 차례) ·
 * 제안 대기 = 결과도 체크리스트도 다 참(한백 「제안 적기」). 상담 체크리스트는 실사를 막지 않으므로(차례만 —
 * lib/solar/checklist) 실사 전은 칸을 가르지 않고 카드의 「상담 N/12」가 말한다. 첫 칸 이름도 「상담 접수」(접수하는 일)에서 「상담」
 * (상담하는 동안)으로 — 그 칸에서 하는 일이 배정 · 상담 체크리스트다.
 *
 * ★손은 쪽마다다★ — 실사 협력사(한백이 배정)는 실사 일정 · 결과 · 실사보고서, 담당 협력사(상담을 접수한 소속)는 상담 값과 계약서 ·
 * 시공 서류 파일, 한백 관리자는 전부 하고 실사 협력사 배정 · 제안 · 계약 체결 · 계약 실패 · 사업자 접수 · 시공 날짜는 한백만 한다
 * (제안서는 사업자 자료라 한백의 눈만 짓는다 · 계약 · 실패 · 시공 날짜는 2026-12-07 한백 「계약 실패 시공날짜는 일단 한백이 적는거로」 —
 * 협력사에게 열 때는 ACTION_SIDE 한 곳을 고치면 차례도 따라간다).
 * 순수 모듈이다 — 화면(단추 · 차례)과 저장소(lib/data/solar-sites)가 같은 판정을 본다.
 */
import { dayOf, today as koreaToday } from '@/lib/date';
import type { Role } from '@/lib/roles';
import { checkGate, itemsOf, missingOf, type Checklist } from './checklist';
import type { SiteKind } from './sites';
import { PRODUCTS, UPCOMING } from './proposal/products';

export const SURVEY_RESULTS = ['설치 가능', '조건부 가능', '설치 불가'] as const;
export type SurveyResult = (typeof SURVEY_RESULTS)[number];

/** 시공 칸 여섯 — 날짜 하나씩 적으면 다음 칸으로 간다(첫 칸 「사업자 접수」는 계약의 끝이라 따로) */
export const BUILD_STEPS = [
  { key: 'permitAt', stage: '발전사업허가', label: '발전사업허가일' },
  { key: 'gridAt', stage: '계통 접수', label: '계통 접수일(한전)' },
  { key: 'startAt', stage: '착공', label: '착공일' },
  { key: 'installedAt', stage: '설치 완료', label: '설치 완료일' },
  { key: 'inspectedAt', stage: '사용전검사', label: '사용전검사일' },
  { key: 'operatingAt', stage: '상업운전', label: '상업운전 개시일' },
] as const;
export type BuildKey = (typeof BUILD_STEPS)[number]['key'];

/** 실사관리 — 영업 파이프라인. 앞 여섯이 진행 중인 칸(계약 체결이 클로징), 뒤 둘은 닫힌 칸 */
export const SURVEY_BOARD = ['상담', '실사 예정', '실사 완료', '제안 대기', '제안', '계약 체결', '설치 불가', '계약 실패'] as const;
export const BUILD_BOARD = ['사업자 접수', ...BUILD_STEPS.map((s) => s.stage)] as const;
export type Stage = (typeof SURVEY_BOARD)[number] | (typeof BUILD_BOARD)[number];
/** 끝 칸 — 쌓이기만 하는 칸이라 보드가 최근 것만 세운다 */
export const END_STAGES: readonly Stage[] = ['설치 불가', '계약 실패', '상업운전'];
/** 영업 중 — 아직 계약 전인 칸. 보류는 여기서만 건다(계약 체결은 수주다 — 사업자 접수는 한백의 일) */
export const SALES_STAGES: readonly Stage[] = ['상담', '실사 예정', '실사 완료', '제안 대기', '제안'];

export type Board = 'survey' | 'build';
export const BOARD_STAGES: Record<Board, readonly Stage[]> = { survey: SURVEY_BOARD, build: BUILD_BOARD };
export const BOARD_LABEL: Record<Board, string> = { survey: '실사관리', build: '시공관리' };
export const BOARD_HREF: Record<Board, string> = { survey: '/solar/surveys', build: '/solar/construction' };

/** 진행 칸 — SolarSite 가 이 모양을 품는다. 날짜는 YYYY-MM-DD */
export type SiteProgress = {
  /** 실사 협력사 — 한백이 배정한다(태양광 참여 협력사의 소속). 비면 한백의 차례 「실사 협력사 배정」 */
  surveyOrg: string | null;
  /** 실사 예정일 */
  surveyDate: string | null;
  /** 실사 결과를 올린 날 */
  surveyedAt: string | null;
  surveyResult: SurveyResult | null;
  /** 실사로 본 설치 가능 용량 */
  surveyKw: number | null;
  /** 결과 메모 — 조건부면 조건, 설치 불가면 사유(둘은 필수) */
  surveyNote: string | null;
  /**
   * 진행 플랫폼 — 사업자 · 상품(제안서 생성의 상품 이름 그대로). 상담 때 담당 협력사 · 한백이 적고(비워도 된다 — 2026-12-07 한백
   * 「실사관리에서 용량이랑 어디 플랫폼으로 진행하는지 적어줘야 할거같은데」), 제안이 그 값을 이어받는다(두 번 적지 않는다). 제안 뒤에는
   * 제안에서만 바뀐다(platformLock) — 상담 칸에서 고치면 제안한 상품과 현장의 플랫폼이 갈린다.
   */
  partner: string | null;
  product: string | null;
  proposedAt: string | null;
  contractedAt: string | null;
  contractKw: number | null;
  /** 사업자 접수일 — 계약의 끝 · 시공의 시작 */
  handedAt: string | null;
  failedAt: string | null;
  failReason: string | null;
  /**
   * 보류 — 오래 쉬는 영업을 진행 중 보드에서 내려 둔다(2026-12-16 · migrations/0155). 건 날 · 재접촉일 · 사유. 단계는 그대로라
   * 「다시 진행」(holdUntil null)하면 제 칸으로 돌아간다 · 영업 중 칸(SALES_STAGES)에서만 건다 · 진행의 일이 적히면 저절로 풀린다(progressPatch)
   */
  heldAt: string | null;
  holdUntil: string | null;
  holdReason: string | null;
  /**
   * 상담 · 실사 체크리스트 — 항목 열쇠 → 답(lib/solar/checklist · migrations/0151, 2026-12-10). 그 형태에 서는 항목(지붕형 19 · 지상형 14)에
   * 다 답해야 제안한다 · 상담 항목이
   * 남았으면 실사 협력사가 정해진 뒤부터 담당 협력사의 차례다(turnOf — 실사 전에 서류부터)
   */
  checklist: Checklist;
} & Record<BuildKey, string | null>;

/**
 * 진행 칸 + 설치 형태 — 체크리스트가 형태마다 다르다(지붕 항목은 지붕형에만 · lib/solar/checklist fits). 체크리스트를 세는 판정(끝난 구간 ·
 * 차례 · 제안 · 칸)은 이것을 받는다 — 「제안 대기」 칸이 체크리스트를 다 채웠는가로 갈려 stageOf 도 형태를 받는다(2026-12-11).
 */
export type ProgressSite = SiteProgress & { kind: SiteKind };

export const EMPTY_PROGRESS: SiteProgress = {
  surveyOrg: null, surveyDate: null, surveyedAt: null, surveyResult: null, surveyKw: null, surveyNote: null,
  partner: null, product: null, proposedAt: null, contractedAt: null, contractKw: null, handedAt: null, failedAt: null, failReason: null,
  heldAt: null, holdUntil: null, holdReason: null,
  checklist: {},
  permitAt: null, gridAt: null, startAt: null, installedAt: null, inspectedAt: null, operatingAt: null,
};

/**
 * 지금 칸 — 가장 뒤의 일이 정한다. 실패 · 설치 불가는 그 자리에서 멈춘 것이다. 결과를 올린 현장은 체크리스트가 다 차야 「제안 대기」다
 * (checkGate 가 제안 단추와 같은 판정이다 — 칸과 단추가 갈리지 않게)
 */
export function stageOf(p: ProgressSite): Stage {
  for (let i = BUILD_STEPS.length - 1; i >= 0; i--) if (p[BUILD_STEPS[i].key]) return BUILD_STEPS[i].stage;
  if (p.handedAt) return '사업자 접수';
  if (p.failedAt) return '계약 실패';
  if (p.contractedAt) return '계약 체결';
  if (p.proposedAt) return '제안';
  if (p.surveyedAt) {
    if (p.surveyResult === '설치 불가') return '설치 불가';
    return checkGate(p.checklist, p.kind) ? '실사 완료' : '제안 대기';
  }
  if (p.surveyDate) return '실사 예정';
  return '상담';
}

/** 그 칸이 서는 보드 — 계약 체결 · 계약 실패까지 실사관리, 사업자 접수부터 시공관리 */
export function boardOf(stage: Stage): Board {
  return (SURVEY_BOARD as readonly Stage[]).includes(stage) ? 'survey' : 'build';
}

/** 보류 중인가 — 영업 중 칸에서만 뜻이 있다(계약 · 실패로 넘어간 현장의 옛 보류는 없는 것이다 · 일이 적히면 progressPatch 가 걷는다) */
export const isHeld = (p: ProgressSite): boolean => !!p.heldAt && SALES_STAGES.includes(stageOf(p));

/** 재접촉일이 지났거나 오늘인가 — 보류 카드가 빨갛고 담당 협력사의 차례(「재접촉」)가 선다 */
export const holdDue = (p: ProgressSite, day: string): boolean => isHeld(p) && !!p.holdUntil && p.holdUntil <= day;

/**
 * 현장 상세에 서는 구역 — ① 상담 ② 실사는 늘, ③ 계약 ④ 시공은 그 일이 올 때부터 (한백 2026-12-09 「실사관리에서 시공관련 내용은
 * 필요없어 · 1. 상담과 2. 실사 · 3. 계약, 4. 시공은 없어도 돼」). 그전에는 네 구역이 늘 서서 실사 단계 현장에 「사업자 접수 전」 같은
 * 빈 칸 · 「해당없음 — 설치 불가」가 줄줄이 섰다.
 * ③ 은 실사 결과가 서면(실사 완료) 선다 — 다음 일 「제안」(과 「계약 실패」)이 ③ 에 있어서다. 설치 불가는 계약으로 가지 않으니 ①② 뿐이다.
 * ④ 는 사업자 접수부터(첫 시공 칸 「발전사업허가」가 다음 일) — 계약 실패는 사업자 접수 전에만 닫히므로 ④ 가 서지 않는다.
 */
export function sectionsOf(p: ProgressSite): { contract: boolean; build: boolean } {
  const stage = stageOf(p);
  return {
    contract: !(['상담', '실사 예정', '설치 불가'] as readonly Stage[]).includes(stage),
    build: !!p.handedAt,
  };
}

/**
 * 끝난 구간 — 현장 상세가 한 줄로 접는다(2026-12-10 사용자 「응 그렇게 해줘」 — 끝난 ① 상담 · ② 실사가 펼쳐진 채 위를 차지해 지금 할 일이
 * 맨 아래에 있었다). 그 구간에서 할 일이 다 끝났고 현장이 그 뒤로 갔을 때다 — 남은 체크리스트가 있으면 펼친 채 둔다(그 구간에 할 일이 있다):
 *   ① 상담  실사 협력사가 배정됐고 상담 체크리스트를 다 채웠다
 *   ② 실사  결과가 섰고 실사 체크리스트를 다 채웠다
 *   ③ 계약  사업자 접수가 끝났다
 *   ④ 시공  상업운전이 섰다
 * 접은 구간은 눌러 펼친다 — 접는 것은 보이는 모양일 뿐이고 고치는 길은 그대로다.
 */
export function doneOf(p: ProgressSite): { consult: boolean; survey: boolean; contract: boolean; build: boolean } {
  return {
    consult: !!p.surveyOrg && missingOf(p.checklist, p.kind, 'consult').length === 0,
    survey: !!p.surveyResult && missingOf(p.checklist, p.kind, 'survey').length === 0,
    contract: !!p.handedAt,
    build: !!p.operatingAt,
  };
}

/** 결과를 올린 뒤 체크리스트가 다 찬 날 — 결과일과 그 형태 항목의 마지막 답 중 늦은 날(답을 나중에 고치면 그날로 간다) */
function readySince(p: ProgressSite): string {
  let day = p.surveyedAt!;
  for (const item of itemsOf(p.kind)) {
    const at = p.checklist[item.key]?.at;
    const d = at ? dayOf(new Date(at)) : null;
    if (d && d > day) day = d;
  }
  return day;
}

/** 그 칸에 들어온 날 — 칸 안의 차례 · 머문 날 수. 실사 예정은 잡은 날을 안 남겨 실사일로 센다 */
export function stageSince(p: ProgressSite & { createdAt: string }): string {
  const stage = stageOf(p);
  const step = BUILD_STEPS.find((s) => s.stage === stage);
  if (step) return p[step.key]!;
  switch (stage) {
    case '사업자 접수':
      return p.handedAt!;
    case '계약 실패':
      return p.failedAt!;
    case '계약 체결':
      return p.contractedAt!;
    case '제안':
      return p.proposedAt!;
    case '실사 완료':
    case '설치 불가':
      return p.surveyedAt!;
    case '제안 대기':
      return readySince(p);
    case '실사 예정':
      return p.surveyDate!;
    default:
      // 접수 시각(UTC 문자열)을 한국 날짜로 — 앞 열 자를 자르면 한국 0~9시에 접수한 현장이 하루 일찍 접수한 것이 됐다(「1일 경과」)
      return dayOf(new Date(p.createdAt));
  }
}

/** 차례의 임자 — 한백 · 실사 협력사 · 담당 협력사 */
export type TurnWho = 'hanbaek' | 'surveyor' | 'owner';

/**
 * 현장 상세에서 그 일이 서는 줄의 id — 머리말의 「차례」가 그 줄로 내려간다(2026-12-10 사용자 「best practice 감안해서 다시 검토」 — 차례는
 * 머리말에 적혀 있는데 그 일을 하는 줄은 두 화면 아래였다). 화면(components/solar/SiteProgress · SiteChecklist)이 같은 이름으로 줄에 단다.
 */
export const ROW_ID = {
  assign: 'row-survey-org',
  schedule: 'row-survey-date',
  result: 'row-survey-result',
  propose: 'row-propose',
  contract: 'row-contract',
  handover: 'row-handover',
  /** 보류 줄 — 머리말의 차례 밑(재접촉일이 지난 보류의 차례가 여기로 내려간다) */
  hold: 'row-hold',
} as const;
export const checkRowId = (key: string) => `row-check-${key}`;
export const buildRowId = (key: BuildKey) => `row-build-${key}`;

type Turn = { who: TurnWho; what: string; at: string };

/**
 * 상담 체크리스트가 남았으면 담당 협력사의 차례 — 실사 전에 서류부터(2026-12-10 밤 사용자 「실사 전에 다 확보하는게 낫지않나」 →
 * 「막지 않음 · 차례만」). 실사 협력사가 정해진 뒤 실사 일정 · 결과보다 앞에 선다 — 일정 · 결과를 막지는 않는다(lib/solar/checklist 머리 주석).
 * 배정 전에는 한백의 배정이 차례다(배정은 금방이고, 담당 협력사는 그 사이에도 적는다). 자리는 답이 빈 첫 항목이다.
 */
const consultTurn = (p: ProgressSite): Turn | null => {
  const left = missingOf(p.checklist, p.kind, 'consult');
  return left.length ? { who: 'owner', what: `상담 체크리스트 ${left.length}개 채우기`, at: checkRowId(left[0].key) } : null;
};

/**
 * 차례와 그 자리 — turnOf · turnAnchorOf 가 같이 읽는다(둘이 갈리지 않게 한 곳에서 셈한다).
 * 보류 중이면 재접촉일까지 아무의 차례도 아니고(기다리는 것은 할 일이 아니다), 그날이 오면 담당 협력사의 「재접촉」이다 — 다시 진행하거나
 * 재접촉일을 미룬다(hold). day 는 오늘(한국 날짜) — 시험이 날을 정한다.
 */
function turnAt(p: ProgressSite, day: string): Turn | null {
  if (isHeld(p)) return holdDue(p, day) ? { who: ACTION_SIDE.hold, what: '재접촉하기', at: ROW_ID.hold } : null;
  const stage = stageOf(p);
  switch (stage) {
    case '상담':
      if (!p.surveyOrg) return { who: ACTION_SIDE.assign, what: '실사 협력사 배정', at: ROW_ID.assign };
      return consultTurn(p) ?? { who: ACTION_SIDE.schedule, what: '실사 일정 잡기', at: ROW_ID.schedule };
    case '실사 예정':
      return consultTurn(p) ?? { who: ACTION_SIDE.result, what: '실사 결과 올리기', at: ROW_ID.result };
    case '실사 완료': {
      // 제안은 체크리스트가 다 차야 열린다(progressPatch) — 그 전에는 답이 빈 쪽의 차례다. 상담(담당 협력사)이 먼저 — 번호 차례.
      // 다 차면 「제안 대기」 칸이라 여기서는 늘 하나는 남아 있다
      const consult = consultTurn(p);
      if (consult) return consult;
      const survey = missingOf(p.checklist, p.kind, 'survey');
      return { who: 'surveyor', what: `실사 체크리스트 ${survey.length}개 채우기`, at: checkRowId(survey[0].key) };
    }
    case '제안 대기':
      return { who: ACTION_SIDE.propose, what: '제안 적기', at: ROW_ID.propose };
    case '제안':
      return { who: ACTION_SIDE.contract, what: '계약 체결 적기', at: ROW_ID.contract };
    case '계약 체결':
      return { who: ACTION_SIDE.handover, what: '사업자 접수 적기', at: ROW_ID.handover };
    case '설치 불가':
    case '계약 실패':
    case '상업운전':
      return null;
    default: {
      // 시공 — 다음 칸의 날짜
      const i = stage === '사업자 접수' ? 0 : BUILD_STEPS.findIndex((s) => s.stage === stage) + 1;
      return { who: ACTION_SIDE.build, what: `${BUILD_STEPS[i].label} 적기`, at: buildRowId(BUILD_STEPS[i].key) };
    }
  }
}

/** 지금 무엇을 할 차례인가 — 끝난 · 멈춘 현장은 없다. 임자는 그 일의 손(ACTION_SIDE)이다 — 손을 옮기면 차례도 따라간다 */
export function turnOf(p: ProgressSite, day: string = koreaToday()): { who: TurnWho; what: string } | null {
  const t = turnAt(p, day);
  return t && { who: t.who, what: t.what };
}

/** 그 차례의 일이 서는 줄(ROW_ID · checkRowId · buildRowId) — 차례가 없으면 null */
export const turnAnchorOf = (p: ProgressSite, day: string = koreaToday()): string | null => turnAt(p, day)?.at ?? null;

/** 보는 사람 — 소속과 구분. 담당 · 실사 협력사인지는 소속으로 가른다 */
export type ProgressViewer = { role: Role; org: string | null };
type Sides = { org: string | null; surveyOrg: string | null };

/** 이 사람이 이 현장에서 맡은 쪽 — 한백 관리자는 둘 다 */
export function sidesOf(v: ProgressViewer, s: Sides): { admin: boolean; owner: boolean; surveyor: boolean } {
  const admin = v.role === 'admin';
  return {
    admin,
    owner: admin || (!!v.org && v.org === s.org),
    surveyor: admin || (!!v.org && !!s.surveyOrg && v.org === s.surveyOrg),
  };
}

/** 이 사람의 차례인가 — 보드 카드의 차례 줄을 사업 색으로 */
export function isMyTurn(v: ProgressViewer, s: ProgressSite & Sides, day: string = koreaToday()): boolean {
  const t = turnOf(s, day);
  if (!t || v.role === 'viewer') return false;
  // 한백 관리자는 「한백」 차례만 제 것으로 칠한다(협력사의 차례도 대신 할 수 있지만, 남의 차례까지 칠하면 다 칠해진다)
  if (t.who === 'hanbaek') return sidesOf(v, s).admin;
  if (t.who === 'surveyor') return !!v.org && v.org === s.surveyOrg;
  return !!v.org && v.org === s.org;
}

/** 제안에 고르는 사업자 · 상품 — 제안서 생성의 상품 넷과 받을 것을 기다리는 상품(구독형 리스 — 계약은 먼저 올 수 있다) */
export const PROPOSAL_PRODUCTS: readonly { company: string; label: string }[] = [
  ...PRODUCTS.map((p) => ({ company: p.company, label: p.label })),
  ...UPCOMING.map((p) => ({ company: p.company, label: p.label })),
];

/**
 * 진행 플랫폼을 상담 칸에서 못 고치는 까닭 — 제안 뒤에는 제안이 정본이라 제안에서만 고친다(한백). null 이면 고친다(담당 협력사 · 한백).
 * 화면(상담 「수정」의 플랫폼 칸)과 저장소(update)가 같은 판정을 본다.
 */
export const platformLock = (p: Pick<SiteProgress, 'proposedAt'>): string | null => (p.proposedAt ? '제안 뒤 — 제안에서 고침' : null);

/**
 * 파일의 자리 — 상담 첨부 · 실사보고서 · 계약 서류 · 시공 서류(허가증 · 검사필증 …). 옛 파일(자리 없음)은 상담 첨부다.
 * 계약 자리는 계약서와 같이 내는 증빙(등기부 · 의사록 · 결의서 · 허가서)도 받는다 — 이름이 「계약서」였다가 「계약 서류」가 됐다
 * (2026-12-10 한백 「증빙파일은 근데 계약서랑 같이 넣어야하는거 아닌가」 · lib/solar/checklist 는 답만 받는다). 저장값 'contract' 는 그대로다.
 */
export type FileSlot = 'consult' | 'survey' | 'contract' | 'build';
export const FILE_SLOTS: readonly FileSlot[] = ['consult', 'survey', 'contract', 'build'];
export const FILE_SLOT_LABEL: Record<FileSlot, string> = { consult: '첨부파일', survey: '실사보고서', contract: '계약 서류', build: '시공 서류' };
/** 그 자리에 올리고 빼는 쪽 — 실사보고서는 실사 협력사, 나머지는 담당 협력사(한백 관리자는 다) */
export const slotSide = (slot: FileSlot): 'surveyor' | 'owner' => (slot === 'survey' ? 'surveyor' : 'owner');
export const fileSlotOf = (raw: unknown): FileSlot => FILE_SLOTS.find((s) => s === raw) ?? 'consult';

// ── 사람이 한 일 → 칸 ─────────────────────────────────────────────

/**
 * 진행을 바꾸는 일 — 화면의 단추 하나가 하나다. `null` 값은 그 일을 무르는 것이다(되돌릴 길 — 화면 규칙 7).
 *   assign     실사 협력사 배정 · 바꾸기 · 지정 취소(org null)       — 한백 관리자. 결과 전까지. 바꾸면 잡힌 실사일이 걷힌다
 *   schedule   실사일 잡기 · 바꾸기 · 무르기(date null)             — 실사 협력사
 *   result     실사 결과 올리기 · 고치기 · 무르기(result null)       — 실사 협력사. 제안 뒤에는 잠긴다
 *   propose    제안 적기 · 무르기                                    — 한백 관리자. 실사 완료(설치 불가 아님) 뒤 · 체크리스트가 다
 *              찬 뒤(lib/solar/checklist — 2026-12-10). 사업자 · 상품은 진행
 *              플랫폼(상담 때 적은 것)을 이어받아 고칠 수 있고, 무르면 제안일만 걷힌다(플랫폼은 남는다 — 상담 때 적은 값이다)
 *   contract   계약 체결 적기 · 무르기                               — 한백 관리자
 *   fail       계약 실패로 닫기(reason) · 다시 진행(reason null)     — 한백 관리자. 실사 완료부터 사업자 접수 전까지
 *   handover   사업자 접수 적기 · 무르기                             — 한백 관리자
 *   build      시공 날짜 하나 적기 · 지우기(key · date)              — 한백 관리자
 *   hold       보류(재접촉일 · 사유) · 고치기 · 다시 진행(until null)  — 담당 협력사. 영업 중 칸(SALES_STAGES)에서만 · 재접촉일은 내일부터.
 *              단계는 그대로다 — 진행의 일(무르기 빼고)이 적히면 보류가 저절로 풀린다(그 현장은 다시 움직인다)
 */
export type ProgressAction =
  | { action: 'assign'; org: string | null }
  | { action: 'schedule'; date: string | null }
  | { action: 'result'; result: SurveyResult | null; kw?: number | null; note?: string | null }
  | { action: 'propose'; partner: string | null; product?: string | null; date?: string | null }
  | { action: 'contract'; date: string | null; kw?: number | null }
  | { action: 'fail'; reason: string | null }
  | { action: 'handover'; date: string | null }
  | { action: 'build'; key: BuildKey; date: string | null }
  | { action: 'hold'; until: string | null; reason?: string | null };

export const ACTION_NAMES = ['assign', 'schedule', 'result', 'propose', 'contract', 'fail', 'handover', 'build', 'hold'] as const;
export type ActionName = (typeof ACTION_NAMES)[number];

/**
 * 일마다 맡은 쪽 — 화면은 단추를, 저장소는 거절을, 보드는 차례(turnOf)를 이것으로 가른다. 계약 · 실패 · 시공 날짜는 당분간 한백이
 * 적는다(2026-12-07 한백 「계약 실패 시공날짜는 일단 한백이 적는거로」 — 처음엔 담당 협력사였다). 담당 협력사에게 열 때는 그 셋을
 * 'owner' 로 — 계약서 · 시공 서류 파일은 지금도 담당 협력사가 올린다(slotSide).
 */
export const ACTION_SIDE: Record<ActionName, TurnWho> = {
  assign: 'hanbaek',
  schedule: 'surveyor',
  result: 'surveyor',
  propose: 'hanbaek',
  contract: 'hanbaek',
  fail: 'hanbaek',
  handover: 'hanbaek',
  build: 'hanbaek',
  // 영업을 이어 가는 쪽 — 고객과 닿는 담당 협력사(한백 관리자는 sidesOf 가 owner 로 친다)
  hold: 'owner',
};

export function canAct(v: ProgressViewer, s: Sides, action: ActionName): boolean {
  if (v.role === 'viewer') return false;
  const side = sidesOf(v, s);
  const need = ACTION_SIDE[action];
  return need === 'hanbaek' ? side.admin : side[need];
}

export const NOTE_MAX = 1000;

/** 제안을 적고 고치는 칸 — 실사 완료(체크리스트가 남았으면 그 까닭으로 막힌다) · 제안 대기 · 제안 */
export const PROPOSABLE: readonly Stage[] = ['실사 완료', '제안 대기', '제안'];
/** 계약 실패로 닫을 수 있는 칸 — 실사 완료부터 사업자 접수 전까지 */
export const FAILABLE: readonly Stage[] = ['실사 완료', '제안 대기', '제안', '계약 체결'];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 날짜 칸 — 있는 날인지 본다. 해낸 일의 날(실사 예정일 빼고)은 오늘 뒤일 수 없다 */
export function cleanDay(raw: unknown, what: string, today: string, { future = false } = {}): string {
  const d = typeof raw === 'string' ? raw.trim() : '';
  if (!DAY_RE.test(d) || Number.isNaN(Date.parse(`${d}T00:00:00Z`)) || new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) !== d) {
    throw new Error(`${what}을(를) 날짜(YYYY-MM-DD)로 넣어 주세요.`);
  }
  if (!future && d > today) throw new Error(`${what}은(는) 오늘(${today}) 뒤일 수 없습니다 — 한 일의 날짜를 적습니다.`);
  return d;
}

/** 용량(kW) — 0 보다 크고 소수 한 자리까지 */
export function cleanKw(raw: unknown, what: string): number {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw.replace(/,/g, '')) : NaN;
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${what}(kW)을 0 보다 큰 수로 넣어 주세요.`);
  if (n > 1_000_000) throw new Error(`${what}이(가) 너무 큽니다.`);
  return Math.round(n * 10) / 10;
}

const textOf = (v: unknown): string => (typeof v === 'string' ? v.normalize('NFC').trim() : '');

/** 보류를 걷는 칸 */
const UNHOLD: Partial<SiteProgress> = { heldAt: null, holdUntil: null, holdReason: null };

/** 일을 해낸 것인가(무르기가 아니다) — 보류 중에 이것이 적히면 보류가 풀린다 */
function doing(a: ProgressAction): boolean {
  switch (a.action) {
    case 'assign':
      return a.org !== null;
    case 'schedule':
    case 'contract':
    case 'handover':
    case 'build':
      return a.date !== null;
    case 'result':
      return a.result !== null;
    case 'propose':
      return a.partner !== null;
    case 'fail':
      return a.reason !== null;
    case 'hold':
      return false;
  }
}

/**
 * 일 하나 → 바꿀 칸. 차례가 아니면 그 까닭으로 던진다(저장소에서 422). 권한은 따로 본다(canAct) — 여기는 「지금 할 수 있는 일인가」만.
 * 실사 협력사가 태양광 참여 협력사인지는 저장소가 DB 에서 본다(지금 값이라).
 * ★보류 중에 일이 적히면 보류가 풀린다★ — 실사일을 잡거나 제안 · 계약을 적은 현장은 다시 움직이는 중이다(무르기는 풀지 않는다).
 */
export function progressPatch(p: ProgressSite, a: ProgressAction, today: string): Partial<SiteProgress> {
  const patch = stepPatch(p, a, today);
  if (p.heldAt && doing(a) && Object.keys(patch).length > 0) return { ...patch, ...UNHOLD };
  return patch;
}

function stepPatch(p: ProgressSite, a: ProgressAction, today: string): Partial<SiteProgress> {
  const stage = stageOf(p);
  switch (a.action) {
    case 'assign': {
      if (p.surveyedAt) throw new Error('실사 결과가 올라온 뒤에는 실사 협력사를 바꿀 수 없습니다 — 결과를 먼저 무릅니다.');
      const org = textOf(a.org) || null;
      if (org === p.surveyOrg) return {};
      // 실사일은 그 협력사가 잡은 날이다 — 협력사가 바뀌면 걷는다
      return { surveyOrg: org, surveyDate: null };
    }
    case 'schedule': {
      if (p.surveyedAt) throw new Error('실사 결과가 올라온 뒤에는 실사일을 바꿀 수 없습니다 — 결과를 먼저 무릅니다.');
      if (a.date === null) return { surveyDate: null };
      if (!p.surveyOrg) throw new Error('실사 협력사 배정 전 — 실사일을 잡을 수 없습니다.');
      return { surveyDate: cleanDay(a.date, '실사일', today, { future: true }) };
    }
    case 'result': {
      if (p.proposedAt) throw new Error('제안 뒤에는 실사 결과가 잠깁니다 — 제안을 먼저 무릅니다.');
      if (p.failedAt) throw new Error('계약 실패로 닫힌 현장 — 「다시 진행」을 먼저 누릅니다.');
      if (a.result === null) return { surveyedAt: null, surveyResult: null, surveyKw: null, surveyNote: null };
      if (!p.surveyDate) throw new Error('실사일을 잡기 전 — 결과를 올릴 수 없습니다.');
      const result = SURVEY_RESULTS.find((r) => r === a.result);
      if (!result) throw new Error('실사 결과(설치 가능 · 조건부 가능 · 설치 불가)를 골라 주세요.');
      const note = textOf(a.note) || null;
      if (note && note.length > NOTE_MAX) throw new Error(`메모는 ${NOTE_MAX}자까지입니다.`);
      if (result === '조건부 가능' && !note) throw new Error('조건부 가능이면 조건을 적어 주세요.');
      if (result === '설치 불가' && !note) throw new Error('설치 불가면 사유를 적어 주세요.');
      const kw = result === '설치 불가' ? null : cleanKw(a.kw, '실사 용량');
      // 결과를 고쳐도 올린 날은 처음 그대로 — 칸에 들어온 날이 흔들리지 않게
      return { surveyedAt: p.surveyedAt ?? today, surveyResult: result, surveyKw: kw, surveyNote: note };
    }
    case 'propose': {
      if (p.contractedAt || p.failedAt) throw new Error('계약 체결 · 실패 뒤에는 제안을 바꿀 수 없습니다 — 그것을 먼저 무릅니다.');
      // 무르기는 제안일만 — 사업자 · 상품은 진행 플랫폼이라 남는다(상담 칸에서 다시 고칠 수 있게 된다)
      if (a.partner === null) return p.proposedAt ? { proposedAt: null } : {};
      if (!PROPOSABLE.includes(stage)) throw new Error(stage === '설치 불가' ? '설치 불가 현장 — 제안할 수 없습니다.' : '실사 완료 전 — 제안을 적을 수 없습니다.');
      // 처음 제안할 때만 체크리스트를 본다 — 제안 뒤에는 답을 못 지우므로(checkPatch) 다시 제안(사업자 · 상품 고치기)할 때도 차 있다.
      // 체크리스트 전에 제안한 현장이 사업자를 바꾸느라 막히지 않게 하는 것이기도 하다
      const gate = p.proposedAt ? null : checkGate(p.checklist, p.kind);
      if (gate) throw new Error(`${gate.replace(' — 제안 불가', '')} — 상담 · 실사 체크리스트에 다 답해야 제안합니다.`);
      const partner = textOf(a.partner);
      const product = textOf(a.product);
      if (!PROPOSAL_PRODUCTS.some((x) => x.company === partner && x.label === product)) throw new Error('사업자 · 상품을 골라 주세요.');
      return { partner, product, proposedAt: cleanDay(a.date ?? today, '제안일', today) };
    }
    case 'contract': {
      if (p.handedAt) throw new Error('사업자 접수 뒤에는 계약을 무를 수 없습니다 — 사업자 접수를 먼저 무릅니다.');
      if (p.failedAt) throw new Error('계약 실패로 닫힌 현장 — 「다시 진행」을 먼저 누릅니다.');
      if (a.date === null) return { contractedAt: null, contractKw: null };
      if (!p.proposedAt) throw new Error('제안 전 — 계약 체결을 적을 수 없습니다.');
      return { contractedAt: cleanDay(a.date, '계약일', today), contractKw: cleanKw(a.kw, '계약 용량') };
    }
    case 'fail': {
      if (a.reason === null) {
        if (!p.failedAt) return {};
        return { failedAt: null, failReason: null };
      }
      if (p.handedAt) throw new Error('사업자 접수 뒤에는 계약 실패로 닫을 수 없습니다.');
      if (!FAILABLE.includes(stage)) throw new Error('실사 완료부터 사업자 접수 전까지만 계약 실패로 닫습니다.');
      const reason = textOf(a.reason);
      if (!reason) throw new Error('계약 실패 사유를 적어 주세요.');
      if (reason.length > NOTE_MAX) throw new Error(`사유는 ${NOTE_MAX}자까지입니다.`);
      return { failedAt: today, failReason: reason };
    }
    case 'handover': {
      if (a.date === null) {
        if (p.permitAt) throw new Error('발전사업허가일이 적힌 현장 — 그것을 먼저 지웁니다.');
        return { handedAt: null };
      }
      if (p.failedAt) throw new Error('계약 실패로 닫힌 현장 — 「다시 진행」을 먼저 누릅니다.');
      if (!p.contractedAt) throw new Error('계약 체결 전 — 사업자 접수를 적을 수 없습니다.');
      return { handedAt: cleanDay(a.date, '사업자 접수일', today) };
    }
    case 'build': {
      const i = BUILD_STEPS.findIndex((s) => s.key === a.key);
      if (i < 0) throw new Error('시공 칸을 찾지 못했습니다.');
      const step = BUILD_STEPS[i];
      const next = BUILD_STEPS[i + 1];
      if (a.date === null) {
        if (next && p[next.key]) throw new Error(`${next.label}이(가) 적힌 현장 — 그것을 먼저 지웁니다.`);
        return { [step.key]: null };
      }
      const prev = i === 0 ? { label: '사업자 접수일', at: p.handedAt } : { label: BUILD_STEPS[i - 1].label, at: p[BUILD_STEPS[i - 1].key] };
      if (!prev.at) throw new Error(`${prev.label} 전 — ${step.label}을(를) 적을 수 없습니다.`);
      return { [step.key]: cleanDay(a.date, step.label, today) };
    }
    case 'hold': {
      if (a.until === null) return p.heldAt ? UNHOLD : {};
      if (!SALES_STAGES.includes(stage)) {
        throw new Error(stage === '계약 체결' ? '계약 체결 뒤에는 보류하지 않습니다 — 사업자 접수를 기다리는 현장입니다.' : '닫힌 · 넘어간 현장 — 보류할 수 없습니다.');
      }
      const until = cleanDay(a.until, '재접촉일', today, { future: true });
      if (until <= today) throw new Error(`재접촉일은 내일부터 고릅니다(오늘 ${today}).`);
      const reason = textOf(a.reason);
      if (!reason) throw new Error('보류 사유를 적어 주세요.');
      if (reason.length > NOTE_MAX) throw new Error(`사유는 ${NOTE_MAX}자까지입니다.`);
      // 건 날은 처음 그대로 — 재접촉일 · 사유만 고쳐도 언제부터 쉬었는지가 남게
      return { heldAt: p.heldAt ?? today, holdUntil: until, holdReason: reason };
    }
  }
}

/** 받은 본문 → 일. 모르는 일이면 던진다(400) */
export function actionOf(raw: unknown): ProgressAction {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const name = ACTION_NAMES.find((n) => n === r.action);
  if (!name) throw new Error('무슨 일인지 모릅니다.');
  const nul = (k: string) => (r[k] === null || r[k] === undefined || r[k] === '' ? null : r[k]);
  switch (name) {
    case 'assign':
      return { action: name, org: nul('org') as string | null };
    case 'schedule':
    case 'contract':
    case 'handover':
      return { action: name, date: nul('date') as string | null, ...(name === 'contract' ? { kw: nul('kw') as number | null } : {}) } as ProgressAction;
    case 'result':
      return { action: name, result: nul('result') as SurveyResult | null, kw: nul('kw') as number | null, note: nul('note') as string | null };
    case 'propose':
      return { action: name, partner: nul('partner') as string | null, product: nul('product') as string | null, date: nul('date') as string | null };
    case 'fail':
      return { action: name, reason: nul('reason') as string | null };
    case 'build': {
      const key = BUILD_STEPS.find((s) => s.key === r.key)?.key;
      if (!key) throw new Error('시공 칸을 찾지 못했습니다.');
      return { action: name, key, date: nul('date') as string | null };
    }
    case 'hold':
      return { action: name, until: nul('until') as string | null, reason: nul('reason') as string | null };
  }
}

/** 감사 기록의 일 이름 — 무른 것은 「… 취소」 */
export function actionLabel(a: ProgressAction): string {
  switch (a.action) {
    case 'assign':
      return a.org ? '실사 협력사 배정' : '실사 협력사 지정 취소';
    case 'schedule':
      return a.date ? '실사일' : '실사일 취소';
    case 'result':
      return a.result ? '실사 결과' : '실사 결과 취소';
    case 'propose':
      return a.partner ? '제안' : '제안 취소';
    case 'contract':
      return a.date ? '계약 체결' : '계약 체결 취소';
    case 'fail':
      return a.reason ? '계약 실패' : '다시 진행';
    case 'handover':
      return a.date ? '사업자 접수' : '사업자 접수 취소';
    case 'build': {
      const step = BUILD_STEPS.find((s) => s.key === a.key)!;
      return a.date ? step.label : `${step.label} 지움`;
    }
    case 'hold':
      return a.until ? '보류' : '보류 풀기';
  }
}
