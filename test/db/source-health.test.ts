/**
 * 바깥 자료의 상태 기록(lib/data/source-health · migrations/0149)과 그 알림 — 매일 아침 크론(app/api/cron/kepco)이 적고, 되던 것이 안 되거나
 * 안 되던 것이 되면 한백 관리자에게 태양광 알림 한 줄(한백 2026-12-07 「한전 503은 매일 다시 시도해보고, 일단 확인 필요로 표시해두자」).
 *
 * 시험은 제 자료 이름(test-<실행>)으로 하고 끝나면 지운다 — 'kepco' 줄은 건드리지 않는다(다른 실행 · CI 가 같은 개발 DB 를 쓴다).
 * 알림 글 머리에 실행 표지를 박아 그것만 지운다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, like } from 'drizzle-orm';
import { POST as readRoute } from '@/app/api/notifications/read/route';
import { getRepository } from '@/lib/data';
import { recordSourceCheck, sourceState, type SourceState } from '@/lib/data/source-health';
import { getDb } from '@/lib/db/client';
import { notifications, sourceHealth, users } from '@/lib/db/schema';
import { kepcoNotice, type Health } from '@/lib/solar/kepco-health';
import { RUN, USERS, call, signIn, signOut } from './kit';

const repo = getRepository();
const SOURCE = `test-${RUN}`;
const MARK = `[시험 ${RUN}]`;
const down: Health = { ok: false, detail: 'HTTP 503' };
const up: Health = { ok: true, detail: '9줄' };

/** 시험의 알림 — 글 머리에 실행 표지(지울 때 그것만) */
const noticeFor = (now: Health, at: Date) => (prev: SourceState) => {
  const n = kepcoNotice(now, prev.since, at);
  return { ...n, body: `${MARK} ${n.body}` };
};
const check = (now: Health, at: Date) => recordSourceCheck(SOURCE, now, noticeFor(now, at), at);

/** 이 시험이 남긴 알림 — 갈래마다 */
async function mine(kind?: 'kepcoUp' | 'kepcoDown') {
  return getDb().select().from(notifications)
    .where(and(like(notifications.body, `${MARK}%`), kind ? eq(notifications.kind, kind) : undefined));
}

let admins: string[] = [];
beforeAll(async () => {
  admins = (await getDb().select({ id: users.id }).from(users).where(and(eq(users.role, 'admin'), eq(users.active, true)))).map((u) => u.id);
  expect(admins, '전제 — 개발 DB 에 한백 관리자(admin) 계정이 있다').toContain(USERS.admin.id);
});
afterAll(async () => {
  signOut();
  await getDb().delete(notifications).where(like(notifications.body, `${MARK}%`));
  await getDb().delete(sourceHealth).where(eq(sourceHealth.source, SOURCE));
});

describe('바깥 자료의 상태 — 적고, 바뀌면 알린다', () => {
  it('0149 가 한전 줄을 심어 두었다', async () => {
    const kepco = await sourceState('kepco');
    expect(kepco).not.toBeNull();
    expect(kepco!.since.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('줄이 없으면 적기만 한다 — 그전을 모르니 알리지 않는다', async () => {
    const at = new Date('2026-12-08T07:30:00+09:00');
    expect(await check(down, at)).toEqual({ changed: false, notified: 0 });
    const s = await sourceState(SOURCE);
    expect([s?.ok, s?.detail, s?.since.getTime()]).toEqual([false, 'HTTP 503', at.getTime()]);
    expect(await mine()).toHaveLength(0);
  });

  it('같은 상태면 본 때 · 까닭만 고친다 — 시작한 때는 그대로, 알림 없음', async () => {
    const before = await sourceState(SOURCE);
    const at = new Date('2026-12-09T07:30:00+09:00');
    expect(await check({ ok: false, detail: '응답 없음' }, at)).toEqual({ changed: false, notified: 0 });
    const s = await sourceState(SOURCE);
    expect([s?.detail, s?.checkedAt.getTime(), s?.since.getTime()]).toEqual(['응답 없음', at.getTime(), before?.since.getTime()]);
    expect(await mine()).toHaveLength(0);
  });

  it('안 되던 것이 되면 한백 관리자 모두에게 초록 「다시 조회됨」 — 태양광 알림 · 언제부터 며칠 안 됐는지', async () => {
    const at = new Date('2026-12-10T07:30:00+09:00');
    expect(await check(up, at)).toEqual({ changed: true, notified: admins.length });
    const rows = await mine('kepcoUp');
    expect(rows.map((r) => r.userId).sort()).toEqual([...admins].sort());
    expect(rows.every((r) => r.biz === 'solar' && r.title === '다시 조회됨' && r.projectId === null)).toBe(true);
    expect(rows[0].body).toContain('12월 8일부터 2일 동안 안 되던');
    const s = await sourceState(SOURCE);
    expect([s?.ok, s?.since.getTime()]).toEqual([true, at.getTime()]);
  });

  it('협력사(태양광 참여) · 열람 전용은 받지 않는다 — 제안서는 한백의 눈만이다', async () => {
    const to = (await mine()).map((r) => r.userId);
    expect(to).not.toContain(USERS.ecoelec.id);
    expect(to).not.toContain(USERS.viewer.id);
  });

  it('목록 — 태양광 알림에만 선다 · 쓴 쪽은 「자동 확인」 · 서는 탭이 없다', async () => {
    const me = { id: USERS.admin.id, role: USERS.admin.role, org: USERS.admin.org };
    const solar = (await repo.listNotifications(me, 200, 'solar')).filter((n) => n.body.startsWith(MARK));
    expect(solar).toHaveLength(1);
    expect(solar[0]).toMatchObject({ kind: 'kepcoUp', author: '자동 확인', scope: null, projectId: null, title: '다시 조회됨', read: false });
    const ev = (await repo.listNotifications(me, 200, 'ev')).filter((n) => n.body.startsWith(MARK));
    expect(ev).toHaveLength(0);
  });

  it('누를 때 그 한 줄을 읽음으로 — 알림 id 로(NotificationList 의 readOnLeave)', async () => {
    const [row] = (await mine('kepcoUp')).filter((r) => r.userId === USERS.admin.id);
    await signIn(USERS.admin);
    const res = await call(readRoute, { body: { id: row.id } });
    expect(res.json).toMatchObject({ ok: true, marked: 1 });
    const [after] = await getDb().select().from(notifications).where(eq(notifications.id, row.id));
    expect(after.readAt).not.toBeNull();
  });

  it('되는 동안은 다시 알리지 않는다', async () => {
    expect(await check(up, new Date('2026-12-11T07:30:00+09:00'))).toEqual({ changed: false, notified: 0 });
    expect(await mine('kepcoUp')).toHaveLength(admins.length);
  });

  it('되던 것이 끊기면 노랑 「조회 안 됨」 — 그 까닭과 함께', async () => {
    expect(await check(down, new Date('2026-12-12T07:30:00+09:00'))).toEqual({ changed: true, notified: admins.length });
    const rows = await mine('kepcoDown');
    expect(rows).toHaveLength(admins.length);
    expect(rows[0].title).toBe('조회 안 됨');
    expect(rows[0].body).toContain('(HTTP 503)');
  });

  it('두 번 같이 불려도 한 번 알린다 — 줄을 잠그고 본다', async () => {
    const at = new Date('2026-12-13T07:30:00+09:00');
    const both = await Promise.all([check(up, at), check(up, at)]);
    expect(both.filter((r) => r.changed)).toHaveLength(1);
    expect(await mine('kepcoUp')).toHaveLength(admins.length * 2);
  });
});
