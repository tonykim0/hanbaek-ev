/**
 * 태양광 파이프라인의 셈 — 보드 머리의 숫자 띠 · 칸 머리의 용량 · 카드의 「소식」 · 칸 안의 차례 (2026-12-14 잠재물량 → 2026-12-16 영업
 * 파이프라인 — 사용자 「지금 파이프라인 총 용량이 표시되는걸 오른쪽 구석에 박아놓으니 잘 안보여 · 중요한건 영업 파이프라인이 지속되고 이걸
 * 클로징 하는게 실사관리에서의 목적」 → 「응」).
 *
 * 현장 하나의 용량은 가장 뒤에 정해진 것 하나다 — 계약 → 실사 → 예상(siteKwOf · 보드 카드의 capacityOf 가 같은 차례를 거친다).
 * 용량을 아무도 안 적은 현장은 0 으로 더하지 않고 「용량 미정」으로 따로 센다 — 빠뜨린 것이 합에 묻히지 않게(화면 규칙 10).
 *
 * ★실사관리 띠★(salesBandOf) — 영업 중(상담 ~ 제안 · 보류 빼고) kW · 계약 체결(올해 · 이번 달 — 계약일로, 시공으로 넘어간 현장도 센다 ·
 * 그 뒤 계약 실패로 닫힌 현장은 빼고) · 챙길 것(확인일 지남 · 30일 넘게 조용 · 재접촉일 지남). 그전의 「잠재물량」(끝 칸 셋 빼고 실사 ·
 * 계약 · 시공 전부)은 영업과 시공을 한 수로 더해 클로징이 안 보였다 — 시공관리는 제 띠(buildBandOf)를 쓴다.
 * ★지속은 「다음 확인일」과 「마지막 소식」으로 본다★ — 호흡이 긴 영업은 칸에 머문 날이 다 커서(「90일 경과」) 쓸모가 없었다. 칸 안의 차례도
 * 확인일(보류는 재접촉일)이 이른 것이 위 → 확인일 없이 오래 조용한 것이 위다(followOrder).
 * 순수 모듈이다 — 보드 · 표 · 시험이 같은 셈을 본다.
 */
import { dayOf } from '@/lib/date';
import { BUILD_BOARD, isHeld, SALES_STAGES, stageOf, type ProgressSite, type Stage } from './progress';
import type { DueState } from './site-now';

/** 용량이 어디서 왔나 — 계약서 · 실사 결과 · 상담 때 적은 예상(부지 검토에서 넣었으면 그때의 설치 가능 용량) */
export type KwBasis = '계약' | '실사' | '예상';

type Kws = { contractKw: number | null; surveyKw: number | null; expectedKw: number | null };

/** 지금 볼 용량 — 가장 뒤에 정해진 것 하나. 셋 다 비었으면 null */
export function siteKwOf(s: Kws): { kw: number; basis: KwBasis } | null {
  if (s.contractKw !== null) return { kw: s.contractKw, basis: '계약' };
  if (s.surveyKw !== null) return { kw: s.surveyKw, basis: '실사' };
  if (s.expectedKw !== null) return { kw: s.expectedKw, basis: '예상' };
  return null;
}

/** 용량 합 — count 는 현장 수, unknown 은 그중 용량이 없는 현장 수(합에 안 든다) */
export type KwSum = { kw: number; count: number; unknown: number };

/** 용량들의 합 — null(용량 없음)은 따로 센다. 0.1kW 로 반올림한다(소수를 더한 꼬리 0.30000000000000004 를 자른다) */
export function sumKw(kws: readonly (number | null)[]): KwSum {
  let kw = 0;
  let unknown = 0;
  for (const k of kws) {
    if (k === null) unknown++;
    else kw += k;
  }
  return { kw: Math.round(kw * 10) / 10, count: kws.length, unknown };
}

/** 현장들의 용량 합 — 현장마다 지금 볼 용량(siteKwOf)으로 */
export const kwSumOf = (sites: readonly Kws[]): KwSum => sumKw(sites.map((s) => siteKwOf(s)?.kw ?? null));

/** 멈춘 칸 — 그 칸의 용량은 물량이 아니라 칸 머리에도 합을 적지 않는다(상업운전은 지어진 용량이라 적는다) */
export const STOPPED_STAGES: readonly Stage[] = ['설치 불가', '계약 실패'];

// ── 실사관리 — 진행 중 · 보류 · 닫힘 ─────────────────────────────────

/** 실사관리 보드의 갈래 — 진행 중(상담 ~ 계약 체결) · 보류 · 닫힘(설치 불가 · 계약 실패). 보드 위 고르기가 이것으로 가른다 */
export type Show = 'open' | 'hold' | 'closed';
export const SHOWS: readonly Show[] = ['open', 'hold', 'closed'];
export const SHOW_LABEL: Record<Show, string> = { open: '진행 중', hold: '보류', closed: '닫힘' };

/** 실사관리 갈래마다의 칸 — 보류는 영업 중 칸(보류는 거기서만 건다) */
export const SHOW_STAGES: Record<Show, readonly Stage[]> = {
  open: [...SALES_STAGES, '계약 체결'],
  hold: SALES_STAGES,
  closed: STOPPED_STAGES,
};

/** 그 현장이 실사관리의 어느 갈래인가 — 시공관리의 현장(사업자 접수부터)은 null */
export function showOf(p: ProgressSite): Show | null {
  const stage = stageOf(p);
  if (STOPPED_STAGES.includes(stage)) return 'closed';
  if (!SHOW_STAGES.open.includes(stage)) return null;
  return isHeld(p) ? 'hold' : 'open';
}

/** 조용하다고 짚는 날 수 — 마지막 소식이 이만큼 지났으면 노랑(카드)이고 띠의 「30일 넘게 조용」에 든다 */
export const QUIET_DAYS = 30;

/** 두 날 사이의 날 수 — YYYY-MM-DD 둘 */
const gapDays = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * 카드의 따라가기 — due 는 다음에 볼 날(진행 중은 「지금 상황」의 확인할 날 · 보류는 재접촉일), touch 는 마지막 소식(한국 날짜):
 * 접수 · 현장을 고친 때(진행 · 체크리스트 · 파일 · 상담 값 — updated_at) · 진행현황 글(쓴 때 · 고친 때) 중 가장 늦은 날.
 */
export type Follow = { due: string | null; touch: string };

export function followOf(
  s: ProgressSite & { createdAt: string; updatedAt: string | null },
  nowDue: string | null,
  /** 그 현장의 마지막 진행현황 글 날(YYYY-MM-DD) — 없으면 null */
  noteDay: string | null,
): Follow {
  const days = [dayOf(new Date(s.createdAt)), s.updatedAt ? dayOf(new Date(s.updatedAt)) : null, noteDay].filter((d): d is string => !!d);
  return { due: isHeld(s) ? s.holdUntil : nowDue, touch: days.sort().at(-1)! };
}

/** 다음 확인의 자리 — 지금 상황의 확인할 날은 지나면 빨강 · 오늘이면 노랑, 보류의 재접촉일은 그날부터 빨강(재접촉할 차례다) */
export function dueStateOf(due: string | null, held: boolean, day: string): DueState | null {
  if (!due) return null;
  if (held) return due <= day ? 'late' : 'later';
  return due < day ? 'late' : due === day ? 'today' : 'later';
}

/** 칸 안의 차례 — 다음에 볼 날이 이른 것(지난 것이 맨 위) → 그 날이 없으면 오래 조용한 것이 위 */
export function followOrder(a: Follow, b: Follow): number {
  if (a.due && b.due) return a.due.localeCompare(b.due) || a.touch.localeCompare(b.touch);
  if (a.due || b.due) return a.due ? -1 : 1;
  return a.touch.localeCompare(b.touch);
}

/** 마지막 소식 한 마디 — 「오늘」 · 「12일 전」. quiet 이면 노랑으로 그린다 */
export function touchOf(touch: string, day: string): { label: string; quiet: boolean } {
  const n = Math.max(0, gapDays(touch, day));
  return { label: n === 0 ? '오늘' : `${n}일 전`, quiet: n >= QUIET_DAYS };
}

/** 실사관리 머리의 숫자 띠 */
export type SalesBand = {
  /** 영업 중 — 상담 ~ 제안, 보류 빼고 */
  sales: KwSum;
  /** 보류 — 영업 중에서 뺀 것(재접촉일까지 쉰다) */
  held: KwSum;
  /** 계약 체결 — 계약일이 올해 · 이번 달인 현장(시공으로 넘어간 현장도 · 그 뒤 계약 실패로 닫힌 현장은 빼고) */
  wonYear: KwSum;
  wonMonth: KwSum;
  /** 진행 중인데 확인할 날이 지난 현장 */
  late: number;
  /** 진행 중인데 마지막 소식이 QUIET_DAYS 넘게 지난 현장 */
  quiet: number;
  /** 보류인데 재접촉일이 오늘이거나 지난 현장 */
  holdDue: number;
  /** 갈래마다의 현장 수 — 보드 위 고르기 */
  shows: Record<Show, number>;
};

export function salesBandOf(
  sites: readonly (ProgressSite & Kws & { id: string })[],
  follows: Readonly<Record<string, Follow>>,
  day: string,
): SalesBand {
  const shows: Record<Show, number> = { open: 0, hold: 0, closed: 0 };
  const sales: Kws[] = [];
  const held: Kws[] = [];
  const wonYear: Kws[] = [];
  const wonMonth: Kws[] = [];
  let late = 0;
  let quiet = 0;
  let holdDue = 0;
  for (const s of sites) {
    const stage = stageOf(s);
    if (s.contractedAt && stage !== '계약 실패' && s.contractedAt.slice(0, 4) === day.slice(0, 4)) {
      wonYear.push(s);
      if (s.contractedAt.slice(0, 7) === day.slice(0, 7)) wonMonth.push(s);
    }
    const show = showOf(s);
    if (!show) continue;
    shows[show]++;
    const f = follows[s.id];
    if (show === 'hold') {
      held.push(s);
      if (f?.due && f.due <= day) holdDue++;
    } else if (show === 'open') {
      if (SALES_STAGES.includes(stage)) sales.push(s);
      if (f?.due && f.due < day) late++;
      if (f && touchOf(f.touch, day).quiet) quiet++;
    }
  }
  return { sales: kwSumOf(sales), held: kwSumOf(held), wonYear: kwSumOf(wonYear), wonMonth: kwSumOf(wonMonth), late, quiet, holdDue, shows };
}

// ── 시공관리 ─────────────────────────────────────────────────────────

/** 시공관리 머리의 띠 — 시공 중(사업자 접수 ~ 사용전검사) · 상업운전(올해 · 모두) */
export type BuildBand = { building: KwSum; runYear: KwSum; runAll: KwSum };

export function buildBandOf(sites: readonly (ProgressSite & Kws)[], day: string): BuildBand {
  const building: Kws[] = [];
  const runYear: Kws[] = [];
  const runAll: Kws[] = [];
  for (const s of sites) {
    const stage = stageOf(s);
    if (stage === '상업운전') {
      runAll.push(s);
      if (s.operatingAt?.slice(0, 4) === day.slice(0, 4)) runYear.push(s);
    } else if ((BUILD_BOARD as readonly Stage[]).includes(stage)) building.push(s);
  }
  return { building: kwSumOf(building), runYear: kwSumOf(runYear), runAll: kwSumOf(runAll) };
}
