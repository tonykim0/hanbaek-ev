/**
 * 태양광 현장 저장소 — 상담 접수 · 목록 · 고치기 · 지우기 (migrations/0105, 2026-11-03).
 *
 * ★전기차 저장소(ProjectRepository)에 넣지 않는다★ — 운영사 · 단가 · 기성이 없는 다른 사업이다(CLAUDE.md 「사업이 둘이다」).
 * 같이 쓰는 것은 바탕까지: 계정 · 감사 기록(audit_log, 현장 칸은 비우고 action 에 「태양광 SL-…」).
 *
 * ★누가 무엇을★
 *   보기   한백의 눈(관리자 · 열람 전용)은 전부, 협력사는 제 소속이 담당이거나 실사 협력사인 현장만 — 남의 현장은 「없다」로 답한다
 *          (있는지도 안 알린다)
 *   접수   태양광 참여를 켠 협력사 — 제 계정의 소속이 담당이 된다(보낸 org 는 안 본다).
 *          한백 관리자 — 담당 협력사를 ★태양광 참여 협력사 중에서 골라야★ 한다(한백 지시 2026-11-03 「한백 직접은 없어」 ·
 *          11-04 「한백도 접수하게해줘」 — 그 사이 하루는 한백이 아예 접수하지 못했다)
 *   고치기 · 지우기   한백 관리자, 또는 그 현장의 담당 협력사 — 담당 협력사를 바꾸는 것은 한백 관리자만(고른 것을 되돌릴 길).
 *          진행 플랫폼(사업자 · 상품)은 제안 전까지만 여기서 고친다 — 제안 뒤에는 제안이 정본이다(lib/solar/progress platformLock).
 *          담당 협력사가 지우는 것은 실사 협력사가 배정되기 전뿐이다(그 뒤의 기록은 한백만 걷는다)
 *   진행   실사 협력사 배정 · 제안 · 사업자 접수는 한백 관리자, 실사 일정 · 결과는 실사 협력사, 계약 · 시공은 담당 협력사(2026-12-07 ·
 *          lib/solar/progress — 무엇을 언제 할 수 있는지도 거기서 본다). 파일은 자리마다 같은 쪽이 올리고 뺀다(실사보고서는 실사 협력사)
 *   체크리스트   상담 항목은 담당 협력사, 실사 항목은 실사 협력사, 한백 관리자는 다(2026-12-10 · lib/solar/checklist)
 * 열람 전용의 쓰기는 쓰기 껍데기(lib/api/write-route)가 먼저 막는다. 참여 여부는 여기서 한 번 더 DB 에서 읽는다 —
 * 껍데기가 넘긴 actor 에는 그 값이 없고, 계정설정에서 방금 끈 계정이 쓰면 안 된다.
 */
import { and, desc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { getDb, hasDatabase } from '@/lib/db/client';
import { writeAudit } from '@/lib/db/audit';
import { solarSiteNotes, solarSites, users } from '@/lib/db/schema';
import { isHanbaek } from '@/lib/roles';
import { today } from '@/lib/date';
import type { Actor, Viewer } from '@/lib/auth/types';
import {
  actionLabel,
  actionOf,
  ACTION_SIDE,
  canAct,
  END_STAGES,
  FILE_SLOT_LABEL,
  fileSlotOf,
  platformLock,
  progressPatch,
  sidesOf,
  slotSide,
  stageOf,
  type FileSlot,
  type SiteProgress,
  type SurveyResult,
} from '@/lib/solar/progress';
import { answerText, CHECK_ITEMS, CHECK_SIDE, checkInputOf, checkPatch } from '@/lib/solar/checklist';
import {
  cleanReview,
  cleanSiteInput,
  intakeMemoOf,
  siteFilePrefix,
  siteIdOf,
  siteNoteAuthorOf,
  type SiteFile,
  type SiteInput,
  type SiteKind,
  type SiteReview,
  type SolarSite,
} from '@/lib/solar/sites';
import { fanOutSiteNote } from './store/notifications';

/** 남의 현장 · 없는 현장 — 같은 말로 답한다 */
export const SITE_NOT_FOUND = '그 현장을 찾지 못했습니다.';
const NO_DB = '태양광 현장 저장소(DB)가 연결되지 않았습니다.';

type Row = typeof solarSites.$inferSelect;
const siteOf = (r: Row): SolarSite => ({
  id: r.id,
  name: r.name,
  address: r.address,
  kind: r.kind as SiteKind,
  customer: r.customer,
  phone: r.phone,
  org: r.org,
  createdBy: r.createdBy,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt ? r.updatedAt.toISOString() : null,
  files: r.files ?? [],
  // 2026-12-11 전에 적은 검토 모습에는 검토 항목이 없다
  review: r.review ? { ...r.review, checks: r.review.checks ?? [] } : null,
  expectedKw: r.expectedKw,
  surveyOrg: r.surveyOrg,
  surveyDate: r.surveyDate,
  surveyedAt: r.surveyedAt,
  surveyResult: r.surveyResult as SurveyResult | null,
  surveyKw: r.surveyKw,
  surveyNote: r.surveyNote,
  partner: r.partner,
  product: r.product,
  proposedAt: r.proposedAt,
  contractedAt: r.contractedAt,
  contractKw: r.contractKw,
  handedAt: r.handedAt,
  failedAt: r.failedAt,
  failReason: r.failReason,
  heldAt: r.heldAt,
  holdUntil: r.holdUntil,
  holdReason: r.holdReason,
  permitAt: r.permitAt,
  gridAt: r.gridAt,
  startAt: r.startAt,
  installedAt: r.installedAt,
  inspectedAt: r.inspectedAt,
  operatingAt: r.operatingAt,
  checklist: r.checklist ?? {},
});

/** 부지 검토에서 넣으려는 부지가 이미 진행 중이면 — 라우트가 { id, existing: true } 로 답한다(화면이 그 현장으로 잇는다) */
export class DuplicateSiteError extends Error {
  constructor(public siteId: string) {
    super(`이미 ${siteId} 로 넣은 부지입니다.`);
  }
}

/** 감사 기록의 파일 이름 — 상담 첨부는 그전 기록과 같은 「파일」, 다른 자리는 그 이름(실사보고서 · 계약서 · 시공 서류) */
const auditFileName = (slot: unknown): string => {
  const s = fileSlotOf(slot);
  return s === 'consult' ? '파일' : FILE_SLOT_LABEL[s];
};

/** 맡은 쪽이 아닐 때의 말 */
const SIDE_REFUSAL = { hanbaek: '한백만 하는 일입니다.', surveyor: '실사 협력사가 하는 일입니다.', owner: '담당 협력사가 하는 일입니다.' } as const;

/** 그 사람이 이 현장을 보는가 — 한백은 전부, 협력사는 제 소속이 담당이거나 실사 협력사인 현장(진행현황 글도 같은 문 — solar-site-notes) */
export const sees = (viewer: Viewer, site: { org: string | null; surveyOrg: string | null }): boolean =>
  isHanbaek(viewer.role) || (!!viewer.org && (site.org === viewer.org || site.surveyOrg === viewer.org));

/** 쓰는 사람이 태양광에 참여하는가 — 한백 관리자는 늘, 협력사는 users.solar 를 지금 값으로 */
export async function participates(actor: Actor): Promise<boolean> {
  if (actor.role === 'admin') return true;
  if (isHanbaek(actor.role)) return false; // 열람 전용 — 껍데기가 먼저 막지만 여기도 쓰기는 없다
  const [row] = await getDb().select({ solar: users.solar, active: users.active }).from(users).where(eq(users.id, actor.id)).limit(1);
  return !!row && row.active && row.solar;
}

/**
 * 고치기 · 지우기 · 파일 — 한백 관리자, 또는 그 현장에서 그 쪽을 맡은 협력사(참여 중일 때). 쪽은 담당(기본 정보 · 상담 첨부 · 계약서 ·
 * 시공 서류)과 실사(실사보고서)다. 실사만 맡은 협력사가 기본 정보를 고치려 하면 「담당 협력사가 하는 일」로 막는다.
 */
async function editable(id: string, actor: Actor, side: 'owner' | 'surveyor' = 'owner'): Promise<Row> {
  const [row] = await getDb().select().from(solarSites).where(eq(solarSites.id, id)).limit(1);
  if (!row || !sees(actor, row)) throw new Error(SITE_NOT_FOUND);
  if (actor.role !== 'admin' && !(await participates(actor))) throw new Error('태양광에 참여하는 계정만 고칠 수 있습니다.');
  if (!sidesOf(actor, row)[side]) throw new Error(SIDE_REFUSAL[side]);
  return row;
}

/** 감사 기록의 칸 이름 — 진행 플랫폼(사업자 · 상품)은 한 쌍이라 따로 한 줄(platformText) */
const FIELD_NAME: Record<Exclude<keyof SiteInput, 'partner' | 'product'>, string> = {
  name: '현장명', address: '주소', kind: '설치 형태', customer: '고객 담당자', phone: '연락처', expectedKw: '예상 용량',
};
const fieldText = (v: string | number | null): string | null => (v === null ? null : String(v));
const platformText = (s: Pick<SiteInput, 'partner' | 'product'>): string | null => (s.partner ? `${s.partner} · ${s.product}` : null);
/** 감사 기록의 부지 검토 한 줄 — 판정 · 용량 */
const reviewText = (r: SiteReview | null): string | null =>
  r ? [r.verdict, r.capacityKw !== null && `${r.capacityKw}kW`].filter(Boolean).join(' · ') : null;

/** 협력사 구분 — 한백(관리자 · 열람 전용)은 담당이 될 수 없다 */
const PARTNER_ROLES = ['salesCons', 'cons', 'sales'] as const;

/** 태양광 참여 협력사의 소속 — 지금 값(계정설정에서 켜고 끈다), 쓰는 중인 계정만 */
async function partnerOrgsNow(): Promise<string[]> {
  const rows = await getDb()
    .selectDistinct({ org: users.org })
    .from(users)
    .where(and(eq(users.solar, true), eq(users.active, true), isNotNull(users.org), inArray(users.role, [...PARTNER_ROLES])));
  return rows.map((r) => r.org!).filter((o) => o.trim()).sort((a, b) => a.localeCompare(b, 'ko'));
}

/** 한백이 고른 담당 · 실사 협력사 — 태양광 참여 협력사의 소속 그대로여야 한다(비우면 「한백 직접」이 되는데 그것은 없다) */
async function assignableOrg(raw: unknown, what = '담당 협력사'): Promise<string> {
  const org = typeof raw === 'string' ? raw.normalize('NFC').trim() : '';
  if (!org) throw new Error(`${what}를 골라 주세요 — 태양광 참여 협력사 중에서 고릅니다.`);
  if (!(await partnerOrgsNow()).includes(org)) {
    throw new Error(`${org} 은(는) 태양광 참여 협력사가 아닙니다 — 계정설정에서 「태양광」을 켜야 ${what === '담당 협력사' ? '담당이' : '실사 협력사가'} 됩니다.`);
  }
  return org;
}

export const solarSiteStore = {
  async list(viewer: Viewer): Promise<SolarSite[]> {
    if (!hasDatabase()) return [];
    if (isHanbaek(viewer.role)) {
      return (await getDb().select().from(solarSites).orderBy(desc(solarSites.createdAt))).map(siteOf);
    }
    if (!viewer.org) return [];
    const rows = await getDb()
      .select()
      .from(solarSites)
      .where(or(eq(solarSites.org, viewer.org), eq(solarSites.surveyOrg, viewer.org)))
      .orderBy(desc(solarSites.createdAt));
    return rows.map(siteOf);
  },

  async get(id: string, viewer: Viewer): Promise<SolarSite | null> {
    if (!hasDatabase()) return null;
    const [row] = await getDb().select().from(solarSites).where(eq(solarSites.id, id)).limit(1);
    return row && sees(viewer, row) ? siteOf(row) : null;
  },

  /** 담당 협력사로 고를 수 있는 소속 — 한백의 접수 · 고치기 폼이 칩으로 그린다 */
  async partnerOrgs(): Promise<string[]> {
    if (!hasDatabase()) return [];
    return partnerOrgsNow();
  },

  /**
   * 상담 접수 — 태양광 참여 협력사는 제 소속이 담당(보낸 org 는 안 본다), 한백 관리자는 보낸 org 가 태양광 참여 협력사여야 한다.
   * 번호는 시퀀스에서 받는다(지운 번호를 다시 쓰지 않는다).
   * ★메모(memo)는 현장 칸이 아니라 진행현황 및 메모의 첫 글이다★(2026-12-11 사용자 「상담메모는 없어도될거같고」) — 같은 트랜잭션에서 남기고
   * 그 현장을 같이 쓰는 사람에게 알린다(진행현황 글과 같은 길 · 전기차 접수의 「메모」와 같다). 그 글의 id 를 돌려준다(noteId) — 부지 검토의
   * 상담 접수가 고른 첨부파일을 그 글에 붙인다(solar-site-notes addFiles).
   */
  async create(raw: unknown, actor: Actor): Promise<{ site: SolarSite; noteId: string | null }> {
    if (!hasDatabase()) throw new Error(NO_DB);
    if (!(await participates(actor))) throw new Error('태양광에 참여하는 계정만 접수할 수 있습니다.');
    const input = cleanSiteInput(raw);
    const org = actor.role === 'admin' ? await assignableOrg((raw as { org?: unknown } | null)?.org) : actor.org;
    if (!org) throw new Error('소속이 없는 계정은 접수할 수 없습니다.');
    const review = cleanReview((raw as { review?: unknown } | null)?.review);
    const memo = intakeMemoOf((raw as { memo?: unknown } | null)?.memo);
    // 예상 용량을 안 적었으면 부지 검토의 설치 가능 용량으로 — 부지 검토의 「상담 접수」는 그 용량을 들고 온다(0 은 없는 것)
    const expectedKw = input.expectedKw ?? (review?.capacityKw || null);

    const db = getDb();
    return db.transaction(async (tx) => {
      if (review) {
        /*
         * 부지 검토에서 바로 넣을 때 — 같은 주소 · 형태가 진행 중이면 넣지 않고 그 현장으로 잇는다(검토 화면에서 두 번 누르는 일이
         * 흔하다). 볼 수 있는 현장만 본다(남의 현장이 있다는 것을 알리지 않는다) · 끝 칸(설치 불가 · 계약 실패 · 상업운전)은 다시 넣는다.
         * 검토 없이 온 접수는 이 검사를 안 한다 — 같은 주소의 다른 건물을 사람이 따로 적던 길(옛 상담 접수 폼)이다. 2026-12-09 부터
         * 화면의 접수는 부지 검토에서만 하므로(components/solar/QuickAdd) 화면으로 오는 접수는 늘 이 검사를 거친다.
         */
        // 같은 부지를 두 창에서 같이 넣어도 하나만 선다 — 주소 · 형태마다 잠그고 본다(잠금 없이는 둘 다 「없음」을 본다)
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`hb_solar_site:${input.kind}:${input.address}`}))`);
        const same = await tx
          .select()
          .from(solarSites)
          .where(and(eq(solarSites.address, input.address), eq(solarSites.kind, input.kind)));
        const open = same.map(siteOf).find((x) => sees(actor, x) && !END_STAGES.includes(stageOf(x)));
        if (open) throw new DuplicateSiteError(open.id);
      }
      const [{ n }] = await tx.execute<{ n: string }>(sql`select nextval('solar_sites_seq') as n`);
      const id = siteIdOf(Number(today().slice(0, 4)), Number(n));
      const [row] = await tx
        .insert(solarSites)
        .values({ id, ...input, expectedKw, org, review, createdBy: actor.id })
        .returning();
      await writeAudit(tx, {
        projectId: null,
        actor,
        action: `태양광 ${id}`,
        field: review ? '부지 검토에서 넣음' : '상담 접수',
        newValue: [
          input.name,
          input.address,
          platformText(input),
          expectedKw !== null && `예상 ${expectedKw}kW`,
          actor.role === 'admin' && `담당 ${org}`,
        ].filter(Boolean).join(' · '),
      });
      let noteId: string | null = null;
      if (memo) {
        noteId = crypto.randomUUID();
        await tx.insert(solarSiteNotes).values({ id: noteId, siteId: id, author: siteNoteAuthorOf(actor), body: memo });
        await fanOutSiteNote(tx, { noteId, siteId: id, actorId: actor.id, org, surveyOrg: null });
      }
      return { site: siteOf(row), noteId };
    });
  },

  /**
   * 부지 검토 반영 — 그 현장에 지금 검토(판정 · 용량 · 계통 · 검토 항목 · 공적 자료)를 적는다(2026-12-11 사용자 「부지검토하면서 나오는
   * 설치가능용량이 실사관리에 떠야하는데 안뜨는듯」 — 부지 검토 없이 들어온 옛 현장은 예상 용량이 비어 보드 카드에 용량이 없었고,
   * 현장 상세의 「검토하기 →」로 검토해도 현장에 돌아올 길이 없었다). 손은 상담 값을 고치는 쪽(한백 관리자 · 담당 협력사 — editable).
   * ★예상 용량도 그 검토의 설치 가능 용량으로 바꾼다★ — 반영은 사람이 고른 일이고 단추가 그 용량을 말한다(앞 값은 감사 기록에).
   * 용량을 못 낸 검토(0 · 없음)는 예상 용량을 그대로 둔다.
   */
  async setReview(id: string, raw: unknown, actor: Actor): Promise<void> {
    if (!hasDatabase()) throw new Error(NO_DB);
    const review = cleanReview(raw);
    if (!review) throw new Error('반영할 부지 검토가 없습니다 — 다시 검토해 주세요.');
    await editable(id, actor);
    const db = getDb();
    await db.transaction(async (tx) => {
      const [row] = await tx.select().from(solarSites).where(eq(solarSites.id, id)).for('update');
      const before = siteOf(row);
      const expectedKw = review.capacityKw ? review.capacityKw : before.expectedKw;
      await tx.update(solarSites).set({ review, expectedKw, updatedAt: new Date() }).where(eq(solarSites.id, id));
      await writeAudit(tx, {
        projectId: null, actor, action: `태양광 ${id}`, field: '부지 검토 반영', oldValue: reviewText(before.review), newValue: reviewText(review),
      });
      if (expectedKw !== before.expectedKw) {
        await writeAudit(tx, {
          projectId: null, actor, action: `태양광 ${id}`, field: FIELD_NAME.expectedKw, oldValue: fieldText(before.expectedKw), newValue: fieldText(expectedKw),
        });
      }
    });
  },

  /**
   * 고치기 — 보낸 칸만. 담당 협력사는 한백 관리자만 바꾼다(한백이 고른 담당을 되돌릴 길 · 「한백 직접」으로 남은 옛 현장을 채울 길).
   * 협력사가 보낸 org 는 막는다 — 제 현장을 남에게 넘기거나 비우는 길이 된다.
   * 진행 플랫폼은 보냈을 때만 본다 — 안 보낸 고치기(연락처 한 줄)가 목록에서 빠진 옛 상품 때문에 막히지 않게. 제안 뒤에는 바꾸지 못한다.
   */
  async update(id: string, raw: unknown, actor: Actor): Promise<void> {
    if (!hasDatabase()) throw new Error(NO_DB);
    const row = await editable(id, actor);
    const before = siteOf(row);
    const patch = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    // 빠진 칸은 지금 값으로 채워 같은 규칙(cleanSiteInput)으로 본다 — 고치기가 접수보다 느슨하면 빈 현장명이 생긴다
    const touchesPlatform = 'partner' in patch || 'product' in patch;
    const next = cleanSiteInput({ ...before, ...patch, ...(touchesPlatform ? {} : { partner: null, product: null }) });
    if (!touchesPlatform) Object.assign(next, { partner: before.partner, product: before.product });
    const platformChanged = next.partner !== before.partner || next.product !== before.product;
    if (platformChanged && platformLock(before)) throw new Error('제안 뒤에는 진행 플랫폼을 여기서 바꾸지 않습니다 — 한백이 제안에서 고칩니다.');
    let org = before.org;
    if ('org' in patch) {
      if (actor.role !== 'admin') throw new Error('담당 협력사는 한백만 바꿉니다.');
      org = await assignableOrg(patch.org);
    }
    const changed = (Object.keys(FIELD_NAME) as (keyof typeof FIELD_NAME)[]).filter((k) => next[k] !== before[k]);
    const orgChanged = org !== before.org;
    if (changed.length === 0 && !orgChanged && !platformChanged) return;
    const db = getDb();
    await db.transaction(async (tx) => {
      await tx.update(solarSites).set({ ...next, org, updatedAt: new Date() }).where(eq(solarSites.id, id));
      for (const k of changed) {
        await writeAudit(tx, { projectId: null, actor, action: `태양광 ${id}`, field: FIELD_NAME[k], oldValue: fieldText(before[k]), newValue: fieldText(next[k]) });
      }
      if (platformChanged) {
        await writeAudit(tx, { projectId: null, actor, action: `태양광 ${id}`, field: '진행 플랫폼', oldValue: platformText(before), newValue: platformText(next) });
      }
      if (orgChanged) {
        await writeAudit(tx, { projectId: null, actor, action: `태양광 ${id}`, field: '담당 협력사', oldValue: before.org, newValue: org });
      }
    });
  },

  /** 지우기 — 붙은 파일의 주소를 돌려준다(라우트가 기록을 지운 뒤에 Blob 을 걷는다 — 순서를 바꾸면 열 수 없는 파일이 목록에 남는다) */
  async remove(id: string, actor: Actor): Promise<string[]> {
    if (!hasDatabase()) throw new Error(NO_DB);
    const row = await editable(id, actor);
    // 실사 협력사가 배정된 뒤의 기록(실사 · 계약 · 시공)은 한백만 걷는다 — 협력사가 지우면 다른 쪽이 한 일까지 사라진다
    if (actor.role !== 'admin' && (row.surveyOrg || stageOf(siteOf(row)) !== '상담')) {
      throw new Error('실사 협력사가 배정된 현장은 한백만 지웁니다.');
    }
    const db = getDb();
    // 진행현황 글에 붙은 파일도 같이 걷는다 — 글은 현장과 같이 지워진다(cascade)
    const noteFiles = await db.transaction(async (tx) => {
      const notes = await tx.select({ files: solarSiteNotes.files }).from(solarSiteNotes).where(eq(solarSiteNotes.siteId, id));
      await tx.delete(solarSites).where(eq(solarSites.id, id));
      await writeAudit(tx, { projectId: null, actor, action: `태양광 ${id}`, field: '삭제', oldValue: `${row.name} · ${row.address}` });
      return notes.flatMap((n) => n.files ?? []);
    });
    return [...(row.files ?? []), ...noteFiles].map((f) => f.url);
  },

  /** 그 자리에 올릴 수 있는가만 본다 — 올리기 토큰을 내주기 전에(토큰 발급은 기록을 안 남긴다) */
  async assertEditable(id: string, actor: Actor, slot: FileSlot = 'consult'): Promise<void> {
    if (!hasDatabase()) throw new Error(NO_DB);
    await editable(id, actor, slotSide(slot));
  },

  /**
   * 진행 — 일 하나(lib/solar/progress ProgressAction). 줄을 잠그고 지금 값으로 판정한다(두 사람이 같은 칸을 동시에 옮기지 않게).
   * 맡은 쪽이 아니면 「찾지 못했습니다」가 아니라 그 쪽의 말로 막는다(볼 수 있는 현장이니까). 실사 협력사는 태양광 참여 협력사여야 한다.
   */
  async progress(id: string, raw: unknown, actor: Actor): Promise<void> {
    if (!hasDatabase()) throw new Error(NO_DB);
    const action = actionOf(raw);
    if (actor.role !== 'admin' && !(await participates(actor))) throw new Error('태양광에 참여하는 계정만 고칠 수 있습니다.');
    const surveyOrg = action.action === 'assign' && action.org !== null ? await assignableOrg(action.org, '실사 협력사') : null;
    const db = getDb();
    await db.transaction(async (tx) => {
      const [row] = await tx.select().from(solarSites).where(eq(solarSites.id, id)).for('update').limit(1);
      if (!row || !sees(actor, row)) throw new Error(SITE_NOT_FOUND);
      if (!canAct(actor, row, action.action)) throw new Error(SIDE_REFUSAL[ACTION_SIDE[action.action]]);
      const before = siteOf(row);
      const patch = progressPatch(before, action.action === 'assign' ? { ...action, org: surveyOrg } : action, today());
      const keys = (Object.keys(patch) as (keyof SiteProgress)[]).filter((k) => patch[k] !== before[k]);
      if (keys.length === 0) return;
      await tx
        .update(solarSites)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(solarSites.id, id));
      const show = (v: unknown) => (v === null || v === undefined ? null : String(v));
      await writeAudit(tx, {
        projectId: null,
        actor,
        action: `태양광 ${id}`,
        field: actionLabel(action),
        oldValue: keys.map((k) => show(before[k])).filter(Boolean).join(' · ') || null,
        newValue: keys.map((k) => show(patch[k])).filter(Boolean).join(' · ') || null,
      });
    });
  },

  /**
   * 체크리스트 답 하나(lib/solar/checklist) — 그 항목의 묶음을 맡은 쪽만(상담은 담당 협력사 · 실사는 실사 협력사 · 한백 관리자는 다).
   * 줄을 잠그고 지금 값으로 고친다 — 두 사람이 다른 항목을 같이 적어도 서로를 덮지 않는다(읽고-고치고-쓰기를 잠금 안에서).
   */
  async check(id: string, raw: unknown, actor: Actor): Promise<void> {
    if (!hasDatabase()) throw new Error(NO_DB);
    const input = checkInputOf(raw);
    const item = CHECK_ITEMS.find((i) => i.key === input.key)!;
    if (actor.role !== 'admin' && !(await participates(actor))) throw new Error('태양광에 참여하는 계정만 고칠 수 있습니다.');
    const db = getDb();
    await db.transaction(async (tx) => {
      const [row] = await tx.select().from(solarSites).where(eq(solarSites.id, id)).for('update').limit(1);
      if (!row || !sees(actor, row)) throw new Error(SITE_NOT_FOUND);
      const side = CHECK_SIDE[item.group];
      if (!sidesOf(actor, row)[side]) throw new Error(SIDE_REFUSAL[side]);
      const before = siteOf(row);
      const next = checkPatch(before, input, { by: actor.id, at: today() });
      if (!next) return;
      await tx.update(solarSites).set({ checklist: next, updatedAt: new Date() }).where(eq(solarSites.id, id));
      await writeAudit(tx, {
        projectId: null,
        actor,
        action: `태양광 ${id}`,
        field: `체크리스트 · ${item.label}`,
        oldValue: answerText(before.checklist[item.key]),
        newValue: answerText(next[item.key]),
      });
    });
  },

  /**
   * 파일 붙이기 — 주소는 라우트가 우리 저장소에서 찾은 것(그 현장의 자리 solar-sites/{id}/ 아래)만 온다. 여기서도 자리를 본다.
   * ★한 줄 update★ — files || [새 장]. 읽고-고치고-쓰기면 같은 현장에 동시에 올린 두 장 중 하나가 사라진다(전기차 감사 M10).
   * 같은 주소가 이미 있으면 다시 안 붙인다(재시도) — already 로 답한다.
   */
  async attachFile(id: string, file: SiteFile, actor: Actor): Promise<{ already: boolean }> {
    if (!hasDatabase()) throw new Error(NO_DB);
    await editable(id, actor, slotSide(fileSlotOf(file.slot)));
    if (!new URL(file.url).pathname.replace(/^\//, '').startsWith(siteFilePrefix(id))) throw new Error('파일 자리가 이 현장이 아닙니다.');
    const db = getDb();
    return db.transaction(async (tx) => {
      const one = JSON.stringify([file]);
      const hit = await tx
        .update(solarSites)
        .set({ files: sql`${solarSites.files} || ${one}::jsonb`, updatedAt: new Date() })
        .where(sql`${solarSites.id} = ${id} and not (${solarSites.files} @> ${JSON.stringify([{ url: file.url }])}::jsonb)`)
        .returning({ id: solarSites.id });
      if (hit.length === 0) return { already: true };
      await writeAudit(tx, { projectId: null, actor, action: `태양광 ${id}`, field: `${auditFileName(file.slot)} 올림`, newValue: file.name });
      return { already: false };
    });
  },

  /** 파일 한 장 빼기 — 기록에서 먼저 뺀다(라우트가 그 뒤에 Blob 을 걷는다). 그 현장에 없는 주소면 말로 막는다 */
  async removeFile(id: string, url: string, actor: Actor): Promise<SiteFile> {
    if (!hasDatabase()) throw new Error(NO_DB);
    const [found] = await getDb().select().from(solarSites).where(eq(solarSites.id, id)).limit(1);
    const hit = found && sees(actor, found) ? (found.files ?? []).find((f) => f.url === url) : undefined;
    // 그 파일의 자리를 맡은 쪽만 뺀다 — 실사보고서는 실사 협력사, 나머지는 담당 협력사
    const row = await editable(id, actor, slotSide(fileSlotOf(hit?.slot)));
    const gone = (row.files ?? []).find((f) => f.url === url);
    if (!gone) throw new Error('그 파일이 이 현장에 없습니다.');
    const db = getDb();
    await db.transaction(async (tx) => {
      await tx
        .update(solarSites)
        .set({
          files: sql`coalesce((select jsonb_agg(f) from jsonb_array_elements(${solarSites.files}) f where f->>'url' <> ${url}), '[]'::jsonb)`,
          updatedAt: new Date(),
        })
        .where(eq(solarSites.id, id));
      await writeAudit(tx, { projectId: null, actor, action: `태양광 ${id}`, field: `${auditFileName(gone.slot)} 뺌`, oldValue: gone.name });
    });
    return gone;
  },
};
