/**
 * 보안 설정(암호)이 걸린 PDF 풀기 — 시험 안에서 직접 잠근다(ISO 32000-1 7.6 Algorithm 2 · 3 · 5, 실제 파일은 쓰지 않는다).
 *
 * 운영 보관 사본의 실제 8개(정부24 건축물대장 · 행위신고 공문 — RC4 128비트 R3)는 2026-12-03 저장소 밖에서 pdf.js 가 직접 푼
 * 글자 · 그리기 명령과 쪽마다 같음을 봤다. 여기는 그 셈이 다시 틀어지지 않게 하는 그물이다.
 */
import { describe, expect, it } from 'vitest';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { decryptInPlace } from '@/lib/pdf-decrypt';
import { PdfLockedError, loadForCopy } from '@/lib/pdf-slim';
import { mergePdfs, splitPdfInto } from '@/lib/pdf-split';
import { contentsOf, lockPdf, open, plainPdf } from './pdf-lock-kit';

describe('decryptInPlace', () => {
  it.each(['rc4', 'aes'] as const)('빈 사용자 암호(%s)는 푼다 — 그리기 명령 · 제목이 원본과 같다', async (method) => {
    const plain = await plainPdf(3);
    const locked = await lockPdf(plain, { method });
    await expect(PDFDocument.load(locked)).rejects.toThrow(/encrypted/i); // 정말 잠겼다

    const doc = await open(locked);
    expect(decryptInPlace(doc, locked)).toBe('opened');
    expect(contentsOf(doc)).toEqual(contentsOf(await open(plain)));
    expect(doc.getTitle()).toBe('건축물대장 시험');

    // 저장하면 암호 없는 PDF 다 — 암호를 무시하지 않고도 열린다
    const saved = await PDFDocument.load(await doc.save());
    expect(contentsOf(saved)).toEqual(contentsOf(await open(plain)));
  });

  it('여는 암호가 있으면 「잠김」 — 문서를 고치지 않는다', async () => {
    const locked = await lockPdf(await plainPdf(1), { method: 'rc4', user: 'secret' });
    const doc = await open(locked);
    expect(decryptInPlace(doc, locked)).toBe('locked');
    expect(doc.context.trailerInfo.Encrypt).toBeDefined();
  });

  it('암호 없는 PDF 는 그대로', async () => {
    const plain = await plainPdf(1);
    expect(decryptInPlace(await open(plain), plain)).toBe('plain');
  });

  it('모르는 방식(AES-256 · V5)은 「못 품」 — 틀리게 풀지 않는다', async () => {
    const locked = await lockPdf(await plainPdf(1), { method: 'rc4' });
    const doc = await open(locked);
    const enc = doc.context.lookup(doc.context.trailerInfo.Encrypt) as PDFDict;
    enc.set(PDFName.of('V'), doc.context.obj(5));
    enc.set(PDFName.of('R'), doc.context.obj(6));
    expect(decryptInPlace(doc, locked)).toBe('unsupported');
  });
});

describe('쪽 떼기 · 붙이기는 푼 문서로', () => {
  it('★잠긴 PDF 에서 뗀 쪽이 빈 쪽이 아니다★ (정부24 건축물대장)', async () => {
    const plain = await plainPdf(3);
    const [two] = await splitPdfInto(await lockPdf(plain, { method: 'rc4' }), [[2]]);
    expect(contentsOf(await PDFDocument.load(two))).toEqual([contentsOf(await open(plain))[1]]);
  });

  it('여는 암호가 있으면 떼지 않고 던진다 — 부르는 쪽이 원본을 둔다', async () => {
    const locked = await lockPdf(await plainPdf(2), { method: 'rc4', user: 'secret' });
    await expect(loadForCopy(locked)).rejects.toBeInstanceOf(PdfLockedError);
    await expect(splitPdfInto(locked, [[1]])).rejects.toBeInstanceOf(PdfLockedError);
  });

  it('붙이기는 하나라도 못 열면 하지 않는다 — 못 연 서류가 빠진 병합본을 만들지 않는다', async () => {
    const ok = await plainPdf(1);
    const locked = await lockPdf(await plainPdf(1), { method: 'rc4', user: 'secret' });
    expect(await mergePdfs([ok, locked])).toBeNull();
    const both = await mergePdfs([ok, await lockPdf(await plainPdf(2), { method: 'aes' })]);
    expect((await PDFDocument.load(both!)).getPageCount()).toBe(3);
  });
});
