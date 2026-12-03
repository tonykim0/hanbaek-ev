/**
 * 시험용 PDF 짓기 — 쪽마다 다른 글자를 그리고, 표준 보안 처리기(ISO 32000-1 7.6 Algorithm 2 · 3 · 5)로 직접 잠근다.
 * 실제 파일(운영 보관 사본)은 저장소에 넣지 않는다 — 공개 저장소다.
 */
import { createCipheriv, createHash, randomBytes } from 'crypto';
import {
  PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFRef, PDFString, StandardFonts,
  decodePDFRawStream, type PDFObject,
} from 'pdf-lib';
import { rc4 } from '@/lib/pdf-decrypt';

const PAD = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex');
const padded = (pw: string) => Buffer.concat([Buffer.from(pw, 'latin1'), PAD]).subarray(0, 32);
const md5 = (...parts: Buffer[]) => parts.reduce((h, p) => h.update(p), createHash('md5')).digest();

/** 쪽마다 다른 글자 — 푼 뒤 그대로인지 견준다 */
export async function plainPdf(pages: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.setTitle('건축물대장 시험');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i += 1) {
    doc.addPage([200, 200]).drawText(`page ${i + 1}`, { x: 20, y: 100, size: 18, font });
  }
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

export interface Lock {
  /** 'rc4' V2 R3 128비트(정부24) · 'aes' V4 R4 AESV2 */
  method: 'rc4' | 'aes';
  user?: string;
}

/** 표준 보안 처리기로 잠근다 — 소유자 암호는 「owner」, 사용자 암호는 lock.user(없으면 빈 암호 = 누구나 연다) */
export async function lockPdf(plain: Buffer, lock: Lock): Promise<Buffer> {
  const doc = await PDFDocument.load(plain, { updateMetadata: false });
  const { context } = doc;
  const n = 16;
  const r = lock.method === 'aes' ? 4 : 3;
  const p = -1340;
  const id0 = randomBytes(16);

  // Algorithm 3 — O
  let ok = md5(padded('owner'));
  for (let i = 0; i < 50; i += 1) ok = md5(ok.subarray(0, n));
  let o = rc4(ok.subarray(0, n), padded(lock.user ?? ''));
  for (let i = 1; i <= 19; i += 1) o = rc4(Buffer.from(ok.subarray(0, n).map((b) => b ^ i)), o);

  // Algorithm 2 — 파일 열쇠
  const pb = Buffer.alloc(4);
  pb.writeInt32LE(p);
  let key = md5(padded(lock.user ?? ''), o, pb, id0);
  for (let i = 0; i < 50; i += 1) key = md5(key.subarray(0, n));
  key = key.subarray(0, n);

  // Algorithm 5 — U
  let u = rc4(key, md5(PAD, id0));
  for (let i = 1; i <= 19; i += 1) u = rc4(Buffer.from(key.map((b) => b ^ i)), u);
  u = Buffer.concat([u, Buffer.alloc(16)]);

  const objKey = (ref: PDFRef) => md5(
    key,
    Buffer.from([ref.objectNumber & 0xff, (ref.objectNumber >> 8) & 0xff, (ref.objectNumber >> 16) & 0xff, 0, 0]),
    ...(lock.method === 'aes' ? [Buffer.from('sAlT', 'latin1')] : []),
  ).subarray(0, Math.min(n + 5, 16));
  const encrypt = (ref: PDFRef, data: Uint8Array): Buffer => {
    if (lock.method === 'rc4') return rc4(objKey(ref), data);
    const iv = randomBytes(16);
    const c = createCipheriv('aes-128-cbc', objKey(ref), iv);
    return Buffer.concat([iv, c.update(data), c.final()]);
  };
  const strings = (value: PDFObject, ref: PDFRef): void => {
    const each = (item: PDFObject, set: (v: PDFObject) => void) => {
      if (item instanceof PDFString || item instanceof PDFHexString) set(PDFHexString.of(encrypt(ref, item.asBytes()).toString('hex')));
      else strings(item, ref);
    };
    if (value instanceof PDFDict) for (const [k, item] of value.entries()) each(item, (v) => value.set(k, v));
    if (value instanceof PDFArray) for (let i = 0; i < value.size(); i += 1) each(value.get(i), (v) => value.set(i, v));
  };

  for (const [ref, obj] of context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      strings(obj.dict, ref);
      context.assign(ref, PDFRawStream.of(obj.dict, encrypt(ref, obj.contents)));
    } else if (obj instanceof PDFString || obj instanceof PDFHexString) {
      context.assign(ref, PDFHexString.of(encrypt(ref, obj.asBytes()).toString('hex')));
    } else {
      strings(obj, ref);
    }
  }

  const enc = context.obj({
    Filter: 'Standard', V: lock.method === 'aes' ? 4 : 2, R: r, Length: 128, P: p,
    O: PDFHexString.of(o.toString('hex')), U: PDFHexString.of(u.toString('hex')),
    ...(lock.method === 'aes'
      ? { CF: { StdCF: { CFM: 'AESV2', AuthEvent: 'DocOpen', Length: 16 } }, StmF: 'StdCF', StrF: 'StdCF' }
      : {}),
  });
  context.trailerInfo.Encrypt = context.register(enc);
  context.trailerInfo.ID = context.obj([PDFHexString.of(id0.toString('hex')), PDFHexString.of(id0.toString('hex'))]);
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

/** 쪽마다 그리기 명령(푼 글) */
export const contentsOf = (doc: PDFDocument) => doc.getPages().map((page) => {
  const contents = doc.context.lookup(page.node.get(PDFName.of('Contents')));
  const streams = contents instanceof PDFArray ? contents.asArray().map((r) => doc.context.lookup(r)) : [contents];
  return streams.map((s) => Buffer.from(decodePDFRawStream(s as PDFRawStream).decode()).toString('latin1')).join('\n');
});
export const open = (pdf: Buffer) => PDFDocument.load(pdf, { ignoreEncryption: true, updateMetadata: false });
