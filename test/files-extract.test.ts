/**
 * 접수 ZIP 풀기(lib/files extractZip) — ★빼거나 손댄 것은 말한다★ (2026-12-03 「모든 종류의 케이스에 대응」).
 *
 * 그전에는 모르는 형식 · 깨진 파일 · 다른 압축이 소리 없이 빠져 낸 사람은 낸 줄 알고 칸은 비었다. 파일은 모두 지어낸 것이다.
 */
import { describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import jpeg from 'jpeg-js';
import { PDFDocument } from 'pdf-lib';
import { extractZip, sniffFile } from '@/lib/files';
import { otherArchiveOf } from '@/lib/archive-ext';
import { plainPdf } from './pdf-lock-kit';

vi.spyOn(console, 'warn').mockImplementation(() => {});

async function zipOf(entries: Record<string, Buffer | string>): Promise<Buffer> {
  const z = new JSZip();
  for (const [name, data] of Object.entries(entries)) z.file(name, data);
  return Buffer.from(await z.generateAsync({ type: 'nodebuffer' }));
}

/** 중앙 목록 · 지역 머리의 칸을 고친다 — 암호 표시(비트 0) · 압축 방식 */
function patchZip(buf: Buffer, edit: { encrypted?: boolean; method?: number }): Buffer {
  const out = Buffer.from(buf);
  for (let i = 0; i + 4 <= out.length; i += 1) {
    const sig = out.readUInt32LE(i);
    const [flag, method] = sig === 0x02014b50 ? [i + 8, i + 10] : sig === 0x04034b50 ? [i + 6, i + 8] : [-1, -1];
    if (flag < 0) continue;
    if (edit.encrypted) out.writeUInt16LE(out.readUInt16LE(flag) | 1, flag);
    if (edit.method !== undefined) out.writeUInt16LE(edit.method, method);
  }
  return out;
}

const jpg = Buffer.from(jpeg.encode({ data: Buffer.alloc(2 * 2 * 4, 200), width: 2, height: 2 }, 80).data);
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const pageCount = async (buf: Buffer) => (await PDFDocument.load(buf)).getPageCount();

describe('extractZip — 부산물 · 겹친 이름 · 같은 파일', () => {
  it('운영체제 부산물은 말없이 빼고, 이름이 겹치면 「(2)」, 같은 파일은 하나만 올리고 말한다', async () => {
    const [a, b] = [await plainPdf(1), await plainPdf(2)];
    const { files, notes } = await extractZip(await zipOf({
      '__MACOSX/._계약서.pdf': 'x', '.DS_Store': 'x', '~$설치이력.xlsx': 'x', 'Thumbs.db': 'x',
      '1동/사진대지.pdf': a, '2동/사진대지.pdf': b, '복사본.pdf': a,
    }));
    expect(files.map((f) => f.name)).toEqual(['사진대지.pdf', '사진대지 (2).pdf']);
    expect(notes).toEqual([{ message: '같은 파일이 또 들어 있어 하나만 올린 것 1건 — 복사본.pdf(= 사진대지.pdf)' }]);
  });
});

describe('extractZip — 확장자가 아니라 내용으로 가른다', () => {
  it('「.jfif」 사진 · 확장자 없는 스캔 · 이름만 .jpg 인 PDF 도 PDF 로 판독에 간다', async () => {
    const [scan, misnamed] = [await plainPdf(2), await plainPdf(3)];
    const { files, notes } = await extractZip(await zipOf({
      '사진.jfif': jpg, '스캔': scan, '도장.png': png, '계약서.jpg': misnamed,
    }));
    expect(files.map((f) => [f.name, f.mimeType])).toEqual([
      ['사진.pdf', 'application/pdf'], ['스캔.pdf', 'application/pdf'],
      ['도장.pdf', 'application/pdf'], ['계약서.pdf', 'application/pdf'],
    ]);
    expect(await pageCount(files[0].buffer)).toBe(1);
    expect(files[1].buffer.equals(scan)).toBe(true); // 원본 그대로
    expect(await pageCount(files[3].buffer)).toBe(3);
    expect(notes).toEqual([]);
  });

  it('머리가 1KB 뒤에 있는 PDF 는 PDF 고, 머리가 아예 없는 「.pdf」는 판독하지 않고 말한다', async () => {
    const pdf = await plainPdf(1);
    const { files, notes } = await extractZip(await zipOf({
      '앞에 빈칸.pdf': Buffer.concat([Buffer.alloc(2000, 0x20), pdf]),
      '다운로드.pdf': '<!DOCTYPE html><html><body>로그인이 필요합니다</body></html>',
    }));
    expect(files.map((f) => [f.name, f.mimeType])).toEqual([
      ['앞에 빈칸.pdf', 'application/pdf'], ['다운로드.pdf', 'application/octet-stream'],
    ]);
    expect(notes).toEqual([{
      file: '다운로드.pdf',
      message: '이름은 PDF 인데 내용이 PDF 가 아닌 파일 1건 — 다운로드.pdf — 판독하지 않고 이름으로 칸을 정했습니다. 원본을 다시 받아 올려 주세요.',
    }]);
  });

  it('★4KB 아래 작은 사진도 PDF 로 바뀐다★ — Node 버퍼 풀에서 잘린 버퍼를 pdf-lib 이 처음부터 읽던 것', async () => {
    const pooled = Buffer.from(jpg); // 작은 Buffer.from 은 공유 풀에서 잘려 byteOffset 이 0 이 아니다
    expect(pooled.length).toBeLessThan(4096);
    const { files, notes } = await extractZip(await zipOf({ '도장.jpg': pooled }));
    expect(files.map((f) => [f.name, f.mimeType])).toEqual([['도장.pdf', 'application/pdf']]);
    expect(notes).toEqual([]);
  });

  it('PDF 로 바꾸지 못한 사진은 빼지 않고 원본 그대로 올리고 말한다', async () => {
    const broken = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('not really a jpeg '.repeat(8))]);
    const { files, notes } = await extractZip(await zipOf({ '현장사진.jpg': broken }));
    expect(files.map((f) => [f.name, f.mimeType])).toEqual([['현장사진.jpg', 'image/jpeg']]);
    expect(notes).toEqual([{
      file: '현장사진.jpg',
      message: '「현장사진.jpg」 — 사진을 PDF 로 바꾸지 못해 원본 그대로 올렸습니다. 판독하지 않았으니 맞는 칸인지 확인해 주세요.',
    }]);
  });

  it('내용으로 본 형식', () => {
    expect(sniffFile(jpg)).toBe('jpg');
    expect(sniffFile(png)).toBe('png');
    expect(sniffFile(Buffer.from('\0\0\0\x18ftypheic\0\0\0\0'))).toBe('heic');
    expect(sniffFile(Buffer.from('PK\x03\x04rest'))).toBe('zip');
    expect(sniffFile(Buffer.from('%PDF-1.7'))).toBe('pdf');
    expect(sniffFile(Buffer.from('II*\0'))).toBeNull();
  });
});

describe('extractZip — 판독하지 않는 것 · 받지 않는 것은 말한다', () => {
  it('한글 · TIFF 는 올리고 말하고, 영상 · 다른 압축 · 빈 파일은 빼고 말한다', async () => {
    const { files, notes } = await extractZip(await zipOf({
      '공문.hwp': 'HWP Document File', '스캔.tif': 'II*\0rest', '현장영상.mp4': '\0\0\0 ftypmp42',
      '서류.egg': 'EGGA', '빈.pdf': '',
    }));
    expect(files.map((f) => [f.name, f.mimeType])).toEqual([['공문.hwp', 'application/x-hwp'], ['스캔.tif', 'image/tiff']]);
    expect(notes.map((n) => n.message)).toEqual([
      '판독하지 않는 형식이라 이름으로만 칸을 정한 파일 2건 — 공문.hwp · 스캔.tif — PDF 로 바꿔 올리면 판독이 서류 칸을 고릅니다.',
      'ZIP 이 아닌 압축이라 풀지 못한 파일 1건 — 서류.egg — ZIP 으로 다시 압축해 올려 주세요.',
      '서류로 받지 않는 형식이라 뺀 파일 1건 — 현장영상.mp4',
      '빈 파일(0바이트)이라 뺀 파일 1건 — 빈.pdf',
    ]);
    expect(notes[0].file).toBe('공문.hwp');
  });

  it('엑셀 · 워드 · 한글(hwpx)은 그 자체가 ZIP 이어도 풀지 않는다', async () => {
    const inner = (n: number) => zipOf({ '[Content_Types].xml': `<Types n="${n}"/>` });
    const { files } = await extractZip(await zipOf({
      '설치이력.xlsx': await inner(1), '계약서 초안.docx': await inner(2), '공문.hwpx': await inner(3),
    }));
    expect(files.map((f) => f.name)).toEqual(['설치이력.xlsx', '계약서 초안.docx', '공문.hwpx']);
  });
});

describe('extractZip — ZIP 안의 ZIP', () => {
  it('한 겹은 풀어 같이 넣고, 그 안의 ZIP 은 풀지 않고, 열지 못한 ZIP 은 말한다', async () => {
    const deep = await zipOf({ '안쪽.pdf': await plainPdf(1) });
    const inner = await zipOf({ '합의서.pdf': await plainPdf(2), 'deep.zip': deep });
    const { files, notes } = await extractZip(await zipOf({
      'inner.zip': inner, 'broken.zip': 'not a zip at all', '계약서.pdf': await plainPdf(3),
    }));
    expect(files.map((f) => f.name)).toEqual(['합의서.pdf', '계약서.pdf']);
    expect(notes).toEqual([
      { file: 'broken.zip', message: 'ZIP 안의 「broken.zip」: ZIP 을 열지 못했습니다 — 파일이 깨졌거나 다 받지 못했습니다. 다시 압축해 올려 주세요.' },
      { message: 'ZIP 안의 ZIP 안에 든 ZIP 은 풀지 않았습니다 1건 — deep.zip — 한 겹으로 압축해 올려 주세요.' },
    ]);
  });
});

describe('extractZip — 열지 못하는 ZIP 은 고칠 수 있는 말로', () => {
  it('암호 · 모르는 압축 방식 · 깨진 ZIP · ZIP 이 아닌 것', async () => {
    const ok = await zipOf({ '계약서.pdf': await plainPdf(1) });
    await expect(extractZip(patchZip(ok, { encrypted: true }))).rejects.toThrow('암호가 걸린 ZIP 입니다 — 암호 없이 다시 압축해 올려 주세요.');
    await expect(extractZip(patchZip(ok, { method: 14 }))).rejects.toThrow('지원하지 않는 방식으로 압축된 ZIP 입니다');
    await expect(extractZip(Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(64, 7)]))).rejects.toThrow('ZIP 을 열지 못했습니다');
    await expect(extractZip(await plainPdf(1))).rejects.toThrow('ZIP 형식이 아닙니다.');
  });

  it('다른 압축 이름 — 접수 화면이 같은 목록으로 막는다', () => {
    expect(otherArchiveOf('서류.EGG')).toBe('EGG');
    expect(otherArchiveOf('묶음.tar.gz')).toBe('GZ');
    expect(otherArchiveOf('계약서.zip')).toBeNull();
    expect(otherArchiveOf('계약서.pdf')).toBeNull();
  });
});
