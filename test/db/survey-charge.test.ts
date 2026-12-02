/**
 * ★실사 비용은 영업비에서 빼서 시공비로 넘긴다★ (한백 2026-12-02) — 표와 확정이 같은 금액을 말하는가.
 *
 * 셈 자체는 test/survey-charge.test.ts 가 본다. 여기는 그 셈이 저장소의 두 길에 똑같이 들어갔는지다 — 지급관리 표
 * (listPayoutOverview → payoutsOfDetail)와 확정(runPayoutBatch → openStepFor). 실사 비용은 원장 줄이 아니라 실사 결과에서
 * 읽으므로(store/shared recordsOf), 현장에 실사를 이어 붙여 본다. 그리고 협력사 응답에 그 금액이 정산을 보는 계정에만 가는지.
 */
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { siteSurveys } from '@/lib/db/schema';
import { getRepository } from '@/lib/data';
import { workOf } from '@/lib/payout-board';
import { payInstallments } from '@/lib/settlement';
import type { PayoutKind } from '@/types/project';
import { RUN } from './kit';
import { admin, adminView, withPayableProject } from './money-kit';

const repo = getRepository();
let seq = 0;

async function boardOf(id: string) {
  const { plans } = await repo.listPayoutOverview(adminView);
  const of = (kind: PayoutKind) => {
    const row = plans.find((p) => p.projectId === id && p.kind === kind);
    if (!row) throw new Error(`${id} ${kind} 줄이 표에 없다`);
    return workOf(row);
  };
  return { sales: of('영업비'), cons: of('시공비') };
}

/** 그 현장에 이어 붙인 실사 — 추가공사비 30만(분전반 1식) + 배선 12.5m × 1만 · 자재비 볼라드 2개 × 5만. 지어낸 금액이다 */
async function withSurvey<T>(projectId: string, salesOrg: string, fn: (surveyId: string) => Promise<T>): Promise<T> {
  const id = `SV-2097-${RUN.slice(-4)}${++seq}`;
  await getDb().insert(siteSurveys).values({
    id, name: `시험 실사 ${RUN}`, address: '시험시 시험로 1', salesOrg, requestedBy: 'test',
    result: '설치 가능', surveyedAt: new Date(), contractedAt: new Date(), projectId,
    extraLines: [
      { id: 'a', name: '분전반', qty: 1, unit: 300_000, per: '식' },
      { id: 'b', name: '배선 초과분', qty: 12.5, unit: 10_000, per: 'm' },
    ],
    materialLines: [{ id: 'c', name: '볼라드', qty: 2, unit: 50_000, per: '개' }],
  });
  try {
    return await fn(id);
  } finally {
    await getDb().delete(siteSurveys).where(eq(siteSurveys.id, id));
  }
}

const COST = 300_000 + 125_000 + 100_000;

describe('실사 비용 — 지급관리 표와 확정이 같은 금액을 말한다', () => {
  it('영업비 1차는 실사 비용을 뺀 금액의 70% 로 원장에 박히고, 시공비는 같은 금액이 는다', async () => {
    await withPayableProject(async ({ id, org }) => {
      const plain = await boardOf(id);
      await withSurvey(id, org, async (surveyId) => {
        const detail = await repo.getProject(id, adminView);
        expect(detail!.surveyCharge).toEqual({ surveyId, extra: 425_000, material: 100_000 });

        const { sales, cons } = await boardOf(id);
        expect(sales.surveyCost).toBe(-COST);
        expect(cons.surveyCost).toBe(COST);
        expect(sales.due).toBe(plain.sales.due - COST);
        expect(cons.due).toBe(plain.cons.due + COST);
        expect(sales.state).toBe('지급 가능');
        expect(sales.open).toEqual({ no: 1, amount: payInstallments(sales.plan - COST)[0] });

        await repo.runPayoutBatch([{ projectId: id, kind: '영업비' }], '2097-05-10', admin);
        const after = await repo.getProject(id, adminView);
        const step1 = after!.payoutEntries.find((e) => e.kind === '영업비' && e.category === '1차');
        expect(step1?.amount).toBe(sales.open!.amount);
        // 원장에는 회차 줄 하나뿐이다 — 실사 비용은 적지 않고 센다
        expect(after!.payoutEntries.filter((e) => e.kind === '영업비')).toHaveLength(1);
        expect(after!.payoutEntries.filter((e) => e.kind === '시공비')).toHaveLength(0);
      });
    });
  });

  it('협력사 응답 — 정산을 보는 영업사는 실사 비용을 받고, 정산 안 봄 계정은 못 받는다', async () => {
    await withPayableProject(async ({ id, org }) => {
      await withSurvey(id, org, async () => {
        const seen = await repo.getProject(id, { role: 'sales', org });
        expect(seen!.surveyCharge?.extra).toBe(425_000);
        const hidden = await repo.getProject(id, { role: 'sales', org, hidePay: true });
        expect(hidden!.surveyCharge).toBeNull();
      });
    });
  });

  it('턴키 현장에는 얹지 않는다 — 같은 회사라 오갈 돈이 없다', async () => {
    await withPayableProject(async ({ id, org }) => {
      const plain = await boardOf(id);
      await withSurvey(id, org, async () => {
        const { sales, cons } = await boardOf(id);
        expect(sales.surveyCost).toBe(0);
        expect(cons.surveyCost).toBe(0);
        expect(sales.due).toBe(plain.sales.due);
      });
    }, { turnkey: true });
  });
});
