/**
 * 태양광 현장 — 상담 접수로 들어온다(2026-11-03, 한백 「현장관리에서 상담 개소 접수 할 수 있도록」). 순수 모듈이다:
 * 모양 · 받은 값 다듬기 · 번호. 화면(접수 폼)과 저장소(lib/data/solar-sites)가 같은 규칙을 쓴다.
 *
 * 전기차 현장(projects)과 섞지 않는다 — 운영사 · 단가 케이스 · 기성이 없다(CLAUDE.md 「사업이 둘이다」).
 * 단계(실사관리 · 계약관리 · 시공관리의 칸)는 lib/solar/progress 다 — 진행 칸(SiteProgress)에서 셈한다(2026-12-07).
 */
import { canWrite, type Role } from '@/lib/roles';
import { NOTE_MAX } from '@/types/project';
import { cleanKw, PROPOSAL_PRODUCTS, type FileSlot, type SiteProgress } from './progress';
import type { CheckStatus } from './types';

export type SiteKind = 'roof' | 'ground';
export const SITE_KINDS: readonly SiteKind[] = ['roof', 'ground'];
/** 부지 검토의 두 검색창과 같은 이름 — 지붕형(건물 지붕) · 지상형(땅) */
export const SITE_KIND_LABEL: Record<SiteKind, string> = { roof: '지붕형', ground: '지상형' };

/**
 * 현장에 붙은 파일 한 장 — 상담 때 받은 사진 · 전기요금 고지서 · 도면 같은 것(형식을 묻지 않는다 — 전기차 서류 칸과 같다).
 * url · size 는 서버가 우리 저장소에서 찾은 값이다(브라우저가 준 주소를 그대로 적지 않는다).
 */
export type SiteFile = {
  url: string;
  /** 올린 사람이 붙인 이름(파일 이름) */
  name: string;
  size: number;
  /** 붙인 시각(ISO) · 붙인 계정(로그인 ID) */
  at: string;
  by: string;
  /** 자리 — 상담 첨부 · 실사보고서 · 계약서 · 시공 서류(lib/solar/progress FileSlot). 없으면 상담 첨부(2026-12-07 전의 파일) */
  slot?: FileSlot;
};

/** 부지 검토의 검토 항목 한 줄 — 이름 · 상태 · 결론 한 줄 · 사실(lib/solar/types Check 에서 근거 · 출처를 뺀 것) */
export type ReviewCheck = {
  key: string;
  title: string;
  status: CheckStatus;
  summary: string;
  facts: { label: string; value: string }[];
};

/**
 * 부지 검토에서 바로 넣었을 때 그때의 모습 (2026-12-07 한백 「부지검토에 올린 곳들을 현장관리에 바로 넣을 수 있도록」) — 검토는
 * DB 에 안 남으므로(AI 지붕만 하루 남는다) 넣을 때 화면에 보이던 판정 · 용량 · 계통 한 줄을 적어 둔다. 상세가 「부지 검토」 칸에 그린다.
 * ★검토 항목도 같이 적는다★(2026-12-11 사용자 「부지검토에 있는 내용도 상담 접수하면 같이 들어갈 수 있게」 — checks: 검토 화면의 항목마다
 * 이름 · 상태 · 결론 · 사실). 그전에 넣은 현장은 빈 목록이다(판정 · 용량 · 계통 한 줄만). 현장 상세의 「다시 검토 →」에서 「SL-… 에 반영」하면
 * 지금 검토로 바뀐다.
 */
export type SiteReview = {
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
  /** 검토 항목 — 해당없음은 뺀다. 2026-12-11 전에 넣은 현장은 빈 목록 */
  checks: ReviewCheck[];
  /** 검토한 시각(ISO) */
  checkedAt: string;
};

const REVIEW_TEXT_MAX = 200;
const short = (v: unknown): string | null => {
  const t = typeof v === 'string' ? v.normalize('NFC').trim() : '';
  return t ? t.slice(0, REVIEW_TEXT_MAX) : null;
};
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e7 ? Math.round(v * 10) / 10 : null);
const CHECK_STATUSES: readonly CheckStatus[] = ['ok', 'conditional', 'hard', 'banned', 'unknown'];
/** 한 검토에 싣는 항목 · 항목마다의 사실 — 지금 검토 항목은 열몇 개다(넉넉히 · 줄이 커지지 않게) */
const REVIEW_CHECKS_MAX = 30;
const REVIEW_FACTS_MAX = 12;

function cleanChecks(raw: unknown): ReviewCheck[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((x): ReviewCheck[] => {
      if (!x || typeof x !== 'object') return [];
      const c = x as Record<string, unknown>;
      const key = short(c.key);
      const title = short(c.title);
      const status = CHECK_STATUSES.find((st) => st === c.status);
      if (!key || !title || !status) return [];
      const facts = Array.isArray(c.facts)
        ? c.facts.flatMap((f) => {
            const label = f && typeof f === 'object' ? short((f as Record<string, unknown>).label) : null;
            const value = f && typeof f === 'object' ? short((f as Record<string, unknown>).value) : null;
            return label && value ? [{ label, value }] : [];
          })
        : [];
      return [{ key, title, status, summary: short(c.summary) ?? '', facts: facts.slice(0, REVIEW_FACTS_MAX) }];
    })
    .slice(0, REVIEW_CHECKS_MAX);
}

/** 받은 검토 모습을 다듬는다 — 모양이 틀리면 null(검토 없이 넣는다 · 넣기를 막지 않는다) */
export function cleanReview(raw: unknown): SiteReview | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const verdict = short(r.verdict);
  const checkedAt = typeof r.checkedAt === 'string' && !Number.isNaN(Date.parse(r.checkedAt)) ? new Date(r.checkedAt).toISOString() : null;
  if (!verdict || !checkedAt) return null;
  return {
    verdict,
    because: Array.isArray(r.because) ? r.because.map(short).filter((x): x is string => !!x).slice(0, 12) : [],
    capacityKw: num(r.capacityKw),
    basis: short(r.basis),
    areaM2: num(r.areaM2),
    grid: short(r.grid),
    checks: cleanChecks(r.checks),
    checkedAt,
  };
}

/** 파일이 사는 자리 — Blob 의 solar-sites/{현장}/ 아래만 그 현장의 파일로 받는다 */
export const siteFilePrefix = (siteId: string): string => `solar-sites/${siteId}/`;

/**
 * 올릴 자리 — 시각을 붙여 같은 이름끼리 덮지 않는다. 이름은 확장자만 남긴다(한글 · 빈칸이 주소에 실리면 깨진다 —
 * 보이는 이름은 SiteFile.name 이 따로 갖는다).
 */
export function siteFilePathname(siteId: string, filename: string, now: number = Date.now()): string {
  const ext = /\.([A-Za-z0-9]{1,8})$/.exec(filename)?.[1]?.toLowerCase();
  return `${siteFilePrefix(siteId)}${now}-${Math.random().toString(36).slice(2, 8)}${ext ? `.${ext}` : ''}`;
}

/** 파일 한 장의 한도 — 전기차 서류 칸과 같다(types/project MAX_DOC_BYTES) */
export const SITE_FILE_MAX_BYTES = 100 * 1024 * 1024;

/**
 * 진행현황 및 메모 한 줄 (migrations/0150 · lib/data/solar-site-notes) — 전기차 ProjectNote 와 같은 모양에서 갈래만 없다(태양광 현장 상세는
 * 탭 없이 한 줄기다). 쓴 쪽은 사람이 아니라 소속이다 — 「한백」 또는 협력사 이름.
 */
export type SiteNote = {
  id: string;
  author: string;
  body: string;
  /** 남긴 시각 (YYYY-MM-DD HH:mm) */
  at: string;
  /** 고친 시각 — null 이면 처음 쓴 그대로 */
  editedAt: string | null;
  /** 「지금 상황」인가 — 현장마다 하나(lib/solar/site-now · migrations/0152) */
  pinned: boolean;
  /** 지금 상황의 확인할 날 (YYYY-MM-DD) */
  due: string | null;
  /**
   * 글에 붙인 파일 — 사진 · 고지서 · 도면(2026-12-11 사용자 「첨부파일 넣는것도 진행현황 및 메모에 넣을 수 있도록」 · migrations/0154).
   * 자리(slot)는 없다 — 상담 때의 첨부파일이 여기로 왔다. 실사보고서 · 계약 서류 · 시공 서류는 그대로 현장의 자리(SolarSite.files)다
   */
  files: SiteFile[];
};

/** 글의 쓴 쪽 — 한백 관리자는 「한백」, 협력사는 소속 이름(전기차 noteAuthorOf 와 같다 · 진행현황 저장소 · 상담 접수의 첫 글이 같이 쓴다) */
export const siteNoteAuthorOf = (actor: { role: Role; org: string | null }): string => (actor.role === 'admin' ? '한백' : actor.org ?? '협력사');

/** 글 하나에 붙이는 파일 수 — 한 번에 고르는 장수(접수 때 고른 첨부파일도 첫 글 하나에 붙는다) */
export const NOTE_FILES_MAX = 20;

export type SolarSite = SiteProgress & {
  /** SL-2026-001 — 지운 현장의 번호를 다시 쓰지 않는다(시퀀스) */
  id: string;
  /** 현장명 — 상호 · 건물명 */
  name: string;
  address: string;
  kind: SiteKind;
  /**
   * 고객 담당자 · 연락처 — 비어 있을 수 있다. ★상담 메모는 없다★(2026-12-11 사용자 「상담메모는 없어도될거같고」 — 진행현황 및 메모의
   * 첫 글이 됐다 · migrations/0154 가 옮겼다 · solar_sites.memo 칸은 남았고 아무도 안 읽는다)
   */
  customer: string | null;
  phone: string | null;
  /**
   * 담당 협력사 — 협력사가 접수하면 그 계정의 소속, 한백이 접수하면 고른 태양광 참여 협력사(한백 지시 2026-11-03 「한백 직접은
   * 없어」 · 11-04 「한백도 접수하게해줘」). null 은 그 지시 전에 한백이 「한백 직접」으로 받은 것뿐이다 — 한백이 고쳐 채운다.
   */
  org: string | null;
  /** 접수한 계정(로그인 ID) */
  createdBy: string;
  /** 접수 시각(ISO) */
  createdAt: string;
  updatedAt: string | null;
  files: SiteFile[];
  /** 부지 검토에서 바로 넣었으면 그때의 모습 */
  review: SiteReview | null;
  /**
   * 예상 용량(kW) — 상담 때 담당 협력사가 적는다(비워도 된다 · 2026-12-07). 부지 검토에서 넣으면 그때의 설치 가능 용량으로 찬다.
   * 보드 카드의 용량은 계약 → 실사 → 예상 중 가장 뒤에 정해진 것이다(progress-bits capacityOf).
   */
  expectedKw: number | null;
};

export type SiteInput = {
  name: string;
  address: string;
  kind: SiteKind;
  customer: string | null;
  phone: string | null;
  /** 진행 플랫폼 — 사업자 · 상품 한 쌍(둘 다 있거나 둘 다 없다 · platformOf) */
  partner: string | null;
  product: string | null;
  expectedKw: number | null;
};

/** 칸마다 받는 길이 — 화면의 maxLength 와 저장소의 검사가 같은 수를 본다 */
export const SITE_LIMITS = { name: 80, address: 200, customer: 40, phone: 40 } as const;

/**
 * 상담 접수 때 적는 메모 — 현장 칸이 아니라 진행현황 및 메모의 첫 글이 된다(2026-12-11 · lib/data/solar-sites create). 글 한도는
 * 진행현황과 같다(NOTE_MAX). 비우면 null(첫 글 없음 — 첨부파일만 골랐으면 그 글은 글 없이 파일만 단다)
 */
export function intakeMemoOf(raw: unknown): string | null {
  const t = textOf(raw);
  if (!t) return null;
  if (t.length > NOTE_MAX) throw new Error(`메모는 ${NOTE_MAX.toLocaleString('ko-KR')}자까지입니다.`);
  return t;
}

const textOf = (v: unknown): string => (typeof v === 'string' ? v.normalize('NFC').trim() : '');
const optional = (v: unknown, max: number, what: string): string | null => {
  const t = textOf(v);
  if (!t) return null;
  if (t.length > max) throw new Error(`${what}은(는) ${max}자까지입니다.`);
  return t;
};

/**
 * 진행 플랫폼 — 사업자 · 상품 한 쌍(lib/solar/progress PROPOSAL_PRODUCTS — 제안서 생성의 상품 이름). 둘 다 비면 미정(null · null),
 * 하나만 오거나 목록에 없으면 막는다(사업자만 적힌 현장은 없다 — 상품까지가 플랫폼이다, 2026-12-07 「상품까지」).
 */
export function platformOf(partner: unknown, product: unknown): { partner: string | null; product: string | null } {
  const company = textOf(partner);
  const label = textOf(product);
  if (!company && !label) return { partner: null, product: null };
  const hit = PROPOSAL_PRODUCTS.find((x) => x.company === company && x.label === label);
  if (!hit) throw new Error('진행 플랫폼(사업자 · 상품)을 다시 골라 주세요.');
  return { partner: hit.company, product: hit.label };
}

/** 예상 용량 — 비우면 null, 적으면 0 보다 큰 수(소수 한 자리 — 실사 · 계약 용량과 같은 규칙 cleanKw) */
export function expectedKwOf(raw: unknown): number | null {
  if (raw === null || raw === undefined || (typeof raw === 'string' && !raw.trim())) return null;
  return cleanKw(raw, '예상 용량');
}

/**
 * 받은 값을 다듬고 빠진 것을 짚는다 — 틀리면 그 칸의 말로 던진다(저장소에서는 422 로 나간다).
 * 현장명 · 주소 · 설치 형태가 있어야 접수다. 연락처는 숫자 모양을 강제하지 않는다(내선 · 「사무실」 같은 말이 붙는다).
 */
export function cleanSiteInput(raw: unknown): SiteInput {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const name = textOf(r.name);
  if (!name) throw new Error('현장명을 넣어 주세요.');
  if (name.length > SITE_LIMITS.name) throw new Error(`현장명은 ${SITE_LIMITS.name}자까지입니다.`);
  const address = textOf(r.address);
  if (!address) throw new Error('주소를 넣어 주세요.');
  if (address.length > SITE_LIMITS.address) throw new Error(`주소는 ${SITE_LIMITS.address}자까지입니다.`);
  const kind = SITE_KINDS.find((k) => k === r.kind);
  if (!kind) throw new Error('설치 형태(지붕형 · 지상형)를 골라 주세요.');
  return {
    name,
    address,
    kind,
    customer: optional(r.customer, SITE_LIMITS.customer, '고객 담당자'),
    phone: optional(r.phone, SITE_LIMITS.phone, '연락처'),
    ...platformOf(r.partner, r.product),
    expectedKw: expectedKwOf(r.expectedKw),
  };
}

/** 접수 · 고치기 폼이 쥐는 값 — 칸은 빈 글자로, 설치 형태 · 담당 협력사는 안 골랐으면 null */
export type SiteDraft = {
  name: string;
  address: string;
  kind: SiteKind | null;
  customer: string;
  phone: string;
  /** 담당 협력사 — 한백의 폼에서만 고른다(협력사는 제 소속으로 굳는다) */
  org: string | null;
  /** 진행 플랫폼 — 안 골랐으면 둘 다 null */
  partner: string | null;
  product: string | null;
  /** 예상 용량 — 칸의 글 그대로(수인지는 보낼 때 · 저장소가 본다) */
  expectedKw: string;
};

/**
 * 상담 접수를 하는가 — 한백 관리자와 태양광 참여를 켠 협력사(2026-11-04 한백 「한백도 접수하게해줘」). 열람 전용은 아니다.
 * 현장관리의 단추 · 접수 화면의 문 · 부지 검토의 「이 부지로 상담 접수」가 이것 하나를 본다(저장소가 한 번 더 본다).
 */
export const canRegisterSite = (s: { role: Role; solar?: boolean }): boolean =>
  canWrite(s.role) && (s.role === 'admin' || s.solar === true);

/**
 * 현장(또는 들고 온 값) → 폼의 값. 접수 페이지(서버)와 상세(화면)가 같이 부른다 — 그래서 'use client' 파일이 아니라
 * 여기 둔다(서버 화면이 클라이언트 파일의 함수를 부르면 「is not a function」으로 죽는다).
 */
export const draftOf = (s: Partial<SolarSite> = {}): SiteDraft => ({
  name: s.name ?? '',
  address: s.address ?? '',
  kind: s.kind ?? null,
  customer: s.customer ?? '',
  phone: s.phone ?? '',
  org: s.org ?? null,
  partner: s.partner ?? null,
  product: s.product ?? null,
  expectedKw: s.expectedKw != null ? String(s.expectedKw) : '',
});

/** SL-연도-순번(세 자리 — 넘으면 그대로 늘어난다) */
export const siteIdOf = (year: number, n: number): string => `SL-${year}-${String(n).padStart(3, '0')}`;
