import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';

// 판독 SDK 를 싣지 않는다 — 나누고 합치는 셈만 본다. 거절 판정은 진짜와 같은 상태 셋(400 · 413 · 422)
vi.mock('@/lib/claude', () => ({
  classifyAndExtract: vi.fn(),
  isRejectedForContent: (err: { status?: number }) => [400, 413, 422].includes(err?.status ?? 0),
}));
// 쪼개다 깨지는 파일을 흉내 낸다 — 평소에는 진짜 그대로
const slim = vi.hoisted(() => ({ fail: false }));
vi.mock('@/lib/pdf-slim', async (orig) => {
  const real = await orig<typeof import('@/lib/pdf-slim')>();
  return {
    ...real,
    dropUnusedImages: (doc: Parameters<typeof real.dropUnusedImages>[0]) => {
      if (slim.fail) throw new Error('깨진 쪽');
      return real.dropUnusedImages(doc);
    },
  };
});

import { classifyAndExtract } from '@/lib/claude';
import { classifyInChunks, mergeChunkResults, type Part } from '@/lib/claude-chunked';
import { toInstallLoc } from '@/lib/intake-auto';
import type { ExtractedMetadata } from '@/types/intake';
import { lockPdf, plainPdf } from './pdf-lock-kit';

const meta = (over: Partial<ExtractedMetadata>): ExtractedMetadata => ({
  현장명: '', 주소: null, 우편번호: null, CPO: [], 계약대수: null, 계약기간: null, 총주차면수: null,
  건축물유형: null, 전력인입: null, 소재지: null, 사업구분: null, 현장담당자: null, 현장연락처: null,
  현장이메일: null, 설치위치: null, 비고: null, files: [], confidence: {},
  ...over,
});

const part = (name: string, origin: string, offset: number, pages: number, total: number): [string, Part] => [
  name,
  { file: { name, buffer: Buffer.alloc(0), hash: name, mimeType: 'application/pdf' }, origin, offset, pages, total },
];

describe('나눠 읽은 판독 합치기', () => {
  it('조각의 쪽 번호를 원본으로 되돌리고, 이어지는 같은 종류는 하나로 합친다', () => {
    const parts = new Map([
      part('큰__조각1.pdf', '큰.pdf', 0, 3, 6),
      part('큰__조각2.pdf', '큰.pdf', 3, 3, 6),
    ]);
    const merged = mergeChunkResults([
      meta({ 현장명: '가', files: [
        { originalName: '큰__조각1.pdf', category: '실사보고서', date: '', pages: [1] },
        { originalName: '큰__조각1.pdf', category: '사진대지', date: '', pages: [2, 3] },
      ] }),
      meta({ files: [{ originalName: '큰__조각2.pdf', category: '사진대지', date: '', pages: [1, 2, 3] }] }),
    ], parts);
    expect(merged.files).toEqual([
      { originalName: '큰.pdf', category: '실사보고서', date: '', pages: [1] },
      { originalName: '큰.pdf', category: '사진대지', date: '', pages: [2, 3, 4, 5, 6] },
    ]);
  });

  it('판독에서 빠진 쪽은 바로 앞 쪽의 서류에 붙인다 — 올라간 서류에서 쪽이 사라지면 안 된다', () => {
    // 2쪽이 혼자 한도를 넘어 조각에서 빠졌다
    const parts = new Map([
      part('큰__조각1.pdf', '큰.pdf', 0, 1, 4),
      part('큰__조각3.pdf', '큰.pdf', 2, 2, 4),
    ]);
    const merged = mergeChunkResults([
      meta({ files: [
        { originalName: '큰__조각1.pdf', category: '사진대지', date: '', pages: [1] },
        { originalName: '큰__조각3.pdf', category: '견적서', date: '', pages: [1, 2] },
      ] }),
    ], parts);
    const pages = merged.files.flatMap((f) => f.pages ?? []).sort((a, b) => a - b);
    expect(pages).toEqual([1, 2, 3, 4]);
    expect(merged.files.find((f) => f.category === '사진대지')?.pages).toEqual([1, 2]);
  });

  it('현장 값은 앞 묶음이 먼저, 빈 값만 뒤 묶음으로 채운다 · 운영사는 합집합', () => {
    const merged = mergeChunkResults([
      meta({ 현장명: '가', 주소: null, CPO: ['플러그링크'] }),
      meta({ 현장명: '나', 주소: '서울', CPO: ['플러그링크', 'SK일렉링크'] }),
    ], new Map());
    expect(merged.현장명).toBe('가');
    expect(merged.주소).toBe('서울');
    expect(merged.CPO).toEqual(['플러그링크', 'SK일렉링크']);
  });

  it('잘리지 않은 파일은 판독이 나눈 그대로 둔다', () => {
    const merged = mergeChunkResults([
      meta({ files: [
        { originalName: '작은.pdf', category: '견적서', date: '', pages: [1] },
        { originalName: '작은.pdf', category: '견적서', date: '', pages: [2] },
      ] }),
    ], new Map());
    expect(merged.files).toHaveLength(2);
  });
});

const read = vi.mocked(classifyAndExtract);
type Sent = { name: string; buffer: Buffer }[];
const pdfFile = (name: string, buffer: Buffer) => ({ name, buffer, hash: name, mimeType: 'application/pdf' });
/** 받은 파일마다 한 서류로 답한다 — 쪽 수는 그 파일 그대로 */
const answerAll = async (bin: Sent) => meta({
  현장명: '시험',
  files: await Promise.all(bin.map(async (f) => {
    const doc = await PDFDocument.load(f.buffer, { ignoreEncryption: true }).catch(() => null);
    const pages = Array.from({ length: doc?.getPageCount() ?? 1 }, (_, i) => i + 1);
    return { originalName: f.name, category: '사진대지' as const, date: '', pages };
  })),
});
const sentNames = () => read.mock.calls.map(([bin]) => (bin as Sent).map((f) => f.name));

describe('classifyInChunks — 묶어 읽기 · 못 읽은 것은 말한다', () => {
  beforeEach(() => {
    read.mockReset();
    slim.fail = false;
    vi.restoreAllMocks();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  it('한 번에 40파일까지 — 답이 길어져 잘리지 않게', async () => {
    read.mockImplementation(answerAll as never);
    const one = await plainPdf(1);
    const files = Array.from({ length: 45 }, (_, i) => pdfFile(`${i + 1}.pdf`, one));
    const out = await classifyInChunks(files);
    expect(sentNames().map((b) => b.length)).toEqual([40, 5]);
    expect(out.metadata?.files).toHaveLength(45);
    expect(out.notes).toEqual([]);
  });

  it('한 번에 100쪽까지 — 글자 PDF 는 20MB 안에 수백 쪽이 든다', async () => {
    read.mockImplementation(answerAll as never);
    const sixty = await plainPdf(60);
    await classifyInChunks([pdfFile('가.pdf', sixty), pdfFile('나.pdf', sixty), pdfFile('다.pdf', sixty)]);
    expect(sentNames()).toEqual([['가.pdf'], ['나.pdf'], ['다.pdf']]);
  });

  it('★판독이 묶음을 거절하면 반씩 나눠 다시 읽는다★ — 깨진 한 장 때문에 멀쩡한 서류까지 못 읽지 않는다', async () => {
    read.mockImplementation((async (bin: Sent) => {
      if (bin.some((f) => f.name === '깨짐.pdf')) throw Object.assign(new Error('invalid pdf'), { status: 400 });
      return answerAll(bin);
    }) as never);
    const one = await plainPdf(1);
    const out = await classifyInChunks(['가', '깨짐', '나', '다'].map((n) => pdfFile(`${n}.pdf`, one)));
    expect(out.metadata?.files?.map((f) => f.originalName).sort()).toEqual(['가.pdf', '나.pdf', '다.pdf']);
    expect(out.notes).toEqual([{ file: '깨짐.pdf', message: expect.stringContaining('「깨짐.pdf」 — 판독이 열지 못한 PDF 입니다') }]);
    expect(sentNames()).toHaveLength(5); // 넷 → 둘 · 둘 → 하나 · 하나
  });

  it('시간 초과 · 과부하는 나눠도 낫지 않는다 — 그 묶음만 버리고 말은 접수가 한다(판독 결과가 없는 파일)', async () => {
    read.mockRejectedValue(Object.assign(new Error('overloaded'), { status: 529 }));
    const out = await classifyInChunks([pdfFile('가.pdf', await plainPdf(1)), pdfFile('나.pdf', await plainPdf(1))]);
    expect(out).toEqual({ metadata: null, notes: [] });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('여는 암호가 걸린 PDF 는 보내지 않고 말한다', async () => {
    read.mockImplementation(answerAll as never);
    const locked = await lockPdf(await plainPdf(1), { method: 'rc4', user: 'secret' });
    const out = await classifyInChunks([pdfFile('잠김.pdf', locked), pdfFile('가.pdf', await plainPdf(1))]);
    expect(sentNames()).toEqual([['가.pdf']]);
    expect(out.notes).toEqual([{ file: '잠김.pdf', message: expect.stringContaining('「잠김.pdf」 — 여는 암호가 걸린 PDF 라 읽지 못했습니다') }]);
  });

  it('보안 설정(빈 사용자 암호)이 걸린 PDF 는 ★푼 사본★을 보낸다 — 같은 이름 · 같은 쪽', async () => {
    read.mockImplementation(answerAll as never);
    const locked = await lockPdf(await plainPdf(2), { method: 'aes' });
    await classifyInChunks([pdfFile('정부24.pdf', locked)]);
    const [[[sent]]] = read.mock.calls as unknown as [Sent][];
    expect(sent.name).toBe('정부24.pdf');
    expect(sent.buffer).not.toBe(locked);
    expect((await PDFDocument.load(sent.buffer)).getPageCount()).toBe(2); // 암호 없이 열린다
  });

  it('pdf-lib 이 못 여는 작은 PDF 는 그대로 보낸다 — 판독은 열 수도 있다', async () => {
    read.mockImplementation((async (bin: Sent) => meta({ files: bin.map((f) => ({ originalName: f.name, category: '기타' as const, date: '' })) })) as never);
    const odd = Buffer.from('%PDF-1.7\n깨진 몸\n');
    const out = await classifyInChunks([pdfFile('이상.pdf', odd)]);
    expect(sentNames()).toEqual([['이상.pdf']]);
    expect(out.metadata?.files).toHaveLength(1);
  });

  it('★한 파일을 쪼개다 깨지면 그 파일만 말한다★ — 그전에는 그 오류가 판독 전체를 「자동 분류 실패」로 만들었다', async () => {
    read.mockImplementation(answerAll as never);
    slim.fail = true;
    const out = await classifyInChunks([pdfFile('큰.pdf', await plainPdf(150)), pdfFile('가.pdf', await plainPdf(1))]);
    expect(sentNames()).toEqual([['가.pdf']]);
    expect(out.metadata?.files?.map((f) => f.originalName)).toEqual(['가.pdf']);
    expect(out.notes).toEqual([{
      file: '큰.pdf',
      message: expect.stringContaining('150쪽 PDF 를 판독에 실을 만큼 나누지 못해 읽지 못했습니다. 파일이 깨졌을 수 있습니다.'),
    }]);
  });

  it('푼 사본을 짓다 깨진 작은 파일은 원본 그대로 보낸다 — 판독은 열 수도 있다', async () => {
    read.mockImplementation(answerAll as never);
    const locked = await lockPdf(await plainPdf(2), { method: 'aes' });
    vi.spyOn(PDFDocument.prototype, 'save').mockRejectedValueOnce(new Error('깨진 쪽'));
    const out = await classifyInChunks([pdfFile('정부24.pdf', locked)]);
    const [[[sent]]] = read.mock.calls as unknown as [Sent][];
    expect(sent.buffer).toBe(locked);
    expect(out.notes).toEqual([]);
  });

  it('100쪽 넘는 파일은 조각으로 읽고 · 판독이 답하지 않은 쪽은 앞 서류에 붙여 말한다', async () => {
    read.mockImplementation((async (bin: Sent) => meta({
      files: bin.map((f) => ({
        originalName: f.name, category: '사진대지' as const, date: '',
        // 둘째 조각(101~150쪽)의 끝 열 쪽에 답하지 않는다
        pages: f.name.endsWith('조각2.pdf') ? Array.from({ length: 40 }, (_, i) => i + 1) : Array.from({ length: 100 }, (_, i) => i + 1),
      })),
    })) as never);
    const out = await classifyInChunks([pdfFile('큰.pdf', await plainPdf(150))]);
    expect(sentNames()).toEqual([['큰__조각1.pdf'], ['큰__조각2.pdf']]);
    expect(out.metadata?.files).toEqual([
      { originalName: '큰.pdf', category: '사진대지', date: '', pages: Array.from({ length: 150 }, (_, i) => i + 1) },
    ]);
    expect(out.notes).toEqual([{
      file: '큰.pdf', category: '사진대지',
      message: '「큰.pdf」 141~150쪽 — 판독이 어느 서류인지 답하지 않아 앞 서류(사진대지)에 붙였습니다.',
    }]);
  });
});

describe('설치위치 읽기', () => {
  it.each([
    ['실내', '실내'], ['실외', '실외'], ['실내·실외', '실내·실외'], ['실내, 실외', '실내·실외'],
    ['지하 1층', '실내'], ['노상', '실외'], [null, null], ['모름', null],
  ])('%s → %s', (raw, want) => {
    expect(toInstallLoc(raw)).toBe(want);
  });
});
