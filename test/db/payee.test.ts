/**
 * 지급처는 현장의 시공사와 따로다 (한백 2026-12-01 「이브이솔루션 (시공)은 정산관리랑 지급관리만 안보이면 되는건데」) — lib/roles payeeOf.
 *
 * 현장의 시공사는 「이브이솔루션 (시공)」인데 시공비는 「이브이솔루션 (영업)」이 받는다(11-18 「(시공)에 지급할 건은 다 (영업)으로」).
 * 11-18 에는 시공사 칸을 (영업)으로 바꿔 돈을 옮겨 (시공)이 맡은 현장이 하나도 없어 보였다. 여기는 저장소의 길(지급관리 표 · 지급 ·
 * 배치 확정 · 협력사의 눈)이 다 그 지급처로 서는가다.
 */
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { processes, projects } from '@/lib/db/schema';
import { getRepository } from '@/lib/data';
import { admin, adminView, cleanupOrg, withPayableProject } from './money-kit';

const repo = getRepository();
const 영업 = '이브이솔루션 (영업)';
const 시공 = '이브이솔루션 (시공)';
const PAY = '2097-06-10';

describe('지급처 — 시공사는 (시공), 시공비는 (영업)', () => {
  it('표 · 지급 · 확정이 (영업) 이름으로 서고, (영업)은 시공비를 보고 (시공)은 현장만 본다', async () => {
    await withPayableProject(async ({ id }) => {
      await getDb().update(projects).set({ salesOrg: 영업, gcOrg: 시공 }).where(eq(projects.id, id));
      // 시공비 1차를 여는 사실 — 설치완료
      await getDb().update(processes).set({ installConfirmedAt: '2097-06-01' }).where(eq(processes.projectId, id));
      try {
        const { plans } = await repo.listPayoutOverview(adminView);
        const mine = plans.filter((p) => p.projectId === id);
        expect(mine.map((p) => [p.kind, p.org])).toEqual([['영업비', 영업], ['시공비', 영업]]);

        // (영업) 턴키 계정은 두 줄을 다 본다
        const sales = await repo.listPayoutOverview({ role: 'salesCons', org: 영업 });
        expect(sales.plans.filter((p) => p.projectId === id).map((p) => p.kind)).toEqual(['영업비', '시공비']);

        // (시공) 계정 — 정산을 꺼도 켜도 그 현장의 돈 줄은 없고, 현장은 열린다(시공사)
        for (const hidePay of [true, false]) {
          const gc = { role: 'cons' as const, org: 시공, hidePay };
          expect((await repo.listPayoutOverview(gc)).plans.filter((p) => p.projectId === id)).toEqual([]);
          expect(await repo.getProject(id, gc)).not.toBeNull();
        }

        // 시공비를 지급하면 (영업)의 배치가 되고, 그 이름으로 확정된다
        await repo.runPayoutBatch([{ projectId: id, kind: '시공비' }], PAY, admin);
        const after = await repo.listPayoutOverview(adminView);
        expect(after.history.filter((h) => h.projectId === id && h.kind === '시공비').map((h) => h.org)).toEqual([영업]);
        await repo.finalizeBatch(영업, '시공비', PAY, false, admin);
        await expect(repo.finalizeBatch(시공, '시공비', PAY, false, admin)).rejects.toThrow();
      } finally {
        await repo.finalizeBatch(영업, '시공비', PAY, true, admin).catch(() => undefined);
        await cleanupOrg(영업);
      }
    });
  });
});
