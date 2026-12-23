/**
 * 협력사에게 내려주는 돈 — 지급조건 · 원장 · 기성 수금.
 *
 * `pg-store.ts` 에서 떼어 왔다(doc/REFACTOR_PLAN_3.md 2-1). 인터페이스는 그대로고
 * 부르는 쪽도 그대로다 — pgRepository 가 이 객체를 펼쳐 담는다.
 *
 * ★두 방향이 여기 같이 있다★ — 운영사에게서 받는 기성(listSettlements·수금 기록)과
 * 협력사에게 주는 지급(원장·회차)이다. 계획·잔액·마진이 단가 케이스 하나에서 같이
 * 나오기 때문에 가르면 오히려 같은 계산이 두 벌이 된다.
 */
import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { writeAudit } from '@/lib/db/audit';
import {
  auditLog, batchFinals, taxInvoices, contractLines, payoutEntries, pricingRules, projects, settlementRules, settlements, processes
} from '@/lib/db/schema';
import { allSlots } from '../db-slot';
import { stampOf, today } from '@/lib/date';
import { isHanbaek, payeeOrgOf } from '@/lib/roles';
import { asProcessStatus, stepsOf } from '@/lib/process';
import {
  checkPayoutEntry, checkSafetyFee, entryTypeOf, isPassThroughSite, isTurnkeySite, payoutUnitOf,
  payoutPrerequisiteBlockersOf, payoutReleaseOf,
  followedSettlementRule, payoutSidesOf, payoutStepsOf, safetyFeeApplies, safetyFeeStateOf, siteRuleOf, surveyShiftOf,
  stepClaimBlock, stepCollectBlock,
} from '@/lib/settlement';
import {
  contractStateFor, payoutMilestonesFor, payoutPlansOf, payoutRowsOf, settlementSummaryOf, toDetail,
} from '../assemble';
import type { ProjectRecord, RuleMap } from '../assemble';
import type { Viewer } from '@/lib/auth/types';
import type {
  BizType, CpoName, NewPayoutEntry, NoticeFile, PayoutCategory, PayoutKind, PayoutRow,
  ReplType, SettlementStep, SettlementSummary,
} from '@/types/project';
import { BIZ_TYPES, bizChoiceOf, bizLabel, CPO_NAMES, normalizeRepl, POWER_TYPES, replOfBiz, TERM_YEARS } from '@/types/project';
import type { Actor, PaymentPatch, ProjectRepository } from '../repository';
import {
  accessWhere, assertAdmin, lockReceivable, recordsOf, resolveSettlementRule, ruleMap, settleMap, stepsNow,
} from './shared';
import type { TxLike } from './shared';

/*
 * ── 기성 청구·수금의 칸 (2026-11-02) ──────────────────────────────────────────
 * 차수 번호(1·2·3)로 칸을 고른다. 청구·수금은 같은 현장의 같은 줄을 읽고 판정한 뒤 쓴다 —
 * 청구 취소와 수금 기록이 엇갈려 「청구 없는 수금」이 남지 않게 현장 단위 자문 잠금을 쥔다
 * (lockReceivable · stepsNow — store/shared, 승인 취소도 같이 쓴다).
 */
const CLAIM_KEY = { 1: 'claimed1At', 2: 'claimed2At', 3: 'claimed3At' } as const;

/** pgRepository 가 펼쳐 담는 조각 — 이름과 시그니처는 인터페이스가 정한다 */
export const payoutStore: Pick<
  ProjectRepository,
  'listSettlements' | 'listPayouts' | 'listPayoutOverview' | 'setLinePricing' | 'setLineFacts'
  | 'setProjectAxes' | 'addContractLine' | 'deleteContractLine' | 'setPayment'
  | 'setPayoutTermsConfirmed' | 'setSettlementRule' | 'setCpoCloseDate' | 'setSettlementCollected'
  | 'setSettlementClaimed' | 'claimReceivables' | 'setSafetyFee'
  | 'runPayoutBatch' | 'addPayoutEntry' | 'addPayoutEntries' | 'deletePayoutEntry'
> = {
  async listSettlements(viewer: Viewer): Promise<SettlementSummary[]> {
    // 한백이 아니면 금액을 읽어오지도 않는다
    if (!isHanbaek(viewer.role)) return [];
    /*
     * ★계약중단은 뺀다★ (한백 지시 2026-09-30 「운영사 기성관리 및 정산현황에서 빼야해」).
     * 받을 기성이 없는 현장이라, 남겨 두면 받을 돈·마진 합계에 계획액이 그대로 섞인다.
     * 이 목록을 보는 곳이 그 두 화면뿐이라 여기서 한 번 거른다. 옛 값 DROP 도 같은 뜻이다.
     */
    const rows = (await getDb().select().from(projects)).filter((r) => !r.holdState);
    const [records, [rules, settles]] = await Promise.all([
      recordsOf(rows),
      allSlots([() => ruleMap(), () => settleMap()] as const),
    ]);
    return records
      .map((r) => settlementSummaryOf(r, rules, settles))
      .sort((a, b) => b.planTotal - a.planTotal);
  },

  async listPayouts(viewer: Viewer): Promise<PayoutRow[]> {
    const rows = await getDb().select().from(projects).where(accessWhere(viewer));
    const [records, [rules, settles]] = await Promise.all([
      recordsOf(rows),
      allSlots([() => ruleMap(), () => settleMap()] as const),
    ]);
    return records.flatMap((r) => payoutRowsOf(r, viewer, rules, settles));
  },

  async listPayoutOverview(viewer: Viewer) {
    // 현장을 한 번만 읽어 계획과 내역을 같이 조립한다 — 두 길로 갈라 두 번 읽지 않는다
    const rows = await getDb().select().from(projects).where(accessWhere(viewer));
    const [records, [rules, settles]] = await Promise.all([
      recordsOf(rows),
      allSlots([() => ruleMap(), () => settleMap()] as const),
    ]);
    return {
      plans: records.flatMap((r) => payoutPlansOf(r, viewer, rules, settles)),
      history: records.flatMap((r) => payoutRowsOf(r, viewer, rules, settles)),
    };
  },

  async setProjectAxes(projectId, patch, actor): Promise<void> {
    assertAdmin(actor, '현장 축 수정');
    if (patch.cpo !== undefined && !(CPO_NAMES as readonly string[]).includes(patch.cpo)) {
      throw new Error(`운영사는 ${CPO_NAMES.join('·')} 중 하나입니다.`);
    }
    let chosenRepl: ReplType | null = null;
    if (patch.bizType !== undefined) {
      // 머리말의 「사업구분」은 화면 이름(기후부)을 보낸다 — 저장값(환경부)으로 받는다. SK · 에버온은 「자체투자 (신규위치)」처럼
      // 교체유형까지 고른다(types/project bizChoiceOf · replOfBiz)
      const choice = typeof patch.bizType === 'string' ? bizChoiceOf(patch.bizType) : null;
      if (!choice) throw new Error(`사업구분은 ${BIZ_TYPES.map((b) => bizLabel(b)).join('·')} 중 하나입니다.`);
      chosenRepl = choice.replType;
      patch = { ...patch, bizType: choice.bizType };
    }
    if (patch.powerType != null && !(POWER_TYPES as readonly string[]).includes(patch.powerType)) {
      throw new Error(`수전방식은 ${POWER_TYPES.join('·')} 중 하나입니다.`);
    }

    const db = getDb();
    await db.transaction(async (tx) => {
      const [row] = await tx.select().from(projects).where(eq(projects.id, projectId)).limit(1);
      if (!row) throw new Error('현장을 찾을 수 없습니다.');

      const cpo = (patch.cpo ?? row.cpo) as CpoName;
      const bizType = (patch.bizType ?? row.bizType) as BizType | null;
      const powerType = 'powerType' in patch ? patch.powerType ?? null : row.powerType;

      /*
       * ★교체유형은 사업구분을 따라간다★ (2026-11-26 — 사업구분만 자체투자로 바꾼 현장 6곳에 「환경부 신규」가 남아 단가
       * 후보에 기후부 케이스가 떴다 · types/project replOfBiz). 사업구분이 바뀌었거나 교체유형을 골랐을 때만이다 — 그 밖에는
       * 운영사로만 눕힌다(안 가르는 운영사의 「신규위치」는 제자리교체다).
       */
      const bizMoved = bizType !== row.bizType;
      const replChosen = bizType !== null && (bizMoved || chosenRepl !== null);
      const replType = replChosen
        ? replOfBiz(cpo, bizType, chosenRepl, row.replType as ReplType | null)
        : normalizeRepl(cpo, row.replType as ReplType | null);
      if (replChosen && replType === null) {
        throw new Error(`${cpo} 의 자체투자는 제자리교체 · 신규위치로 단가가 갈립니다 — 「자체투자 (제자리교체)」 · 「자체투자 (신규위치)」 중 하나를 고르세요.`);
      }

      const moved = cpo !== row.cpo || bizMoved || powerType !== row.powerType || (replChosen && replType !== row.replType);
      if (!moved) return;

      // 축이 움직이면 금액이 따라 움직인다 — 굳은 현장에서는 못 바꾼다
      await assertTermsOpen(tx, projectId);

      /*
       * ★사업구분은 지나는 칸을 바꾼다★ — 지금 서 있는 칸이 새 흐름에 없으면 그 현장은
       * 갈 곳 없는 자리에 멈춘다(기설치 연동은 「충전기 발주」·「충전기 수령」을 안 지난다).
       * 여기서 막지 않으면 화면에는 아무 말도 안 뜨고 다음 단추만 조용히 사라진다.
       */
      if (bizType !== row.bizType) {
        const [proc] = await tx
          .select({ status: processes.status })
          .from(processes)
          .where(eq(processes.projectId, projectId))
          .limit(1);
        const at = asProcessStatus(proc?.status ?? null);
        if (!stepsOf({ bizType }).includes(at)) {
          throw new Error(
            `이 현장은 지금 「${at}」에 서 있는데 ${bizType} 은(는) 그 칸을 지나지 않습니다`
            + ' — 공정을 먼저 그 앞으로 되돌린 뒤 사업구분을 바꾸세요.'
          );
        }
      }

      const lines = await tx
        .select({ id: contractLines.id, powerType: contractLines.powerType, replType: contractLines.replType })
        .from(contractLines)
        .where(eq(contractLines.projectId, projectId));

      /*
       * 사업구분은 그대로인데 교체유형만 고르면(SK 의 제자리교체 → 신규위치) 라인을 그 값 하나로 덮는다 — 묶음마다 다르게 둔
       * 현장(한 현장에 제자리교체와 신규위치가 섞인다 — ContractLine.replType)은 덮으면 나눠 둔 것이 사라지니 거절한다.
       */
      if (replChosen && !bizMoved && new Set(lines.map((l) => l.replType).filter((r) => r !== null)).size > 1) {
        throw new Error('묶음마다 교체유형이 다른 현장입니다 — 한 값으로 덮지 않습니다.');
      }

      await tx.update(projects).set({ cpo, bizType, powerType, replType }).where(eq(projects.id, projectId));

      /*
       * ★수전방식은 라인에도 산다★ — 단가 매칭은 라인의 값을 본다. 한쪽만 고치면
       * 화면(현장)과 매칭(라인)이 갈린다. 교체유형도 같이 눕힌다.
       *
       * ★겸용(한전불입+모자분리)은 라인에 쓰지 않는다★ (2026-10-29) — 라인은 한 수전이다(ContractLine.powerType 의 타입).
       * 겸용으로 바꾸면 라인은 그대로 두고, 다른 수전의 대수는 「묶음 더하기」가 수전을 골라 단다. 예전에는 현장 값을 그대로
       * 라인에 써서 어느 케이스와도 안 맞았고, 한전불입 3 · 모자분리 10 처럼 나눠 둔 것이 사라졌다.
       *
       * ★단가 지정은 축이 움직인 라인만 푼다★ — 운영사·사업구분이 바뀌면 전부(붙어 있던 케이스가 이 현장과 안 맞는다),
       * 그 밖에는 라인의 수전·교체유형이 실제로 바뀐 라인만. 겸용으로 바꿔 라인이 그대로면 단가도 그대로다.
       *
       * ★교체유형도 라인을 따라간다★ — 사업구분이 바뀌었거나 골랐으면 라인도 현장과 같은 값이다(비어 있는 라인은 현장 값을
       * 따르니 그대로 둔다). 단가 후보는 라인의 교체유형으로 선다.
       */
      const allMoved = cpo !== row.cpo || bizMoved;
      let released = 0;
      for (const l of lines) {
        const nextPower = powerType !== row.powerType && powerType !== '한전불입+모자분리' ? powerType : l.powerType;
        const nextRepl = replChosen && l.replType !== null ? replType : normalizeRepl(cpo, l.replType as ReplType | null);
        if (!allMoved && nextPower === l.powerType && nextRepl === l.replType) continue;
        released += 1;
        await tx
          .update(contractLines)
          .set({ powerType: nextPower, replType: nextRepl, pricingRuleId: null, pricedAt: null })
          .where(eq(contractLines.id, l.id));
      }

      for (const [field, before, after] of [
        ['cpo', row.cpo, cpo], ['bizType', row.bizType, bizType], ['powerType', row.powerType, powerType],
        ['replType', row.replType, replType],
      ] as Array<[string, unknown, unknown]>) {
        if (before === after) continue;
        await writeAudit(tx, {
          projectId, actor, action: '현장 축 수정', field,
          oldValue: before === null ? null : String(before),
          newValue: after === null ? null : String(after),
        });
      }
      if (released > 0) {
        await writeAudit(tx, {
          projectId, actor, action: '단가 케이스 지정 해제 (축 변경)',
          field: `라인 ${released}건`, oldValue: null, newValue: null,
        });
      }
    });
  },

  async addContractLine(projectId, input, actor): Promise<string> {
    assertAdmin(actor, '계약 라인 추가');
    if (!Number.isInteger(input.qty) || input.qty < 1) {
      throw new Error('계약대수는 1 이상의 정수여야 합니다.');
    }
    if (!(TERM_YEARS as readonly number[]).includes(input.termYears)) {
      throw new Error(`계약연수는 ${TERM_YEARS.join('·')}년 중 하나입니다.`);
    }

    const db = getDb();
    return db.transaction(async (tx) => {
      const [row] = await tx
        .select({ cpo: projects.cpo, powerType: projects.powerType, replType: projects.replType })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      if (!row) throw new Error('현장을 찾을 수 없습니다.');

      // 라인이 늘면 계획액이 늘어난다 — 대수를 고칠 때와 같은 문이다
      await assertTermsOpen(tx, projectId);

      /*
       * 안 적은 축은 현장 값을 따른다 — 라인이 하나인 현장(162 중 160)에서 같은 값을 두 번
       * 묻지 않기 위해서다. 안 가르는 운영사의 「신규위치」는 눕힌다(normalizeRepl).
       *
       * ★라인의 수전은 한 가지다★ (2026-10-29) — 겸용 현장은 묶음마다 한전불입·모자분리를 고른다(단가가 갈린다).
       * 겸용이 아닌 현장은 현장 값만 받는다 — 다른 값을 받으면 현장(한 수전)과 라인이 갈린다. 다른 수전의 대수가 있으면
       * 현장 수전방식을 겸용으로 바꾼 뒤 단다. 예전에는 겸용 현장의 새 묶음에 「한전불입+모자분리」가 그대로 들어가
       * 맞는 케이스가 하나도 없었다.
       */
      const mixed = row.powerType === '한전불입+모자분리';
      if (mixed && input.powerType !== '한전불입' && input.powerType !== '모자분리') {
        throw new Error('한전불입·모자분리가 섞인 현장입니다 — 이 묶음의 수전방식을 고르세요.');
      }
      if (!mixed && input.powerType && input.powerType !== row.powerType) {
        throw new Error(
          `이 현장의 수전방식은 ${row.powerType ?? '미지정'}입니다`
          + ' — 다른 수전의 묶음은 현장 수전방식을 「한전불입+모자분리」로 바꾼 뒤 다세요.'
        );
      }
      const powerType = mixed ? input.powerType : row.powerType;
      const replType = normalizeRepl(
        row.cpo as CpoName,
        (input.replType ?? row.replType) as ReplType | null
      );

      /*
       * 번호는 ★그 현장에서 쓰인 적 없는 다음 수★다 — 지금 라인 수 + 1 로 매기면, 가운데를
       * 뗐다가 다시 달 때 옛 번호와 부딪힌다(기본키다).
       */
      const used = await tx
        .select({ id: contractLines.id })
        .from(contractLines)
        .where(eq(contractLines.projectId, projectId));
      const taken = new Set(used.map((l) => l.id));
      let n = used.length + 1;
      while (taken.has(`${projectId}-L${n}`)) n += 1;
      const lineId = `${projectId}-L${n}`;

      await tx.insert(contractLines).values({
        id: lineId, projectId, termYears: input.termYears, qty: input.qty,
        powerType, replType, memo: null, pricingRuleId: null, pricedAt: null,
      });
      await tx.update(projects).set({ lastProgressAt: today() }).where(eq(projects.id, projectId));

      await writeAudit(tx, {
        projectId, actor, action: '계약 라인 추가', field: lineId,
        oldValue: null,
        newValue: `${input.termYears}년 × ${input.qty}대${powerType ? ` · ${powerType}` : ''}${replType ? ` · ${replType}` : ''}`,
      });
      return lineId;
    });
  },

  async deleteContractLine(lineId, actor): Promise<void> {
    assertAdmin(actor, '계약 라인 삭제');

    const db = getDb();
    await db.transaction(async (tx) => {
      const [line] = await tx
        .select({
          projectId: contractLines.projectId, qty: contractLines.qty,
          termYears: contractLines.termYears, ruleId: contractLines.pricingRuleId,
        })
        .from(contractLines)
        .where(eq(contractLines.id, lineId))
        .limit(1);
      if (!line) throw new Error('계약 라인을 찾을 수 없습니다.');

      await assertTermsOpen(tx, line.projectId);
      if (line.ruleId) {
        throw new Error('단가가 붙어 있어 뗄 수 없습니다 — 먼저 단가 지정을 푸세요.');
      }

      await tx.delete(contractLines).where(eq(contractLines.id, lineId));
      await writeAudit(tx, {
        projectId: line.projectId, actor, action: '계약 라인 삭제', field: lineId,
        oldValue: `${line.termYears}년 × ${line.qty}대`, newValue: null,
      });
    });
  },

  async setLineFacts(lineId, patch, actor): Promise<void> {
    assertAdmin(actor, '계약 라인 수정');
    if (patch.qty !== undefined && (!Number.isInteger(patch.qty) || patch.qty < 1)) {
      throw new Error('계약대수는 1 이상의 정수여야 합니다.');
    }
    if (patch.termYears !== undefined && !(TERM_YEARS as readonly number[]).includes(patch.termYears)) {
      throw new Error(`계약연수는 ${TERM_YEARS.join('·')}년 중 하나입니다.`);
    }

    const db = getDb();
    await db.transaction(async (tx) => {
      const [line] = await tx
        .select({
          projectId: contractLines.projectId, qty: contractLines.qty,
          termYears: contractLines.termYears, ruleId: contractLines.pricingRuleId,
        })
        .from(contractLines)
        .where(eq(contractLines.id, lineId))
        .limit(1);
      if (!line) throw new Error('계약 라인을 찾을 수 없습니다.');

      // 대수는 지급·기성 계획의 곱하는 수다 — 굳은 현장에서는 못 바꾼다(단가 지정과 같은 문)
      await assertTermsOpen(tx, line.projectId);

      const qty = patch.qty ?? line.qty;
      const termYears = patch.termYears ?? line.termYears;
      if (qty === line.qty && termYears === line.termYears) return;

      /*
       * ★연수가 바뀌면 단가 지정을 푼다★ — 연수는 케이스를 고르는 축이라(7년과 10년은
       * 다른 케이스다), 그대로 두면 현장의 축과 붙어 있는 케이스가 어긋난 채 금액만 남는다.
       * 화면은 그 라인을 「단가 미지정」으로 세우므로 한백이 다시 고른다.
       * 대수는 곱하는 수라 축이 아니다 — 케이스를 그대로 둔다.
       */
      const axisMoved = termYears !== line.termYears;
      await tx
        .update(contractLines)
        .set({
          qty, termYears,
          ...(axisMoved ? { pricingRuleId: null, pricedAt: null } : {}),
        })
        .where(eq(contractLines.id, lineId));

      if (qty !== line.qty) {
        await writeAudit(tx, {
          projectId: line.projectId, actor, action: '계약 라인 수정',
          field: `${lineId} 계약대수`, oldValue: String(line.qty), newValue: String(qty),
        });
      }
      if (axisMoved) {
        await writeAudit(tx, {
          projectId: line.projectId, actor, action: '계약 라인 수정',
          field: `${lineId} 계약연수`, oldValue: String(line.termYears), newValue: String(termYears),
        });
        if (line.ruleId) {
          await writeAudit(tx, {
            projectId: line.projectId, actor, action: '단가 케이스 지정 해제 (연수 변경)',
            field: lineId, oldValue: line.ruleId, newValue: null,
          });
        }
      }
    });
  },

  async setLinePricing(lineId, pricingRuleId, actor): Promise<void> {
    assertAdmin(actor, '단가 케이스 지정');

    const db = getDb();
    await db.transaction(async (tx) => {
      const [line] = await tx
        .select({ id: contractLines.id, projectId: contractLines.projectId, ruleId: contractLines.pricingRuleId })
        .from(contractLines)
        .where(eq(contractLines.id, lineId))
        .limit(1);
      if (!line) throw new Error('계약 라인을 찾을 수 없습니다.');

      const suggestedSettlement = pricingRuleId ? await checkPricingRule(tx, pricingRuleId) : null;
      if (line.ruleId === pricingRuleId) return;

      await assertTermsOpen(tx, line.projectId);
      /*
       * 앞 케이스 — 축 · 연수를 고쳐 단가가 풀린 라인(또는 해제한 라인)은 그것을 잊으므로 감사기록의 마지막 지정에서 읽는다.
       * ★이번 지정을 적기 전에 읽는다★ — 같은 트랜잭션의 줄은 시각(now())이 같아 이번 줄과 가려지지 않는다.
       */
      const prevRuleId = line.ruleId ?? (suggestedSettlement ? await lastCaseOf(tx, line.projectId, lineId) : null);

      const day = today();
      await tx
        .update(contractLines)
        .set({ pricingRuleId, pricedAt: pricingRuleId ? day : null })
        .where(eq(contractLines.id, lineId));
      await tx.update(projects).set({ lastProgressAt: day }).where(eq(projects.id, line.projectId));

      await writeAudit(tx, {
        projectId: line.projectId, actor, action: '단가 케이스 지정',
        field: lineId, oldValue: line.ruleId, newValue: pricingRuleId,
      });

      await followSettlement(tx, line.projectId, prevRuleId, suggestedSettlement, day, actor);
    });
  },

  async setPayment(projectId, patch: PaymentPatch, actor, expect?: PaymentPatch): Promise<void> {
    assertAdmin(actor, '지급 정보 저장');
    const fields = Object.keys(patch) as Array<keyof PaymentPatch>;
    if (fields.length === 0) return;

    const db = getDb();
    await db.transaction(async (tx) => {
      /*
       * ★정산 행이 없으면 만든다.★ (2026-08-28 버그 수정)
       *
       * 여기가 UPDATE 뿐이라, settlements 행이 없는 현장에서는 메모가 조용히 저장되지
       * 않았다 — 실제로 현장 149곳 중 129곳에 그 행이 없었다(접수도 이관도 안 만든다).
       * 「현장을 찾을 수 없습니다」라는 문구까지 틀렸다: 현장은 있고 정산 행이 없던 것이다.
       */
      /*
       * ★한 현장의 비고 저장을 줄 세우고, 내가 본 값과 다르면 거절한다★ (감사 M32). 비고는 전체 문자열
       * 덮어쓰기라 두 사람이 겹치면 나중 저장이 앞사람의 메모를 소리 없이 지웠다. 화면이 「내가 본 값」을
       * 같이 보내고, 여기서 잠금 안에 지금 값과 견준다 — 다르면 새로고침하라고 답한다.
       */
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`hb_settlement:${projectId}`}))`);
      const [row] = await tx.select().from(settlements).where(eq(settlements.projectId, projectId)).limit(1);
      const before = row ?? null;
      if (expect) {
        for (const f of Object.keys(expect) as Array<keyof PaymentPatch>) {
          if ((before?.[f] ?? null) !== (expect[f] ?? null)) {
            throw new Error('다른 사람이 먼저 메모를 고쳤습니다 — 새로고침한 뒤 다시 적어주세요.');
          }
        }
      }

      const changed = fields.filter((f) => (before?.[f] ?? null) !== (patch[f] ?? null));
      if (changed.length === 0) return;

      await tx
        .insert(settlements)
        .values({ projectId, ...patch })
        .onConflictDoUpdate({ target: settlements.projectId, set: patch });
      await tx
        .update(projects)
        .set({ lastProgressAt: today() })
        .where(eq(projects.id, projectId));

      for (const f of changed) {
        await writeAudit(tx, {
          projectId, actor, action: '지급 정보 변경',
          field: f, oldValue: before?.[f] ?? null, newValue: patch[f] ?? null,
        });
      }
    });
  },

  async setPayoutTermsConfirmed(projectId, confirmed: boolean, actor): Promise<void> {
    assertAdmin(actor, '지급조건 확정');
    const db = getDb();
    await db.transaction(async (tx) => {
      const [row] = await tx.select().from(projects).where(eq(projects.id, projectId)).limit(1);
      if (!row) throw new Error('현장을 찾을 수 없습니다.');
      const before = row.payoutTermsConfirmedAt ?? null;

      if (confirmed) {
        if (before) return;
        /*
         * ★덜 된 조건을 굳히지 않는다.★ 단가가 안 붙은 라인이 있으면 계획 금액이 비어
         * 있고, 정산 규칙이 없으면 기성 차수가 계산되지 않는다 — 그 상태로 잠그면
         * 「고칠 수도 없고 계산도 안 되는」 현장이 된다.
         */
        const lines = await tx.select().from(contractLines).where(eq(contractLines.projectId, projectId));
        if (lines.length === 0) throw new Error('계약 라인이 없어 확정할 수 없습니다.');
        const unpriced = lines.filter((l) => !l.pricingRuleId).length;
        if (unpriced > 0) throw new Error(`단가 미지정 라인 ${unpriced}건 — 단가를 지정한 뒤 확정하세요.`);
        if (!row.settlementRuleId) throw new Error('정산 규칙이 없어 확정할 수 없습니다.');
      } else if (!before) {
        return;
      }

      const at = confirmed ? today() : null;
      await tx.update(projects).set({ payoutTermsConfirmedAt: at }).where(eq(projects.id, projectId));
      await writeAudit(tx, {
        projectId, actor,
        action: confirmed ? '지급조건 확정' : '지급조건 확정 해제',
        field: 'payoutTermsConfirmedAt', oldValue: before, newValue: at,
      });
    });
  },

  async setSettlementRule(projectId, ruleId, actor): Promise<void> {
    assertAdmin(actor, '정산 규칙 적용');
    // 조립(assemble)이 읽는 곳(DB)과 같은 표에서 확인한다 — 없는 규칙을 붙이면
    // 저장은 되는데 화면에선 「정산 규칙 미적용」으로 보인다
    if (ruleId !== null) {
      const [rule] = await getDb()
        .select({ active: settlementRules.active })
        .from(settlementRules)
        .where(eq(settlementRules.id, ruleId))
        .limit(1);
      if (!rule) throw new Error('없는 정산 규칙입니다.');
      if (!rule.active) throw new Error('중지된 정산 규칙은 적용할 수 없습니다.');
    }

    const db = getDb();
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ settle: projects.settlementRuleId })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      if (!row) throw new Error('현장을 찾을 수 없습니다.');
      if (row.settle === ruleId) return;

      // 정산 규칙도 지급조건의 일부다 — 기성 차수·금액이 여기서 나온다(setLinePricing 주석)
      const [lockedRule] = await tx
        .select({ at: projects.payoutTermsConfirmedAt })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      if (lockedRule?.at) {
        throw new Error(`지급조건이 확정된 현장입니다(${lockedRule.at}) — 확정을 해제한 뒤 바꾸세요.`);
      }
      /*
       * ★수금 기록이 있으면 규칙을 못 바꾼다★ (감사 M31). 수금은 차수 번호(1·2·3)에 붙어 있어서, 규칙을 갈면
       * 그 번호가 다른 정의로 옮겨 가고 없는 번호의 수금은 화면에서 사라졌다. 수금을 먼저 지운다.
       */
      const { collected, claimed } = await stepRecordsOf(tx, projectId);
      if (collected > 0) {
        throw new Error(`기성 수금 기록이 ${collected}건 있는 현장입니다 — 수금을 먼저 해제한 뒤 규칙을 바꾸세요.`);
      }
      /* 청구일도 차수 번호에 붙어 있다 — 수금과 같은 까닭으로 막는다 (2026-11-02) */
      if (claimed > 0) {
        throw new Error(`기성 청구 기록이 ${claimed}건 있는 현장입니다 — 청구를 먼저 취소한 뒤 규칙을 바꾸세요.`);
      }

      // lastProgressAt 은 건드리지 않는다 — 규칙을 고르는 것은 설정이지 현장의 진척이 아니다
      await tx
        .update(projects)
        .set({ settlementRuleId: ruleId, settlementAppliedAt: ruleId ? today() : null })
        .where(eq(projects.id, projectId));

      await writeAudit(tx, {
        projectId, actor, action: ruleId ? '정산 규칙 적용' : '정산 규칙 해제',
        field: 'settlementRuleId', oldValue: row.settle, newValue: ruleId,
      });
    });
  },

  async setCpoCloseDate(projectId, date: string | null, actor): Promise<void> {
    assertAdmin(actor, '준공마감일 지정');
    if (date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new Error('준공마감일은 YYYY-MM-DD 형식이어야 합니다.');
    }
    const db = getDb();
    await db.transaction(async (tx) => {
      const [before] = await tx
        .select({ closeDate: settlements.closeDate })
        .from(settlements)
        .where(eq(settlements.projectId, projectId))
        .limit(1);
      if ((before?.closeDate ?? null) === date) return;

      await tx
        .insert(settlements)
        .values({ projectId, closeDate: date })
        .onConflictDoUpdate({ target: settlements.projectId, set: { closeDate: date } });

      await writeAudit(tx, {
        projectId, actor, action: date ? '준공마감일 지정' : '준공마감일 해제',
        field: 'cpoCloseDate', oldValue: before?.closeDate ?? null, newValue: date,
      });
    });
  },

  /**
   * 전기안전점검수수료 — setCpoCloseDate 와 같은 꼴이다(한 사실을 settlements 한 칸에).
   * 다른 점 둘: ★받는 운영사인지 먼저 본다★, 그리고 금액·수금일 둘을 부분 갱신한다.
   */
  async setSafetyFee(projectId, patch, actor): Promise<void> {
    assertAdmin(actor, '전기안전점검수수료 기록');
    const db = getDb();
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ cpo: projects.cpo })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      if (!row) throw new Error('현장을 찾을 수 없습니다.');
      await lockReceivable(tx, projectId);
      const [before] = await tx
        .select({
          fee: settlements.safetyFee, claimed: settlements.safetyFeeClaimedAt, at: settlements.safetyFeeCollectedAt,
        })
        .from(settlements)
        .where(eq(settlements.projectId, projectId))
        .limit(1);
      const amount = patch.amount === undefined ? before?.fee ?? null : patch.amount;
      /*
       * 운영사 게이트는 화면에서도 보지만 여기서 다시 본다 — 라우트는 직접 부를 수 있고,
       * 안 받는 운영사 현장에 금액이 적히면 받을 돈 합계와 마진이 조용히 부풀어 오른다.
       *
       * ★지우기는 통과시킨다★ — 게이트가 나중에 바뀌면(「나이스는 이제 안 받아」) 이미
       * 적힌 값을 되돌릴 길이 있어야 한다(화면 규칙 7). 막는 것은 「새로 적는 것」뿐이다.
       */
      if (amount !== null && !safetyFeeApplies(row.cpo as CpoName)) {
        throw new Error(`${row.cpo} 현장은 전기안전점검수수료를 따로 받지 않습니다.`);
      }

      /*
       * ★금액을 지울 때만 수금일을 같이 지운다★ — 예전에는 amount 가 null 이면 무조건
       * collectedAt 을 null 로 눌렀다. 그러면 「금액이 비어 있는데 수금일을 찍는 요청」이
       * checkSafetyFee 에 닿지 못하고 「바뀐 것 없음」으로 조용히 200 이 나갔다: 다른 탭이
       * 금액을 지운 뒤 이 탭에서 수금일을 고르면 사람은 기록했다고 믿고 DB 는 그대로였다.
       */
      const collectedAt = patch.amount === null
        ? null
        : patch.collectedAt === undefined ? before?.at ?? null : patch.collectedAt;
      /* 청구일도 같은 규칙이다 — 금액을 지우면 같이 지운다 (2026-11-02) */
      const claimedAt = patch.amount === null
        ? null
        : patch.claimedAt === undefined ? before?.claimed ?? null : patch.claimedAt;
      const was = { claimed: before?.claimed ?? null, at: before?.at ?? null };

      const bad = checkSafetyFee(amount, claimedAt, collectedAt);
      /*
       * ★수금은 청구 뒤에★ (한백 결정 2026-11-02) — ★수금일을 새로 적을 때만★ 본다. 옛 기록은 청구일 없이
       * 수금일만 있어서, 늘 보면 그 현장의 금액 고치기까지 거절된다(checkSafetyFee 주석).
       */
      if (collectedAt !== null && collectedAt !== was.at && claimedAt === null) {
        bad.push('청구일을 먼저 기록해야 수금을 적을 수 있습니다.');
      }
      if (patch.amount !== null && claimedAt === null && was.claimed !== null && collectedAt !== null) {
        bad.push('수금을 먼저 되돌려야 청구를 취소할 수 있습니다.');
      }
      if (claimedAt !== null && claimedAt !== was.claimed && claimedAt > today()) {
        bad.push('앞으로 올 날짜로는 청구를 기록할 수 없습니다.');
      }
      if (bad.length > 0) throw new Error(bad.join(' '));
      if ((before?.fee ?? null) === amount && was.claimed === claimedAt && was.at === collectedAt) return;

      const set = { safetyFee: amount, safetyFeeClaimedAt: claimedAt, safetyFeeCollectedAt: collectedAt };
      await tx
        .insert(settlements)
        .values({ projectId, ...set })
        .onConflictDoUpdate({ target: settlements.projectId, set });

      if ((before?.fee ?? null) !== amount) {
        await writeAudit(tx, {
          projectId, actor, action: amount === null ? '전기안전점검수수료 해제' : '전기안전점검수수료 기록',
          field: 'safetyFee', oldValue: String(before?.fee ?? ''), newValue: String(amount ?? ''),
        });
      }
      if (was.claimed !== claimedAt) {
        await writeAudit(tx, {
          projectId, actor, action: claimedAt === null ? '전기안전점검수수료 청구 취소' : '전기안전점검수수료 청구',
          field: 'safetyFeeClaimedAt', oldValue: was.claimed, newValue: claimedAt,
        });
      }
      if (was.at !== collectedAt) {
        await writeAudit(tx, {
          projectId, actor, action: collectedAt === null ? '전기안전점검수수료 수금 취소' : '전기안전점검수수료 수금',
          field: 'safetyFeeCollectedAt', oldValue: was.at, newValue: collectedAt,
        });
      }
    });
  },

  async setSettlementCollected(projectId, no: 1 | 2 | 3, value, actor): Promise<void> {
    assertAdmin(actor, '기성 수금 기록');
    if (value) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value.at)) {
        throw new Error('수금일은 YYYY-MM-DD 형식이어야 합니다.');
      }
      if (value.amount !== null
        && (!Number.isInteger(value.amount) || value.amount <= 0)) {
        throw new Error('수금액은 0 보다 큰 원 단위 정수여야 합니다.');
      }
    }

    const atCol = ([settlements.collected1At, settlements.collected2At, settlements.collected3At])[no - 1];
    const amountCol = ([settlements.collected1Amount, settlements.collected2Amount, settlements.collected3Amount])[no - 1];
    const atKey = (['collected1At', 'collected2At', 'collected3At'] as const)[no - 1];
    const amountKey = (['collected1Amount', 'collected2Amount', 'collected3Amount'] as const)[no - 1];

    const db = getDb();
    await db.transaction(async (tx) => {
      await lockReceivable(tx, projectId);
      const [row] = await tx.select().from(projects).where(eq(projects.id, projectId)).limit(1);
      if (!row) throw new Error('현장을 찾을 수 없습니다.');

      const [before] = await tx
        .select({ at: atCol, amount: amountCol })
        .from(settlements)
        .where(eq(settlements.projectId, projectId))
        .limit(1);

      /*
       * ★청구한 차수만 받을 수 있다★ (한백 결정 2026-11-02 — 그 전에는 「조건이 찬 차수」였다).
       * 조건 전에 수금이 찍히면 계획에 없던 돈이 들어온 것으로 보이고, 청구 없이 찍히면
       * 미수금(청구했는데 안 들어온 돈)이 거짓이 된다. 판정은 lib/settlement stepCollectBlock 하나다.
       * 되돌리는 것(value === null)은 언제나 열어 둔다.
       */
      if (value) {
        const step = (await stepsNow(row)).find((x) => x.no === no);
        const why = stepCollectBlock(step ?? { no, state: 'na', trigger: '해당없음', claimedAt: null }, value.at);
        if (why) throw new Error(why);
      }

      await tx
        .insert(settlements)
        .values({ projectId, [atKey]: value?.at ?? null, [amountKey]: value?.amount ?? null })
        .onConflictDoUpdate({
          target: settlements.projectId,
          set: { [atKey]: value?.at ?? null, [amountKey]: value?.amount ?? null },
        });

      await writeAudit(tx, {
        projectId, actor,
        action: value ? `기성 ${no}차 수금` : `기성 ${no}차 수금 해제`,
        field: atKey,
        oldValue: before?.at ?? null,
        newValue: value ? `${value.at}${value.amount === null ? '' : ` · ${value.amount}원`}` : null,
      });
    });
  },

  /**
   * 기성 한 차수의 청구일 — 기성 탭에서 하나씩(날 고치기·취소). 여러 현장을 한 번에는 claimReceivables.
   */
  async setSettlementClaimed(projectId, no: 1 | 2 | 3, at: string | null, actor): Promise<void> {
    assertAdmin(actor, '기성 청구 기록');
    if (at !== null && !/^\d{4}-\d{2}-\d{2}$/.test(at)) {
      throw new Error('청구일은 YYYY-MM-DD 형식이어야 합니다.');
    }
    const key = CLAIM_KEY[no];
    await getDb().transaction(async (tx) => {
      await lockReceivable(tx, projectId);
      const [row] = await tx.select().from(projects).where(eq(projects.id, projectId)).limit(1);
      if (!row) throw new Error('현장을 찾을 수 없습니다.');
      const step = (await stepsNow(row)).find((x) => x.no === no);
      const was = step?.claimedAt ?? null;
      if (at !== null) {
        const why = stepClaimBlock(step, at, today());
        if (why) throw new Error(why);
      } else if (step?.state === 'collected' && was !== null) {
        /* 수금이 남은 채 청구를 지우면 「청구 없는 수금」이 된다 — 수금을 먼저 되돌린다 */
        throw new Error(`${no}차는 이미 수금됐습니다 — 수금을 먼저 되돌려야 청구를 취소할 수 있습니다.`);
      }
      if (was === at) return;

      await tx
        .insert(settlements)
        .values({ projectId, [key]: at })
        .onConflictDoUpdate({ target: settlements.projectId, set: { [key]: at } });
      await writeAudit(tx, {
        projectId, actor,
        action: at ? `기성 ${no}차 청구` : `기성 ${no}차 청구 취소`,
        field: key, oldValue: was, newValue: at,
      });
    });
  },

  /**
   * 청구 기록 한꺼번에 — 기성관리 표에서 체크한 줄들을 청구일 하나로 (한백 2026-11-02).
   *
   * 운영사 청구는 달마다 모아서 한다(조건이 찬 다음 달). 지급 가확정과 같은 꼴이다 — 체크 → 날짜
   * 하나 → N건. ★전부 되거나 전부 안 된다★: 반쯤 기록된 청구는 어디까지 했는지 알 수 없다.
   * 금액은 받지 않는다 — 청구액은 그 차수의 계획액(수수료는 적어 둔 금액)이다.
   * 이미 청구한 것은 거절한다 — 날을 고치는 일은 기성 탭에서 그 차수 하나로 한다.
   */
  async claimReceivables(items, at: string, actor): Promise<{ count: number; total: number }> {
    assertAdmin(actor, '기성 청구 기록');
    if (items.length === 0) throw new Error('청구할 항목이 없습니다.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(at)) throw new Error('청구일은 YYYY-MM-DD 형식이어야 합니다.');
    const unique = [...new Map(items.map((i) => [`${i.projectId}:${i.part}`, i])).values()];
    const ids = [...new Set(unique.map((i) => i.projectId))].sort();
    const now = today();

    return getDb().transaction(async (tx) => {
      /* 잠금은 정한 순서로 — 두 사람이 겹치는 묶음을 동시에 보내도 서로 기다리다 막히지 않게 */
      for (const id of ids) await lockReceivable(tx, id);
      const rows = await tx.select().from(projects).where(inArray(projects.id, ids));
      if (rows.length !== ids.length) throw new Error('현장을 찾을 수 없습니다.');
      const [records, rules, settles] = [await recordsOf(rows), await ruleMap(), await settleMap()];
      const details = new Map(records.map((r) => [r.project.id, toDetail(r, rules, settles)]));

      let total = 0;
      for (const item of unique) {
        const d = details.get(item.projectId)!;
        const admin = d.admin!;
        const name = d.project.name;
        if (item.part === 'fee') {
          const state = safetyFeeApplies(d.project.cpo) ? safetyFeeStateOf(admin) : 'none';
          if (state === 'none') throw new Error(`${name} — 점검수수료 금액이 없습니다.`);
          if (state !== 'open') {
            throw new Error(`${name} — 점검수수료는 이미 ${state === 'claimed' ? `청구됐습니다(${admin.safetyFeeClaimedAt})` : '수금됐습니다'}.`);
          }
          if (at > now) throw new Error('앞으로 올 날짜로는 청구를 기록할 수 없습니다.');
          await tx
            .insert(settlements)
            .values({ projectId: item.projectId, safetyFeeClaimedAt: at })
            .onConflictDoUpdate({ target: settlements.projectId, set: { safetyFeeClaimedAt: at } });
          await writeAudit(tx, {
            projectId: item.projectId, actor, action: '전기안전점검수수료 청구',
            field: 'safetyFeeClaimedAt', oldValue: null, newValue: at,
          });
          total += admin.safetyFee ?? 0;
          continue;
        }
        const step = admin.steps.find((x) => x.no === item.part);
        if (step?.state === 'claimed') {
          throw new Error(`${name} ${item.part}차는 이미 청구됐습니다(${step.claimedAt}).`);
        }
        const why = stepClaimBlock(step, at, now);
        if (why) throw new Error(`${name} — ${why}`);
        const key = CLAIM_KEY[item.part];
        await tx
          .insert(settlements)
          .values({ projectId: item.projectId, [key]: at })
          .onConflictDoUpdate({ target: settlements.projectId, set: { [key]: at } });
        await writeAudit(tx, {
          projectId: item.projectId, actor, action: `기성 ${item.part}차 청구`,
          field: key, oldValue: null, newValue: at,
        });
        total += step?.planAmount ?? 0;
      }
      return { count: unique.length, total };
    });
  },

  async runPayoutBatch(items, at: string, actor): Promise<{ count: number; total: number }> {
    assertAdmin(actor, '지급 확정');
    if (items.length === 0) throw new Error('지급할 항목이 없습니다.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(at)) throw new Error('지급일은 YYYY-MM-DD 형식이어야 합니다.');

    // 금액 계산에 필요한 것: 라인 단가(계획)와 원장(조정·지급 합). 케이스는 불변이라 안전하다.
    const rules = await ruleMap();
    const ids = [...new Set(items.map((i) => i.projectId))];
    const rows = await getDb().select().from(projects).where(inArray(projects.id, ids));
    const records = new Map((await recordsOf(rows)).map((r) => [r.project.id, r]));

    const db = getDb();
    let total = 0;
    await db.transaction(async (tx) => {
      for (const item of items) {
        const r = records.get(item.projectId);
        if (!r) throw new Error(`현장을 찾을 수 없습니다 — ${item.projectId}`);
        const open = openStepFor(r, item.kind, rules);
        /*
         * ★같은 현장·구분의 확정을 줄 세운다★ (감사 M19). assertBatchOpen 의 중복 검사는 SELECT 뒤 INSERT 라
         * 두 요청이 동시에 오면 둘 다 「아직 없다」를 보고 같은 회차를 두 번 적으려 했다 — 0054 의 유니크 인덱스가
         * 마지막에 막긴 했지만 날것의 DB 오류였다(test/db/payout-integrity 가 재현). 잠금을 잡으면 뒤에 온 쪽이
         * 앞의 커밋을 보고 아래에서 우리 말로 걸린다.
         */
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`hb_payout:${r.project.id}:${item.kind}`}))`);
        await assertBatchOpen(tx, r, item.kind, open.no, at);
        await writePayoutStep(tx, r.project.id, item.kind, open, at, actor);
        total += open.amount;
      }
    });
    return { count: items.length, total };
  },

  async addPayoutEntry(projectId, input: NewPayoutEntry, actor): Promise<string> {
    const [id] = await this.addPayoutEntries(projectId, [input], actor);
    return id;
  },

  async addPayoutEntries(projectId, inputs: NewPayoutEntry[], actor): Promise<string[]> {
    assertAdmin(actor, '지급 기록');
    if (inputs.length === 0) throw new Error('넣을 값이 없습니다.');
    // 회차(1차·2차)는 여기로 못 들어온다 — 금액이 정해져 있어 runPayoutBatch 가 계산해 넣는다
    for (const input of inputs) {
      const bad = checkPayoutEntry(input, { manualOnly: true });
      if (bad) throw new Error(bad);
    }
    const rows = inputs.map((input) => ({
      id: crypto.randomUUID(),
      input,
      note: typeof input.note === 'string' && input.note.trim() ? input.note.trim() : null,
    }));

    const db = getDb();
    await db.transaction(async (tx) => {
      const [project] = await tx
        .select({ id: projects.id, salesOrg: projects.salesOrg, gcOrg: projects.gcOrg })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      if (!project) throw new Error('현장을 찾을 수 없습니다.');

      /*
       * ★최종 확정된 배치에는 손으로도 못 적는다★ (감사 M18). 지급 성격의 기록(회수 등)은 지급처×구분×지급일
       * 배치의 합계에 들어간다 — 확정 뒤 계산서까지 끊은 배치의 합계가 조용히 바뀌었다. 지급 확정(assertBatchOpen)·
       * 줄 빼기(deletePayoutEntry)는 이 잠금을 보는데 여기만 안 봤다.
       */
      for (const { input } of rows) {
        if (entryTypeOf(input.category) !== '지급') continue;
        const org = payeeOrgOf(input.kind, project);
        if (!org) continue;
        const [fin] = await tx
          .select({ id: batchFinals.id })
          .from(batchFinals)
          .where(and(eq(batchFinals.org, org), eq(batchFinals.kind, input.kind), eq(batchFinals.payDate, input.at)))
          .limit(1);
        if (fin) {
          throw new Error(`${input.at} ${org} ${input.kind} 배치는 최종 확정돼 잠겨 있습니다 — 확정을 해제한 뒤 적으세요.`);
        }
      }
      const stamp = stampOf(new Date());
      for (const { id, input, note } of rows) {
        await tx.insert(payoutEntries).values({
          id, projectId,
          kind: input.kind, category: input.category,
          /* 사람이 고른 회차 — 안 고르면 null 이라 예전처럼 총액에 붙는다 */
          amount: input.amount, step: input.step ?? null, at: input.at, note,
          createdAt: stamp,
        });
        /*
         * 손으로 적는 지급(선금·차액·회수 …)도 돈이 나간 것이다 — 같은 이유로 조건을 잠근다.
         * 조정(자재비·차감 등)은 계획을 바꾸는 것이라 잠그지 않는다.
         */
        if (entryTypeOf(input.category) === '지급') {
          await tx
            .update(projects)
            .set({ payoutTermsConfirmedAt: input.at })
            .where(and(eq(projects.id, projectId), isNull(projects.payoutTermsConfirmedAt)));
        }
        await writeAudit(tx, {
          projectId, actor, action: '지급 기록 추가',
          /* 회차가 회차 기준액을 통째로 움직인다 — 로그에 없으면 되짚을 수 없다 */
          field: `${input.kind} ${input.category}${input.step ? ` ${input.step}차분` : ''}`,
          oldValue: null, newValue: `${input.amount}원 · ${input.at}${note ? ` · ${note}` : ''}`,
        });
      }
      // 지급을 적는 것도 진척이다 — 정체일 기준을 갱신한다
      await tx.update(projects).set({ lastProgressAt: today() }).where(eq(projects.id, projectId));
    });
    return rows.map((r) => r.id);
  },

  async deletePayoutEntry(projectId, entryId, actor): Promise<void> {
    assertAdmin(actor, '지급 기록 삭제');
    const db = getDb();
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(payoutEntries)
        .where(and(eq(payoutEntries.id, entryId), eq(payoutEntries.projectId, projectId)))
        .limit(1);
      if (!row) throw new Error('지급 기록을 찾을 수 없습니다.');

      /*
       * 확정된 배치의 지급 줄은 잠긴다 — 협력사가 그 합계로 세금계산서를 발행했다.
       * 조정(자재비·차감)은 배치가 아니라서 안 본다. 줄의 지급처는 현장에서 유도한다.
       */
      if (entryTypeOf(row.category as PayoutCategory) === '지급') {
        const [proj] = await tx
          .select({ salesOrg: projects.salesOrg, gcOrg: projects.gcOrg })
          .from(projects)
          .where(eq(projects.id, projectId))
          .limit(1);
        const org = proj ? payeeOrgOf(row.kind as PayoutKind, proj) : null;
        if (org) {
          const [fin] = await tx
            .select({ id: batchFinals.id })
            .from(batchFinals)
            .where(and(
              eq(batchFinals.org, org),
              eq(batchFinals.kind, row.kind),
              eq(batchFinals.payDate, row.at),
            ))
            .limit(1);
          if (fin) {
            throw new Error('최종 확정된 배치의 지급입니다 — 빼려면 먼저 확정을 해제하세요.');
          }
          /*
           * ★계산서가 붙은 배치의 마지막 줄은 못 뺀다★ (감사 M23). 배치를 통째로 무르는 cancelPayoutBatch 는
           * 계산서 존재를 막는데, 줄 단위 삭제는 확정만 봐서 마지막 줄을 빼면 계산서가 고아가 됐다.
           */
          const [inv] = await tx
            .select({ id: taxInvoices.id })
            .from(taxInvoices)
            .where(and(eq(taxInvoices.org, org), eq(taxInvoices.kind, row.kind), eq(taxInvoices.payDate, row.at)))
            .limit(1);
          if (inv) {
            const others = await tx
              .select({ id: payoutEntries.id, category: payoutEntries.category, salesOrg: projects.salesOrg, gcOrg: projects.gcOrg })
              .from(payoutEntries)
              .innerJoin(projects, eq(payoutEntries.projectId, projects.id))
              .where(and(eq(payoutEntries.at, row.at), eq(payoutEntries.kind, row.kind)));
            const left = others.filter((o) =>
              o.id !== entryId
              && entryTypeOf(o.category as PayoutCategory) === '지급'
              && payeeOrgOf(row.kind as PayoutKind, o) === org);
            if (left.length === 0) {
              throw new Error('이 배치의 마지막 지급이고 세금계산서가 붙어 있습니다 — 먼저 계산서를 지우세요.');
            }
          }
        }
      }

      await tx.delete(payoutEntries).where(eq(payoutEntries.id, entryId));
      // 지운 값을 로그에 통째로 남긴다 — 고치기가 없는 대신 무엇이 지워졌는지는 남아야 한다
      await writeAudit(tx, {
        projectId, actor, action: '지급 기록 삭제',
        /* 지운 값을 통째로 남긴다 — 회차도 그 값의 일부다(고치는 길이 지우고 다시 적기다) */
        field: `${row.kind} ${row.category}${row.step ? ` ${row.step}차분` : ''}`,
        oldValue: `${row.amount}원 · ${row.at}${row.note ? ` · ${row.note}` : ''}`, newValue: null,
      });
    });
  },
};

/**
 * 이번에 확정할 회차와 금액 — 못 하면 왜 못 하는지로 던진다.
 *
 * 계획은 단가 × 대수, 회차는 그 70% 와 잔액이다(lib/settlement). 그 앞에 지급 자체를
 * 막는 사정(받는 곳 미지정·단가 미지정·영업비 서류 미비)이 있으면 먼저 걸린다.
 */
function openStepFor(
  r: ProjectRecord,
  kind: PayoutKind,
  rules: RuleMap
): { no: 1 | 2; amount: number } {
  const name = r.project.name;

  /*
   * ★멈춘 계약에는 돈이 나가지 않는다★ (한백 지시 2026-09-04, 감사 H3).
   * 화면(lib/payout-board workOf)이 「계약중단 — 지급 불가」로 막지만 화면만 막으면
   * 주소를 두드리는 길이 남는다. 이미 나간 것은 여기서 되돌리지 않는다 — 되받는 것은
   * 「회수」 명목으로 사람이 적는다.
   */
  if (r.project.holdState) {
    throw new Error(`${name} — ${r.project.holdState} 상태라 지급할 수 없습니다.`);
  }

  const org = payeeOrgOf(kind, r.project);
  const prerequisites = payoutPrerequisiteBlockersOf({
    kind,
    org,
    unpriced: r.lines.filter((line) => !line.pricingRuleId).length,
    payoutDocsMissing: kind === '영업비' ? contractStateFor(r).payoutDocsMissing : [],
    /* 화면만 막으면 주소를 두드리는 길이 남는다 — 같은 판정을 여기서도 본다 */
    docsRejected: kind === '영업비' ? contractStateFor(r).rejected : 0,
  });
  if (prerequisites.length > 0) throw new Error(`${name} ${kind} — ${prerequisites[0]}`);

  /* 화면과 같은 함수로 센다 — 갈리면 표에 적힌 금액과 원장에 박히는 금액이 달라진다 */
  const pass = isPassThroughSite(r.project);
  /*
   * ★받은 것을 그대로 내려주는 현장은 회차로 나가지 않는다★ (한백 지시 2026-09-23).
   * 화면은 회차를 접었지만(payout-board workOf) 그것만으로는 주소를 두드리는 길이 남는다 —
   * 지급은 되돌리기 어려운 일이라 서버가 같은 말을 해야 한다. 시점이 정해지면 푼다.
   */
  if (pass) {
    throw new Error(`${name} — 받은 만큼 내려주는 현장입니다. 회차 지급 방식이 정해지면 풀립니다.`);
  }
  // 현장 대당 금액까지 — 표(assemble toDetail)와 같은 값이어야 확정이 표의 금액을 박는다
  const unitOf = (l: ProjectRecord['lines'][number], k: PayoutKind) =>
    payoutUnitOf(siteRuleOf(l.pricingRuleId ? rules.get(l.pricingRuleId) ?? null : null, r.project), k, pass);
  const planOf = (k: PayoutKind) => r.lines.reduce((n, l) => n + (unitOf(l, k) ?? 0) * l.qty, 0);
  const pricedOf = (k: PayoutKind) => r.lines.every((l) => unitOf(l, k) !== null);
  /*
   * ★두 쪽을 같이 센다★ — 턴키 현장은 영업비 초과를 시공비 잔금에서 뺀다(한백 지시 2026-11-10). 표(payout-board
   * payoutsOfDetail)와 같은 함수다 — 여기만 한 쪽을 세면 표에는 깎인 잔금이 보이는데 원장에는 깎이지 않은 금액이 박힌다.
   */
  const sides = payoutSidesOf(r.payoutEntries ?? [], {
    turnkey: isTurnkeySite(r.project),
    salesPlan: pricedOf('영업비') ? planOf('영업비') : null,
    consPlan: pricedOf('시공비') ? planOf('시공비') : null,
    /* 실사 비용도 표와 같이 — 영업비 1차가 실사 비용을 뺀 금액의 70% 로 박힌다(lib/settlement surveyShiftOf) */
    surveyCost: surveyShiftOf(r.project, r.survey),
  });
  const { open } = payoutStepsOf(planOf(kind), sides[kind]);
  if (!open) throw new Error(`${name} ${kind} — 확정할 회차가 없습니다 (잔액 0 이거나 이미 확정됐습니다).`);

  const release = payoutReleaseOf(kind, open.no, payoutMilestonesFor(r));
  if (!release.met) {
    throw new Error(`${name} ${kind} ${open.no}차 — ${release.trigger} 후 지급할 수 있습니다.`);
  }
  return open;
}

/**
 * 그 배치에 얹을 수 있는가 — 잠긴 배치와 두 번 확정을 막는다.
 *
 * 최종 확정된 배치에 얹으면 잠긴 합계가 바뀐다. 같은 회차 줄이 이미 있으면 두 번 눌린
 * 것이라 배치를 통째로 세운다 — 한 건만 빼고 넘어가면 어느 것이 나갔는지 알 수 없다.
 */
async function assertBatchOpen(
  tx: TxLike,
  r: ProjectRecord,
  kind: PayoutKind,
  no: 1 | 2,
  at: string
): Promise<void> {
  const name = r.project.name;
  const org = payeeOrgOf(kind, r.project);
  if (org) {
    const [fin] = await tx
      .select({ id: batchFinals.id })
      .from(batchFinals)
      .where(and(eq(batchFinals.org, org), eq(batchFinals.kind, kind), eq(batchFinals.payDate, at)))
      .limit(1);
    if (fin) throw new Error(`${name} ${kind} — ${at} ${org} ${kind} 배치는 최종 확정돼 잠겨 있습니다.`);
  }

  const [dup] = await tx
    .select({ id: payoutEntries.id })
    .from(payoutEntries)
    .where(and(
      eq(payoutEntries.projectId, r.project.id),
      eq(payoutEntries.kind, kind),
      eq(payoutEntries.category, `${no}차`)
    ))
    .limit(1);
  if (dup) throw new Error(`${name} ${kind} ${no}차 — 이미 지급 확정된 회차입니다.`);
}

/**
 * 회차 한 줄을 원장에 적고 그 뒷일을 한다.
 *
 * ★지급이 나가면 지급조건을 잠근다★ (한백 지시 2026-08-28) — 돈이 움직인 뒤에 단가를
 * 갈아 끼우면 잔액과 기성이 같이 뒤틀린다. 이미 확정된 현장은 그대로 둔다(확정일이
 * 앞당겨지면 안 된다).
 */
async function writePayoutStep(
  tx: TxLike,
  projectId: string,
  kind: PayoutKind,
  open: { no: 1 | 2; amount: number },
  at: string,
  actor: Actor
): Promise<void> {
  const category = `${open.no}차`;
  await tx.insert(payoutEntries).values({
    id: crypto.randomUUID(), projectId,
    /* 지급 줄에서 회차는 명목과 짝이다 — 서버가 채운다(사람이 고르는 것은 조정뿐) */
    kind, category, amount: open.amount, step: open.no, at, note: null,
    createdAt: stampOf(new Date()),
  });
  await tx.update(projects).set({ lastProgressAt: today() }).where(eq(projects.id, projectId));
  await tx
    .update(projects)
    .set({ payoutTermsConfirmedAt: at })
    .where(and(eq(projects.id, projectId), isNull(projects.payoutTermsConfirmedAt)));
  await writeAudit(tx, {
    projectId, actor, action: '지급 확정',
    field: `${kind} ${category}`, oldValue: null, newValue: `${open.amount}원 · ${at}`,
  });
}

/**
 * 붙일 단가 케이스가 쓸 수 있는 것인지 보고, 케이스가 든 정산 규칙 제안값을 돌려준다.
 *
 * 없는 케이스를 붙이면 조회할 때 rule 이 null 이 되어 「단가 미지정」으로 보인다 —
 * 저장은 됐는데 화면엔 안 붙는 상태라 원인을 찾기 어렵다. 여기서 막는다.
 */
async function checkPricingRule(tx: TxLike, pricingRuleId: string): Promise<string | null> {
  const [rule] = await tx
    .select({
      id: pricingRules.id,
      active: pricingRules.active,
      settle: pricingRules.defaultSettlementRuleId,
    })
    .from(pricingRules)
    .where(eq(pricingRules.id, pricingRuleId))
    .limit(1);
  if (!rule) throw new Error('없는 단가 케이스입니다.');
  if (!rule.active) throw new Error('중지된 단가 케이스는 지정할 수 없습니다.');
  return rule.settle;
}

/**
 * ★확정된 지급조건은 못 바꾼다★ (migrations/0035, 한백 지시 2026-08-28).
 *
 * 단가 케이스가 계획·잔액·기성·마진을 전부 정하므로, 돈이 움직인 뒤에 갈아 끼우면
 * 지급과 기성 구조가 같이 뒤틀린다. 고쳐야 하면 확정을 먼저 해제한다.
 */
async function assertTermsOpen(tx: TxLike, projectId: string): Promise<void> {
  const [locked] = await tx
    .select({ at: projects.payoutTermsConfirmedAt })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  if (locked?.at) {
    throw new Error(`지급조건이 확정된 현장입니다(${locked.at}) — 확정을 해제한 뒤 바꾸세요.`);
  }
}

/**
 * 케이스의 정산 규칙 제안값을 현장에 옮긴다 — 라인의 단가 케이스를 붙이거나 바꾼 같은 트랜잭션 안에서.
 *
 * project.settlementRuleId 를 넣는 코드가 여기 말고는 없었다. 시드 현장만 값이 있고,
 * 새 현장은 단가를 붙여도 기성이 영구히 「정산 규칙 미적용」이었다 — 케이스가
 * 제안값(defaultSettlementRuleId)을 들고 있는데 아무도 읽지 않았다.
 *
 * ★케이스를 바꾸면 따라간다★ (2026-12-23) — 그전에는 규칙이 빈 현장에만 넣어, 케이스를 갈아 끼운 현장이 옛 케이스의
 * 기성으로 남았다. 언제 따라가는지는 lib/settlement followedSettlementRule 한 곳이다 — 손으로 고른 규칙은 덮지 않는다.
 *
 * ★기성을 청구·수금한 현장은 거절한다★ — 차수 번호(1·2·3)에 붙은 청구일 · 수금이 다른 정의로 옮겨 간다(setSettlementRule 의
 * 감사 M31 과 같은 까닭). 거절하지 않고 규칙만 두면 케이스는 바뀌고 기성은 옛 단계로 남는 바로 그 어긋남이 소리 없이 선다.
 */
async function followSettlement(
  tx: TxLike, projectId: string, prevRuleId: string | null, newDefault: string | null, day: string, actor: Actor
): Promise<void> {
  if (!newDefault) return;
  const [p] = await tx
    .select({ settle: projects.settlementRuleId })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  if (!p) return;
  /* 바꾼 뒤의 라인들 — 바꾼 라인은 이미 새 케이스를 가리킨다 */
  const lines = await tx
    .select({ ruleId: contractLines.pricingRuleId })
    .from(contractLines)
    .where(eq(contractLines.projectId, projectId));
  const ids = [...new Set([prevRuleId, ...lines.map((l) => l.ruleId)].filter((v): v is string => !!v))];
  const defaults = new Map(
    (ids.length === 0 ? [] : await tx
      .select({ id: pricingRules.id, settle: pricingRules.defaultSettlementRuleId })
      .from(pricingRules)
      .where(inArray(pricingRules.id, ids))
    ).map((r) => [r.id, r.settle ?? null])
  );
  const next = followedSettlementRule({
    current: p.settle,
    oldDefault: prevRuleId ? defaults.get(prevRuleId) ?? null : null,
    newDefault,
    lineDefaults: lines.flatMap((l) => (l.ruleId ? [defaults.get(l.ruleId) ?? null] : [])),
  });
  if (!next) return;
  if (p.settle !== null) {
    const { collected, claimed } = await stepRecordsOf(tx, projectId);
    if (collected + claimed > 0) {
      throw new Error(
        `기성 ${collected > 0 ? `수금 ${collected}건` : ''}${collected > 0 && claimed > 0 ? ' · ' : ''}${claimed > 0 ? `청구 ${claimed}건` : ''}이 있는 현장입니다 — `
        + '이 케이스로 바꾸면 기성 단계도 바뀌어야 해서, 수금 · 청구를 먼저 되돌린 뒤 바꾸세요.'
      );
    }
  }
  await tx
    .update(projects)
    .set({ settlementRuleId: next, settlementAppliedAt: day })
    .where(eq(projects.id, projectId));
  await writeAudit(tx, {
    projectId, actor, action: '정산 규칙 적용',
    field: 'settlementRuleId', oldValue: p.settle, newValue: next,
  });
}

/**
 * 라인이 마지막으로 붙였던 단가 케이스(감사기록 「단가 케이스 지정」) — 단가가 풀린 라인의 앞 케이스.
 *
 * 축 · 연수를 고치면 라인의 단가 지정이 풀리고(setProjectAxes · setLineFacts) 라인은 앞 케이스를 잊는다. 사업구분을 바꾼 현장이
 * 그 길로 새 케이스를 받는 것이 가장 흔한 케이스 교체라, 앞 케이스를 모르면 기성 규칙이 옛 케이스의 것으로 남는다.
 * 감사기록에 없으면(이관 · 스크립트가 DB 에 바로 넣은 라인) null — 그때는 규칙이 비었을 때만 채운다.
 */
async function lastCaseOf(tx: TxLike, projectId: string, lineId: string): Promise<string | null> {
  // 현장으로 먼저 거른다 — 감사기록의 색인이 (현장, 시각)이다
  const [row] = await tx
    .select({ ruleId: auditLog.newValue })
    .from(auditLog)
    .where(and(
      eq(auditLog.projectId, projectId), eq(auditLog.action, '단가 케이스 지정'),
      eq(auditLog.field, lineId), isNotNull(auditLog.newValue),
    ))
    .orderBy(desc(auditLog.at))
    .limit(1);
  return row?.ruleId ?? null;
}

/** 기성 차수 번호(1·2·3)에 붙은 수금 · 청구 기록 수 — 정산 규칙을 바꾸면 그 번호의 뜻이 옮겨 간다 */
async function stepRecordsOf(tx: TxLike, projectId: string): Promise<{ collected: number; claimed: number }> {
  const [s] = await tx
    .select({
      c1: settlements.collected1At, c2: settlements.collected2At, c3: settlements.collected3At,
      q1: settlements.claimed1At, q2: settlements.claimed2At, q3: settlements.claimed3At,
    })
    .from(settlements)
    .where(eq(settlements.projectId, projectId))
    .limit(1);
  return {
    collected: [s?.c1, s?.c2, s?.c3].filter(Boolean).length,
    claimed: [s?.q1, s?.q2, s?.q3].filter(Boolean).length,
  };
}
