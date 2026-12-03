/**
 * 판독의 쪽 번호를 믿기 전에 고르기(lib/split-plan) · 고른 대로 떼기(lib/notion buildUploadItems).
 *
 * 판독은 쪽 번호를 빠뜨리거나 없는 쪽을 적는다. 그전에는 빠진 쪽이 올라간 서류 어디에도 없었고(소리 없이 사라짐),
 * 쪽을 못 받은 서류는 파일 전체가 그 칸에 한 벌 더 올라갔다.
 */
import { describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { planSplit } from '@/lib/split-plan';
import { buildUploadItems } from '@/lib/notion';
import type { ClassifiedFileInfo, ExtractedMetadata, FileCategory } from '@/types/intake';
import { contentsOf, lockPdf, plainPdf } from './pdf-lock-kit';

const info = (category: FileCategory, pages?: number[]): ClassifiedFileInfo =>
  ({ originalName: '묶음.pdf', category, date: '', ...(pages ? { pages } : {}) });
const shape = (plan: ReturnType<typeof planSplit>) => plan.groups.map((g) => [g.info.category, g.pages]);

describe('planSplit — 모든 쪽은 어딘가에, 떼지 못한 서류는 말한다', () => {
  it('판독이 쪽을 다 적었으면 그대로', () => {
    const plan = planSplit('묶음.pdf', [info('계약서', [1, 2]), info('합의서', [3])], 3);
    expect(shape(plan)).toEqual([['계약서', [1, 2]], ['합의서', [3]]]);
    expect(plan.notes).toEqual([]);
  });

  it('없는 쪽 · 겹친 쪽 · 뒤섞인 차례를 고른다', () => {
    const plan = planSplit('묶음.pdf', [info('계약서', [2, 1, 1, 0, 9, 1.5]), info('합의서', [3])], 3);
    expect(shape(plan)).toEqual([['계약서', [1, 2]], ['합의서', [3]]]);
  });

  it('떼지 않는 종류는 처음 나온 자리에서 하나로 — 쪽은 차례대로 · 한 번씩', () => {
    const plan = planSplit('묶음.pdf', [
      info('계약서', [3, 4]), info('합의서', [1]), info('계약서', [2, 3]),
    ], 4);
    expect(shape(plan)).toEqual([['계약서', [2, 3, 4]], ['합의서', [1]]]);
  });

  it('쪽을 못 받은 서류가 하나고 남은 쪽이 한 덩이면 그 서류의 것 — 말하지 않는다', () => {
    const plan = planSplit('묶음.pdf', [info('계약서', [1, 2]), info('사진대지'), info('합의서', [6])], 6);
    expect(shape(plan)).toEqual([['계약서', [1, 2]], ['사진대지', [3, 4, 5]], ['합의서', [6]]]);
    expect(plan.notes).toEqual([]);
  });

  it('★어느 서류에도 없는 쪽은 앞 쪽의 서류에 붙이고 말한다★ — 그전에는 사라졌다', () => {
    const plan = planSplit('묶음.pdf', [info('계약서', [2, 3]), info('사진대지', [5])], 7);
    expect(shape(plan)).toEqual([['계약서', [1, 2, 3, 4]], ['사진대지', [5, 6, 7]]]);
    expect(plan.notes).toEqual([{
      file: '묶음.pdf',
      message: '「묶음.pdf」 1 · 4 · 6 · 7쪽 — 판독이 어느 서류인지 답하지 않아 앞 서류(계약서 · 사진대지)에 붙였습니다.',
    }]);
  });

  it('남은 쪽이 이어지지 않으면 쪽을 못 받은 서류에 몰지 않는다 — 앞 서류에 붙이고 그 서류는 떼지 못했다고 말한다', () => {
    const plan = planSplit('묶음.pdf', [info('계약서', [3, 4]), info('입주자대표회의 회의록')], 6);
    expect(shape(plan)).toEqual([['계약서', [1, 2, 3, 4, 5, 6]]]);
    expect(plan.notes.map((n) => n.category)).toEqual(['계약서', '입주자대표회의 회의록']);
    expect(plan.notes[1].message).toContain('「묶음.pdf」의 「입주자대표회의 회의록」 — 판독이 쪽을 적지 않아 따로 떼지 못했습니다');
  });

  it('남은 쪽이 없는데 쪽을 못 받은 서류 — ★파일 전체를 한 벌 더 올리지 않고★ 말한다', () => {
    const plan = planSplit('묶음.pdf', [info('계약서', [1, 2, 3]), info('입주자대표회의 회의록')], 3);
    expect(shape(plan)).toEqual([['계약서', [1, 2, 3]]]);
    expect(plan.notes).toEqual([expect.objectContaining({ category: '입주자대표회의 회의록', file: '묶음.pdf' })]);
  });

  it('아무 서류도 쪽을 못 받았으면 첫 서류가 다 갖고 나머지는 말한다', () => {
    const plan = planSplit('묶음.pdf', [info('계약서'), info('합의서'), info('입주자대표회의 회의록')], 4);
    expect(shape(plan)).toEqual([['계약서', [1, 2, 3, 4]]]);
    expect(plan.notes.map((n) => n.category)).toEqual(['계약서', '합의서', '입주자대표회의 회의록']);
  });
});

const meta = (files: ClassifiedFileInfo[]): ExtractedMetadata => ({
  현장명: '시험아파트', 주소: null, 우편번호: null, CPO: ['플러그링크'], 계약대수: null, 계약기간: null,
  총주차면수: null, 건축물유형: null, 전력인입: null, 소재지: null, 사업구분: null, 현장담당자: null,
  현장연락처: null, 현장이메일: null, 설치위치: null, 비고: null, confidence: {}, files,
} as ExtractedMetadata);
const pdfFile = (name: string, buffer: Buffer) => ({ name, buffer, hash: name, mimeType: 'application/pdf' });
/** 쪽마다 그린 글자 — pdf-lib 은 표준 글꼴 글자를 16진 문자열로 적는다(<70616765…> Tj) */
const pageTexts = async (buf: Buffer) => contentsOf(await PDFDocument.load(buf))
  .map((c) => [...c.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], 'hex').toString('latin1')).join(''));

describe('buildUploadItems — 고른 대로 떼기', () => {
  it('빠진 쪽도 올라간 서류에 들어 있다', async () => {
    const pdf = await plainPdf(4);
    const { items, notes } = await buildUploadItems([pdfFile('묶음.pdf', pdf)], meta([
      info('계약서', [1, 2]), info('사진대지', [4]),
    ]));
    expect(items.map((i) => i.category)).toEqual(['계약서', '사진대지']);
    expect(await pageTexts(items[0].buffer)).toEqual(['page 1', 'page 2', 'page 3']);
    expect(await pageTexts(items[1].buffer)).toEqual(['page 4']);
    expect(notes).toHaveLength(1);
  });

  it('★보안 설정(빈 사용자 암호)이 걸린 묶음도 뗀 쪽이 빈 쪽이 아니다★ — 정부24 서류', async () => {
    const locked = await lockPdf(await plainPdf(3), { method: 'rc4' });
    const { items } = await buildUploadItems([pdfFile('묶음.pdf', locked)], meta([
      info('건축물대장', [1, 2]), info('합의서', [3]),
    ]));
    expect(await pageTexts(items[0].buffer)).toEqual(['page 1', 'page 2']);
    expect(await pageTexts(items[1].buffer)).toEqual(['page 3']);
  });

  it('여는 암호가 걸려 뗄 수 없으면 ★원본 한 벌을 「기타」 한 칸에★ 두고 말한다 — 서류마다 원본을 한 벌씩 올리지 않는다', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const locked = await lockPdf(await plainPdf(2), { method: 'aes', user: 'secret' });
    const { items, notes } = await buildUploadItems([pdfFile('묶음.pdf', locked)], meta([
      info('계약서', [1]), info('합의서', [2]),
    ]));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ category: '기타', buffer: locked });
    expect(notes).toEqual([expect.objectContaining({
      file: '묶음.pdf', category: '기타',
      message: expect.stringContaining('여는 암호가 걸려 서류별로 나누지 못해 「기타」 칸에 통째로'),
    })]);
  });

  it('고르고 나니 서류가 하나고 모든 쪽이면 원본 바이트 그대로다', async () => {
    const pdf = await plainPdf(3);
    const { items } = await buildUploadItems([pdfFile('묶음.pdf', pdf)], meta([
      info('계약서', [1, 2]), info('계약서', [3]),
    ]));
    expect(items).toHaveLength(1);
    expect(items[0].buffer).toBe(pdf);
  });
});
