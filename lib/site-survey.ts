/**
 * 실사관리 — 단계 · 차례 · 권한 · 막는 것. 순수 모듈(시험 test/site-survey.test.ts). 화면과 저장소(lib/data/site-surveys)가 같은 판정을 본다.
 *
 * 에코일렉 앱의 실사 흐름을 한백 콘솔로 들였다(한백 지시 2026-12-01 「에코일렉 앱에서 실사요청부터 실사결과 단계 … 한백 포털로 가져오고
 * 싶어. 진행 밑에 실사관리를 하나 페이지 두고 칸반」 · 「영업자가 실사요청, 시공팀이 일정잡고 결과 올리기. 실사 완료 뒤 계약완료단계로
 * 되고, 계약접수하기로 넘어갈 수 있게」).
 *
 *   실사 요청 → 실사 예정 → 실사 완료 → 계약 체결 완료 → (계약 접수하기 → 계약관리의 현장)
 *   영업사가 요청    시공팀이 일정    시공팀이 결과    영업사가 알림     영업사가 서류 접수 — 현장이 생기면 이 실사는 「접수 완료」
 *
 * ★단계는 저장하지 않는다★ — 사람이 한 일에서 셈한다(콘솔의 lib/stage 와 같은 방식). 단계를 손으로 옮기는 단추를 두면
 * 「단계는 실사 완료인데 결과가 없는」 실사가 생긴다.
 *
 * ★이름은 「계약 체결 완료」다★(한백 2026-12-02 「계약 체결 완료 / 계약관리에 있는건 계약 확인 완료」 — 12-01 판은 「계약 체결」).
 * 계약관리의 계약완료(한백이 「계약 확인 완료」를 눌러 서류를 확인한 현장)와 다른 일이다 — 이 단계는 아파트와 계약을 맺었다는
 * 영업사의 알림이고 서류는 아직 안 냈다. 「체결」 · 「확인」이 둘을 가른다. 알리는 단추 이름은 「계약 체결 알리기」 그대로다.
 *
 * ★시공팀은 한백이 배정한다★(한백 2026-12-02 「영업자가 실사요청 할 때 시공팀은 한백이 배정하는걸로 정해줘」) — 영업사의 요청은 시공팀
 * 없이 들어와 한백 차례 「시공팀 지정」에 선다. ★턴키는 요청이 없다★(같은 날 「턴키는 요청이 따로없어」 — canRequest). 하루 전(12-01)에는 영업 쪽이 요청에서
 * 골랐다(「영업자는 어떤 시공팀 할건지 선택하게 해줘」) — 그 칩 · 영업사의 「바꾸기」는 걷었다. 공사 단가가 시공사마다 갈리니 누가 실사하는지를
 * 한백이 쥔다. 한백 관리자가 대신 요청하면 그 자리에서 골라도 비워도 된다.
 */
import type { BizType, CpoName, Court, PowerType, SurveyCharge } from '@/types/project';
import { BIZ_TYPES, CPO_NAMES, POWER_TYPES } from '@/types/project';
import { isHanbaek, type Role } from '@/lib/roles';
import { turnIsMine } from '@/lib/todo-types';
import { dayLabel } from '@/lib/business-days';
import { cleanCostLines, linesTotal, type CostLine } from '@/lib/site-survey-costs';

/* ── 값 ──────────────────────────────────────────────────────────────── */

export const SURVEY_RESULTS = ['설치 가능', '조건부 가능', '설치 불가', '실사 거부'] as const;
export type SurveyResult = (typeof SURVEY_RESULTS)[number];

/** 이대로는 계약으로 못 가는 결과 — 전력인입이 없다 */
export const isNoGo = (r: SurveyResult | null | undefined) => r === '설치 불가' || r === '실사 거부';
/**
 * 실사 거부 — 현장(관리사무소 · 입주자대표회의)이 실사를 받지 않았다. 본 것이 없어 비용 내역이 없다.
 * ★단계는 실사 완료 그대로다★(에코일렉 앱과 같다) — 빨간 「실사 거부」가 붙고 영업사 차례 「재실사 협의」. 재실사 일정을 잡으면 실사 예정으로 돌아간다.
 */
export const isRefused = (r: SurveyResult | null | undefined) => r === '실사 거부';

/** 기설치 — 급속 · 완속 · 과금형(콘센트). 0 도 적는다(세었고 없음) */
export const EXISTING_KINDS = [
  { key: 'fast', label: '급속' },
  { key: 'slow', label: '완속' },
  { key: 'billing', label: '과금형' },
] as const;
export type ExistingKey = (typeof EXISTING_KINDS)[number]['key'];
export type Existing = Record<ExistingKey, number | null>;
export const EMPTY_EXISTING: Existing = { fast: null, slow: null, billing: null };

/** 붙은 파일 — 실사보고서 · 사진(Blob site-surveys/{실사}/) */
export interface SurveyFile {
  url: string;
  name: string;
  size: number;
  /** 올린 때(ISO) */
  at: string;
  /** 올린 계정 */
  by: string;
}

export interface SiteSurvey {
  id: string;
  name: string;
  address: string;
  addressDetail: string | null;
  parking: number | null;
  existing: Existing;
  cpo: CpoName | null;
  bizType: BizType | null;
  qty: number | null;
  contactName: string | null;
  contactPhone: string | null;
  request: string | null;
  salesOrg: string;
  gcOrg: string | null;
  requestedBy: string;
  requestedAt: string;
  surveyDate: string | null;
  scheduledAt: string | null;
  surveyedAt: string | null;
  surveyedBy: string | null;
  result: SurveyResult | null;
  powerType: PowerType | null;
  extraWork: string | null;
  extraLines: CostLine[];
  materialLines: CostLine[];
  files: SurveyFile[];
  contractedAt: string | null;
  failedAt: string | null;
  failReason: string | null;
  reopenedAt: string | null;
  projectId: string | null;
  updatedAt: string | null;
}

/** 보드 · 판정이 보는 사람 */
export interface SurveyViewer {
  role: Role;
  org: string | null;
}

/* ── 단계 ────────────────────────────────────────────────────────────── */

export const FLOW = ['실사 요청', '실사 예정', '실사 완료', '계약 체결 완료'] as const;
export type FlowStage = (typeof FLOW)[number];
/** 흐름 밖 — 보드 끝. 접수 완료는 계약관리로 넘어간 실사, 설치 불가 · 계약 실패는 멈춘 실사 */
export const ENDS = ['접수 완료', '설치 불가', '계약 실패'] as const;
export type Stage = FlowStage | (typeof ENDS)[number];
export const BOARD: readonly Stage[] = [...FLOW, ...ENDS];

type StageFacts = Pick<SiteSurvey, 'projectId' | 'surveyedAt' | 'result' | 'failedAt' | 'contractedAt' | 'surveyDate'>;

export function stageOf(s: StageFacts): Stage {
  if (s.projectId) return '접수 완료';
  if (s.surveyedAt && s.result === '설치 불가') return '설치 불가';
  if (s.failedAt) return '계약 실패';
  if (s.contractedAt) return '계약 체결 완료';
  if (s.surveyedAt) return '실사 완료';
  if (s.surveyDate) return '실사 예정';
  return '실사 요청';
}

export type TurnWho = '한백' | '시공팀' | '영업사';

/** 지금 누가 무엇을 할 차례인가 — 끝난 · 멈춘 실사는 차례가 없다 */
export function turnOf(s: StageFacts & Pick<SiteSurvey, 'gcOrg'>): { who: TurnWho; what: string } | null {
  switch (stageOf(s)) {
    case '실사 요청':
      return s.gcOrg ? { who: '시공팀', what: '실사 일정 잡기' } : { who: '한백', what: '시공팀 지정' };
    case '실사 예정':
      return { who: '시공팀', what: '실사 결과 올리기' };
    case '실사 완료':
      return isRefused(s.result) ? { who: '영업사', what: '재실사 협의' } : { who: '영업사', what: '계약 체결 알리기' };
    case '계약 체결 완료':
      return { who: '영업사', what: '계약 접수하기' };
    default:
      return null;
  }
}

/** 이 사람의 차례인가 — 보드 카드의 차례 줄을 사업 색으로 */
export function isMyTurn(v: SurveyViewer, s: SiteSurvey): boolean {
  const t = turnOf(s);
  if (!t) return false;
  if (t.who === '한백') return v.role === 'admin';
  return t.who === '시공팀' ? onGcSide(v, s) && v.role !== 'admin' : onSalesSide(v, s) && v.role !== 'admin';
}

/** 차례의 자리를 할 일의 담당(Court) 말로 — 시공팀은 현장의 시공사 자리다(구분 cons · salesCons, GC_ROLES 와 같다) */
const COURT_OF_TURN: Record<TurnWho, Court> = { 한백: '한백', 영업사: '영업사', 시공팀: '시공사' };

/**
 * 이 계정의 할 일인 차례 — 사이드바 「실사관리」의 수 · 할 일(lib/todos). 아니면 null.
 *
 * ★현장 할 일과 같은 판정이다★(lib/todo-types turnIsMine — 그 자리를 맡는 구분인가 · 소속이 그 실사의 영업사 · 시공팀인가). 협력사는 제 쪽
 * 차례를 센다(한백 2026-12-07 「내 차례 수」 — 영업사: 재실사 협의 · 계약 체결 알리기 · 계약 접수하기, 시공팀: 일정 잡기 · 결과 올리기).
 * 보드 카드의 isMyTurn 과 다른 것 하나 — 열람 전용도 한백의 차례(시공팀 지정)를 센다(할 일은 한백의 눈이 같이 본다, COURTS_OF_ROLE).
 * 한백 관리자는 양쪽 손이 다 있어도 한백의 차례만 센다 — 협력사의 차례까지 세면 한백의 수가 협력사가 할 때까지 안 준다.
 * kind 는 차례 이름(할 일 칸), what 은 카드 둘째 줄 — 시공팀 쪽은 요청한 영업사(결과 올리기는 실사일), 영업사 쪽은 시공팀 · 결과.
 */
export function surveyTodoOf(v: SurveyViewer, s: SiteSurvey): { kind: string; what: string } | null {
  const t = turnOf(s);
  if (!t || !turnIsMine(COURT_OF_TURN[t.who], v.role, v.org, s)) return null;
  const what =
    t.who === '영업사'
      ? [s.gcOrg, s.result].filter(Boolean).join(' · ') || stageOf(s)
      : t.what === '실사 결과 올리기' && s.surveyDate
        ? `실사 ${dayLabel(s.surveyDate)}`
        : `${s.salesOrg} 요청`;
  return { kind: t.what, what };
}

/** 그 단계에 들어선 때(ISO) — 보드의 「N일 경과」. 다시 진행한 실사는 닫혀 있던 날을 세지 않는다 */
export function stageSince(s: SiteSurvey): string {
  const at = (() => {
    switch (stageOf(s)) {
      case '실사 예정':
        return s.scheduledAt ?? s.requestedAt;
      case '실사 완료':
      case '설치 불가':
        return s.surveyedAt ?? s.requestedAt;
      case '계약 체결 완료':
        return s.contractedAt ?? s.requestedAt;
      case '계약 실패':
        return s.failedAt ?? s.requestedAt;
      default:
        return s.requestedAt;
    }
  })();
  return s.reopenedAt && s.reopenedAt > at ? s.reopenedAt : at;
}

/* ── 권한 ────────────────────────────────────────────────────────────────
 * 한백의 눈(관리자 · 열람 전용)은 전부 보고, 협력사는 제 소속이 영업사거나 시공팀인 실사만 본다.
 * 손은 쪽마다 — 영업사 쪽(요청 · 계약)과 시공팀 쪽(일정 · 결과 · 실사보고서). 한백 관리자는 양쪽을 다 한다.
 * 열람 전용의 쓰기는 쓰기 껍데기가 먼저 막고, 여기서도 협력사 구분이 아니라 false 다.
 */

/*
 * 영업사 쪽의 구분에 턴키가 남아 있는 것은 그 전에 턴키가 요청한 실사(12-01 ~ 12-02)와 영업 · 턴키 계정을 같이 쓰는 소속 때문이다 —
 * 새 요청은 canRequest 가 막는다.
 */
const SALES_ROLES: readonly Role[] = ['sales', 'salesCons'];
const GC_ROLES: readonly Role[] = ['cons', 'salesCons'];

/**
 * 실사를 요청하는 구분 — 영업사(영업 계정)와 한백 관리자. ★턴키는 요청이 없다★(한백 2026-12-02 「턴키는 요청이 따로없어」).
 * 턴키는 한백이 시공팀으로 배정한 실사를 맡는다(GC_ROLES).
 */
export const canRequest = (role: Role) => role === 'admin' || role === 'sales';

export const canSee = (v: SurveyViewer, s: Pick<SiteSurvey, 'salesOrg' | 'gcOrg'>) =>
  isHanbaek(v.role) || (!!v.org && (v.org === s.salesOrg || v.org === s.gcOrg));

/** 영업사 쪽 — 그 실사를 요청한 소속의 영업 계정, 또는 한백 관리자 */
export const onSalesSide = (v: SurveyViewer, s: Pick<SiteSurvey, 'salesOrg'>) =>
  v.role === 'admin' || (!!v.org && v.org === s.salesOrg && SALES_ROLES.includes(v.role));

/** 시공팀 쪽 — 지정된 시공팀 소속의 시공 · 턴키 계정, 또는 한백 관리자 */
export const onGcSide = (v: SurveyViewer, s: Pick<SiteSurvey, 'gcOrg'>) =>
  v.role === 'admin' || (!!v.org && !!s.gcOrg && v.org === s.gcOrg && GC_ROLES.includes(v.role));

/** 닫힌 실사 — 계약 실패로 닫혔거나 접수로 현장이 생겼다. 「다시 진행」 말고는 손대지 않는다 */
const closed = (s: Pick<SiteSurvey, 'failedAt' | 'projectId'>) => !!s.failedAt || !!s.projectId;

/** 요청 고치기 — 영업사는 실사 결과가 나오기 전까지, 한백 관리자는 계약 체결 전까지 */
export const canEditRequest = (v: SurveyViewer, s: SiteSurvey) =>
  !closed(s) && !s.contractedAt && (v.role === 'admin' || (onSalesSide(v, s) && !s.surveyedAt));

/**
 * 시공팀 배정 · 바꾸기 · 비우기 — ★한백 관리자만★, 결과가 나오기 전까지(일정이 잡혔으면 걷힌다 — 새 시공팀이 잡는다).
 * 영업 쪽은 요청에서도 상세에서도 시공팀을 고르지 않는다(한백 2026-12-02 「시공팀은 한백이 배정」).
 */
export const canAssignGc = (v: SurveyViewer, s: SiteSurvey) => v.role === 'admin' && !closed(s) && !s.surveyedAt;

/** 실사 일정 잡기 · 바꾸기 — 시공팀, 결과를 올리기 전까지. 실사 거부를 받은 실사는 재실사 일정을 잡는다 */
export const canSchedule = (v: SurveyViewer, s: SiteSurvey) =>
  !closed(s) && !s.contractedAt && !!s.gcOrg && onGcSide(v, s) && (!s.surveyedAt || isRefused(s.result));

/** 재실사 일정인가 — 거부 결과를 걷고 실사 예정으로 돌아간다(거부 사유는 감사기록에 남는다) */
export const isResurvey = (s: Pick<SiteSurvey, 'surveyedAt' | 'result'>) => !!s.surveyedAt && isRefused(s.result);

/**
 * 실사 결과 올리기 · 고치기(실사보고서도 같은 문) — 시공팀, 일정이 잡힌 뒤부터 ★계약 체결 전까지★.
 * 체결 뒤에 고쳐야 하면 영업사가 「체결 취소」로 되돌린다 — 영업사가 계약을 알린 뒤에 조건이 몰래 바뀌지 않게.
 */
export const canRecord = (v: SurveyViewer, s: SiteSurvey) => !closed(s) && !s.contractedAt && !!s.surveyDate && onGcSide(v, s);

/** 계약 체결 알리기 — 영업사, 실사 완료(설치 가능 · 조건부 가능) 동안 */
export const canContract = (v: SurveyViewer, s: SiteSurvey) =>
  stageOf(s) === '실사 완료' && !isRefused(s.result) && onSalesSide(v, s);

/** 체결 취소 — 영업사, 접수 전까지 */
export const canUncontract = (v: SurveyViewer, s: SiteSurvey) => stageOf(s) === '계약 체결 완료' && onSalesSide(v, s);

/** 계약 접수하기 — 영업사, 계약 체결 뒤. 접수 화면이 이 실사의 값으로 채워져 열린다 */
export const canIntake = (v: SurveyViewer, s: SiteSurvey) => stageOf(s) === '계약 체결 완료' && onSalesSide(v, s);

/** 계약 실패로 닫기 — 영업사, 흐름 안(요청 ~ 체결)에서 */
export const canFail = (v: SurveyViewer, s: SiteSurvey) => (FLOW as readonly Stage[]).includes(stageOf(s)) && onSalesSide(v, s);

/** 다시 진행 — 영업사, 계약 실패로 닫힌 실사 */
export const canReopen = (v: SurveyViewer, s: SiteSurvey) => !!s.failedAt && !s.projectId && onSalesSide(v, s);

/** 지우기 — 한백 관리자(접수 전), 또는 요청한 영업사가 일정이 잡히기 전 */
export const canRemove = (v: SurveyViewer, s: SiteSurvey) =>
  !s.projectId && (v.role === 'admin' || (onSalesSide(v, s) && !s.surveyDate && !s.surveyedAt));

/* ── 요청 ────────────────────────────────────────────────────────────── */

export const SURVEY_LIMITS = { name: 80, address: 200, addressDetail: 100, contact: 40, phone: 30, request: 2000, reason: 500, extraWork: 2000, count: 100_000 } as const;

export interface RequestInput {
  name: string;
  address: string;
  addressDetail: string | null;
  parking: number | null;
  existing: Existing;
  cpo: CpoName | null;
  bizType: BizType | null;
  qty: number | null;
  contactName: string | null;
  contactPhone: string | null;
  request: string | null;
}

/** 칸 차례대로 — 단추 이름에 그대로 적는다(「주차면 수 미입력 — 요청 불가」) */
export function requestBlocker(d: RequestInput): string | null {
  if (!d.name.trim()) return '현장명 미입력 — 요청 불가';
  if (!d.address.trim()) return '주소 미입력 — 요청 불가';
  if (!d.parking) return '주차면 수 미입력 — 요청 불가';
  const missing = EXISTING_KINDS.filter((k) => d.existing[k.key] === null).map((k) => k.label);
  if (missing.length) return `기설치 ${missing.join(' · ')} 미입력 — 요청 불가`;
  if (!d.cpo) return '운영사 미선택 — 요청 불가';
  if (!d.bizType) return '사업구분 미선택 — 요청 불가';
  if (!d.qty) return '설치 희망 대수 미입력 — 요청 불가';
  return null;
}

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.normalize('NFC').trim().slice(0, max) : '');
const opt = (v: unknown, max: number): string | null => str(v, max) || null;
/** 0 이상의 정수 — 비우면 null(0 은 「세었고 없음」이라 남긴다) */
const count = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d]/g, ''));
  return Number.isInteger(n) && n >= 0 && n <= SURVEY_LIMITS.count ? n : null;
};

/** 화면이 보낸 요청을 다듬고 막는 것이 있으면 그 말로 멈춘다 */
export function cleanRequest(raw: unknown): RequestInput {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const ex = (r.existing && typeof r.existing === 'object' ? r.existing : {}) as Record<string, unknown>;
  const input: RequestInput = {
    name: str(r.name, SURVEY_LIMITS.name),
    address: str(r.address, SURVEY_LIMITS.address),
    addressDetail: opt(r.addressDetail, SURVEY_LIMITS.addressDetail),
    parking: count(r.parking) || null,
    existing: { fast: count(ex.fast), slow: count(ex.slow), billing: count(ex.billing) },
    cpo: (CPO_NAMES as readonly string[]).includes(r.cpo as string) ? (r.cpo as CpoName) : null,
    bizType: (BIZ_TYPES as readonly string[]).includes(r.bizType as string) ? (r.bizType as BizType) : null,
    qty: count(r.qty) || null,
    contactName: opt(r.contactName, SURVEY_LIMITS.contact),
    contactPhone: opt(r.contactPhone, SURVEY_LIMITS.phone),
    request: opt(r.request, SURVEY_LIMITS.request),
  };
  const block = requestBlocker(input);
  if (block) throw new Error(block.replace(/ — 요청 불가$/, ''));
  return input;
}

/* ── 설치 가능 대수 (에코일렉 앱과 같은 셈) ─────────────────────────────
 * 주차면의 2% · 5% — 친환경자동차법의 충전시설 설치 의무 비율(기축 100분의 2 이상 · 신축 100분의 5 이상). 「이상」이라 올림.
 * 기설치 인정 대수(보조금 사업 기준): 급속 1기 → 1 · 완속 1기 → 1 · 과금형은 4기까지 묶어 1(올림).
 */

export function recognizedOf(e: Existing): { fast: number; slow: number; billing: number; billingEq: number; total: number } | null {
  if (EXISTING_KINDS.some((k) => e[k.key] === null)) return null;
  const fast = e.fast ?? 0;
  const slow = e.slow ?? 0;
  const billing = e.billing ?? 0;
  const billingEq = Math.ceil(billing / 4);
  return { fast, slow, billing, billingEq, total: fast + slow + billingEq };
}

/** 의무 대수 — 주차면의 2% · 5%, 소수는 올림(raw 는 올리기 전 · 표가 「10.4 올림」으로 보인다). 주차면을 모르면 null */
export function mandatoryOf(parking: number | null): Array<{ pct: 2 | 5; raw: number; count: number }> | null {
  if (!parking) return null;
  return ([2, 5] as const).map((pct) => ({ pct, raw: (parking * pct) / 100, count: Math.ceil((parking * pct) / 100) }));
}

/** 「급속 1 + 완속 2 + 과금형 5기 → 2」 — 기설치 인정 대수가 어디서 왔나. 0 인 칸은 빼고, 다 0 이면 「0」 */
export function recognizedText(k: NonNullable<ReturnType<typeof recognizedOf>>): string {
  const parts = [k.fast ? `급속 ${k.fast}` : null, k.slow ? `완속 ${k.slow}` : null, k.billing ? `과금형 ${k.billing}기 → ${k.billingEq}` : null].filter(Boolean);
  return parts.length ? parts.join(' + ') : '0';
}

/** 의무 대수에서 인정 대수를 뺀 것 — 0 밑으로 내려가지 않는다. 셀 수 없으면 null */
export function installableOf(parking: number | null, existing: Existing): { have: number; rows: Array<{ pct: 2 | 5; due: number; count: number }> } | null {
  const due = mandatoryOf(parking);
  const recognized = recognizedOf(existing);
  if (!due || !recognized) return null;
  const have = recognized.total;
  return { have, rows: due.map(({ pct, count }) => ({ pct, due: count, count: Math.max(0, count - have) })) };
}

/* ── 결과 ────────────────────────────────────────────────────────────── */

export interface ResultInput {
  result: SurveyResult | null;
  powerType: PowerType | null;
  extraWork: string;
  extraLines: CostLine[];
  materialLines: CostLine[];
}

/** 결과마다 글 칸의 이름 — 조건부 가능은 조건, 설치 불가는 불가 사유, 실사 거부는 거부 사유(셋 다 필수), 설치 가능은 메모(선택) */
export const extraWorkLabel = (r: SurveyResult | null) =>
  r === '조건부 가능' ? '조건' : r === '설치 불가' ? '불가 사유' : r === '실사 거부' ? '거부 사유' : '메모';

/** 실사보고서는 조건부 가능일 때만 필수 — 영업사가 관리사무소에 조건을 설명할 근거다(에코일렉 앱과 같다) */
export const reportNeeded = (r: SurveyResult | null) => r === '조건부 가능';

/** 결과를 올리는 단추를 막는 것 — 차례대로. 단추 이름에 그대로 */
export function resultBlocker(d: ResultInput, reportCount: number): string | null {
  if (!d.result) return '실사 결과 미선택 — 완료 불가';
  // 실사 거부 — 본 것이 없다: 전력인입 · 비용 내역 없이 거부 사유만 받는다(비용 줄은 저장 때 걷는다 — 숨은 칸이 막지 않게 여기서 끝)
  if (isRefused(d.result)) return d.extraWork.trim() ? null : '거부 사유 미입력 — 완료 불가';
  if (!isNoGo(d.result) && !d.powerType) return '전력인입 미선택 — 완료 불가';
  if (d.result !== '설치 가능' && !d.extraWork.trim()) return `${extraWorkLabel(d.result)} 미입력 — 완료 불가`;
  for (const [what, lines] of [['추가공사', d.extraLines], ['자재', d.materialLines]] as const) {
    const bad = lines.find((l) => !l.name.trim() || !(l.qty > 0) || !(l.unit > 0));
    if (bad) {
      return !bad.name.trim()
        ? `${what} 품목 미입력 — 완료 불가`
        : !(bad.qty > 0)
          ? `${bad.name.trim()} 수량 미입력 — 완료 불가`
          : `${bad.name.trim()} 단가 미입력 — 완료 불가`;
    }
  }
  if (reportNeeded(d.result) && reportCount === 0) return '조건부 가능 · 실사보고서 0장 — 완료 불가';
  return null;
}

/**
 * 화면이 보낸 결과를 다듬는다 — 실사 거부는 전력인입 · 비용 줄을 걷고, 설치 불가는 전력인입을 걷는다(본 것이 없거나 깔 것이 없다).
 * 막는 것은 부르는 쪽이 resultBlocker 로(실사보고서 장 수는 저장소가 안다).
 */
export function cleanResult(raw: unknown): ResultInput {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const result = (SURVEY_RESULTS as readonly string[]).includes(r.result as string) ? (r.result as SurveyResult) : null;
  const powerType = (POWER_TYPES as readonly string[]).includes(r.powerType as string) ? (r.powerType as PowerType) : null;
  const refused = isRefused(result);
  return {
    result,
    powerType: isNoGo(result) ? null : powerType,
    extraWork: str(r.extraWork, SURVEY_LIMITS.extraWork),
    extraLines: refused ? [] : cleanCostLines(r.extraLines),
    materialLines: refused ? [] : cleanCostLines(r.materialLines),
  };
}

/**
 * 정산이 보는 실사 비용 — 그 실사 결과의 추가공사비 · 자재비 합(원 · 부가세 별도). ★영업비에서 빼서 시공비로 넘긴다★
 * (lib/settlement surveyShiftOf · 한백 2026-12-02). 계약으로 간 결과(설치 가능 · 조건부 가능)만 센다. 비용이 0 원이면 null.
 * DB 의 줄은 저장할 때 다듬었으니(cleanResult) 여기서는 수량 · 단가만 읽는다 — cleanCostLines 는 줄 수가 넘치면 던져서,
 * 현장 목록을 읽는 자리(store/shared recordsOf)에서 부르면 실사 하나가 보드 전체를 세운다.
 */
export function surveyChargeOf(s: {
  id: string; result: string | null; extraLines: unknown; materialLines: unknown;
}): SurveyCharge | null {
  if (s.result !== '설치 가능' && s.result !== '조건부 가능') return null;
  const totalOf = (raw: unknown) => {
    if (!Array.isArray(raw)) return 0;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
    return linesTotal(raw.map((x) => ({ qty: num((x as Partial<CostLine>)?.qty), unit: num((x as Partial<CostLine>)?.unit) })));
  };
  const extra = totalOf(s.extraLines);
  const material = totalOf(s.materialLines);
  return extra + material > 0 ? { surveyId: s.id, extra, material } : null;
}

/* ── 번호 · 파일 자리 ────────────────────────────────────────────────── */

export const surveyIdOf = (year: number, n: number) => `SV-${year}-${String(n).padStart(3, '0')}`;
export const SURVEY_ID_RE = /^SV-\d{4}-\d{3,}$/;

export const surveyFilePrefix = (id: string) => `site-surveys/${id}/`;
export const SURVEY_FILE_MAX_BYTES = 100 * 1024 * 1024;

/** 올릴 자리 — 그 실사의 폴더 밑, 영문 · 숫자 이름(한글 이름은 붙일 때 기록에 남는다) */
export function surveyFilePathname(id: string, filename: string, now: Date = new Date()): string {
  const ext = (/\.([A-Za-z0-9]{1,8})$/.exec(filename)?.[1] ?? 'bin').toLowerCase();
  const stamp = now.toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${surveyFilePrefix(id)}${stamp}-${rand}.${ext}`;
}

/* ── 접수로 넘길 값 ──────────────────────────────────────────────────── */

/** 접수 화면(/projects/new?survey=)이 처음 채울 값 — 실사가 아는 것만 */
export interface IntakePrefill {
  surveyId: string;
  cpo: CpoName | null;
  name: string;
  addr: string;
  parkTotal: number | null;
  powerType: PowerType | null;
  bizType: BizType | null;
  qty: number | null;
  tel: string | null;
  salesOrg: string;
  gcOrg: string | null;
}

export function intakePrefillOf(s: SiteSurvey): IntakePrefill {
  return {
    surveyId: s.id,
    cpo: s.cpo,
    name: s.name,
    addr: [s.address, s.addressDetail].filter(Boolean).join(' '),
    parkTotal: s.parking,
    powerType: s.powerType,
    bizType: s.bizType,
    qty: s.qty,
    tel: s.contactPhone,
    salesOrg: s.salesOrg,
    gcOrg: s.gcOrg,
  };
}
