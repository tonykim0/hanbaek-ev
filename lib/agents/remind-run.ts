/**
 * 에이전트의 정기 일 (서버 전용) — 매일 아침 크론(app/api/cron/agents · vercel.json)이 부른다. 정산 담당의 둘 — 아래 열린구매와,
 *   말일 지급 플러그링크 위탁운영수수료의 상신 알림(lib/agit/fee feeRemindDue — 3영업일 전 · 2026-11-11, 아래 remindFee) · 매월 25일
 *   플러그링크 패스스루 집행의 상신 알림(lib/agit/passthru passthruRemindDue — 2026-11-28, 아래 remindPassthru). 열린구매는:
 *   정산 담당의 열린구매 상신 알림(lib/agents/open-purchase — 정기결제 10일 · 25일의 3영업일 전, 한백 지시 2026-11-04)과
 *   그 결제일의 아지트 열린구매 글 초안(lib/agit — 한백 2026-11-08 「정산담당 에이전트가 때가 되면 초안을 올려주고, 내가 승인하면
 *   정산담당에이전트가 아지트에 글을 올리는 구조」). 초안은 알림의 말 밑에 카드로 서고, 한백이 승인해야 올라간다.
 * 같은 결제일은 한 번만 남는다(store/agents agentRemind 가 열쇠로 가른다) — 하루에 몇 번 불려도 된다. 초안도 알림이 새로 섰을 때만 짓는다.
 * 초안은 그날 나가는 구분(영업비 · 시공비)마다 하나다(lib/agit/post — 한백 2026-11-09 「seperate post … 영업위탁수수료 -> 시공비」).
 * 그날 나갈 배치는 지급관리 · 거래명세서와 같은 정본에서 그때 읽는다(lib/agents/scope · lib/agit/load — 저장하지 않는다).
 * ★열린구매 알림은 정산 담당마다다★(2026-12-07 — lib/agents/settle-desk): 영업비 및 기타 정산 담당은 영업비, 시공비 정산 담당은 시공비 — 같은
 * 결제일에 담당마다 할 일 · 말 · 알림 · 초안이 따로 선다(같은 열쇠를 담당마다 가른다). 위탁운영수수료 · 패스스루는 영업비 및 기타 정산 담당이다.
 */
import { getRepository } from '@/lib/data';
import { today } from '@/lib/date';
import { AUTO } from '@/lib/check-kit';
import { agitUrgentFor, draftKindsOf, loadAgitDraft, loadAgitKinds } from '@/lib/agit/load';
import { AGIT_FEE_KIND, AGIT_PASSTHRU_KIND, type AgitPayoutText } from '@/lib/agit/post';
import { feeRemindDue, feeRemindPlan } from '@/lib/agit/fee';
import { passthruRemindDue, passthruRemindPlan } from '@/lib/agit/passthru';
import type { Actor } from '@/lib/data/repository';
import { loadScope } from './scope';
import { openPurchaseDue, openPurchasePlan, unknownYears } from './open-purchase';
import { SETTLE_DESKS, SETTLE_MAIN, type SettleDesk } from './settle-desk';

/** 저절로 한 일의 이름 — 감사기록에 그 담당이 선다(사람이 아니다 · lib/site-mail-run 과 같다) */
const actorOf = (desk: SettleDesk): Actor => ({ id: AUTO.id, name: desk.name, role: 'admin', org: null });
/** 위탁운영수수료 · 패스스루를 알리는 담당 — 영업비 및 기타 정산 담당 */
const MAIN = SETTLE_DESKS.find((d) => d.id === SETTLE_MAIN)!;
const REMIND_ACTOR: Actor = actorOf(MAIN);

export async function runAgentReminders(now: Date = new Date()): Promise<{
  day: string; due: string[]; reminded: string[]; drafted: string[];
}> {
  const day = today(now);
  const dues = openPurchaseDue(day);
  /* 플러그링크 위탁운영수수료 — 이번 달 말일 지급분의 3영업일 전(lib/agit/fee · 한백 2026-11-11). 결과 목록에는 「지급일 위탁운영수수료」로 선다 */
  const fee = await remindFee(day);
  /* 플러그링크 패스스루 집행 — 매월 25일(lib/agit/passthru · 한백 2026-11-28). 결과 목록에는 「달 패스스루」로 선다 */
  const pass = await remindPassthru(day);
  const own = { due: [...fee.due, ...pass.due], reminded: [...fee.reminded, ...pass.reminded] };
  if (dues.length === 0) return { day, due: own.due, reminded: own.reminded, drafted: [] };
  const { batches } = await loadScope(REMIND_ACTOR);
  const reminded: string[] = [];
  const drafted: string[] = [];
  for (const due of dues) {
    const years = unknownYears(due);
    if (years.length) console.error('[agents] 공휴일 표 없음', years.join(','), '— lib/business-days 에 그 해를 더한다');
    const going = await loadAgitKinds(REMIND_ACTOR, due.payDate);
    /* 정산 담당마다 — 그 담당이 맡은 구분의 배치 · 초안만. 결과 목록에는 담당이 둘이면 「결제일 구분」으로 선다 */
    for (const desk of SETTLE_DESKS) {
      const r = await remindDesk(desk, due, day, batches.filter((b) => b.paidAt === due.payDate), going);
      if (!r) continue;
      reminded.push(SETTLE_DESKS.length > 1 ? `${due.payDate} ${desk.payout.join('·')}` : due.payDate);
      drafted.push(...r.drafted);
    }
  }
  return { day, due: [...dues.map((d) => d.payDate), ...own.due], reminded: [...reminded, ...own.reminded], drafted };
}

/**
 * 한 담당의 열린구매 상신 알림과 그 말 밑의 초안 — 새로 섰을 때만(같은 결제일은 담당마다 한 번). 서지 않았으면 null.
 * 크론은 긴급을 정하지 않는다 — 한백이 먼저 긴급 초안을 시켜 두었으면 그 모양 그대로 다시 짓는다.
 */
async function remindDesk(
  desk: SettleDesk, due: ReturnType<typeof openPurchaseDue>[number], day: string, dayBatches: Parameters<typeof openPurchasePlan>[2],
  going: Awaited<ReturnType<typeof loadAgitKinds>>
): Promise<{ drafted: string[] } | null> {
  const actor = actorOf(desk);
  const drafts: AgitPayoutText[] = [];
  for (const kind of draftKindsOf(going, desk.payout)) {
    drafts.push(await loadAgitDraft(actor, due.payDate, kind, await agitUrgentFor(actor, due.payDate, kind, undefined)));
  }
  const plan = openPurchasePlan(due, day, dayBatches, drafts, desk.payout);
  const r = await getRepository().agentRemind({
    agentId: desk.id, key: plan.key, task: plan.task, say: plan.say, alarm: plan.alarm,
    link: { href: '/statements', label: '거래명세서 보기 →' },
  }, actor);
  if (!r.created) return null;
  const drafted: string[] = [];
  if (!r.messageId) return { drafted };
  /* 알림의 말 밑에 구분마다 초안 — 이미 올린 결제일 · 구분(손으로 먼저 올린 것)이면 건너뛴다. 알림은 남았으니 크론을 실패로 만들지 않는다 */
  for (const draft of drafts) {
    if (draft.blocked) continue;
    try {
      await getRepository().draftAgitPost({
        payDate: draft.payDate, kind: draft.kind, body: draft.text, total: draft.total, batches: draft.batches, again: false,
        messageId: r.messageId, urgent: draft.urgent,
      }, actor);
      drafted.push(`${due.payDate} ${draft.kind}`);
    } catch (e) {
      console.error('[agents] 아지트 글 초안 못 지음', due.payDate, draft.kind, e instanceof Error ? e.message : String(e));
    }
  }
  return { drafted };
}

/**
 * 위탁운영수수료 상신 알림 — 기한 날 아침(놓쳤으면 지급일 전까지 한 번). 할 일 · 대화 한 줄 · 한백 관리자 알림만 남긴다 — 초안은 한백이
 * 세금계산서를 넘겨야 지을 수 있다(lib/agit/fee-run). 그 지급일의 글을 이미 올렸으면 알리지 않는다.
 */
async function remindFee(day: string): Promise<{ due: string[]; reminded: string[] }> {
  const due = feeRemindDue(day);
  if (!due) return { due: [], reminded: [] };
  const label = `${due.payDate} ${AGIT_FEE_KIND}`;
  const years = unknownYears({ payDate: due.payDate, payDay: due.payDate, deadline: due.deadline });
  if (years.length) console.error('[agents] 공휴일 표 없음', years.join(','), '— lib/business-days 에 그 해를 더한다');
  const posted = (await getRepository().recentAgitPosts(REMIND_ACTOR, due.payDate))
    .some((p) => p.kind === AGIT_FEE_KIND && p.payDate === due.payDate && p.status === 'posted');
  if (posted) return { due: [label], reminded: [] };
  const plan = feeRemindPlan(due, day);
  const r = await getRepository().agentRemind({
    agentId: MAIN.id, key: plan.key, task: plan.task, say: plan.say, alarm: plan.alarm,
  }, REMIND_ACTOR);
  return { due: [label], reminded: r.created ? [label] : [] };
}

/**
 * 패스스루 집행 상신 알림 — 매월 25일(쉬는 날이면 앞 영업일) 아침, 놓쳤으면 그 달 안에 한 번. 할 일 · 대화 한 줄 · 한백 관리자 알림만 남긴다 —
 * 초안은 한백이 한백사업내역리스트 엑셀을 넘겨야 지을 수 있다(lib/agit/passthru-run). 그 달의 글을 이미 올렸으면 알리지 않는다.
 */
async function remindPassthru(day: string): Promise<{ due: string[]; reminded: string[] }> {
  const due = passthruRemindDue(day);
  if (!due) return { due: [], reminded: [] };
  const label = `${due.month} ${AGIT_PASSTHRU_KIND}`;
  const years = unknownYears({ payDate: due.remindOn, payDay: due.remindOn, deadline: due.remindOn });
  if (years.length) console.error('[agents] 공휴일 표 없음', years.join(','), '— lib/business-days 에 그 해를 더한다');
  const posted = (await getRepository().recentAgitPosts(REMIND_ACTOR, `${due.month}-01`))
    .some((p) => p.kind === AGIT_PASSTHRU_KIND && p.status === 'posted' && (p.passthru?.month ?? p.payDate.slice(0, 7)) === due.month);
  if (posted) return { due: [label], reminded: [] };
  const plan = passthruRemindPlan(due, day);
  const r = await getRepository().agentRemind({
    agentId: MAIN.id, key: plan.key, task: plan.task, say: plan.say, alarm: plan.alarm,
  }, REMIND_ACTOR);
  return { due: [label], reminded: r.created ? [label] : [] };
}
