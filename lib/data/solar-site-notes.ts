/**
 * 태양광 현장의 진행현황 및 메모 — 저장소 (migrations/0150, 2026-12-08 한백 「여기서 현장누르면 진행현황과 메모를 따로 적을 수 있는 곳을 만들어」).
 *
 * 전기차 현장 상세의 「진행현황 및 메모」(lib/data/pg-store addNote · editNote · deleteNote)와 같은 규칙이고, 표만 따로다(solar_site_notes —
 * 전기차 저장소에 넣지 않는다, lib/data/solar-sites 머리말). 어느 칸에도 안 들어가는 사정 — 관리인이 실사를 미뤘다, 지붕 방수 공사 뒤에 하자고
 * 한다 — 을 한백과 그 현장의 협력사가 한 줄기로 남긴다. 상담 메모(solar_sites.memo)는 접수 때의 한 칸이고 이것과 따로다.
 *
 *   보기     그 현장을 보는 사람 모두 — 한백의 눈(관리자 · 열람 전용) · 담당 협력사 · 실사 협력사(solar-sites sees)
 *   남기기   그중 쓰는 사람 — 한백 관리자와 태양광 참여를 켠 협력사(열람 전용은 쓰기 껍데기가 먼저 막는다). 쓴 쪽은 소속(「한백」 · 협력사 이름)
 *            — 회사마다 계정이 하나라 사람 이름은 안 남긴다(전기차와 같다)
 *   고치기 · 지우기   자기 쪽이 쓴 글만 — 판정은 글에 적힌 소속. 고치면 「수정됨」(edited_at), 지우면 감사 기록에 통째로 남는다
 *            (화면에서 사라지는 것과 없던 일이 되는 것은 다르다). 그 현장을 더는 못 보는 쪽(실사 협력사가 바뀜)은 제 글도 못 건드린다
 *
 * 남기면 같은 트랜잭션에서 그 현장을 같이 쓰는 사람 모두에게 태양광 알림이 간다(store/notifications fanOutSiteNote · lib/notify
 * siteNoteAudience) — 글만 남거나 알림만 남지 않는다. 글은 단계를 옮기지 않는다(칸은 적힌 날짜 · 결과에서 셈한다 — lib/solar/progress).
 *
 * ★「지금 상황」은 글 하나다★(2026-12-10 · migrations/0152 · lib/solar/site-now) — 남길 때 고르거나(add 의 now) 이미 있는 글을 올린다
 * (setNow). 현장마다 하나라 올리면 앞의 것이 내려간다 — 현장 줄을 잠그고 내린 뒤 올린다(부분 유일 색인이 한 번 더 지킨다). 올리고
 * 내리는 것은 남길 수 있는 사람 모두다(남의 글도 — 현장의 사정은 같이 쓰는 것이다). 지우면 같이 사라진다. 바뀔 때마다 감사 기록.
 */
import { and, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import { getDb, hasDatabase } from '@/lib/db/client';
import { writeAudit } from '@/lib/db/audit';
import { notifications, solarSiteNotes, solarSites } from '@/lib/db/schema';
import { stampOf, today } from '@/lib/date';
import { NOTE_MAX } from '@/types/project';
import type { Actor } from '@/lib/auth/types';
import type { SiteNote } from '@/lib/solar/sites';
import { cleanDue, type SiteNow } from '@/lib/solar/site-now';
import { participates, sees, SITE_NOT_FOUND } from './solar-sites';
import { fanOutSiteNote } from './store/notifications';

/** 글의 쓴 쪽 — 한백 관리자는 「한백」, 협력사는 소속 이름(전기차 noteAuthorOf 와 같다) */
export const siteNoteAuthorOf = (actor: Pick<Actor, 'role' | 'org'>): string => (actor.role === 'admin' ? '한백' : actor.org ?? '협력사');

const NOT_MINE = { edit: '남이 남긴 기록은 고칠 수 없습니다.', remove: '남이 남긴 기록은 지울 수 없습니다.' } as const;

/** 남길 글 — 앞뒤 빈칸을 걷고, 비었거나 길면 막는다(전기차 글과 같은 한도) */
function cleanBody(raw: unknown): string {
  const body = typeof raw === 'string' ? raw.trim() : '';
  if (!body) throw new Error('내용을 입력해주세요.');
  if (body.length > NOTE_MAX) throw new Error(`한 번에 ${NOTE_MAX.toLocaleString('ko-KR')}자까지 남길 수 있습니다.`);
  return body;
}

/** 쓰는 사람이 이 현장에 손을 쓸 수 있는가 — 보는 현장이고(아니면 「없다」), 협력사는 태양광 참여 중 */
async function writableSite(siteId: string, actor: Actor) {
  const [site] = await getDb()
    .select({ id: solarSites.id, org: solarSites.org, surveyOrg: solarSites.surveyOrg })
    .from(solarSites)
    .where(eq(solarSites.id, siteId))
    .limit(1);
  if (!site || !sees(actor, site)) throw new Error(SITE_NOT_FOUND);
  if (!(await participates(actor))) throw new Error('태양광에 참여하는 계정만 남길 수 있습니다.');
  return site;
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

/** 감사 기록의 한 줄 — 글 앞부분과 확인할 날 */
const nowText = (n: { body: string; due: string | null } | null): string | null =>
  n ? `${n.body.length > 60 ? `${n.body.slice(0, 60)}…` : n.body}${n.due ? ` · 확인할 날 ${n.due}` : ''}` : null;

/**
 * 지금 상황을 이 글로(noteId null 이면 내린다) — ★트랜잭션 안에서 현장 줄을 잠그고★ 앞의 것을 내린 뒤 올린다. 같은 글이면 확인할 날만
 * 바꾼다. 바뀐 것이 없으면 아무것도 안 적는다.
 */
async function pinIn(tx: Tx, siteId: string, noteId: string | null, due: string | null, actor: Actor): Promise<void> {
  await tx.select({ id: solarSites.id }).from(solarSites).where(eq(solarSites.id, siteId)).for('update');
  const [was] = await tx
    .select({ id: solarSiteNotes.id, body: solarSiteNotes.body, due: solarSiteNotes.due })
    .from(solarSiteNotes)
    .where(and(eq(solarSiteNotes.siteId, siteId), isNotNull(solarSiteNotes.pinnedAt)))
    .limit(1);
  let now: { body: string; due: string | null } | null = null;
  if (noteId && was?.id === noteId) {
    if (was.due === due) return;
    await tx.update(solarSiteNotes).set({ due }).where(eq(solarSiteNotes.id, noteId));
    now = { body: was.body, due };
  } else {
    if (!noteId && !was) return;
    if (was) await tx.update(solarSiteNotes).set({ pinnedAt: null, due: null }).where(eq(solarSiteNotes.id, was.id));
    if (noteId) {
      const [row] = await tx
        .update(solarSiteNotes)
        .set({ pinnedAt: new Date(), due })
        .where(and(eq(solarSiteNotes.id, noteId), eq(solarSiteNotes.siteId, siteId)))
        .returning({ body: solarSiteNotes.body });
      if (!row) throw new Error('없는 기록입니다.');
      now = { body: row.body, due };
    }
  }
  await writeAudit(tx, {
    projectId: null, actor, action: `태양광 ${siteId}`, field: '지금 상황', oldValue: nowText(was ?? null), newValue: nowText(now),
  });
}

/** 내 글인가 — 고치기 · 지우기의 문. 없는 글 · 다른 현장의 글은 같은 말로 */
async function ownNote(siteId: string, noteId: string, actor: Actor, what: keyof typeof NOT_MINE) {
  await writableSite(siteId, actor);
  const [note] = await getDb()
    .select()
    .from(solarSiteNotes)
    .where(and(eq(solarSiteNotes.id, noteId), eq(solarSiteNotes.siteId, siteId)))
    .limit(1);
  if (!note) throw new Error('없는 기록입니다.');
  if (note.author !== siteNoteAuthorOf(actor)) throw new Error(NOT_MINE[what]);
  return note;
}

export const solarNoteStore = {
  /** 그 현장의 글 — 최신이 위. ★부르는 쪽이 그 현장을 볼 수 있는지 먼저 본다★(현장 상세는 solarSiteStore.get 이 404 를 가른 뒤에 부른다) */
  async list(siteId: string): Promise<SiteNote[]> {
    if (!hasDatabase()) return [];
    const rows = await getDb().select().from(solarSiteNotes).where(eq(solarSiteNotes.siteId, siteId)).orderBy(desc(solarSiteNotes.at));
    return rows.map((r) => ({
      id: r.id, author: r.author, body: r.body, at: stampOf(r.at), editedAt: r.editedAt ? stampOf(r.editedAt) : null,
      pinned: r.pinnedAt !== null, due: r.pinnedAt !== null ? r.due : null,
    }));
  },

  /**
   * 현장마다의 지금 상황 — 보드 카드의 한 줄(현장 번호 → 글). ★부르는 쪽이 볼 수 있는 현장만 넘긴다★(보드는 solarSiteStore.list 가
   * 거른 현장의 번호를 넘긴다).
   */
  async nows(siteIds: readonly string[]): Promise<Record<string, SiteNow>> {
    if (!hasDatabase() || siteIds.length === 0) return {};
    const rows = await getDb()
      .select({ siteId: solarSiteNotes.siteId, author: solarSiteNotes.author, body: solarSiteNotes.body, at: solarSiteNotes.at, due: solarSiteNotes.due })
      .from(solarSiteNotes)
      .where(and(isNotNull(solarSiteNotes.pinnedAt), inArray(solarSiteNotes.siteId, [...siteIds])));
    return Object.fromEntries(rows.map((r) => [r.siteId, { ...r, at: stampOf(r.at) }]));
  },

  /** 이 현장에서 내가 안 읽은 글 — 현장 상세의 「새 글」. 상세를 열면 읽힌다(NoteThread → /api/notifications/read { solarSiteId }) */
  async unread(userId: string, siteId: string): Promise<string[]> {
    if (!hasDatabase()) return [];
    const rows = await getDb()
      .select({ noteId: notifications.solarNoteId })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.solarSiteId, siteId), isNull(notifications.readAt)));
    return [...new Set(rows.flatMap((r) => (r.noteId ? [r.noteId] : [])))];
  },

  /**
   * 남기기 — 글과 알림을 한 트랜잭션에. 새 글의 id 를 돌려준다. now 면 그 글이 지금 상황이 된다(앞의 것은 내려간다 · 확인할 날은 골라도
   * 되고 비워도 된다)
   */
  async add(siteId: string, raw: unknown, actor: Actor, opts: { now?: boolean; due?: unknown } = {}): Promise<string> {
    const body = cleanBody(raw);
    const due = opts.now ? cleanDue(opts.due, today()) : null;
    const site = await writableSite(siteId, actor);
    const id = crypto.randomUUID();
    await getDb().transaction(async (tx) => {
      await tx.insert(solarSiteNotes).values({ id, siteId, author: siteNoteAuthorOf(actor), body });
      if (opts.now) await pinIn(tx, siteId, id, due, actor);
      // ★그 현장을 같이 쓰는 사람 모두에게★ — 한백 관리자 · 담당 · 실사 협력사, 쓴 사람만 빼고(lib/notify siteNoteAudience)
      await fanOutSiteNote(tx, { noteId: id, siteId, actorId: actor.id, org: site.org, surveyOrg: site.surveyOrg });
    });
    return id;
  },

  /**
   * 지금 상황 — 그 글을 올리거나(앞의 것은 내려간다) 확인할 날을 바꾼다. noteId 가 null 이면 내린다. 남길 수 있는 사람 모두가 한다 —
   * 남의 글도 올리고 내린다(현장의 사정은 같이 쓰는 것이다 · 내린 글은 시간 순 자리에 그대로 있다)
   */
  async setNow(siteId: string, noteId: string | null, rawDue: unknown, actor: Actor): Promise<void> {
    const due = noteId ? cleanDue(rawDue, today()) : null;
    await writableSite(siteId, actor);
    await getDb().transaction((tx) => pinIn(tx, siteId, noteId, due, actor));
  },

  /** 고치기 — 자기 쪽 글만. 같은 내용이면 고친 흔적을 남기지 않는다 */
  async edit(siteId: string, noteId: string, raw: unknown, actor: Actor): Promise<void> {
    const body = cleanBody(raw);
    const note = await ownNote(siteId, noteId, actor, 'edit');
    if (note.body === body) return;
    await getDb().update(solarSiteNotes).set({ body, editedAt: new Date() }).where(eq(solarSiteNotes.id, noteId));
  },

  /** 지우기 — 자기 쪽 글만. 지운 글은 감사 기록에 통째로 남고, 그 글의 알림은 같이 지워진다(solar_note_id cascade) */
  async remove(siteId: string, noteId: string, actor: Actor): Promise<void> {
    const note = await ownNote(siteId, noteId, actor, 'remove');
    await getDb().transaction(async (tx) => {
      await tx.delete(solarSiteNotes).where(eq(solarSiteNotes.id, noteId));
      await writeAudit(tx, {
        projectId: null, actor, action: `태양광 ${siteId}`,
        // 언제 남긴 글이었나 — 지운 뒤에는 이 줄이 그 사실의 유일한 자리다
        field: `진행현황 삭제 · ${stampOf(note.at)} 글`, oldValue: note.body, newValue: null,
      });
    });
  },
};
