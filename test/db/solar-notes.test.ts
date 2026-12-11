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
import { PUT as PUT_NOW } from '@/app/api/solar/sites/[id]/now/route';
import { today } from '@/lib/date';
import { POST as READ } from '@/app/api/notifications/read/route';
import { getRepository } from '@/lib/data';
import { solarNoteStore } from '@/lib/data/solar-site-notes';
import { SITE_NOT_FOUND } from '@/lib/data/solar-sites';
import { getDb } from '@/lib/db/client';
import { auditLog, notifications, solarSiteNotes, solarSites, users } from '@/lib/db/schema';
import { NOTE_MAX } from '@/types/project';
import { actorOf, call, RUN, signIn, signInAs, USERS } from './kit';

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

describe('지금 상황 — 현장마다 하나 (2026-12-10 · migrations/0152)', () => {
  const putNow = async (user: (typeof USERS)[keyof typeof USERS], id: string, body: unknown) => {
    await signIn(user);
    return call(PUT_NOW, { method: 'PUT', body, params: { id } });
  };
  const pinned = async (id: string) => (await solarNoteStore.list(id)).filter((n) => n.pinned);
  const later = (days: number) => {
    const d = new Date(`${today()}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };

  it('「지금 상황으로」 남기면 그 글이 서고, 새로 올리면 앞의 것은 목록으로 돌아간다(확인할 날도 걷힌다)', async () => {
    const id = await site('네이비인프라');
    await signIn(USERS.ecoelec);
    expect((await call(POST, { body: { body: `관리단 결의 대기 ${RUN}`, now: true, due: later(3) }, params: { id } })).status).toBe(200);
    const first = await newest(id);
    expect(first).toMatchObject({ pinned: true, due: later(3) });
    expect(await solarNoteStore.nows([id])).toEqual({
      [id]: expect.objectContaining({ siteId: id, author: '에코일렉', body: `관리단 결의 대기 ${RUN}`, due: later(3) }),
    });

    await signIn(USERS.navy);
    expect((await call(POST, { body: { body: `실사일 확정 ${RUN}`, now: true }, params: { id } })).status).toBe(200);
    const second = await newest(id);
    expect(await pinned(id)).toEqual([expect.objectContaining({ id: second.id, due: null })]);
    expect((await solarNoteStore.list(id)).find((n) => n.id === first.id)).toMatchObject({ pinned: false, due: null });

    // 그냥 남긴 글은 지금 상황을 안 건드린다
    expect((await post(USERS.admin, id, `그냥 글 ${RUN}`)).status).toBe(200);
    expect((await pinned(id)).map((n) => n.id)).toEqual([second.id]);
  });

  it('목록의 글(남의 글도)을 올리고 · 확인할 날을 바꾸고 · 내린다 — 감사기록 「지금 상황」', async () => {
    const id = await site('네이비인프라');
    await post(USERS.navy, id, `지붕 누수 — 보수 뒤 재실사 ${RUN}`);
    const note = await newest(id);

    expect((await putNow(USERS.ecoelec, id, { noteId: note.id, due: null })).status).toBe(200);
    expect(await pinned(id)).toEqual([expect.objectContaining({ id: note.id, due: null })]);
    expect((await putNow(USERS.ecoelec, id, { noteId: note.id, due: later(7) })).status).toBe(200);
    expect((await pinned(id))[0]?.due).toBe(later(7));
    // 같은 값이면 기록을 안 남긴다
    expect((await putNow(USERS.admin, id, { noteId: note.id, due: later(7) })).status).toBe(200);

    expect((await putNow(USERS.admin, id, { noteId: null })).status).toBe(200);
    expect(await pinned(id)).toEqual([]);
    expect(await solarNoteStore.nows([id])).toEqual({});
    expect((await solarNoteStore.list(id)).map((n) => n.id)).toEqual([note.id]); // 내린 글은 그대로 있다
    // 없는 것을 내리면 아무 일도 없다
    expect((await putNow(USERS.admin, id, { noteId: null })).status).toBe(200);

    const logs = await getDb()
      .select({ oldValue: auditLog.oldValue, newValue: auditLog.newValue })
      .from(auditLog)
      .where(and(eq(auditLog.action, `태양광 ${id}`), eq(auditLog.field, '지금 상황')))
      .orderBy(auditLog.at);
    const text = `지붕 누수 — 보수 뒤 재실사 ${RUN}`;
    expect(logs).toEqual([
      { oldValue: null, newValue: text },
      { oldValue: text, newValue: `${text} · 확인할 날 ${later(7)}` },
      { oldValue: `${text} · 확인할 날 ${later(7)}`, newValue: null },
    ]);
  });

  it('지난 날 · 없는 날 422(글도 안 남는다) · 열람 전용 403 · 못 보는 협력사 · 다른 현장의 글 · 잘못된 몸 400', async () => {
    const id = await site();
    await signIn(USERS.ecoelec);
    const past = await call(POST, { body: { body: `지난 날 ${RUN}`, now: true, due: '2020-01-01' }, params: { id } });
    expect([past.status, past.json?.error]).toEqual([422, `확인할 날은 오늘(${today()})부터 고릅니다.`]);
    expect((await call(POST, { body: { body: `없는 날 ${RUN}`, now: true, due: '2026-02-30' }, params: { id } })).status).toBe(422);
    expect(await solarNoteStore.list(id)).toEqual([]);

    await post(USERS.ecoelec, id, `올릴 글 ${RUN}`);
    const note = await newest(id);
    expect((await putNow(USERS.viewer, id, { noteId: note.id })).status).toBe(403);
    expect((await putNow(USERS.navy, id, { noteId: note.id })).json?.error).toBe(SITE_NOT_FOUND); // 배정 전 — 못 보는 현장
    expect((await putNow(USERS.ecoelec, id, { noteId: 3 })).status).toBe(400);
    expect((await putNow(USERS.ecoelec, id, { noteId: note.id, due: '어제' })).status).toBe(422);
    const other = await site();
    expect((await putNow(USERS.ecoelec, other, { noteId: note.id })).json?.error).toBe('없는 기록입니다.');
    expect(await pinned(id)).toEqual([]);
  });

  it('지금 상황인 글을 고쳐도 그대로 · 지우면 지금 상황도 같이 없어진다', async () => {
    const id = await site();
    await signIn(USERS.ecoelec);
    await call(POST, { body: { body: `고칠 글 ${RUN}`, now: true, due: later(1) }, params: { id } });
    const note = await newest(id);
    expect((await call(PATCH, { method: 'PATCH', body: { noteId: note.id, body: `고친 글 ${RUN}` }, params: { id } })).status).toBe(200);
    expect(await pinned(id)).toEqual([expect.objectContaining({ body: `고친 글 ${RUN}`, due: later(1) })]);
    expect((await call(DELETE, { method: 'DELETE', body: { noteId: note.id }, params: { id } })).status).toBe(200);
    expect(await solarNoteStore.nows([id])).toEqual({});
  });

  it('동시에 둘을 올려도 하나만 선다(현장 줄 잠금 · 부분 유일 색인)', async () => {
    const id = await site('네이비인프라');
    await post(USERS.ecoelec, id, `가 ${RUN}`);
    await post(USERS.navy, id, `나 ${RUN}`);
    const [b, a] = await solarNoteStore.list(id);
    const actor = actorOf(USERS.admin);
    await Promise.all([solarNoteStore.setNow(id, a!.id, null, actor), solarNoteStore.setNow(id, b!.id, null, actor)]);
    expect(await pinned(id)).toHaveLength(1);
  });
});

describe('파일 — 글에 붙인다 (2026-12-11 「첨부파일 넣는것도 진행현황 및 메모에」 · migrations/0154)', () => {
  const fileOf = (id: string, n: number) => ({
    url: `https://x.private.blob.vercel-storage.com/solar-sites/${id}/n${n}.pdf`,
    name: `고지서${n}.pdf`,
    size: 1000 * n,
    at: new Date().toISOString(),
    by: 'ecoelec',
  });

  it('파일만 붙인 글도 남는다 · 글도 파일도 없으면 400 · 남의 자리 주소는 400 · 다른 현장 자리는 저장소가 막는다', async () => {
    const id = await site();
    const eco = actorOf(USERS.ecoelec);
    await solarNoteStore.add(id, '', eco, { files: [fileOf(id, 1)] });
    const note = await newest(id);
    expect(note).toMatchObject({ author: '에코일렉', body: '', files: [expect.objectContaining({ name: '고지서1.pdf', size: 1000 })] });
    // 알림 줄은 붙은 파일로 말한다(글이 비었으니)
    const [n] = (await getRepository().listNotifications(me(USERS.admin), 200, 'solar')).filter((x) => x.siteId === id);
    expect(n?.body).toBe('첨부파일 1개 · 고지서1.pdf');

    await signIn(USERS.ecoelec);
    expect((await call(POST, { body: { body: '  ' }, params: { id } })).status).toBe(400);
    expect((await call(POST, { body: { body: '', files: [{ blobUrl: 'https://evil.example.com/solar-sites/x.pdf', filename: 'x.pdf' }] }, params: { id } })).status).toBe(400);
    expect((await call(POST, { body: { body: '', files: [{ blobUrl: `https://x.private.blob.vercel-storage.com/solar-sites/SL-1999-001/a.pdf`, filename: 'a.pdf' }] }, params: { id } })).status).toBe(400);
    expect((await call(POST, { body: { body: '', files: 'a.pdf' }, params: { id } })).status).toBe(400);
    await expect(solarNoteStore.add(id, '다른 현장 자리', eco, { files: [fileOf('SL-1999-001', 2)] })).rejects.toThrow('이 현장이 아닙니다');
  });

  it('내 글에 더 붙이고(같은 주소는 한 번) · 한 장씩 빼고 · 남의 글은 못 한다 · 글이 비고 마지막 장을 빼면 글이 없어진다', async () => {
    const id = await site('네이비인프라');
    const eco = actorOf(USERS.ecoelec);
    await solarNoteStore.add(id, `메모 ${RUN}`, eco);
    const note = await newest(id);
    await Promise.all([solarNoteStore.addFiles(id, note.id, [fileOf(id, 1)], eco), solarNoteStore.addFiles(id, note.id, [fileOf(id, 2)], eco)]);
    await solarNoteStore.addFiles(id, note.id, [fileOf(id, 1)], eco);
    expect((await newest(id)).files.map((f) => f.name).sort()).toEqual(['고지서1.pdf', '고지서2.pdf']);
    await expect(solarNoteStore.addFiles(id, note.id, [fileOf(id, 3)], actorOf(USERS.navy))).rejects.toThrow();
    await expect(solarNoteStore.dropFile(id, note.id, fileOf(id, 1).url, actorOf(USERS.navy))).rejects.toThrow();

    // 빼기 — 라우트가 기록을 고친 뒤 Blob 을 걷는다(가짜 주소라 걷기는 조용히 넘어간다)
    await signIn(USERS.ecoelec);
    expect((await call(DELETE, { method: 'DELETE', body: { noteId: note.id, file: fileOf(id, 1).url }, params: { id } })).status).toBe(200);
    expect((await newest(id)).files.map((f) => f.name)).toEqual(['고지서2.pdf']);
    expect((await call(DELETE, { method: 'DELETE', body: { noteId: note.id, file: fileOf(id, 1).url }, params: { id } })).status).toBe(422);
    // 글이 있으면 마지막 장을 빼도 글은 남는다
    await solarNoteStore.dropFile(id, note.id, fileOf(id, 2).url, eco);
    expect(await newest(id)).toMatchObject({ id: note.id, files: [] });

    // 파일만 붙은 글 — 마지막 장을 빼면 글이 없어진다(빈 줄이 남지 않게)
    await solarNoteStore.add(id, '', eco, { files: [fileOf(id, 4)] });
    const bare = await newest(id);
    await solarNoteStore.dropFile(id, bare.id, fileOf(id, 4).url, eco);
    expect((await solarNoteStore.list(id)).map((x) => x.id)).not.toContain(bare.id);

    const logs = await getDb().select().from(auditLog).where(eq(auditLog.action, `태양광 ${id}`));
    expect(logs.filter((l) => l.field === '진행현황 파일 올림').length).toBe(3);
    expect(logs.filter((l) => l.field === '진행현황 파일 뺌').map((l) => l.oldValue).sort()).toEqual(['고지서1.pdf', '고지서2.pdf', '고지서4.pdf']);
  });

  it('파일이 붙은 글은 글을 비워 고쳐도 된다 · 글을 지우면 붙은 파일 주소를 돌려준다 · 현장을 지우면 글의 파일도 걷는다', async () => {
    const id = await site();
    const eco = actorOf(USERS.ecoelec);
    await solarNoteStore.add(id, `사진 두 장 ${RUN}`, eco, { files: [fileOf(id, 1), fileOf(id, 2)] });
    const note = await newest(id);
    await solarNoteStore.edit(id, note.id, '  ', eco);
    expect((await newest(id)).body).toBe('');
    expect(await solarNoteStore.remove(id, note.id, eco)).toEqual([fileOf(id, 1).url, fileOf(id, 2).url]);
    const del = await getDb().select().from(auditLog).where(and(eq(auditLog.action, `태양광 ${id}`), like(auditLog.field, '진행현황 삭제%')));
    expect(del[0]?.oldValue).toBe('파일 고지서1.pdf · 고지서2.pdf');

    await solarNoteStore.add(id, '', eco, { files: [fileOf(id, 3)] });
    const { solarSiteStore } = await import('@/lib/data/solar-sites');
    expect(await solarSiteStore.remove(id, actorOf(USERS.admin))).toEqual([fileOf(id, 3).url]);
    made.splice(made.indexOf(id), 1);
  });
});
