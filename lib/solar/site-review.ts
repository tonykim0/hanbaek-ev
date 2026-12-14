/**
 * 부지 검토의 모습 — 현장에 적어 두는 검토 결과(solar_sites.review). 순수 모듈이다: 모양 · 받은 값 다듬기.
 *
 * 검토는 DB 에 안 남는다(AI 지붕만 하루 남는다) — 그래서 부지 검토의 「상담 접수」 · 「SL-… 에 반영」이 그때 화면에 보이던 것을 실어 보내고
 * (components/solar/ReportView), 현장 상세 ① 상담의 「부지 검토」 칸이 그것을 그린다(components/solar/ReviewSnapshot).
 * 차례: 2026-12-07 판정 · 용량 · 계통 한 줄 → 2026-12-11 검토 항목(이름 · 상태 · 결론 · 사실 — 사용자 「부지검토에 있는 내용도 상담 접수하면
 * 같이」) → ★2026-12-14 검토 화면에 선 것을 다(v 2)★(사용자 「부지검토 내용이 너무 부실해 부지검토에 나온 내용을 다 알려줘」 — 그전 모양은
 * 항목의 근거 법령 · 해당없음 항목 · 계통의 단계별 막대 · 대장 기준 용량 · 계산 가정을 버렸고, 사실은 열둘에서 잘랐다): 항목마다 근거 법령 ·
 * 사실 전부 · 해당없음 항목, 계통의 단계별 막대(변전소 · 주변압기 · 배전선로의 접수 · 여유 · 한도)와 어느 번지의 기록으로 봤는지 · 같은 동의
 * 다른 선로, AI 배치가 용량을 정했을 때의 건축물대장 면적 기준 용량, 계산 가정, 검토한 필지(지번).
 * ★지도(항공사진 · 패널 배치)는 싣지 않는다★ — 「다시 검토 →」가 그 주소로 다시 그린다.
 * 그전 모양(v 없음)은 받은 칸만 그린다 — 「다시 검토 →」에서 「SL-… 에 반영」하면 v 2 가 된다.
 *
 * 화면이 실어 보내는 값이라 서버가 다시 다듬는다(cleanReview) — 모양이 틀린 칸은 버리고, 글은 길이를 자르고, 줄 수에 상한을 둔다.
 */
import { GRID_LAYERS, type CheckStatus, type Fact, type GridLayer, type GridLayerKey, type GridRow, type GridView } from './types';

/** 부지 검토의 검토 항목 한 줄 — 검토 화면의 항목 그대로(lib/solar/types Check 에서 출처만 뺀 것 — 검토 화면도 출처는 안 그린다) */
export type ReviewCheck = {
  key: string;
  title: string;
  status: CheckStatus;
  summary: string;
  facts: Fact[];
  /** 근거 법령 — 그리는 것은 걸린 항목(조건부 · 미달 · 불가)뿐이다(검토 화면과 같다). v 2 부터 */
  law?: string;
};

/** AI 지붕 배치가 용량을 정했을 때 따로 세는 면적 기준 용량 — 검토 화면의 둘째 숫자(대장을 못 받았으면 이름이 「건물 윤곽 기준」) */
export type ReviewRegister = { label: string; capacityKw: number; areaM2: number | null; note: string | null };

/** 검토 화면에 선 것을 다 적은 모양(2026-12-14) — 그전 모양에는 이 표지가 없다 */
export const REVIEW_V = 2;

export type SiteReview = {
  v?: typeof REVIEW_V;
  /** 판정 이름(적합 · 조건부 …) — lib/solar/verdict LEVEL_LABEL 의 글 */
  verdict: string;
  /** 판정을 정한 항목 이름들 */
  because: string[];
  /** 설치 가능 용량 · 그 근거(AI 지붕 배치 · 건축물대장 면적 …) · 그 넓이(㎡) */
  capacityKw: number | null;
  basis: string | null;
  areaM2: number | null;
  /** 계통 칸의 한 줄 */
  grid: string | null;
  /** 검토 항목 — 2026-12-11 전에 넣은 현장은 빈 목록, 12-14 전(v 없음)은 해당없음 · 근거 법령이 빠졌다 */
  checks: ReviewCheck[];
  /** 검토한 필지 — 지번 한 줄(여러 필지면 늘어놓은 것). v 2 부터 */
  parcels?: string | null;
  /** 건축물대장 면적 기준 용량 — AI 지붕 배치가 용량을 정했을 때만(그 전에는 그 값이 곧 설치 가능 용량이다). v 2 부터 */
  register?: ReviewRegister | null;
  /** 계산 가정 — 용량을 무엇으로 셌나. v 2 부터 */
  assumptions?: Fact[];
  /** 계통 칸의 본문 — 단계별 막대 · 기준 번지 · 다른 선로(components/solar/GridDetail 이 그대로 그린다). 한전 자료를 못 받았으면 null. v 2 부터 */
  gridView?: GridView | null;
  /** 검토한 시각(ISO) */
  checkedAt: string;
};

/** 검토 화면에 선 것을 다 적은 모양인가 — 아니면 「다시 검토 →」에서 반영해야 다 선다 */
export const isFullReview = (r: SiteReview): boolean => r.v === REVIEW_V;

/**
 * 보드 카드가 쓰는 만큼 — 판정 · 용량. 보드는 현장 수만큼 브라우저로 실어 보내므로 검토 항목 · 계통 표 · 가정은 상세에서만 싣는다
 * (components/solar/BoardPage).
 */
export const lightReview = (r: SiteReview): SiteReview => ({
  verdict: r.verdict,
  because: r.because,
  capacityKw: r.capacityKw,
  basis: r.basis,
  areaM2: r.areaM2,
  grid: r.grid,
  checks: [],
  checkedAt: r.checkedAt,
});

/** 글 한 칸 — 결론 줄은 길 수 있다(여러 필지의 결론을 필지 이름을 붙여 잇는다 — site-checks mergeLotChecks) */
const TEXT_MAX = 300;
const SUMMARY_MAX = 600;
const textOf = (v: unknown, max = TEXT_MAX): string | null => {
  const t = typeof v === 'string' ? v.normalize('NFC').trim() : '';
  return t ? t.slice(0, max) : null;
};
/** 용량 · 넓이 — 0 이상 · 소수 한 자리 */
const amountOf = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e7 ? Math.round(v * 10) / 10 : null);
/** 한전 kW — 변전소 한도는 수십만 kW 이고 여유는 0 밑일 수 있다 */
const kwOf = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e9 ? Math.round(v * 10) / 10 : null);
const CHECK_STATUSES: readonly CheckStatus[] = ['ok', 'conditional', 'hard', 'banned', 'unknown', 'skip'];
/**
 * 상한 — 지금 검토 항목은 열 개 안팎 · 사실은 항목마다 열 개 안팎이다(여러 필지면 필지마다 붙어 는다 — 열 필지 × 셋). 계통 줄은 같은 동의
 * 기록 번지 다섯 곳의 선로를 모은 것이 가장 많다. 넉넉히 잡되 화면이 보낸 값으로 줄이 끝없이 커지지 않게.
 */
const CHECKS_MAX = 30;
const FACTS_MAX = 30;
const GRID_ROWS_MAX = 20;
const ASSUMPTIONS_MAX = 10;

const objOf = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

function factsOf(raw: unknown, max: number): Fact[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((f) => {
      const label = textOf(objOf(f).label);
      const value = textOf(objOf(f).value);
      return label && value ? [{ label, value }] : [];
    })
    .slice(0, max);
}

function cleanChecks(raw: unknown): ReviewCheck[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((x): ReviewCheck[] => {
      if (!x || typeof x !== 'object') return [];
      const c = x as Record<string, unknown>;
      const key = textOf(c.key);
      const title = textOf(c.title);
      const status = CHECK_STATUSES.find((st) => st === c.status);
      if (!key || !title || !status) return [];
      const law = textOf(c.law);
      return [{ key, title, status, summary: textOf(c.summary, SUMMARY_MAX) ?? '', facts: factsOf(c.facts, FACTS_MAX), ...(law ? { law } : {}) }];
    })
    .slice(0, CHECKS_MAX);
}

const layerOf = (raw: unknown): GridLayer => {
  const l = objOf(raw);
  return { spareKw: kwOf(l.spareKw), acceptedKw: kwOf(l.acceptedKw), limitKw: kwOf(l.limitKw) };
};

/** 선로 한 줄 — 변전소 · 선로 이름이 없으면 버린다. 송전망 여유는 물었는데 없음(null)과 묻지 않음(칸 없음)을 가른다(lib/solar/types GridRow) */
function gridRowOf(raw: unknown): GridRow | null {
  const r = objOf(raw);
  const substation = textOf(r.substation);
  const feeder = textOf(r.feeder);
  if (!substation || !feeder) return null;
  const layers = objOf(r.layers);
  const t = r.transmission;
  const mw = kwOf(objOf(t).mw);
  const year = textOf(objOf(t).year);
  const transmission = t === null ? null : mw !== null && year ? { mw, year } : undefined;
  return {
    substation,
    transformer: textOf(r.transformer),
    feeder,
    spareKw: kwOf(r.spareKw),
    layers: Object.fromEntries(GRID_LAYERS.map((k) => [k, layerOf(layers[k])])) as Record<GridLayerKey, GridLayer>,
    ...(r.code !== undefined ? { code: textOf(r.code) } : {}),
    ...(transmission !== undefined ? { transmission } : {}),
  };
}

function basisOf(raw: unknown): GridView['basis'] {
  const b = objOf(raw);
  if (b.kind === 'own') return { kind: 'own' };
  const address = textOf(b.address);
  const distanceM = amountOf(b.distanceM);
  if (b.kind === 'neighbor' && address && distanceM !== null) return { kind: 'neighbor', address, distanceM };
  const dong = textOf(b.dong);
  if (b.kind === 'dong' && dong) return { kind: 'dong', dong };
  return { kind: 'none' };
}

function cleanGridView(raw: unknown): GridView | null {
  if (!raw || typeof raw !== 'object') return null;
  const g = raw as Record<string, unknown>;
  const all = Array.isArray(g.rows) ? g.rows.slice(0, GRID_ROWS_MAX).map(gridRowOf) : [];
  const rows = all.filter((r): r is GridRow => r !== null);
  // 판정에 쓴 줄 — 앞에서 버린 줄이 있으면 차례가 당겨지고, 그 줄을 버렸으면 없다
  const b = g.best;
  const best = typeof b === 'number' && Number.isInteger(b) && b >= 0 && b < all.length && all[b] ? all.slice(0, b).filter(Boolean).length : null;
  const openError = textOf(g.openError);
  const transmissionError = textOf(g.transmissionError);
  return {
    ...(g.source === 'cyber' ? { source: 'cyber' as const, ...(openError ? { openError } : {}) } : {}),
    ...(transmissionError ? { transmissionError } : {}),
    rows,
    best,
    basis: basisOf(g.basis),
    capacityKw: amountOf(g.capacityKw),
    region: textOf(g.region),
  };
}

function registerOf(raw: unknown): ReviewRegister | null {
  const r = objOf(raw);
  const label = textOf(r.label);
  const capacityKw = amountOf(r.capacityKw);
  return label && capacityKw !== null ? { label, capacityKw, areaM2: amountOf(r.areaM2), note: textOf(r.note) } : null;
}

/** 받은 검토 모습을 다듬는다 — 판정 · 검토 시각이 없으면 null(검토 없이 넣는다 · 넣기를 막지 않는다). 그전 모양(v 없음)은 그 칸만 */
export function cleanReview(raw: unknown): SiteReview | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const verdict = textOf(r.verdict);
  const checkedAt = typeof r.checkedAt === 'string' && !Number.isNaN(Date.parse(r.checkedAt)) ? new Date(r.checkedAt).toISOString() : null;
  if (!verdict || !checkedAt) return null;
  const base: SiteReview = {
    verdict,
    because: Array.isArray(r.because) ? r.because.map((x) => textOf(x)).filter((x): x is string => !!x).slice(0, 12) : [],
    capacityKw: amountOf(r.capacityKw),
    basis: textOf(r.basis),
    areaM2: amountOf(r.areaM2),
    grid: textOf(r.grid, SUMMARY_MAX),
    checks: cleanChecks(r.checks),
    checkedAt,
  };
  if (r.v !== REVIEW_V) return base;
  return {
    v: REVIEW_V,
    ...base,
    parcels: textOf(r.parcels),
    register: registerOf(r.register),
    assumptions: factsOf(r.assumptions, ASSUMPTIONS_MAX),
    gridView: cleanGridView(r.gridView),
  };
}
