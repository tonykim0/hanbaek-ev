/**
 * 2차 조기 지급 (한백 지시 2026-12-22 「영업비2차 잔액만 조금 일찍 지급해야해서 지급가능으로 설정해줘」, migrations/0157).
 * 화면에 고치는 자리가 없어 시험도 DB 에 직접 적는다(Claude Code 로 요청받아 적는 것과 같은 길 — 현장 대당 금액과 같다).
 * 보는 것: 준공완료 없이 적힌 구분의 2차만 표에서 지급 가능이 되고 확정이 잔액을 박는가 · 다른 구분은 그대로인가 ·
 * 협력사는 날짜는 보고 사유는 못 보는가.
 */
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getRepository } from '@/lib/data';
import { getDb } from '@/lib/db/client';
import { projects } from '@/lib/db/schema';
import { USERS, viewerOf } from './kit';
import { workOf } from '@/lib/payout-board';
import { admin, adminView, withPayableProject } from './money-kit';

const repo = getRepository();

async function planOf(id: string, kind: '영업비' | '시공비') {
  const { plans } = await repo.listPayoutOverview(adminView);
  return workOf(plans.find((p) => p.projectId === id && p.kind === kind)!);
}

describe('2차 조기 지급', () => {
  it('영업비 2차만 준공완료 없이 열린다 — 표 · 확정이 같은 판정이고, 확정은 잔액을 박는다', async () => {
    await withPayableProject(async ({ id, org }) => {
      await repo.runPayoutBatch([{ projectId: id, kind: '영업비' }], '2026-10-10', admin);

      // 칸이 비었으면 그대로 준공완료를 기다린다
      const waiting = await planOf(id, '영업비');
      expect(waiting.open?.no).toBe(2);
      expect(waiting.state).toBe('조건 대기');
      expect(waiting.blockers).toContain('준공완료 대기');
      await expect(repo.runPayoutBatch([{ projectId: id, kind: '영업비' }], '2026-12-25', admin)).rejects.toThrow(/준공완료 후/);

      await getDb().update(projects)
        .set({ salesStep2EarlyAt: '2026-12-22', step2EarlyNote: '시험 — 영업비 2차만 먼저' })
        .where(eq(projects.id, id));

      const open = await planOf(id, '영업비');
      expect(open.state).toBe('지급 가능');
      expect(open.open?.no).toBe(2);
      // 시공비는 칸을 안 적었으니 그대로다(1차도 설치완료 전이라 닫혀 있다)
      expect((await planOf(id, '시공비')).state).toBe('조건 대기');

      // 협력사(그 현장 영업사)는 날짜는 보고 사유는 못 본다
      const partner = await repo.getProject(id, { role: 'sales', org });
      expect(partner!.project).toMatchObject({ salesStep2EarlyAt: '2026-12-22', step2EarlyNote: null });
      const mine = await repo.getProject(id, viewerOf(USERS.admin));
      expect(mine!.project.step2EarlyNote).toBe('시험 — 영업비 2차만 먼저');

      await repo.runPayoutBatch([{ projectId: id, kind: '영업비' }], '2026-12-25', admin);
      const rows = (await repo.getProject(id, adminView))!.payoutEntries.filter((e) => e.kind === '영업비');
      const first = rows.find((e) => e.category === '1차')!.amount;
      const second = rows.find((e) => e.category === '2차')!.amount;
      expect(second).toBe(open.open!.amount);
      expect(first + second).toBe(open.plan + open.adjust);
      expect((await planOf(id, '영업비')).state).toBe('지급 완료');
    });
  });
});
