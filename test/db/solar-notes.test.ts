/**
 * 태양광 현장의 진행현황 및 메모 — 남기기 · 고치기 · 지우기의 문과 알림 (2026-12-08 · migrations/0150 — 한백 「여기서 현장누르면 진행현황과
 * 메모를 따로 적을 수 있는 곳을 만들어」).
 *
 * 누가 남기나(한백 관리자 · 그 현장의 담당 · 실사 협력사 중 태양광 참여 — 열람 전용은 껍데기가 403) · 고치기 · 지우기는 자기 쪽 글만 ·
 * 지우면 감사기록에 통째로 · 알림은 그 현장을 같이 쓰는 사람 모두(쓴 사람만 빼고) · 협력사의 알림 목록에 그 현장이 서고, 상세를 열면 읽힌다 ·
 * 현장을 지우면 글과 알림이 같이 걷힌다. 받는 쪽의 셈 자체는 test/notify.test.ts(siteNoteAudience)가 본다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray, like } from 'drizzle-orm';
import { POST as CREATE } from '@/app/api/solar/sites/route';
import { DELETE as DROP } from '@/app/api/solar/sites/[id]/route';
import { PATCH as PROGRESS } from '@/app/api/solar/sites/[id]/progress/route';
import { DELETE, PATCH, POST } from '@/app/api/solar/sites/[id]/notes/route';
import { POST as READ } from '@/app/api/notifications/read/route';
import { getRepository } from '@/lib/data';
import { solarNoteStore } from '@/lib/data/solar-site-notes';
import { SITE_NOT_FOUND } from '@/lib/data/solar-sites';
import { getDb } from '@/lib/db/client';
import { auditLog, notifications, solarSiteNotes, solarSites, users } from '@/lib/db/schema';
import { NOTE_MAX } from '@/types/project';
import { call, RUN, signIn, signInAs, USERS } from './kit';

const made: string[] = [];
let seq = 0;
const setSolar = (id: string, on: boolean) => getDb().update(users).set({ solar: on }).where(eq(users.id, id));
const me = (u: (typeof USERS)[keyof typeof USERS]) => ({ id: u.id, role: u.role, org: u.org });

/** 한백이 에코일렉을 담당으로 접수한 현장 — survey 를 주면 그 협력사를 실사 협력사로 배정한다 */
async function site(survey?: string): Promise<string> {
  await signIn(USERS.admin);
  const r = await call(CREATE, { body: { name: `시험 태양광 메모 ${RUN}`, address: `시험시 메모동 ${RUN}-${++seq}`, kind: 'roof', org: '에코일렉' } });
  expect(r.status).toBe(200);
  const id = String(r.json?.id);
  made.push(id);
  if (survey) expect((await call(PROGRESS, { method: 'PATCH', body: { action: 'assign', org: survey }, params: { id } })).status).toBe(200);
  return id;
}

async function post(user: (typeof USERS)[keyof typeof USERS], id: string, body: unknown) {
  await signIn(user);
  return call(POST, { body: { body }, params: { id } });
}

/** 그 글의 알림을 받은 계정 */
const receivers = async (noteId: string) =>
  (await getDb().select({ userId: notifications.userId }).from(notifications).where(eq(notifications.solarNoteId, noteId))).map((r) => r.userId);

/** 그 현장에서 가장 최근 글(남기기는 id 를 돌려주지 않는다) */
const newest = async (id: string) => (await solarNoteStore.list(id))[0]!;

beforeAll(async () => {
  // 담당 에코일렉 · 실사 네이비인프라 — 둘 다 태양광 참여여야 손을 쓰고 알림을 받는다
  await setSolar('ecoelec', true);
  await setSolar('navy', true);
});

afterAll(async () => {
  await setSolar('navy', false);
  // 현장을 지우면 글과 알림이 같이 걷힌다(on delete cascade)
  if (made.length) await getDb().delete(solarSites).where(inArray(solarSites.id, made));
});

describe('남기기 — 그 현장을 같이 쓰는 사람', () => {
  it('담당 협력사가 남기면 한백 관리자와 실사 협력사가 알림을 받고, 쓴 사람 · 열람 전용 · 남의 협력사는 안 받는다', async () => {
    const id = await site('네이비인프라');
    const r = await post(USERS.ecoelec, id, `  관리인 통화 — 방수 공사 끝나면 실사 ${RUN}  `);
    expect(r.status).toBe(200);
    const note = await newest(id);
    // 앞뒤 빈칸은 걷고, 쓴 쪽은 소속 이름이다(사람 이름이 아니다)
    expect(note).toMatchObject({ author: '에코일렉', body: `관리인 통화 — 방수 공사 끝나면 실사 ${RUN}`, editedAt: null });

    const to = await receivers(note.id);
    expect(to).toEqual(expect.arrayContaining(['admin', 'navy']));
    for (const no of ['ecoelec', 'viewer', 'daesang']) expect(to).not.toContain(no);
    const rows = await getDb().select().from(notifications).where(eq(notifications.solarNoteId, note.id));
    for (const row of rows) expect(row).toMatchObject({ kind: 'siteNote', biz: 'solar', solarSiteId: id, projectId: null });
  });

  it('실사 협력사 · 한백 관리자도 남긴다 — 한백이 남기면 담당 · 실사 협력사 둘 다 받는다', async () => {
    const id = await site('네이비인프라');
    expect((await post(USERS.navy, id, `실사일 다시 잡음 ${RUN}`)).status).toBe(200);
    expect((await newest(id)).author).toBe('네이비인프라');
    expect(await receivers((await newest(id)).id)).toEqual(expect.arrayContaining(['admin', 'ecoelec']));

    expect((await post(USERS.admin, id, `사업자와 통화함 ${RUN}`)).status).toBe(200);
    const byHanbaek = await newest(id);
    expect(byHanbaek.author).toBe('한백');
    const to = await receivers(byHanbaek.id);
    expect(to).toEqual(expect.arrayContaining(['ecoelec', 'navy']));
    expect(to).not.toContain('admin');
    expect(to).not.toContain('viewer');
  });

  it('열람 전용은 403 · 그 현장을 못 보는 협력사는 「없는 현장」 · 태양광 참여를 끈 협력사는 막힌다 · 빈 글 400 · 긴 글 422', async () => {
    const id = await site(); // 실사 협력사 배정 전 — 네이비인프라는 이 현장을 못 본다
    expect((await post(USERS.viewer, id, '열람 전용')).status).toBe(403);
    const stranger = await post(USERS.navy, id, '남의 현장');
    expect([stranger.status, stranger.json?.error]).toEqual([422, SITE_NOT_FOUND]);
    expect((await post(USERS.daesang, id, '남의 현장')).json?.error).toBe(SITE_NOT_FOUND);

    await setSolar('ecoelec', false);
    try {
      const off = await post(USERS.ecoelec, id, '참여 끔');
      expect([off.status, off.json?.error]).toEqual([422, '태양광에 참여하는 계정만 남길 수 있습니다.']);
    } finally {
      await setSolar('ecoelec', true);
    }

    expect((await post(USERS.ecoelec, id, '   ')).status).toBe(400);
    const long = await post(USERS.ecoelec, id, '가'.repeat(NOTE_MAX + 1));
    expect(long.status).toBe(422);
    expect(await solarNoteStore.list(id)).toEqual([]);
  });
});

describe('고치기 · 지우기 — 자기 쪽 글만', () => {
  it('남의 글은 못 고치고 못 지운다 · 고치면 「수정됨」 · 같은 내용이면 흔적을 안 남긴다', async () => {
    const id = await site('네이비인프라');
    await post(USERS.ecoelec, id, `처음 글 ${RUN}`);
    const note = await newest(id);

    for (const other of [USERS.navy, USERS.admin]) {
      await signIn(other);
      expect((await call(PATCH, { method: 'PATCH', body: { noteId: note.id, body: '남이 고침' }, params: { id } })).json?.error)
        .toBe('남이 남긴 기록은 고칠 수 없습니다.');
      expect((await call(DELETE, { method: 'DELETE', body: { noteId: note.id }, params: { id } })).json?.error)
        .toBe('남이 남긴 기록은 지울 수 없습니다.');
    }

    await signIn(USERS.ecoelec);
    expect((await call(PATCH, { method: 'PATCH', body: { noteId: note.id, body: `고친 글 ${RUN}` }, params: { id } })).status).toBe(200);
    const edited = await newest(id);
    expect(edited.body).toBe(`고친 글 ${RUN}`);
    expect(edited.editedAt).not.toBeNull();
    await getDb().update(solarSiteNotes).set({ editedAt: new Date('2026-01-02T03:04:00Z') }).where(eq(solarSiteNotes.id, note.id));
    expect((await call(PATCH, { method: 'PATCH', body: { noteId: note.id, body: `고친 글 ${RUN}` }, params: { id } })).status).toBe(200);
    expect((await newest(id)).editedAt).toBe('2026-01-02 12:04');

    // 없는 글 · 다른 현장의 글은 같은 말
    expect((await call(PATCH, { method: 'PATCH', body: { noteId: crypto.randomUUID(), body: '없음' }, params: { id } })).json?.error)
      .toBe('없는 기록입니다.');
    const other = await site();
    expect((await call(DELETE, { method: 'DELETE', body: { noteId: note.id }, params: { id: other } })).json?.error).toBe('없는 기록입니다.');
  });

  it('지우면 감사기록에 통째로 남고, 그 글의 알림도 같이 걷힌다', async () => {
    const id = await site('네이비인프라');
    await post(USERS.navy, id, `지울 글 ${RUN}`);
    const note = await newest(id);
    expect((await receivers(note.id)).length).toBeGreaterThan(0);

    await signIn(USERS.navy);
    expect((await call(DELETE, { method: 'DELETE', body: { noteId: note.id }, params: { id } })).status).toBe(200);
    expect(await solarNoteStore.list(id)).toEqual([]);
    expect(await receivers(note.id)).toEqual([]);
    const logs = await getDb()
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, `태양광 ${id}`), like(auditLog.field, '진행현황 삭제%')));
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ oldValue: `지울 글 ${RUN}`, newValue: null, actor: expect.stringContaining('(navy)') });
  });
});

describe('알림 — 협력사의 목록 · 읽음', () => {
  it('협력사의 태양광 알림에 그 현장 이름 · 쓴 쪽 · 글이 서고 전기차 목록에는 없다 · 상세를 열면(읽음 { solarSiteId }) 읽힌다', async () => {
    const id = await site('네이비인프라');
    const repo = getRepository();
    const before = await repo.countUnreadNotifications(me(USERS.navy), 'solar');
    await post(USERS.ecoelec, id, `알림 글 ${RUN}`);
    const note = await newest(id);

    expect(await repo.countUnreadNotifications(me(USERS.navy), 'solar')).toBe(before + 1);
    const mine = (await repo.listNotifications(me(USERS.navy), 500, 'solar')).find((n) => n.siteId === id);
    expect(mine).toMatchObject({ kind: 'siteNote', siteName: `시험 태양광 메모 ${RUN}`, author: '에코일렉', body: `알림 글 ${RUN}`, read: false, scope: null });
    expect((await repo.listNotifications(me(USERS.navy), 500, 'ev')).some((n) => n.siteId === id)).toBe(false);
    expect(await solarNoteStore.unread('navy', id)).toEqual([note.id]);

    // 대행 중에는 찍지 않는다 — 관리자가 협력사 눈으로 본 것은 협력사가 읽은 것이 아니다
    await signInAs(USERS.admin, 'navy');
    expect((await call(READ, { body: { solarSiteId: id } })).json?.marked).toBe(0);
    await signIn(USERS.navy);
    expect((await call(READ, { body: { solarSiteId: id } })).json?.marked).toBe(1);
    expect(await solarNoteStore.unread('navy', id)).toEqual([]);
    expect(await repo.countUnreadNotifications(me(USERS.navy), 'solar')).toBe(before);
  });

  it('그 현장을 더는 못 보게 된 협력사의 목록에서는 빠진다(실사 협력사가 바뀜)', async () => {
    const id = await site('네이비인프라');
    await post(USERS.ecoelec, id, `바뀌기 전 글 ${RUN}`);
    const has = async () => (await getRepository().listNotifications(me(USERS.navy), 500, 'solar')).some((n) => n.siteId === id);
    expect(await has()).toBe(true);
    await getDb().update(solarSites).set({ surveyOrg: null }).where(eq(solarSites.id, id));
    expect(await has()).toBe(false);
  });

  it('현장을 지우면 그 현장의 글과 알림이 같이 걷힌다', async () => {
    const id = await site('네이비인프라');
    await post(USERS.ecoelec, id, `현장째 지울 글 ${RUN}`);
    const note = await newest(id);
    await signIn(USERS.admin);
    expect((await call(DROP, { method: 'DELETE', params: { id } })).status).toBe(200);
    expect(await getDb().select().from(solarSiteNotes).where(eq(solarSiteNotes.siteId, id))).toEqual([]);
    expect(await getDb().select().from(notifications).where(eq(notifications.solarSiteId, id))).toEqual([]);
    expect(await receivers(note.id)).toEqual([]);
  });
});
