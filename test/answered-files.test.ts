/**
 * 판독 답의 서류 목록 고르기(lib/answered-files) — 모르는 종류 이름이 오면 그 서류가 칸을 못 찾아 어디에도 안 올라갔고,
 * 모양이 틀린 줄은 접수를 넘어뜨렸다(2026-12-03).
 */
import { describe, expect, it } from 'vitest';
import { categoryOfAnswer, cleanAnsweredFiles, cposOfAnswer } from '@/lib/answered-files';

describe('categoryOfAnswer — 가까운 이름은 그 종류, 정할 수 없으면 null', () => {
  it.each([
    ['계약서', '계약서'],
    ['사업자 등록증', '사업자등록증'],
    ['사업자등록증 사본', '사업자등록증'],
    ['k-apt 스크린샷', 'K-apt 스크린샷'],
    ['설치신청서', '전기차충전시설 설치신청서'],
    ['건축물대장(표제부)', '건축물대장'],
    ['기설치 증빙', '기설치 증빙자료'],
    ['기타 서류', '기타'],
  ])('「%s」 → %s', (answer, category) => {
    expect(categoryOfAnswer(answer)).toBe(category);
  });

  it.each([['회의록'], ['운영사 공문'], ['서'], [''], [null], [3]])('「%s」는 정하지 않는다', (answer) => {
    expect(categoryOfAnswer(answer)).toBeNull();
  });
});

describe('cleanAnsweredFiles', () => {
  it('모르는 종류는 「기타」로 받고 판독이 적은 이름을 제목으로 남긴다 — 그전에는 어느 칸에도 안 올라갔다', () => {
    const { files, unknown } = cleanAnsweredFiles([
      { originalName: '묶음.pdf', category: '회의록', date: '20260401', pages: [1, 2] },
      { originalName: '묶음.pdf', category: '운영사 공문', title: '협조 요청', date: '20260402', pages: [3] },
    ]);
    expect(files).toEqual([
      { originalName: '묶음.pdf', category: '기타', date: '20260401', pages: [1, 2], title: '회의록' },
      { originalName: '묶음.pdf', category: '기타', date: '20260402', pages: [3], title: '협조 요청' },
    ]);
    expect(unknown).toEqual(['회의록', '운영사 공문']);
  });

  it('파일 이름이 없는 줄은 버리고, 목록이 배열이 아니면 빈 목록 — 접수를 넘어뜨리지 않는다', () => {
    expect(cleanAnsweredFiles({ originalName: 'a.pdf' })).toEqual({ files: [], dropped: 0, unknown: [] });
    const { files, dropped } = cleanAnsweredFiles([
      null, 'a.pdf', { category: '계약서' }, { originalName: 7, category: '계약서' }, { originalName: '계약.pdf', category: '계약서' },
    ]);
    expect(files.map((f) => f.originalName)).toEqual(['계약.pdf']);
    expect(dropped).toBe(4);
  });

  it('쪽 번호는 숫자 · 「3」 · 「3-5」를 받는다 — 나머지는 떼기 전에 lib/split-plan 이 고른다', () => {
    const [f] = cleanAnsweredFiles([{ originalName: 'a.pdf', category: '사진대지', pages: [1, '2', '4-6', 'x', null, 2.5] }]).files;
    expect(f.pages).toEqual([1, 2, 4, 5, 6, 2.5]);
    const [g] = cleanAnsweredFiles([{ originalName: 'a.pdf', category: '사진대지', pages: '1-3' }]).files;
    expect(g.pages).toBeUndefined();
  });

  it('날짜 · 제목 · 용도는 글자만 — 빈 값은 싣지 않는다', () => {
    const [f] = cleanAnsweredFiles([{ originalName: 'a.pdf', category: '건축물대장', date: 20260401, title: ' ', stamp: '열람용' }]).files;
    expect(f).toEqual({ originalName: 'a.pdf', category: '건축물대장', date: '20260401', stamp: '열람용' });
  });
});

describe('cposOfAnswer — 운영사는 배열로', () => {
  it('글 하나로 와도 글자로 펼치지 않는다', () => {
    expect(cposOfAnswer(['플러그링크', ' SK일렉링크 ', '플러그링크', 3, ''])).toEqual(['플러그링크', 'SK일렉링크']);
    expect(cposOfAnswer('플러그링크')).toEqual(['플러그링크']);
    expect(cposOfAnswer('SK일렉링크, 플러그링크')).toEqual(['SK일렉링크', '플러그링크']);
    expect(cposOfAnswer(null)).toEqual([]);
  });
});
