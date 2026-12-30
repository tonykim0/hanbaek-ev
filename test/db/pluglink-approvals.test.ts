/**
 * 플러그링크 승인일 맞추기 — 시트(흉내)의 승인일이 현장에 들어가고, 넣지 못한 것은 한 번만 알린다 (lib/pluglink-approvals-run).
 * 짝짓기 · 판정은 test/pluglink-approvals, 크론 문은 test/cron-pluglink 가 본다.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq, like, or, sql } from 'drizzle-orm';
import { getRepository } from '@/lib/data';
import { getDb } from '@/lib/db/client';
import { agentMessages, agentTasks, auditLog, notifications, users } from '@/lib/db/schema';
import { syncPluglinkApprovals } from '@/lib/pluglink-approvals-run';
import { RUN, withProject } from './kit';
import { admin, adminView, withPayableProject } from './money-kit';

const repo = getRepository();
const AGENT = 'op-pluglink';
const NAME = '플러그링크 담당';
const SHEET = 'sheet-id-for-test';
/** 이 실행만의 대기번호 — 개발 DB 의 다른 현장과 안 겹치게 */
let queue = Date.now() % 1_000_000_000;

const processOf = async (id: string) => (await repo.getProject(id, adminView))!.process;
const mine = (key: string) => and(eq(agentTasks.agentId, AGENT), eq(agentTasks.kind, key));

const ADDR = '경기도 가람시 솔밭로 12';
/** 승인을 기다리는 기후부 사업 현장 */
const withWaiting = (fn: (id: string) => Promise<void>) => withProject(fn, { bizType: '환경부', addr: ADDR });

/** 그 현장에 대기번호를 넣고, 그 현장의 줄 하나짜리 시트를 내주는 함수를 준다 */
async function listed(id: string): Promise<{ key: (kind: string, day: string) => string; sheet: (day: string) => void }> {
  const no = ++queue;
  await repo.setEnvQueueNo(id, String(no), admin);
  const year = (await repo.getProject(id, adminView))!.project.bizYear!;
  return {
    key: (kind, day) => `pluglink-approval:${year}-${no}:${kind}:${day}`,
    sheet: (day) => serve(`프로젝트명,주소,승인일\n"${year % 100}년기후부_시험아파트_1차(대기${no})",경기 가람시 솔밭로 12,${day}`),
  };
}

const serve = (body: string, type = 'text/csv; charset=utf-8') => {
  const f = vi.fn(async () => new Response(body, { headers: { 'content-type': type } }));
  vi.stubGlobal('fetch', f);
  return f;
};

beforeEach(() => { vi.stubEnv('PLUGLINK_SHEET_ID', SHEET); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
afterAll(async () => {
  const db = getDb();
  await db.delete(agentMessages).where(and(eq(agentMessages.agentId, AGENT), like(agentMessages.body, `%${RUN}%`)));
  await db.delete(agentTasks).where(and(eq(agentTasks.agentId, AGENT), like(agentTasks.title, `%${RUN}%`)));
  await db.delete(notifications).where(and(eq(notifications.agentId, AGENT), like(notifications.title, `%${RUN}%`)));
  await db.delete(auditLog).where(and(
    eq(auditLog.field, NAME), or(like(auditLog.newValue, `%${RUN}%`), like(auditLog.oldValue, `%${RUN}%`)),
  ));
});

describe('플러그링크 승인일 맞추기', () => {
  it('★빈 승인일이 들어간다★ — 단계 · 감사기록 · 알림이 사람이 적은 것과 같고, 다시 돌면 할 것이 없다', async () => {
    // 계약이 끝나 「계약서 제출」에 선 현장 — 단계까지 옮겨 가는지 본다
    await withPayableProject(async ({ id }) => {
      await repo.setProjectAxes(id, { bizType: '환경부' }, admin);
      await repo.setProjectFacts(id, { addr: ADDR }, admin);
      await repo.setProcessStatus(id, '계약서 제출', admin);
      const { sheet } = await listed(id);
      sheet('');
      expect(await syncPluglinkApprovals()).toMatchObject({ set: [], same: 0, issues: [] });
      sheet('2026-11-10');
      expect(await syncPluglinkApprovals()).toMatchObject({ set: [id], failed: [], issues: [] });
      expect(await processOf(id)).toMatchObject({ envApprovalDate: '2026-11-10', status: '기후부 승인' });

      const db = getDb();
      const logs = await db.select().from(auditLog)
        .where(and(eq(auditLog.projectId, id), eq(auditLog.field, 'envApprovalDate')));
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({ actor: `${NAME}(system)`, action: '공정 입력 변경', oldValue: null, newValue: '2026-11-10' });
      const told = await db.select().from(notifications).where(and(eq(notifications.projectId, id), eq(notifications.kind, 'approval')));
      expect(told.map((n) => n.userId)).toContain('admin');

      expect(await syncPluglinkApprovals()).toMatchObject({ set: [], same: 1, issues: [] });
    });
  });

  it('★다른 날짜는 덮지 않는다★ — 담당의 할 일 · 대화 · 한백 관리자 알림으로 한 번, 풀리면 할 일이 끝난다', async () => {
    await withWaiting(async (id) => {
      const { key: keyOf, sheet } = await listed(id);
      const key = keyOf('differ', '2026-11-10');
      await repo.updateProcess(id, { envApprovalDate: '2026-11-09' }, admin);
      sheet('2026-11-10');
      for (let i = 0; i < 2; i++) expect(await syncPluglinkApprovals()).toMatchObject({ set: [], issues: [key], closed: 0 });
      expect((await processOf(id)).envApprovalDate).toBe('2026-11-09');

      const db = getDb();
      const tasks = await db.select().from(agentTasks).where(mine(key));
      expect(tasks).toHaveLength(1);
      expect(tasks[0]).toMatchObject({ title: `기후부 승인일 확인 — [시험 ${RUN}] 현장`, author: NAME, doneAt: null });
      expect(tasks[0].note).toContain('콘솔 2026-11-09 · 시트 2026-11-10');
      const said = await db.select().from(agentMessages)
        .where(and(eq(agentMessages.agentId, AGENT), sql`${agentMessages.meta}->>'remind' = ${key}`));
      expect(said).toHaveLength(1);
      expect(said[0].meta).toMatchObject({ link: { href: `/projects/${id}?tab=construction` } });
      const admins = await db.select({ id: users.id }).from(users).where(and(eq(users.role, 'admin'), eq(users.active, true)));
      const alarms = await db.select().from(notifications).where(and(eq(notifications.agentId, AGENT), eq(notifications.title, tasks[0].title)));
      expect(alarms).toHaveLength(admins.length);

      await repo.updateProcess(id, { envApprovalDate: '2026-11-10' }, admin);
      expect(await syncPluglinkApprovals()).toMatchObject({ same: 1, issues: [], closed: 1 });
      expect((await db.select().from(agentTasks).where(mine(key)))[0].doneAt).not.toBeNull();
    });
  });

  it('★승인 취소한 날짜는 다시 들어가지 않는다★ — 시트에 그대로 남아 있어도', async () => {
    await withWaiting(async (id) => {
      const { key, sheet } = await listed(id);
      sheet('2026-11-10');
      expect((await syncPluglinkApprovals()).set).toEqual([id]);
      await repo.updateProcess(id, { envApprovalDate: null }, admin);
      expect(await syncPluglinkApprovals()).toMatchObject({ set: [], issues: [key('cancelled', '2026-11-10')] });
      expect((await processOf(id)).envApprovalDate).toBeNull();
      // 다른 날짜로 새로 승인되면 들어간다
      sheet('2026-11-12');
      expect(await syncPluglinkApprovals()).toMatchObject({ set: [id], issues: [], closed: 1 });
    });
  });

  it('시트를 못 읽으면 던진다 — 한 번 더 물어보고, 오류 글에 시트 id 를 싣지 않는다', async () => {
    const f = serve('<html>로그인</html>', 'text/html; charset=utf-8');
    const err = await syncPluglinkApprovals().then(() => null, (e: Error) => e);
    expect(err?.message).toContain('플러그링크 시트를 받지 못했습니다');
    expect(err?.message).not.toContain(SHEET);
    expect(f).toHaveBeenCalledTimes(2);
    vi.stubEnv('PLUGLINK_SHEET_ID', '');
    await expect(syncPluglinkApprovals()).rejects.toThrow('PLUGLINK_SHEET_ID 없음');
  });
});
