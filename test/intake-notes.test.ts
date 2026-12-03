/**
 * 접수의 알릴 것 — 단계마다 못 한 것 · 손댄 것이 ★그 서류 칸으로★ 간다 (2026-12-03 「모든 종류의 케이스에 대응」).
 *
 * 판독 · 방향 · 저장만 흉내 낸다(ZIP 풀기 · 짝짓기 · 쪼개기 · 칸 정하기는 진짜). 파일은 모두 지어낸 것이다.
 */
import JSZip from 'jszip';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtractedMetadata, FileNote } from '@/types/intake';
import { plainPdf } from './pdf-lock-kit';

const classify = vi.hoisted(() => vi.fn());
const orient = vi.hoisted(() => vi.fn());
vi.mock('@/lib/claude-chunked', async (orig) => ({
  ...(await orig<typeof import('@/lib/claude-chunked')>()),
  classifyInChunks: classify,
}));
vi.mock('@/lib/pdf-orient', () => ({
  uprightPdfFiles: async (files: unknown) => files,
  uprightPdfFilesChecked: orient,
}));
vi.mock('@/lib/blob/server', () => ({ putBlob: async (path: string) => ({ url: `https://blob.test/${path}` }) }));
vi.spyOn(console, 'error').mockImplementation(() => {});
vi.spyOn(console, 'warn').mockImplementation(() => {});
const { autoIntakeFromZip } = await import('@/lib/intake-auto');

async function zipOf(entries: Record<string, Buffer | string>): Promise<Buffer> {
  const z = new JSZip();
  for (const [name, data] of Object.entries(entries)) z.file(name, data);
  return Buffer.from(await z.generateAsync({ type: 'nodebuffer' }));
}

const meta = (files: ExtractedMetadata['files']): ExtractedMetadata => ({
  현장명: '시험아파트', 주소: null, 우편번호: null, CPO: ['플러그링크'], 계약대수: null, 계약기간: null,
  총주차면수: null, 건축물유형: null, 전력인입: null, 소재지: null, 사업구분: null, 현장담당자: null,
  현장연락처: null, 현장이메일: null, 설치위치: null, 비고: null, confidence: {}, files,
} as ExtractedMetadata);

beforeEach(() => {
  classify.mockReset();
  orient.mockReset();
  orient.mockImplementation(async (files: unknown) => ({ files, notes: [] }));
});

describe('알릴 것의 칸', () => {
  it('말이 가리키는 서류 종류가 있으면 그 칸, 없으면 그 파일이 앉은 첫 칸 — 단계 차례(풀기 → 방향 → 판독)대로 앞에 선다', async () => {
    const orientNote: FileNote = { file: '묶음.pdf', message: '방향을 못 본 쪽' };
    const readNote: FileNote = { file: '묶음.pdf', category: '사진대지', message: '앞 서류에 붙인 쪽' };
    orient.mockImplementation(async (files: unknown) => ({ files, notes: [orientNote] }));
    classify.mockResolvedValue({
      metadata: meta([
        { originalName: '묶음.pdf', category: '계약서', date: '', pages: [1] },
        { originalName: '묶음.pdf', category: '사진대지', date: '', pages: [2] },
      ]),
      notes: [readNote],
    });
    const out = await autoIntakeFromZip(await zipOf({ '묶음.pdf': await plainPdf(2), '공문.hwp': 'HWP' }), 'intake-staging/test');

    expect(out.docs.map((d) => d.kind).sort()).toEqual(['contract', 'etc', 'survey']);
    expect(out.warnings.slice(0, 3)).toEqual([
      { message: expect.stringContaining('판독하지 않는 형식이라 이름으로만 칸을 정한 파일 1건 — 공문.hwp'), doc: 'etc' },
      { message: '방향을 못 본 쪽', doc: 'contract' },
      { message: '앞 서류에 붙인 쪽', doc: 'survey' },
    ]);
  });

  it('판독이 까닭을 말한 파일은 「판독 결과가 없는 파일」에 다시 적지 않는다 — 그 파일도 올라간다', async () => {
    classify.mockResolvedValue({
      metadata: meta([{ originalName: '계약서.pdf', category: '계약서', date: '' }]),
      notes: [{ file: '잠김.pdf', message: '「잠김.pdf」 — 여는 암호가 걸린 PDF 라 읽지 못했습니다.' }],
    });
    const out = await autoIntakeFromZip(
      await zipOf({ '계약서.pdf': await plainPdf(1), '잠김.pdf': await plainPdf(2) }), 'intake-staging/test');

    expect(out.docs.map((d) => d.kind).sort()).toEqual(['contract', 'etc']);
    expect(out.warnings).toContainEqual({ message: '「잠김.pdf」 — 여는 암호가 걸린 PDF 라 읽지 못했습니다.', doc: 'etc' });
    expect(out.warnings.some((w) => w.message.includes('판독 결과가 없는'))).toBe(false);
  });

  it('한 묶음도 못 읽었으면 까닭을 말한 파일 말고 나머지를 「자동 분류 실패」로 말한다 — 잠긴 파일 하나가 나머지를 가리지 않는다', async () => {
    classify.mockResolvedValue({
      metadata: null,
      notes: [{ file: '잠김.pdf', message: '「잠김.pdf」 — 여는 암호가 걸린 PDF 라 읽지 못했습니다.' }],
    });
    const out = await autoIntakeFromZip(
      await zipOf({ '계약서.pdf': await plainPdf(1), '잠김.pdf': await plainPdf(2) }), 'intake-staging/test');
    expect(out.warnings.map((w) => w.message)).toEqual(expect.arrayContaining([
      '「잠김.pdf」 — 여는 암호가 걸린 PDF 라 읽지 못했습니다.',
      '자동 분류에 실패한 파일 1건 — 계약서.pdf — 서류 칸을 직접 골라주세요.',
    ]));

    classify.mockRejectedValue(new Error('과부하'));
    const all = await autoIntakeFromZip(await zipOf({ '계약서.pdf': await plainPdf(1) }), 'intake-staging/test');
    expect(all.warnings).toContainEqual({ message: '자동 분류에 실패했습니다. 서류 칸을 직접 골라주세요.' });
  });

  it('워드에서 안 열리는 워드는 빼고, 경고는 그 칸(나이스 계약서 초안)을 가리킨다', async () => {
    const z = new JSZip();
    z.file('word/document.xml', '<w:document><w:body><w:p></w:p></w:p></w:body></w:document>'); // 두 번 닫음
    const broken = Buffer.from(await z.generateAsync({ type: 'nodebuffer' }));
    classify.mockResolvedValue({
      metadata: { ...meta([{ originalName: '계약서.pdf', category: '계약서', date: '' }]), CPO: ['나이스인프라'] },
      notes: [],
    });
    const out = await autoIntakeFromZip(
      await zipOf({ '계약서.pdf': await plainPdf(1), '계약서(초안).docx': broken }), 'intake-staging/test');
    expect(out.docs.map((d) => d.kind)).toEqual(['contract']);
    expect(out.warnings).toContainEqual({
      message: '계약서(초안).docx — 워드에서 열리지 않는 파일입니다(속 내용이 깨져 있음). 계약서 작성에서 다시 만든 파일을 그대로 올려 주세요.',
      doc: 'contractDraft',
    });
  });

  it('칸에 앉지 않은 파일의 말은 칸 없이 띄운다', async () => {
    classify.mockResolvedValue({ metadata: meta([{ originalName: '계약서.pdf', category: '계약서', date: '' }]), notes: [] });
    const out = await autoIntakeFromZip(
      await zipOf({ '계약서.pdf': await plainPdf(1), '현장영상.mp4': '\0\0\0 ftypmp42' }), 'intake-staging/test');
    expect(out.warnings).toContainEqual({ message: '서류로 받지 않는 형식이라 뺀 파일 1건 — 현장영상.mp4' });
  });
});

describe('다 빠진 ZIP', () => {
  it('왜 빠졌는지를 말하며 멈춘다', async () => {
    await expect(autoIntakeFromZip(await zipOf({ '현장영상.mp4': 'mp4', '빈.pdf': '' }), 'intake-staging/test'))
      .rejects.toThrow('ZIP 안에 접수할 파일이 없습니다 — 서류로 받지 않는 형식이라 뺀 파일 1건 — 현장영상.mp4 / 빈 파일(0바이트)이라 뺀 파일 1건 — 빈.pdf');
    await expect(autoIntakeFromZip(await zipOf({ '.DS_Store': 'x', '__MACOSX/._a.pdf': 'x' }), 'intake-staging/test'))
      .rejects.toThrow('ZIP 안에 파일이 없습니다.');
    expect(classify).not.toHaveBeenCalled();
  });
});
