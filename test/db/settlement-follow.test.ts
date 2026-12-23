/**
 * 케이스를 바꾸면 현장의 정산 규칙(기성 단계)이 따라간다 — 저장소의 문 (한백 2026-12-23 「응 배포해」).
 *
 * HB-2026-345 가 화면에서 SK 자체투자 케이스(준공마감 100%)로 옮겼는데 기성이 기후부 것(착공 고정액 → 준공마감 잔액)으로
 * 남았다 — 케이스의 기성은 규칙이 빈 현장에만 들어갔다. 언제 따라가는지는 lib/settlement followedSettlementRule(순수 시험은
 * test/settlement.test.ts)이고, 여기서는 저장소가 그것을 부르는 자리를 본다: 곧장 바꾸기 · 손으로 고른 규칙 · 연수를 고쳐
 * 단가가 풀린 뒤 다시 붙이기(앞 케이스는 감사기록에서) · 기성을 청구한 현장.
 *
 * ★시험 케이스는 픽스처의 케이스를 베껴 기성 단계만 다르게 만든다★ — 개발 DB 의 실제 케이스를 붙였다 떼면 다른 시험과
 * 화면이 같이 흔들린다(pricing-rule-lock 과 같은 방식). 끝나면 지정을 되돌리고 지운다.
 */
import { describe, expect, it } from 'vitest';
import { getRepository } from '@/lib/data';
import { admin, adminView, withPayableProject } from './money-kit';
import type { PayableProject } from './money-kit';
import type { NewPricingRule, PricingRule, SettlementStepRule } from '@/types/project';

const repo = getRepository();

/** 준공마감에 잔액 한 단계 — 픽스처 케이스의 기성(착공 → 준공마감)과 다르고, 받는 총액을 그대로 따라와 금액 검사와 안 부딪힌다 */
const AT_CLOSE: SettlementStepRule[] = [{ trigger: '준공마감', basis: { kind: '잔액' } }];

function cloneWith(src: PricingRule, tag: string, steps: SettlementStepRule[]): NewPricingRule {
  return {
    caseName: `시험 케이스 ${tag}`,
    cpo: src.cpo, bizType: src.bizType, powerType: src.powerType,
    termYears: [...src.termYears], bldgTypes: [...src.bldgTypes],
    replType: src.replType, channel: src.channel, bizYear: src.bizYear,
    // 축이 같아 시작으로 가른다 — 같은 칸 · 같은 시작이면 저장소가 중복으로 거절한다
    startDate: `2099년 2월 1일 (${tag})`,
    salesUnit: src.salesUnit, consUnit: src.consUnit, margin: src.margin,
    supplyItems: null, promo: null, promoExtend: null, chargeRate: null,
    installTerms: null, otherSupport: null, coexistTerms: null, miscTerms: null,
    supervisionBearer: src.supervisionBearer, safetyFeeBearer: src.safetyFeeBearer,
    note: null,
    settlementSteps: steps,
  };
}

/** 기성만 다른 시험 케이스 하나 — fn 에 케이스 id 와 그 케이스의 기성 규칙을 준다. 끝나면 라인을 픽스처 케이스로 되돌리고 지운다 */
async function withCase<T>(p: PayableProject, tag: string, fn: (caseId: string, settle: string) => Promise<T>): Promise<T> {
  const src = (await repo.listPricingRules(admin)).find((r) => r.id === p.ruleId);
  if (!src) throw new Error(`픽스처 케이스 ${p.ruleId} 를 못 찾았다`);
  const caseId = await repo.addPricingRule(cloneWith(src, tag, AT_CLOSE), admin);
  try {
    const settle = (await repo.listPricingRules(admin)).find((r) => r.id === caseId)!.defaultSettlementRuleId;
    expect(settle, '시험 케이스의 기성이 픽스처 케이스의 기성과 달라야 시험이 뜻이 있다').not.toBe(src.defaultSettlementRuleId);
    return await fn(caseId, settle);
  } finally {
    await repo.setLinePricing(p.lineId, p.ruleId, admin).catch(() => undefined);
    await repo.deletePricingRule(caseId, admin).catch(() => undefined);
  }
}

async function settlementOf(projectId: string): Promise<string | null> {
  return (await repo.getProject(projectId, adminView))?.admin?.settlementRule?.id ?? null;
}

async function caseOf(projectId: string): Promise<string | null> {
  return (await repo.getProject(projectId, adminView))?.lines[0]?.pricingRuleId ?? null;
}

describe('케이스를 바꾸면 기성 규칙이 따라간다', () => {
  it('곧장 바꾸면 새 케이스의 기성으로 — 되돌리면 옛 기성으로', async () => {
    await withPayableProject(async (p) => {
      const before = await settlementOf(p.id);
      expect(before, '단가를 처음 붙일 때 케이스의 기성이 들어왔다').not.toBeNull();
      await withCase(p, `곧장-${p.id}`, async (caseId, settle) => {
        await repo.setLinePricing(p.lineId, caseId, admin);
        expect(await settlementOf(p.id)).toBe(settle);
        await repo.setLinePricing(p.lineId, p.ruleId, admin);
        expect(await settlementOf(p.id), '옛 케이스로 돌아가면 옛 기성으로').toBe(before);
      });
    });
  });

  it('★손으로 고른 규칙은 덮지 않는다★', async () => {
    await withPayableProject(async (p) => {
      await withCase(p, `손-${p.id}`, async (caseId, settle) => {
        const before = await settlementOf(p.id);
        const picked = (await repo.listSettlementRules(admin)).find((r) => r.active && r.id !== before && r.id !== settle);
        if (!picked) throw new Error('개발 DB 에 고를 다른 정산 규칙이 없다');
        await repo.setSettlementRule(p.id, picked.id, admin);
        await repo.setLinePricing(p.lineId, caseId, admin);
        expect(await caseOf(p.id)).toBe(caseId);
        expect(await settlementOf(p.id)).toBe(picked.id);
      });
    });
  });

  it('연수를 고쳐 단가가 풀린 뒤 새 케이스를 붙여도 따라간다 — 앞 케이스는 감사기록에서', async () => {
    await withPayableProject(async (p) => {
      await withCase(p, `풀림-${p.id}`, async (caseId, settle) => {
        const before = await settlementOf(p.id);
        await repo.setLineFacts(p.lineId, { termYears: 10 }, admin);
        expect(await caseOf(p.id), '연수가 바뀌면 단가 지정이 풀린다').toBeNull();
        expect(await settlementOf(p.id), '풀리기만 해서는 기성이 그대로다').toBe(before);
        await repo.setLinePricing(p.lineId, caseId, admin);
        expect(await settlementOf(p.id)).toBe(settle);
      });
    });
  });

  it('★기성을 청구한 현장은 기성이 따라가야 하는 케이스로 못 바꾼다★ — 청구는 차수 번호에 붙어 있다', async () => {
    await withPayableProject(async (p) => {
      await withCase(p, `청구-${p.id}`, async (caseId) => {
        const before = await settlementOf(p.id);
        // 실착공일을 적으면 1차(착공) 조건이 찬다 — 9월에 찼으니 10월부터 청구할 수 있다 (payout-integrity M31 과 같은 길)
        await repo.updateProcess(p.id, { startActualDate: '2026-09-01' }, admin);
        await repo.setSettlementClaimed(p.id, 1, '2026-10-05', admin);
        try {
          await expect(repo.setLinePricing(p.lineId, caseId, admin)).rejects.toThrow(/청구/);
          expect(await caseOf(p.id), '케이스도 그대로다 — 한 트랜잭션').toBe(p.ruleId);
          expect(await settlementOf(p.id)).toBe(before);
        } finally {
          await repo.setSettlementClaimed(p.id, 1, null, admin);
        }
        await repo.setLinePricing(p.lineId, caseId, admin);
        expect(await caseOf(p.id), '청구를 무르면 바뀐다').toBe(caseId);
      });
    }, { confirm: false });
  });
});
