/**
 * 보안 설정(암호)이 걸린 PDF 를 메모리에서 푼다 — 빈 사용자 암호로 열리는 것만 (서버 전용).
 *
 * ★왜 필요한가★ (2026-12-03) 정부24 에서 받은 건축물대장 · 행위신고 공문은 「열기는 되고 고치기는 못 하게」
 * 소유자 암호를 걸어 내려온다(운영 보관 사본 3,830 개 중 8 개 — 모두 RC4 128비트 · 객체 스트림 없음).
 * pdf-lib 은 이런 PDF 를 열기는 하지만(ignoreEncryption) 풀지는 못한다. 그래서
 *   · 쪽을 떼어 내면(copyPages) 암호문이 그대로 새 문서로 옮겨 가 ★빈 쪽★이 됐고 — 접수의 자르기 · 붙이기(K-apt)
 *   · 돌려서 다시 쓰면 ★파일이 깨졌다★(pdf.js 「No password given」 — 저장하며 /ID 가 바뀌어 열쇠가 달라진다) — 방향 보정
 * 둘 다 아무 말 없이 일어났다. 쪽을 떼거나 돌리기 전에 여기서 풀어, 암호 없는 문서로 다룬다(lib/pdf-slim loadForCopy).
 *
 * ★푸는 것은 빈 사용자 암호(= 누구나 여는 파일)뿐이다★ — 열 때 암호를 묻는 파일은 「잠김」이다. 다루는 방식은
 * 표준 보안 처리기 V1 · V2(RC4 40~128비트) · V4(RC4 · AES-128) R2~R4. AES-256(V5) · 객체 스트림 · Crypt 필터는
 * 「못 품」으로 돌려 부르는 쪽이 원본을 손대지 않게 한다(틀리게 풀어 내용이 깨지는 것보다 그대로 두는 편이 낫다).
 * 문서를 고치기 전에 ① 열쇠가 맞는지(/U) ② 푼 Flate 스트림이 실제로 풀리는지 본다 — 둘 다 맞아야 고친다.
 *
 * 근거: ISO 32000-1 7.6 (Algorithm 1 · 2 · 4 · 5).
 */
import { createDecipheriv, createHash } from 'crypto';
import { inflateSync, constants as zlibConstants } from 'zlib';
import {
  PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFString,
  type PDFDocument, type PDFObject,
} from 'pdf-lib';

/** plain 원래 암호 없음 · opened 풀었다 · locked 여는 암호가 있다 · unsupported 못 푸는 방식(원본 그대로 둘 것) */
export type PdfLock = 'plain' | 'opened' | 'locked' | 'unsupported';

/** 암호 없는 PDF 의 패딩 — 빈 암호는 이 32바이트 그대로다 (Algorithm 2 의 1단계) */
const PAD = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex');

type Method = 'none' | 'rc4' | 'aes';

/** 이 크기 넘는 스트림은 푼 뒤 확인에서 뺀다 — 큰 사진을 다 펴면 메모리를 먹는다(확인은 표본이면 된다) */
const CHECK_MAX_BYTES = 4 * 1024 * 1024;
const CHECK_MAX_STREAMS = 60;

export function isEncrypted(doc: PDFDocument): boolean {
  return doc.context.trailerInfo.Encrypt !== undefined;
}

/**
 * 문서를 제자리에서 푼다 — 'opened' 일 때만 문서가 바뀐다(암호 사전을 걷고 문자열 · 스트림을 평문으로).
 * @param raw 원본 바이트 — 객체 스트림이 있는지 본다(pdf-lib 은 그것을 문맥에 남기지 않는다)
 */
export function decryptInPlace(doc: PDFDocument, raw?: Uint8Array): PdfLock {
  const { context } = doc;
  const encRef = context.trailerInfo.Encrypt;
  if (encRef === undefined) return 'plain';
  const enc = context.lookup(encRef);
  if (!(enc instanceof PDFDict)) return 'unsupported';

  const name = (d: PDFDict, k: string) => {
    const v = d.lookup(PDFName.of(k));
    return v instanceof PDFName ? v.decodeText() : undefined;
  };
  const num = (d: PDFDict, k: string) => {
    const v = d.lookup(PDFName.of(k));
    return v instanceof PDFNumber ? v.asNumber() : undefined;
  };
  const bytesOf = (v: PDFObject | undefined) =>
    v instanceof PDFString || v instanceof PDFHexString ? Buffer.from(v.asBytes()) : undefined;

  if (name(enc, 'Filter') !== 'Standard') return 'unsupported';
  const v = num(enc, 'V') ?? 0;
  const r = num(enc, 'R') ?? 0;
  const o = bytesOf(enc.lookup(PDFName.of('O')));
  const u = bytesOf(enc.lookup(PDFName.of('U')));
  const p = num(enc, 'P');
  const idArr = context.lookup(context.trailerInfo.ID ?? PDFArray.withContext(context));
  const id0 = (idArr instanceof PDFArray && idArr.size() > 0 ? bytesOf(context.lookup(idArr.get(0))) : undefined)
    ?? Buffer.alloc(0);
  if (!o || !u || p === undefined || o.length < 32 || u.length < 16 || r < 2 || r > 4 || ![1, 2, 4].includes(v)) {
    return 'unsupported';
  }
  /* 객체 스트림 안의 객체는 스트림째로 암호가 걸려 pdf-lib 이 읽다가 버린다 — 이미 잃은 것을 되살릴 수 없다 */
  if (raw && /\/Type\s*\/ObjStm/.test(Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength).toString('latin1'))) {
    return 'unsupported';
  }

  // 스트림 · 문자열을 푸는 방식 — V4 는 Crypt 필터 사전(/CF)이 정한다
  let stmMethod: Method = 'rc4';
  let strMethod: Method = 'rc4';
  let keyBytes = v === 1 ? 5 : Math.floor((num(enc, 'Length') ?? 40) / 8);
  const encryptMetadata = enc.lookup(PDFName.of('EncryptMetadata'))?.toString() !== 'false';
  if (v === 4) {
    const cf = enc.lookup(PDFName.of('CF'));
    const methodOf = (filter: string | undefined): Method | null => {
      if (!filter || filter === 'Identity') return 'none';
      const def = cf instanceof PDFDict ? cf.lookup(PDFName.of(filter)) : undefined;
      if (!(def instanceof PDFDict)) return null;
      const cfm = name(def, 'CFM') ?? 'None';
      return cfm === 'V2' ? 'rc4' : cfm === 'AESV2' ? 'aes' : cfm === 'None' ? 'none' : null;
    };
    const stm = methodOf(name(enc, 'StmF'));
    const str = methodOf(name(enc, 'StrF'));
    if (!stm || !str) return 'unsupported';
    stmMethod = stm;
    strMethod = str;
    keyBytes = 16;
  }
  if (keyBytes < 5 || keyBytes > 16) return 'unsupported';

  const fileKey = computeFileKey(o, p, id0, r, keyBytes, encryptMetadata);
  if (!userPasswordMatches(fileKey, u, id0, r)) return 'locked';

  const objKey = (ref: PDFRef, aes: boolean) => {
    const h = createHash('md5').update(fileKey).update(Buffer.from([
      ref.objectNumber & 0xff, (ref.objectNumber >> 8) & 0xff, (ref.objectNumber >> 16) & 0xff,
      ref.generationNumber & 0xff, (ref.generationNumber >> 8) & 0xff,
    ]));
    if (aes) h.update(Buffer.from('sAlT', 'latin1'));
    return h.digest().subarray(0, Math.min(fileKey.length + 5, 16));
  };
  const decrypt = (method: Method, ref: PDFRef, data: Uint8Array): Buffer =>
    method === 'none' ? Buffer.from(data)
      : method === 'rc4' ? rc4(objKey(ref, false), data)
        : aesDecrypt(objKey(ref, true), data);

  /*
   * ① 스트림을 먼저 다 풀어 두고 ② Flate 표본이 풀리는지 본 뒤 ③ 맞을 때만 문서를 고친다 — 고치다 틀린 것을 알면
   * 되돌릴 길이 없다. 암호 사전 자신 · XRef · (EncryptMetadata false 일 때) 메타데이터는 원래 암호가 없다.
   */
  const streams: Array<{ ref: PDFRef; stream: PDFRawStream; plain: Buffer }> = [];
  const others: Array<{ ref: PDFRef; obj: PDFObject }> = [];
  for (const [ref, obj] of context.enumerateIndirectObjects()) {
    if (encRef instanceof PDFRef && ref === encRef) continue;
    if (obj instanceof PDFRawStream) {
      const type = name(obj.dict, 'Type');
      if (type === 'XRef') continue;
      const filters = filterNames(obj.dict);
      if (filters.includes('Crypt')) return 'unsupported';
      if (type === 'Metadata' && !encryptMetadata) {
        others.push({ ref, obj: obj.dict });
        continue;
      }
      streams.push({ ref, stream: obj, plain: decrypt(stmMethod, ref, obj.contents) });
    } else {
      others.push({ ref, obj });
    }
  }
  if (!flateSampleInflates(streams)) return 'unsupported';

  const swap = (value: PDFObject, ref: PDFRef): PDFObject | null =>
    value instanceof PDFString || value instanceof PDFHexString
      ? PDFHexString.of(decrypt(strMethod, ref, value.asBytes()).toString('hex'))
      : (walkStrings(value, (s) => swap(s, ref)), null);
  for (const { ref, stream, plain } of streams) {
    walkStrings(stream.dict, (s) => swap(s, ref));
    context.assign(ref, PDFRawStream.of(stream.dict, plain));
  }
  for (const { ref, obj } of others) {
    const top = swap(obj, ref);
    if (top) context.assign(ref, top);
  }

  context.trailerInfo.Encrypt = undefined;
  if (encRef instanceof PDFRef) context.delete(encRef);
  return 'opened';
}

/** 사전 · 배열 속 문자열을 바꾼다(제자리) — 서명 사전의 /Contents 는 원래 암호가 없다(ISO 32000-2 7.6.2) */
function walkStrings(value: PDFObject, swap: (s: PDFObject) => PDFObject | null): void {
  if (value instanceof PDFDict) {
    const signature = value.has(PDFName.of('ByteRange'));
    for (const [key, item] of value.entries()) {
      if (signature && key.decodeText() === 'Contents') continue;
      if (item instanceof PDFString || item instanceof PDFHexString) value.set(key, swap(item)!);
      else if (item instanceof PDFDict || item instanceof PDFArray) walkStrings(item, swap);
    }
  } else if (value instanceof PDFArray) {
    for (let i = 0; i < value.size(); i += 1) {
      const item = value.get(i);
      if (item instanceof PDFString || item instanceof PDFHexString) value.set(i, swap(item)!);
      else if (item instanceof PDFDict || item instanceof PDFArray) walkStrings(item, swap);
    }
  }
}

function filterNames(dict: PDFDict): string[] {
  const f = dict.lookup(PDFName.of('Filter'));
  if (f instanceof PDFName) return [f.decodeText()];
  if (f instanceof PDFArray) return f.asArray().map((x) => (x instanceof PDFName ? x.decodeText() : ''));
  return [];
}

/**
 * 푼 Flate 스트림이 실제로 풀리는가 — 열쇠가 맞아도(/U) 객체 열쇠 · 방식을 틀리면 쓰레기가 나온다.
 * 틀린 열쇠로 푼 바이트가 zlib 머리를 우연히 통과할 확률은 수백분의 일이라, 여러 개가 다 풀리면 맞다.
 */
function flateSampleInflates(streams: Array<{ stream: PDFRawStream; plain: Buffer }>): boolean {
  let checked = 0;
  let failed = 0;
  for (const { stream, plain } of streams) {
    if (checked >= CHECK_MAX_STREAMS) break;
    if (filterNames(stream.dict)[0] !== 'FlateDecode' || plain.length === 0 || plain.length > CHECK_MAX_BYTES) continue;
    checked += 1;
    try {
      inflateSync(plain, { finishFlush: zlibConstants.Z_SYNC_FLUSH });
    } catch {
      failed += 1;
    }
  }
  // 하나쯤 원래 깨진 스트림이 있을 수 있다 — 대부분이 풀리면 맞다
  return checked === 0 || failed <= Math.floor(checked / 10);
}

/** Algorithm 2 — 빈 사용자 암호의 파일 열쇠 */
function computeFileKey(o: Buffer, p: number, id0: Buffer, r: number, n: number, encryptMetadata: boolean): Buffer {
  const pb = Buffer.alloc(4);
  pb.writeInt32LE(p | 0);
  const h = createHash('md5').update(PAD).update(o.subarray(0, 32)).update(pb).update(id0);
  if (r >= 4 && !encryptMetadata) h.update(Buffer.from([0xff, 0xff, 0xff, 0xff]));
  let key = h.digest();
  const len = r === 2 ? 5 : n;
  if (r >= 3) for (let i = 0; i < 50; i += 1) key = createHash('md5').update(key.subarray(0, len)).digest();
  return key.subarray(0, len);
}

/** Algorithm 4 · 5 — 빈 암호로 연 열쇠가 /U 와 맞는가 */
function userPasswordMatches(key: Buffer, u: Buffer, id0: Buffer, r: number): boolean {
  if (r === 2) return rc4(key, PAD).equals(u.subarray(0, 32));
  let x = rc4(key, createHash('md5').update(PAD).update(id0).digest());
  for (let i = 1; i <= 19; i += 1) x = rc4(Buffer.from(key.map((b) => b ^ i)), x);
  return x.subarray(0, 16).equals(u.subarray(0, 16));
}

/** RC4 — Node 의 OpenSSL 3 은 기본으로 rc4 를 빼서 직접 돈다(짧고 결정적이다) */
export function rc4(key: Uint8Array, data: Uint8Array): Buffer {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) s[i] = i;
  for (let i = 0, j = 0; i < 256; i += 1) {
    j = (j + s[i] + key[i % key.length]) & 0xff;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const out = Buffer.alloc(data.length);
  for (let k = 0, i = 0, j = 0; k < data.length; k += 1) {
    i = (i + 1) & 0xff;
    j = (j + s[i]) & 0xff;
    [s[i], s[j]] = [s[j], s[i]];
    out[k] = data[k] ^ s[(s[i] + s[j]) & 0xff];
  }
  return out;
}

/** AES-128-CBC — 앞 16바이트가 IV. 채움이 어긋나면 채움을 안 보고 한 번 더(깨진 끝 블록이 있는 파일) */
function aesDecrypt(key: Buffer, data: Uint8Array): Buffer {
  if (data.length < 32) return Buffer.alloc(0);
  const iv = data.subarray(0, 16);
  const body = data.subarray(16, 16 + Math.floor((data.length - 16) / 16) * 16);
  try {
    const d = createDecipheriv('aes-128-cbc', key, iv);
    return Buffer.concat([d.update(body), d.final()]);
  } catch {
    const d = createDecipheriv('aes-128-cbc', key, iv);
    d.setAutoPadding(false);
    return Buffer.concat([d.update(body), d.final()]);
  }
}
