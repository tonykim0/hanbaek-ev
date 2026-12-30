/**
 * 플러그링크 승인일 맞추기가 읽고 닫는 것 — 콘솔의 플러그링크 현장, 풀린 할 일 (lib/pluglink-approvals-run).
 * 승인일을 넣는 일은 여기 없다 — 사람이 적을 때와 같은 저장소 문(updateProcess)으로 간다.
 */
import { and, eq, isNull, like, notInArray } from 'drizzle-orm';
import type { Actor } from '@/lib/auth/types';
import { getDb } from '@/lib/db/client';
import { writeAudit } from '@/lib/db/audit';
import { agentTasks, auditLog, processes, projects } from '@/lib/db/schema';
import { ISSUE_PREFIX, type ApprovalSite } from '@/lib/pluglink-approvals';

export async function pluglinkSites(): Promise<ApprovalSite[]> {
  const db = getDb();
  const mine = eq(projects.cpo, '플러그링크');
  const rows = await db.select({
    id: projects.id, name: projects.name, addr: projects.addr, year: projects.bizYear, queueNo: projects.envQueueNo,
    bizType: projects.bizType, holdState: projects.holdState, approvedOn: processes.envApprovalDate,
  }).from(projects).leftJoin(processes, eq(processes.projectId, projects.id)).where(mine);
  /* 사람이 무른 승인 — 감사기록에만 남는다(store/process) */
  const undone = await db.select({ id: projects.id, date: auditLog.oldValue })
    .from(auditLog).innerJoin(projects, eq(projects.id, auditLog.projectId))
    .where(and(mine, eq(auditLog.action, '기후부 승인 취소')));
  return rows.map((r) => ({
    ...r,
    queueNo: /\d+$/.exec(r.queueNo?.trim() ?? '')?.[0] ?? null,
    cancelled: undone.flatMap((u) => (u.id === r.id && u.date ? [u.date] : [])),
  }));
}

/** 풀린 일의 할 일을 끝낸다 — keep 은 오늘도 남은 일의 열쇠 */
export async function closeApprovalTasks(agentId: string, keep: string[], actor: Actor): Promise<number> {
  return getDb().transaction(async (tx) => {
    const closed = await tx.update(agentTasks).set({ doneAt: new Date() }).where(and(
      eq(agentTasks.agentId, agentId), like(agentTasks.kind, `${ISSUE_PREFIX}%`), isNull(agentTasks.doneAt),
      keep.length ? notInArray(agentTasks.kind, keep) : undefined,
    )).returning({ title: agentTasks.title });
    for (const t of closed) {
      await writeAudit(tx, { projectId: null, actor, action: '에이전트 할 일 끝냄', field: actor.name, oldValue: t.title, newValue: '끝냄 — 풀림' });
    }
    return closed.length;
  });
}
