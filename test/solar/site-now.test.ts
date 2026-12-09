/**
 * 태양광 현장의 「지금 상황」 — 확인할 날의 판정 · 말 (lib/solar/site-now · 2026-12-10). 올리기 · 내리기의 문은 test/db/solar-notes.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { agoLabel, cleanDue, dueStateOf } from '@/lib/solar/site-now';

describe('cleanDue — 확인할 날', () => {
  it('비우면 null — 확인할 날은 골라도 되고 비워도 된다', () => {
    for (const v of [null, undefined, '', '  ']) expect(cleanDue(v, '2026-12-10')).toBeNull();
  });
  it('오늘부터 — 지난 날은 막는다', () => {
    expect(cleanDue('2026-12-10', '2026-12-10')).toBe('2026-12-10');
    expect(cleanDue(' 2027-01-05 ', '2026-12-10')).toBe('2027-01-05');
    expect(() => cleanDue('2026-12-09', '2026-12-10')).toThrow('오늘(2026-12-10)부터');
  });
  it('없는 날 · 날짜가 아닌 것은 막는다(던지지 않고 우리 말로)', () => {
    for (const v of ['2026-02-30', '2026-13-01', '12/15', 20261215, '내일']) expect(() => cleanDue(v, '2026-12-10')).toThrow('YYYY-MM-DD');
  });
});

describe('dueStateOf — 지남 · 오늘 · 앞으로', () => {
  it('날이 없으면 null', () => expect(dueStateOf(null, '2026-12-10')).toBeNull());
  it('오늘보다 앞이면 지남, 같으면 오늘, 뒤면 앞으로', () => {
    expect(dueStateOf('2026-12-09', '2026-12-10')).toBe('late');
    expect(dueStateOf('2026-12-10', '2026-12-10')).toBe('today');
    expect(dueStateOf('2026-12-11', '2026-12-10')).toBe('later');
  });
});

describe('agoLabel — 글을 남긴 지', () => {
  // 한국 시각 2026-12-10 10:00
  const now = new Date('2026-12-10T01:00:00Z');
  it('같은 날이면 「오늘」, 아니면 「N일 전」(보드 머리의 「N일 경과」와 말을 가른다)', () => {
    expect(agoLabel('2026-12-10 08:30', now)).toBe('오늘');
    expect(agoLabel('2026-12-08 23:59', now)).toBe('2일 전');
  });
});
