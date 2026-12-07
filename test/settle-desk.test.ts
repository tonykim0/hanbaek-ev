/**
 * 정산 담당 둘 — 영업비 및 기타 · 시공비 (한백 2026-12-07 「정산담당을 2개로 나눠줄수있어? … 업무가 섞이지 않게 정산담당자를 한 명 더」 —
 * lib/agents/settle-desk · migrations/0146). 누가 무엇을 맡는지가 빈틈 · 겹침 없이 갈리고, 도구 · 일의 말 · 현황 줄이 담당마다 갈리는가.
 * 자료(지급관리 · 아지트 글)가 갈리는 것은 test/agents-brief, 상신 알림은 test/agents-open-purchase, DB 의 손(메일 · 아지트 계정 · 올리기 ·
 * 크론)은 test/db/settle-desk.
 */
import { describe, expect, it } from 'vitest';
import {
  deskOfAgitKind, deskOfHook, deskScreen, SETTLE_CONS, SETTLE_DESKS, SETTLE_MAIN, settleDeskOf,
} from '@/lib/agents/settle-desk';
import { settlementRoleOf, toolsOf } from '@/lib/agents/brain';
import { roleLineOf } from '@/components/agents/status';
import { AGIT_POST_KINDS } from '@/lib/agit/post';
import { PAYOUT_KINDS } from '@/types/project';
import type { Agent } from '@/types/agents';

const MAIN: Agent = { id: 'settlement', kind: 'settlement', biz: 'ev', cpo: null, company: null, name: '영업비 및 기타 정산 담당' };
const CONS: Agent = { id: 'settlement-cons', kind: 'settlement', biz: 'ev', cpo: null, company: null, name: '시공비 정산 담당' };
const SOLAR: Agent = { id: 'solar-settlement', kind: 'settlement', biz: 'solar', cpo: null, company: null, name: '정산 담당' };
const NICE: Agent = { id: 'op-nice', kind: 'operator', biz: 'ev', cpo: '나이스인프라', company: null, name: '나이스인프라 담당' };

const noop = async () => { throw new Error('부르지 않는다'); };
const HANDS = { agitDraft: noop, agitPublish: noop, agitFeeDraft: noop, agitPassthruDraft: noop } as unknown as Parameters<typeof toolsOf>[1];
type Tool = { name: string; input_schema?: { properties: Record<string, { enum?: string[] }> } };
const tools = (a: Agent) => (toolsOf(a, HANDS) as Tool[]).filter((t) => t.name.startsWith('agit_'));
const names = (a: Agent) => tools(a).map((t) => t.name);
const kindsOf = (a: Agent, name: string) => tools(a).find((t) => t.name === name)?.input_schema?.properties.kind?.enum ?? null;

describe('누가 무엇을 맡는가 — 빈틈 · 겹침 없이', () => {
  it('지급 구분 · 아지트 글 구분은 담당 하나씩 · 기성관리는 하나만', () => {
    for (const k of PAYOUT_KINDS) expect(SETTLE_DESKS.filter((d) => d.payout.includes(k)), k).toHaveLength(1);
    for (const k of AGIT_POST_KINDS) expect(SETTLE_DESKS.filter((d) => (d.agit as readonly string[]).includes(k)), k).toHaveLength(1);
    expect(SETTLE_DESKS.filter((d) => d.receivables)).toHaveLength(1);
    /* 지급 구분의 글은 그 지급을 맡은 담당이 올린다 */
    for (const d of SETTLE_DESKS) for (const k of d.payout) expect(d.agit).toContain(k);
  });

  it('한백의 몫 — 영업비 · 기성관리 · 위탁운영수수료 · 패스스루 / 시공비는 시공비 담당', () => {
    expect(deskOfAgitKind('영업비').id).toBe(SETTLE_MAIN);
    expect(deskOfAgitKind('위탁운영수수료').id).toBe(SETTLE_MAIN);
    expect(deskOfAgitKind('패스스루').id).toBe(SETTLE_MAIN);
    expect(deskOfAgitKind('시공비').id).toBe(SETTLE_CONS);
    expect(settleDeskOf(MAIN)?.receivables).toBe(true);
    expect(settleDeskOf(CONS)?.receivables).toBe(false);
  });

  it('메일 · 아지트 계정은 담당마다 따로 — 영업비 및 기타는 그전의 줄을 그대로 쓴다', () => {
    const [main, cons] = [settleDeskOf(MAIN), settleDeskOf(CONS)];
    expect(main?.agitHook.id).toBe('agit');
    expect(main?.mailBox).toBeNull();   // 전기차 팀의 메일(운영사 담당과 같이 쓴다)
    expect(cons?.agitHook.id).not.toBe('agit');
    expect(cons?.mailBox?.id).toBeTruthy();
    expect(new Set(SETTLE_DESKS.map((d) => d.agitHook.id)).size).toBe(SETTLE_DESKS.length);
  });

  it('정산 담당이 아니면 자리가 없다 — 태양광 정산 담당 · 운영사 담당', () => {
    expect(settleDeskOf(SOLAR)).toBeNull();
    expect(settleDeskOf(NICE)).toBeNull();
    expect(deskOfHook(undefined).id).toBe(SETTLE_MAIN);   // 옛 부름(agent 없이) — 영업비 및 기타
    expect(deskOfHook('settlement-cons').id).toBe(SETTLE_CONS);
    expect(() => deskOfHook('op-nice')).toThrow('아지트 계정은 정산 담당만 연결합니다.');
    expect(deskScreen(settleDeskOf(CONS)!)).toBe('시공비 정산 담당 화면');
  });
});

describe('도구 — 맡은 구분만', () => {
  it('영업비 및 기타 — 글 짓기(영업비만이라 kind 없음) · 올리기(셋) · 위탁운영수수료 · 패스스루', () => {
    expect(names(MAIN)).toEqual(['agit_post', 'agit_publish', 'agit_fee_post', 'agit_passthru_post']);
    expect(kindsOf(MAIN, 'agit_post')).toBeNull();
    expect(kindsOf(MAIN, 'agit_publish')).toEqual(['영업비', '위탁운영수수료', '패스스루']);
  });

  it('시공비 — 시공비 글 짓기 · 올리기만, 고를 구분이 없다', () => {
    expect(names(CONS)).toEqual(['agit_post', 'agit_publish']);
    expect(kindsOf(CONS, 'agit_post')).toBeNull();
    expect(kindsOf(CONS, 'agit_publish')).toBeNull();
    const post = tools(CONS).find((t) => t.name === 'agit_post') as unknown as { description: string };
    expect(post.description).toContain('아지트 열린구매 시공비 글 초안');
  });

  it('태양광 정산 · 운영사 담당은 아지트 도구가 없다', () => {
    expect(names(SOLAR)).toEqual([]);
    expect(names(NICE)).toEqual([]);
  });
});

describe('일의 말 — 맡은 것만 적고, 다른 담당의 일은 그 담당 화면으로', () => {
  const main = settlementRoleOf(MAIN);
  const cons = settlementRoleOf(CONS);

  it('영업비 및 기타 — 기성관리 · 지급 · 열린구매(위탁운영수수료 · 패스스루 · 예비 길까지)', () => {
    expect(main).toContain('영업비 및 기타 정산을 맡는다.');
    expect(main).toContain('시공비 정산 담당이 시공비 지급 · 아지트 시공비 글을 맡는다.');
    expect(main).toContain('\n1) 기성관리:');
    expect(main).toContain('\n2) 지급관리: 협력사에게 줄 영업비');
    expect(main).toContain('\n3) 열린구매:');
    expect(main).toContain('★플러그링크 위탁운영수수료 글★');
    expect(main).toContain('★플러그링크 패스스루 집행 글★');
    expect(main).toContain('예비 길 — Claude Code 에');
    expect(main).toContain('이 담당 화면의 「아지트 계정」에 연결한 로그인');
    expect(main).not.toContain('한백의 아지트 계정');
  });

  it('시공비 — 지급 · 열린구매만, 기성 · 위탁운영수수료 · 패스스루 · 예비 길은 없다', () => {
    expect(cons).toContain('시공비 정산을 맡는다.');
    expect(cons).toContain('영업비 및 기타 정산 담당이 기성관리 · 영업비 지급 · 아지트 영업비 · 위탁운영수수료 · 패스스루 글을 맡는다.');
    expect(cons).toContain('\n1) 지급관리: 협력사에게 줄 시공비');
    expect(cons).toContain('\n2) 열린구매:');
    expect(cons).toContain('시공비 글은 영업비 글과 모양이 같고');
    expect(cons).toContain('agit_post(결제일)로 그날의 시공비 글 초안');
    expect(cons).not.toContain('기성관리:');
    expect(cons).not.toContain('위탁운영수수료 글★');
    expect(cons).not.toContain('패스스루 집행 글★');
    expect(cons).not.toContain('Claude Code 에');   // 예비 길은 한백의 맥 창 하나 — 다른 사람의 글을 그 이름으로 올리지 않는다
    expect(cons).not.toContain('(한 구분만이면 kind)');
  });

  it('현황 줄 — 맡은 일', () => {
    expect(roleLineOf(MAIN)).toBe('기성 수금 · 영업비 지급 · 열린구매 · 위탁운영수수료 · 패스스루');
    expect(roleLineOf(CONS)).toBe('시공비 지급 · 열린구매');
    expect(roleLineOf(SOLAR)).toBe('기성 수금 · 협력사 지급 · 열린구매');
  });
});
