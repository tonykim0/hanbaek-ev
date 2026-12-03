/**
 * PDF 분할 유틸리티.
 * 통합 PDF에서 지정된 페이지 범위를 추출하여 새 PDF를 생성합니다.
 *
 * 여는 일은 lib/pdf-slim loadForCopy 한 곳이다 — 보안 설정(암호)을 풀고 쓰지 않는 그림을 걷는다.
 * 그전에는 여기서 암호를 무시하고 열어(ignoreEncryption) 정부24 건축물대장 같은 PDF 의 쪽이 ★빈 쪽★으로 옮겨졌다.
 */
import { PDFDocument } from 'pdf-lib';
import { loadForCopy } from './pdf-slim';

/**
 * 원본 PDF에서 지정된 페이지들만 추출하여 새 PDF Buffer를 생성합니다.
 * @param pdfBuffer 원본 PDF
 * @param pages 추출할 페이지 번호 배열 (1-based)
 *
 * 실패(암호화/손상/범위 초과)해도 예외를 던지지 않고 원본 버퍼를 그대로 반환한다 — 앞 몇 쪽만 읽으려는 자리
 * (lib/fact-read-run)가 쓴다. 서류를 나눠 올리는 자리는 실패를 알아야 하므로 splitPdfInto 를 쓴다.
 */
export async function splitPdf(
  pdfBuffer: Buffer,
  pages: number[]
): Promise<Buffer> {
  try {
    const [out] = await splitPdfInto(pdfBuffer, [pages]);
    return out;
  } catch (err) {
    console.warn('[pdf-split] 분할 실패 → 원본 반환:', err);
    return pdfBuffer;
  }
}

/**
 * 한 번 열어 여러 묶음으로 뗀다 — 묶음마다 다시 열지 않는다(40MB 묶음을 서류 수만큼 다시 읽고 풀던 것).
 * ★실패하면 던진다★ — 열지 못함 · 암호 · 범위 밖 쪽만 있는 묶음. 부르는 쪽이 원본을 어떻게 둘지 정한다.
 */
export async function splitPdfInto(pdfBuffer: Buffer, groups: number[][]): Promise<Buffer[]> {
  const src = await loadForCopy(pdfBuffer);
  const out: Buffer[] = [];
  for (const pages of groups) out.push(await pagesOf(src, pages));
  return out;
}

/** 이미 연 문서(loadForCopy)에서 쪽(1부터)을 떼어 새 PDF 로 — 범위 밖 쪽은 버리고, 남는 것이 없으면 던진다 */
export async function pagesOf(src: PDFDocument, pages: readonly number[]): Promise<Buffer> {
  const count = src.getPageCount();
  // pages는 1-based, pdf-lib는 0-based
  const indices = pages.map((p) => p - 1).filter((i) => Number.isInteger(i) && i >= 0 && i < count);
  if (indices.length === 0) throw new Error(`뗄 쪽이 없습니다(${pages.join(',')} / ${count}쪽).`);
  const doc = await PDFDocument.create();
  for (const page of await doc.copyPages(src, indices)) doc.addPage(page);
  return Buffer.from(await doc.save());
}

/**
 * 여러 PDF Buffer를 순서대로 이어붙여 하나의 PDF Buffer로 병합합니다.
 * (예: 건축물대장 + K-apt 스크린샷)
 *
 * ★하나라도 못 열면 null 이다★ — 부르는 쪽이 개별 첨부로 돌아간다. 그전에는 못 연 것을 건너뛰고 나머지만 붙여,
 * 붙인 파일에서 그 서류가 소리 없이 빠졌다(원본 항목은 병합본으로 갈아 끼워져 사라진다).
 */
export async function mergePdfs(buffers: Buffer[]): Promise<Buffer | null> {
  try {
    const mergedDoc = await PDFDocument.create();
    for (const buf of buffers) {
      const srcDoc = await loadForCopy(buf);
      for (const page of await mergedDoc.copyPages(srcDoc, srcDoc.getPageIndices())) mergedDoc.addPage(page);
    }
    if (mergedDoc.getPageCount() === 0) return null;
    return Buffer.from(await mergedDoc.save());
  } catch (err) {
    console.warn('[pdf-split] 병합 실패 — 따로 둡니다:', err);
    return null;
  }
}
