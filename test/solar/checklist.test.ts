/**
 * 태양광 상담 · 실사 체크리스트 (2026-12-10 한백 — 항목 13개 그대로 · 막는 곳은 「제안」 하나 · 상담은 담당 협력사 · 실사는 실사 협력사 ·
 * 플랫폼 상관없이 다 · 증빙은 계약서와 같이). 답 하나를 고치는 규칙과 남은 수 — 저장소의 문은 test/db/solar-progress.test.ts.
 */
import { describe, expect, it } from 'vitest';
import {
  answered, answerText, CHECK_ITEMS, CHECK_SIDE, checkGate, checkInputOf, checkLock, checkPatch, flagsOf, itemNo, itemsOf, missingOf,
  type Checklist,
} from '@/lib/solar/checklist';

const WHO = { by: 'ecoelec', at: '2026-12-10' };
const open = { checklist: {} as Checklist, proposedAt: null, handedAt: null };
const full: Checklist = Object.fromEntries(
  CHECK_ITEMS.map((i) => [i.key, { answer: i.options[0].label, note: i.options[0].note ? '메모' : null, by: 'x', at: '2026-12-01' }]),
);

describe('항목', () => {
  it('열셋 — 상담 7개(담당 협력사) · 실사 6개(실사 협력사), 번호는 그 차례 · 열쇠와 선택지가 겹치지 않는다', () => {
    expect(CHECK_ITEMS.length).toBe(13);
    expect(itemsOf('consult').length).toBe(7);
    expect(itemsOf('survey').length).toBe(6);
    // 상담이 먼저 — 번호가 화면 · 대화의 「3번」이다
    expect(CHECK_ITEMS.map((i) => i.group)).toEqual([...Array(7).fill('consult'), ...Array(6).fill('survey')]);
    expect(itemNo(itemsOf('survey')[0])).toBe(8);
    expect(new Set(CHECK_ITEMS.map((i) => i.key)).size).toBe(13);
    for (const i of CHECK_ITEMS) expect(new Set(i.options.map((o) => o.label)).size).toBe(i.options.length);
    expect(CHECK_SIDE).toEqual({ consult: 'owner', survey: 'surveyor' });
  });

  it('남은 수 — 지금 선택지에 있는 답만 센다(옛 이름의 답은 다시 묻는다)', () => {
    expect(missingOf({}).length).toBe(13);
    expect(missingOf(full)).toEqual([]);
    expect(missingOf({}, 'survey').length).toBe(6);
    const stale: Checklist = { ...full, roof: { answer: '아주 좋음', note: null, by: 'x', at: '2026-12-01' } };
    expect(answered(stale, CHECK_ITEMS.find((i) => i.key === 'roof')!)).toBe(false);
    expect(missingOf(stale).map((i) => i.key)).toEqual(['roof']);
  });

  it('제안을 막는 말 — 단추 이름이 남은 수를 말한다 · 다 차면 null', () => {
    expect(checkGate({})).toBe('체크리스트 13개 남음 — 제안 불가');
    expect(checkGate(null)).toBe('체크리스트 13개 남음 — 제안 불가');
    expect(checkGate(full)).toBeNull();
  });
});

describe('답 하나 고치기', () => {
  it('고르면 적힌다 · 누가 · 언제가 같이 남는다 · 같은 답이면 바뀐 것 없음', () => {
    const next = checkPatch(open, { key: 'collective', answer: '집합건물', note: null }, WHO)!;
    expect(next.collective).toEqual({ answer: '집합건물', note: null, by: 'ecoelec', at: '2026-12-10' });
    expect(checkPatch({ ...open, checklist: next }, { key: 'collective', answer: '집합건물', note: null }, WHO)).toBeNull();
  });

  it('메모 칸이 있는 답은 메모가 필수 · 칸이 없는 답으로 바꾸면 메모는 걷힌다 · 200자까지', () => {
    expect(() => checkPatch(open, { key: 'encumbrance', answer: '있음', note: null }, WHO)).toThrow('무엇이 있는지');
    const had = checkPatch(open, { key: 'encumbrance', answer: '있음', note: '근저당' }, WHO)!;
    expect(answerText(had.encumbrance)).toBe('있음 · 근저당');
    expect(checkPatch({ ...open, checklist: had }, { key: 'encumbrance', answer: '없음', note: '근저당' }, WHO)!.encumbrance?.note).toBeNull();
    expect(() => checkPatch(open, { key: 'encumbrance', answer: '있음', note: 'x'.repeat(201) }, WHO)).toThrow('200자');
    // 메모만 고쳐도 바뀐 것이다
    expect(checkPatch({ ...open, checklist: had }, { key: 'encumbrance', answer: '있음', note: '근저당 · 가압류' }, WHO)).not.toBeNull();
  });

  it('없는 항목 · 없는 답은 그 까닭으로', () => {
    expect(() => checkPatch(open, { key: 'nope', answer: '있음', note: null }, WHO)).toThrow('항목을 찾지 못했습니다');
    expect(() => checkPatch(open, { key: 'roof', answer: '좋음', note: null }, WHO)).toThrow('양호 · 보수 필요 · 슬레이트');
  });

  it('지우기는 제안 전까지 — 제안 뒤에는 다른 답으로만 · 사업자 접수 뒤에는 잠긴다', () => {
    const one = checkPatch(open, { key: 'drawing', answer: '없음', note: null }, WHO)!;
    expect(checkPatch({ ...open, checklist: one }, { key: 'drawing', answer: null, note: null }, WHO)).toEqual({});
    expect(checkPatch(open, { key: 'drawing', answer: null, note: null }, WHO)).toBeNull();
    const proposed = { checklist: full, proposedAt: '2026-12-09', handedAt: null };
    expect(() => checkPatch(proposed, { key: 'drawing', answer: null, note: null }, WHO)).toThrow('제안 뒤에는 답을 지울 수 없습니다');
    expect(checkPatch(proposed, { key: 'decision', answer: '진행 중', note: '관리단 집회 12월 20일' }, WHO)!.decision?.answer).toBe('진행 중');
    const handed = { ...proposed, handedAt: '2026-12-10' };
    expect(checkLock(handed)).toBe('사업자 접수 뒤 잠김');
    expect(checkLock(proposed)).toBeNull();
    expect(() => checkPatch(handed, { key: 'drawing', answer: '있음', note: null }, WHO)).toThrow('사업자 접수를 먼저 무릅니다');
  });

  it('본문 모양 — 항목 열쇠는 있어야 하고 답 · 메모는 글자 · 빈 글은 null', () => {
    expect(checkInputOf({ key: 'roof', answer: ' 양호 ', note: '' })).toEqual({ key: 'roof', answer: '양호', note: null });
    expect(checkInputOf({ key: 'roof', answer: null })).toEqual({ key: 'roof', answer: null, note: null });
    expect(() => checkInputOf({ key: 'x', answer: '양호' })).toThrow('항목');
    expect(() => checkInputOf({ key: 'roof', answer: 3 })).toThrow('글자');
    expect(() => checkInputOf(null)).toThrow('항목');
  });
});

describe('flagsOf — 접힌 구간의 꼬리표 (2026-12-10)', () => {
  const ans = (answer: string, note: string | null = null) => ({ answer, note, by: 'x', at: '2026-12-10' });
  it('걸리는 답(노랑 · 빨강)만 「짧은 이름 + 답」으로, 답이 곧 이름이면 답만', () => {
    const list: Checklist = {
      lessorType: ans('법인'),
      collective: ans('집합건물'),
      encumbrance: ans('있음', '근저당 1건'),
      guarantee: ans('불가'),
      plan20: ans('없음'),
    };
    expect(flagsOf(list, 'consult')).toEqual([
      { key: 'collective', text: '집합건물', tone: 'warn' },
      { key: 'encumbrance', text: '근저당 등 있음', tone: 'warn' },
      { key: 'guarantee', text: '보증 불가', tone: 'stop' },
    ]);
  });
  it('묶음마다 — 실사 답은 실사 묶음에만', () => {
    const list: Checklist = { roof: ans('보수 필요', '동측 누수'), encumbrance: ans('있음', 'x') };
    expect(flagsOf(list, 'survey')).toEqual([{ key: 'roof', text: '지붕 보수 필요', tone: 'warn' }]);
  });
  it('통과하는 답 · 빈 답 · 지금 선택지에 없는 답은 안 선다', () => {
    expect(flagsOf(full, 'consult')).toEqual([]);
    expect(flagsOf({ roof: ans('옛 선택지') }, 'survey')).toEqual([]);
    expect(flagsOf(null, 'survey')).toEqual([]);
  });
  it('항목마다 짧은 이름이 있다', () => {
    for (const i of CHECK_ITEMS) expect(i.short.trim()).not.toBe('');
  });
});
