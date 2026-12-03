/**
 * 쪽마다 앞 쪽 그림을 다 이어 받은 스캔(2026-12-03 더리버파크 — 11쪽이 혼자 38MB)을 흉내 낸다:
 * N쪽은 제 그림 하나만 그리는데 자원 목록에는 1…N 이 다 들어 있다.
 */
import { describe, expect, it } from 'vitest';
import { PDFDict, PDFDocument, PDFName, drawObject } from 'pdf-lib';
import { drawnNames, dropUnusedImages, loadForCopy } from '@/lib/pdf-slim';
import { splitPdf } from '@/lib/pdf-split';

const KB = 1024;

/** 그림 한 장 — 100KB 짜리 회색조 날것(실제 스캔은 /Image 다) */
const IMAGE = { Type: 'XObject', Subtype: 'Image', Width: 320, Height: 320, ColorSpace: 'DeviceGray', BitsPerComponent: 8 };

/** 쪽 n 개 — 쪽 i 는 X1…Xi 를 목록에 갖고 Xi 만 그린다 */
async function cumulativeScan(
  n: number,
  extra?: (i: number) => string | null,
  dict: Record<string, unknown> = IMAGE,
): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const refs = Array.from({ length: n }, (_, i) => doc.context.register(
    doc.context.stream(new Uint8Array(100 * KB).fill(i + 1), dict as never),
  ));
  for (let i = 0; i < n; i += 1) {
    const page = doc.addPage([100, 100]);
    for (let k = 0; k <= i; k += 1) page.node.setXObject(PDFName.of(`X${k + 1}`), refs[k]);
    page.pushOperators(drawObject(extra?.(i) ?? `X${i + 1}`));
  }
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

const xobjectNames = (doc: PDFDocument, i: number) =>
  doc.getPages()[i].node.Resources()!.lookup(PDFName.of('XObject'), PDFDict).keys().map((k) => k.decodeText());

describe('dropUnusedImages', () => {
  it('쪽마다 제가 그리는 그림만 남긴다', async () => {
    const doc = await PDFDocument.load(await cumulativeScan(4));
    expect(xobjectNames(doc, 3)).toEqual(['X1', 'X2', 'X3', 'X4']);
    expect(dropUnusedImages(doc)).toBe(3); // 1쪽은 이미 하나
    for (let i = 0; i < 4; i += 1) expect(xobjectNames(doc, i)).toEqual([`X${i + 1}`]);
  });

  it('떼어 낸 쪽에 앞 쪽 그림이 딸려 가지 않는다 — 접수의 자르기(splitPdf)', async () => {
    const src = await cumulativeScan(6);
    const last = await splitPdf(src, [6]);
    expect(last.length).toBeLessThan(150 * KB); // 그전에는 600KB(그림 여섯)
    const back = await PDFDocument.load(last);
    expect(xobjectNames(back, 0)).toEqual(['X6']);
  });

  it('부른 이름이 목록에 없으면 그 쪽은 건드리지 않는다', async () => {
    const doc = await PDFDocument.load(await cumulativeScan(3, (i) => (i === 2 ? 'Nope' : null)));
    expect(dropUnusedImages(doc)).toBe(1); // 2쪽만
    expect(xobjectNames(doc, 2)).toEqual(['X1', 'X2', 'X3']);
  });

  it('쪽을 떼어 낼 문서를 열며 걷는다', async () => {
    const doc = await loadForCopy(await cumulativeScan(3));
    expect(xobjectNames(doc, 2)).toEqual(['X3']);
  });

  it('★자원 목록 없는 폼을 그리는 쪽은 그대로 둔다★ — 폼이 쪽의 목록을 빌려 다른 그림을 부를 수 있다', async () => {
    const form = { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 10, 10] };
    const doc = await PDFDocument.load(await cumulativeScan(3, undefined, form));
    expect(dropUnusedImages(doc)).toBe(0);
    expect(xobjectNames(doc, 2)).toEqual(['X1', 'X2', 'X3']);
  });

  it('제 자원 목록이 있는 폼은 걷는다', async () => {
    const form = { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 10, 10], Resources: {} };
    const doc = await PDFDocument.load(await cumulativeScan(3, undefined, form));
    expect(dropUnusedImages(doc)).toBe(2);
    expect(xobjectNames(doc, 2)).toEqual(['X3']);
  });
});

describe('drawnNames', () => {
  it('「/이름 Do」만 · #xx 는 풀어서', () => {
    expect([...drawnNames('q 1 0 0 1 0 0 cm /Im1 Do Q\n/Im#202 Do /Fm1 gs /X Dog')]).toEqual(['Im1', 'Im 2']);
  });
});
