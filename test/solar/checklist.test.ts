/**
 * 태양광 상담 · 실사 체크리스트 (2026-12-10 한백 — 막는 곳은 「제안」 하나 · 상담은 담당 협력사 · 실사는 실사 협력사 · 플랫폼 상관없이 다 ·
 * 증빙은 계약서와 같이 · 2026-12-11 실사 일곱 — 지붕 다섯은 지붕형에만). 답 하나를 고치는 규칙과 남은 수 — 저장소의 문은
 * test/db/solar-progress.test.ts.
 */
import { describe, expect, it } from 'vitest';
import {
  answered, answerText, CHECK_ITEMS, CHECK_SIDE, checkGate, checkInputOf, checkLock, checkPatch, CLASH_RULES, clashesOf, fits, flagsOf, itemNo, itemsOf,
  missingOf, type Checklist,
} from '@/lib/solar/checklist';

const WHO = { by: 'ecoelec', at: '2026-12-10' };
const open = { kind: 'roof' as const, checklist: {} as Checklist, proposedAt: null, handedAt: null };
const full: Checklist = Object.fromEntries(
  CHECK_ITEMS.map((i) => [i.key, { answer: i.options[0].label, note: i.options[0].note ? '메모' : null, by: 'x', at: '2026-12-01' }]),
);

describe('항목', () => {
  it('지붕형 열아홉 — 상담 12개(담당 협력사 · 실사 전에) · 실사 7개(실사 협력사), 번호는 그 차례 · 열쇠와 선택지가 겹치지 않는다', () => {
    expect(CHECK_ITEMS.length).toBe(19);
    expect(itemsOf('roof').length).toBe(19);
    expect(itemsOf('roof', 'consult').length).toBe(12);
    // 2026-12-11 사용자가 고른 일곱 — 지붕 다섯(재질 · 상태 · 구조 · 누수 · 지붕 위 설비) · 전기 둘(한전 연계 · 전기 설비 자리)
    expect(itemsOf('roof', 'survey').map((i) => i.key)).toEqual(['roofType', 'roof', 'structure', 'leak', 'rooftop', 'grid', 'elecSpace']);
    // 상담이 먼저 — 번호가 화면 · 대화의 「3번」이다. 의사결정은 9번 그대로, 실사는 13번부터
    expect(CHECK_ITEMS.map((i) => i.group)).toEqual([...Array(12).fill('consult'), ...Array(7).fill('survey')]);
    expect(itemNo(CHECK_ITEMS.find((i) => i.key === 'decision')!, 'roof')).toBe(9);
    expect(itemNo(itemsOf('roof', 'survey')[0], 'roof')).toBe(13);
    expect(new Set(CHECK_ITEMS.map((i) => i.key)).size).toBe(19);
    for (const i of CHECK_ITEMS) expect(new Set(i.options.map((o) => o.label)).size).toBe(i.options.length);
    expect(CHECK_SIDE).toEqual({ consult: 'owner', survey: 'surveyor' });
  });

  it('걸리는 답(노랑 · 빨강)은 무엇을 확인할지를 갖고, 통과 · 판정 없는 답은 갖지 않는다 — 「확인 필요」만으로는 할 일을 모른다', () => {
    for (const i of CHECK_ITEMS)
      for (const o of i.options) {
        const flagged = o.tone === 'warn' || o.tone === 'stop';
        expect(!!o.check?.trim(), `${i.key} · ${o.label}`).toBe(flagged);
      }
  });

  it('지상형 열넷 — 지붕 다섯이 빠지고 번호는 그 현장에 서는 것만 센다', () => {
    expect(itemsOf('ground').length).toBe(14);
    expect(itemsOf('ground', 'consult').length).toBe(12);
    expect(itemsOf('ground', 'survey').map((i) => i.key)).toEqual(['grid', 'elecSpace']);
    const grid = CHECK_ITEMS.find((i) => i.key === 'grid')!;
    expect(itemNo(grid, 'roof')).toBe(18);
    expect(itemNo(grid, 'ground')).toBe(13);
    expect(fits(CHECK_ITEMS.find((i) => i.key === 'roof')!, 'ground')).toBe(false);
    expect(fits(grid, 'ground')).toBe(true);
    // 상담은 형태와 상관없이 다 선다
    for (const i of itemsOf('roof', 'consult')) expect(fits(i, 'ground')).toBe(true);
  });

  it('남은 수 — 그 형태에 서는 항목 중 지금 선택지에 있는 답만 센다(옛 이름의 답은 다시 묻는다)', () => {
    expect(missingOf({}, 'roof').length).toBe(19);
    expect(missingOf({}, 'ground').length).toBe(14);
    expect(missingOf(full, 'roof')).toEqual([]);
    expect(missingOf({}, 'roof', 'survey').length).toBe(7);
    expect(missingOf({}, 'ground', 'survey').length).toBe(2);
    const stale: Checklist = { ...full, roof: { answer: '아주 좋음', note: null, by: 'x', at: '2026-12-01' } };
    expect(answered(stale, CHECK_ITEMS.find((i) => i.key === 'roof')!)).toBe(false);
    expect(missingOf(stale, 'roof').map((i) => i.key)).toEqual(['roof']);
    // 지상형에는 지붕 상태가 없다 — 남은 것이 아니다
    expect(missingOf(stale, 'ground')).toEqual([]);
    // 지붕 상태의 「슬레이트」는 지붕 재질로 옮겼다(migrations/0153) — 지붕 상태에 남은 그 답은 다시 묻는다
    const slate: Checklist = { ...full, roof: { answer: '슬레이트', note: null, by: 'x', at: '2026-12-01' } };
    expect(missingOf(slate, 'roof').map((i) => i.key)).toEqual(['roof']);
  });

  it('제안을 막는 말 — 단추 이름이 남은 수를 말한다 · 다 차면 null', () => {
    expect(checkGate({}, 'roof')).toBe('체크리스트 19개 남음 — 제안 불가');
    expect(checkGate(null, 'ground')).toBe('체크리스트 14개 남음 — 제안 불가');
    expect(checkGate(full, 'roof')).toBeNull();
    // 지상형은 지붕 다섯 없이도 찬다
    const noRoof = Object.fromEntries(Object.entries(full).filter(([k]) => fits(CHECK_ITEMS.find((i) => i.key === k)!, 'ground')));
    expect(checkGate(noRoof, 'ground')).toBeNull();
    expect(checkGate(noRoof, 'roof')).toBe('체크리스트 5개 남음 — 제안 불가');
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
    expect(() => checkPatch(open, { key: 'roof', answer: '좋음', note: null }, WHO)).toThrow('양호 · 보수 필요');
  });

  it('그 형태에 없는 항목은 고칠 수 없다 — 지상형에 지붕 항목', () => {
    const ground = { ...open, kind: 'ground' as const };
    expect(() => checkPatch(ground, { key: 'roofType', answer: '철근콘크리트', note: null }, WHO)).toThrow('지상형 현장에는 없는 항목');
    expect(checkPatch(ground, { key: 'grid', answer: '가까운 전주 있음', note: '전주 OO 20m' }, WHO)!.grid?.answer).toBe('가까운 전주 있음');
    // 한전 연계는 어느 답이든 어디서 · 얼마나인지 적는다
    expect(() => checkPatch(ground, { key: 'grid', answer: '지중 인입 필요', note: null }, WHO)).toThrow('어디서 · 거리');
  });

  it('지우기는 제안 전까지 — 제안 뒤에는 다른 답으로만 · 사업자 접수 뒤에는 잠긴다', () => {
    const one = checkPatch(open, { key: 'drawing', answer: '없음', note: null }, WHO)!;
    expect(checkPatch({ ...open, checklist: one }, { key: 'drawing', answer: null, note: null }, WHO)).toEqual({});
    expect(checkPatch(open, { key: 'drawing', answer: null, note: null }, WHO)).toBeNull();
    const proposed = { kind: 'roof' as const, checklist: full, proposedAt: '2026-12-09', handedAt: null };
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
    expect(flagsOf(list, 'roof', 'consult')).toEqual([
      { key: 'collective', text: '집합건물', tone: 'warn' },
      { key: 'encumbrance', text: '근저당 등 있음', tone: 'warn' },
      { key: 'guarantee', text: '보증 불가', tone: 'stop' },
    ]);
  });
  it('묶음마다 — 실사 답은 실사 묶음에만', () => {
    const list: Checklist = { roof: ans('보수 필요', '동측 누수'), encumbrance: ans('있음', 'x') };
    expect(flagsOf(list, 'roof', 'survey')).toEqual([{ key: 'roof', text: '지붕 보수 필요', tone: 'warn' }]);
  });
  it('실사 일곱의 걸리는 답 — 짧은 이름 + 답, 고르는 값(철근콘크리트 · 피해서 배치)은 안 선다', () => {
    const list: Checklist = {
      roofType: ans('슬레이트'),
      structure: ans('있음', '동측 처짐'),
      leak: ans('없음'),
      rooftop: ans('피해서 배치'),
      grid: ans('전주 신설 필요', '정문 앞 40m'),
      elecSpace: ans('협의 필요', '주차장 옆'),
    };
    expect(flagsOf(list, 'roof', 'survey').map((f) => f.text)).toEqual(['지붕 재질 슬레이트', '구조 이상 있음', '한전 연계 전주 신설 필요', '전기 설비 자리 협의 필요']);
    // 지상형에는 지붕 답이 적혀 있어도(형태를 바꾼 현장) 서지 않는다
    expect(flagsOf(list, 'ground', 'survey').map((f) => f.text)).toEqual(['한전 연계 전주 신설 필요', '전기 설비 자리 협의 필요']);
  });
  it('통과하는 답 · 빈 답 · 지금 선택지에 없는 답은 안 선다', () => {
    expect(flagsOf(full, 'roof', 'consult')).toEqual([]);
    expect(flagsOf({ roof: ans('옛 선택지') }, 'roof', 'survey')).toEqual([]);
    expect(flagsOf(null, 'roof', 'survey')).toEqual([]);
  });
  it('항목마다 짧은 이름이 있다', () => {
    for (const i of CHECK_ITEMS) expect(i.short.trim()).not.toBe('');
  });
});

describe('clashesOf — 어긋나는 답 (2026-12-10 「어긋난 답 짚기」)', () => {
  const ans = (answer: string, note: string | null = null) => ({ answer, note, by: 'x', at: '2026-12-10' });
  it('의사결정 「필요 없음」인데 집합건물 · 법인 · 비영리법인이면 의사결정 줄에 상대 번호와 확인할 것', () => {
    expect(clashesOf({ collective: ans('집합건물'), decision: ans('필요 없음') }, 'roof')).toEqual([
      { key: 'decision', other: 'collective', text: '4번 집합건물 — 관리단 결의 확인' },
    ]);
    expect(clashesOf({ lessorType: ans('법인'), decision: ans('필요 없음') }, 'roof')).toEqual([
      { key: 'decision', other: 'lessorType', text: '1번 법인 — 정관 · 이사회 확인' },
    ]);
    expect(clashesOf({ lessorType: ans('비영리법인'), collective: ans('집합건물'), decision: ans('필요 없음') }, 'roof').map((c) => c.text)).toEqual([
      '4번 집합건물 — 관리단 결의 확인',
      '1번 비영리법인 — 주무관청 허가 확인',
    ]);
  });
  it('의사결정을 확보 · 진행 중이면, 개인 · 개인사업자 · 집합건물 아님이면, 한쪽이 비었으면 어긋남이 없다', () => {
    expect(clashesOf({ collective: ans('집합건물'), decision: ans('확보함', '관리단 결의 11/30') }, 'roof')).toEqual([]);
    expect(clashesOf({ lessorType: ans('개인사업자'), collective: ans('아님'), decision: ans('필요 없음') }, 'roof')).toEqual([]);
    expect(clashesOf({ collective: ans('집합건물') }, 'roof')).toEqual([]);
    expect(clashesOf({ decision: ans('필요 없음') }, 'roof')).toEqual([]);
    expect(clashesOf(null, 'roof')).toEqual([]);
    expect(clashesOf(full, 'roof')).toEqual([]);
  });
  it('지금 선택지에 없는 옛 답은 견주지 않는다', () => {
    expect(clashesOf({ collective: ans('집합'), decision: ans('필요 없음') }, 'roof')).toEqual([]);
  });
  it('접힌 한 줄에는 그 줄이 든 묶음(의사결정 — 상담)에만 「의사결정 · 4번과 어긋남」', () => {
    const list: Checklist = { collective: ans('집합건물'), decision: ans('필요 없음') };
    expect(flagsOf(list, 'roof', 'consult')).toEqual([
      { key: 'collective', text: '집합건물', tone: 'warn' },
      { key: 'decision:collective', text: '의사결정 · 4번과 어긋남', tone: 'warn' },
    ]);
    expect(flagsOf(list, 'roof', 'survey')).toEqual([]);
  });
  it('규칙이 가리키는 항목 · 선택지가 다 있다(선택지 이름을 바꾸면 규칙이 소리 없이 죽는다)', () => {
    for (const [key, answer] of CLASH_RULES.flatMap((r) => [[r.at, r.is], [r.other, r.otherIs]])) {
      const item = CHECK_ITEMS.find((i) => i.key === key);
      expect(item?.options.some((o) => o.label === answer), `${key} · ${answer}`).toBe(true);
    }
  });
});
