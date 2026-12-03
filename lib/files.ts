/**
 * 파일 정규화 유틸리티.
 * - ZIP → 내부 PDF 추출
 * - SHA256 해시 계산 (중복 차단용)
 * - 표준 네이밍 생성: {현장명}_{카테고리}_{날짜}.pdf
 *
 * 서버 사이드 전용 (Node.js crypto, jszip).
 */
import JSZip from 'jszip';
import { createHash } from 'crypto';
import { PDFDocument } from 'pdf-lib';
import type { FileNote } from '@/types/intake';
import { OTHER_ARCHIVE_EXT } from './archive-ext';

export interface NormalizedFile {
  name: string;
  buffer: Buffer;
  hash: string;
  /** application/pdf(=AI 분류 대상) 또는 xlsx/pptx 등 원본 첨부(통과) */
  mimeType: string;
}

/** PDF(및 이미지→PDF 변환본)만 AI 분류 대상. 그 외는 원본 그대로 첨부(통과) */
export function isPdfFile(file: NormalizedFile): boolean {
  return file.mimeType === 'application/pdf';
}

// 원본 그대로 첨부하는 통과 파일 형식 (AI 분류·분할 안 함)
const PASSTHROUGH_TYPES: Record<string, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ppt: 'application/vnd.ms-powerpoint',
  /*
   * 워드 — 나이스인프라 계약서 초안(워드) 칸이 받는다(2026-10-31). 그전에는 여기 없어서 ZIP 안의 워드를 꺼내지 않았다 —
   * 낸 파일이 소리 없이 빠졌다. 칸은 doc-category-map wordCategory 가 정한다.
   */
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  /*
   * 판독은 못 하지만 서류인 것 — 한글 문서(공문이 흔히 이것이다) · 스캐너의 TIFF · 그 밖의 그림 · 글 파일 (2026-12-03).
   * 그전에는 여기 없어서 ZIP 에서 소리 없이 빠졌다. 칸은 이름으로만 정하고(lib/notion passthroughCategory) 말한다(UNREAD).
   */
  hwp: 'application/x-hwp',
  hwpx: 'application/hwp+zip',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  gif: 'image/gif',
  bmp: 'image/bmp',
  webp: 'image/webp',
  avif: 'image/avif',
  txt: 'text/plain',
  csv: 'text/csv',
};

/** 위 형식 중 이름 말고는 칸을 정할 길이 없는 것 — 엑셀 · 워드 · 파워포인트는 확장자로 칸이 선다 */
const UNREAD = new Set(['hwp', 'hwpx', 'tif', 'tiff', 'gif', 'bmp', 'webp', 'avif', 'txt', 'csv']);


const ZIP_SIGNATURES = [
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.from([0x50, 0x4b, 0x05, 0x06]),
  Buffer.from([0x50, 0x4b, 0x07, 0x08]),
];

/** ZIP 을 풀어 접수할 파일만 — 뺀 것 · 손댄 것의 말이 필요하면 extractZip */
export async function extractAndHashFromZipBuffer(buffer: Buffer): Promise<NormalizedFile[]> {
  return (await extractZip(buffer)).files;
}

const UTF8_STRICT = new TextDecoder('utf-8', { fatal: true });
/* WHATWG 의 euc-kr 은 CP949(윈도우 한글 — 확장 완성형 포함)다 */
const CP949 = new TextDecoder('euc-kr');

/**
 * ZIP 안 파일 이름 바이트 → 글자. UTF-8 표시도 유니코드 이름 칸도 없는 이름에만 불린다(JSZip decodeFileName).
 *
 * ★윈도우 탐색기의 「압축(ZIP) 폴더」는 이름을 CP949 로 적는다★ — JSZip 기본(UTF-8)으로 읽으면 「��ȣ��Ÿ��…」로
 * 깨지고, 판독은 그 이름을 그대로 돌려주지 못해 판독 결과가 파일에 이어지지 않았다: 계약서 묶음이 쪼개지지 않고 기타 칸에,
 * 충전기 이력 엑셀이 실사보고서 칸에 갔다(2026-11-27 HB-2026-298 · 앞서 256 · 291). 맥이 만든 ZIP 도 표시 없이 UTF-8 로
 * 적는 일이 있어 UTF-8 을 먼저 엄격히 읽고, 안 되면 CP949 다. 시험 `test/zip-names.test.ts`.
 */
export function decodeZipName(bytes: Uint8Array | ReadonlyArray<number | string>): string {
  /* JSZip 은 Uint8Array 를 넘긴다(못 쓰는 곳에서만 배열) — 타입이 string[] 이라 글자 한 칸도 받는다 */
  const u8 = bytes instanceof Uint8Array
    ? bytes
    : Uint8Array.from(bytes, (b) => (typeof b === 'string' ? b.charCodeAt(0) : b));
  try {
    return UTF8_STRICT.decode(u8);
  } catch {
    return CP949.decode(u8);
  }
}

export function isZipBuffer(buffer: Buffer): boolean {
  if (buffer.length < 4) return false;
  return ZIP_SIGNATURES.some((signature) => buffer.subarray(0, 4).equals(signature));
}

export interface Extracted {
  files: NormalizedFile[];
  /** 빼거나 손댄 것 — 접수 화면이 띄운다 */
  notes: FileNote[];
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const HEIF_BRANDS = /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/;

/** 내용으로 본 형식 — 확장자가 틀리거나 없는 파일(「.jfif」 · 「스캔」)도 제 길로 간다 */
type Sniffed = 'pdf' | 'jpg' | 'png' | 'heic' | 'zip' | null;
export function sniffFile(buf: Buffer): Sniffed {
  if (isZipBuffer(buf)) return 'zip';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(PNG_SIG)) return 'png';
  if (buf.subarray(4, 8).toString('latin1') === 'ftyp' && HEIF_BRANDS.test(buf.subarray(8, 12).toString('latin1'))) return 'heic';
  // PDF 머리는 첫 1KB 안 어디든 된다(앞에 쓰레기가 붙은 스캐너 PDF 가 있다 — 아크로뱃도 연다)
  if (buf.subarray(0, 1024).includes('%PDF-')) return 'pdf';
  return null;
}

/** 서류가 아니라 운영체제 · 프로그램이 남긴 것 — 말없이 뺀다 */
function isJunk(path: string): boolean {
  if (/(^|\/)__MACOSX\//.test(path)) return true;
  const base = path.split('/').pop() ?? path;
  return base.startsWith('.') //                    .DS_Store · ._이름(맥 자원 포크) · 숨김 파일
    || base.startsWith('~$') //                     오피스가 연 동안 두는 잠금 파일
    || /^(thumbs\.db|ehthumbs\.db|desktop\.ini)$/i.test(base);
}

/** 확장자를 바꾼다 — 없으면 붙인다 */
function withExt(name: string, ext: string): string {
  return /\.[^./]+$/.test(name) ? name.replace(/\.[^./]+$/, `.${ext}`) : `${name}.${ext}`;
}

/** ZIP 을 열지 못한 까닭을 사람이 고칠 수 있는 말로 */
function zipOpenError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err);
  if (/encrypted/i.test(msg)) return new Error('암호가 걸린 ZIP 입니다 — 암호 없이 다시 압축해 올려 주세요.');
  if (/compression .* unknown/i.test(msg)) {
    return new Error('지원하지 않는 방식으로 압축된 ZIP 입니다 — 윈도우 탐색기나 맥의 기본 압축으로 다시 압축해 올려 주세요.');
  }
  return new Error('ZIP 을 열지 못했습니다 — 파일이 깨졌거나 다 받지 못했습니다. 다시 압축해 올려 주세요.');
}

/**
 * ZIP 을 풀어 접수할 파일로 — PDF 는 그대로, 사진은 PDF 로, 엑셀 · 워드 같은 것은 원본 그대로(통과).
 *
 * ★빼거나 손댄 것은 말한다★ (2026-12-03 「모든 종류의 케이스에 대응」) — 그전에는 모르는 형식 · 사진 변환 실패 · 깨진 파일이
 * 로그 한 줄도 없이(사진은 console 한 줄) 빠져, 낸 사람은 낸 줄 알고 칸은 비었다.
 *  · 말없이 빼는 것   운영체제 · 프로그램의 부산물(isJunk) · 폴더
 *  · 빼고 말하는 것   빈 파일 · 꺼내다 깨진 파일 · 서류가 아닌 형식 · 같은 파일이 또 든 것(하나만 올린다) · ZIP 안의 ZIP 안의 ZIP
 *  · 올리고 말하는 것 판독하지 않는 형식(한글 · TIFF …) · PDF 로 바꾸지 못한 사진 — 원본 그대로 이름으로 칸을 정한다
 *  · 손대는 것       ZIP 안의 ZIP 은 한 겹 풀어 같이 넣는다 · 확장자와 내용이 다르면 내용을 따른다 · 이름이 겹치면 「이름 (2)」
 *  · 그 밖에 말하는 것 ZIP 이 아닌 압축(egg · rar · 7z …) · 이름만 .pdf 인 파일 · 열지 못한 안쪽 ZIP
 */
export async function extractZip(buffer: Buffer): Promise<Extracted> {
  if (!isZipBuffer(buffer)) throw new Error('ZIP 형식이 아닙니다.');
  const zip = await JSZip.loadAsync(buffer, { decodeFileName: decodeZipName }).catch((err: unknown) => {
    throw zipOpenError(err);
  });

  const files: NormalizedFile[] = [];
  const notes: FileNote[] = [];
  const used = new Set<string>();
  const seen = new Map<string, string>(); // 원본 바이트의 해시 → 먼저 넣은 이름
  const empty: string[] = [];
  const broken: string[] = [];
  const foreign: string[] = [];
  const archives: string[] = [];
  const notPdf: string[] = [];
  const unread: string[] = [];
  const twice: string[] = [];
  const deep: string[] = [];

  /** 넣고 붙인 이름을 돌려준다 — 같은 파일이 이미 있으면 넣지 않고 null */
  const push = (name: string, buf: Buffer, mimeType: string, source: Buffer): string | null => {
    const key = sha256(source);
    const first = seen.get(key);
    if (first) {
      twice.push(`${name}(= ${first})`);
      return null;
    }
    const unique = uniqueFileName(name.normalize('NFC'), used);
    seen.set(key, unique);
    files.push({ name: unique, buffer: buf, hash: sha256(buf), mimeType });
    return unique;
  };

  const walk = async (entries: JSZip, depth: number): Promise<void> => {
    for (const [path, entry] of Object.entries(entries.files)) {
      if (entry.dir || isJunk(path)) continue;
      const baseName = (path.split('/').pop() ?? path).normalize('NFC');
      let source: Buffer;
      try {
        source = await entry.async('nodebuffer');
      } catch (err) {
        console.warn(`[files] ZIP 안 파일을 꺼내지 못함: ${baseName}`, err);
        broken.push(baseName);
        continue;
      }
      if (source.length === 0) {
        empty.push(baseName);
        continue;
      }

      const ext = baseName.includes('.') ? (baseName.split('.').pop() ?? '').toLowerCase() : '';
      const kind = sniffFile(source);
      const officeLike = ext in PASSTHROUGH_TYPES && !UNREAD.has(ext); // 엑셀 · 워드 · 파워포인트는 그 자체가 ZIP 이다

      if (officeLike) {
        push(baseName, source, PASSTHROUGH_TYPES[ext], source);
      } else if (kind === 'pdf') {
        push(ext === 'pdf' ? baseName : withExt(baseName, 'pdf'), source, 'application/pdf', source);
      } else if (kind === 'jpg' || kind === 'png' || kind === 'heic') {
        try {
          const pdf = kind === 'heic'
            ? await imageToPdf(await heicToPng(source), 'png') // HEIC(아이폰 사진)는 PNG 로 먼저
            : await imageToPdf(source, kind);
          push(withExt(baseName, 'pdf'), pdf, 'application/pdf', source);
        } catch (err) {
          // 깨졌거나 pdf-lib 이 못 싣는 그림 — 빼지 않고 원본 그대로 올린다(사람이 열어 본다)
          console.warn(`[files] 사진을 PDF 로 바꾸지 못함 — 원본 그대로: ${baseName}`, err);
          const mime = kind === 'heic' ? 'image/heic' : kind === 'png' ? 'image/png' : 'image/jpeg';
          const name = push(baseName, source, mime, source);
          if (name) {
            notes.push({
              file: name,
              message: `「${name}」 — 사진을 PDF 로 바꾸지 못해 원본 그대로 올렸습니다. 판독하지 않았으니 맞는 칸인지 확인해 주세요.`,
            });
          }
        }
      } else if (ext === 'zip') {
        // ZIP 안의 ZIP 은 한 겹만 푼다 — 내용이 ZIP 이 아니어도 여기서 「열지 못함」으로 말한다(깨진 ZIP 이다)
        if (depth > 0) {
          deep.push(baseName);
          continue;
        }
        const inner = await JSZip.loadAsync(source, { decodeFileName: decodeZipName }).catch((err: unknown) => {
          notes.push({ file: baseName, message: `ZIP 안의 「${baseName}」: ${zipOpenError(err).message}` });
          return null;
        });
        if (inner) await walk(inner, depth + 1);
      } else if (OTHER_ARCHIVE_EXT.test(baseName)) {
        archives.push(baseName);
      } else if (ext in PASSTHROUGH_TYPES) {
        const name = push(baseName, source, PASSTHROUGH_TYPES[ext], source);
        if (name) unread.push(name);
      } else if (ext === 'pdf') {
        /*
         * 머리가 첫 1KB 밖에 있으면 PDF 다(판독이 열 수도 있다 — 못 열면 판독 단계가 말한다, lib/claude-chunked).
         * 머리가 아예 없으면 PDF 가 아니다 — 받다 끊긴 파일 · 이름만 .pdf 인 웹 문서. 판독에 보내 봐야 거절만 받으니
         * 원본 그대로 이름으로 칸을 정하고 말한다.
         */
        if (source.includes('%PDF-')) {
          push(baseName, source, 'application/pdf', source);
        } else {
          const name = push(baseName, source, 'application/octet-stream', source);
          if (name) notPdf.push(name);
        }
      } else {
        foreign.push(baseName);
      }
    }
  };
  await walk(zip, 0);

  const list = (names: string[]) => names.join(' · ');
  if (unread.length > 0) {
    notes.push({
      file: unread[0],
      message: `판독하지 않는 형식이라 이름으로만 칸을 정한 파일 ${unread.length}건 — ${list(unread)} — PDF 로 바꿔 올리면 판독이 서류 칸을 고릅니다.`,
    });
  }
  if (notPdf.length > 0) {
    notes.push({
      file: notPdf[0],
      message: `이름은 PDF 인데 내용이 PDF 가 아닌 파일 ${notPdf.length}건 — ${list(notPdf)} — 판독하지 않고 이름으로 칸을 정했습니다. 원본을 다시 받아 올려 주세요.`,
    });
  }
  if (archives.length > 0) {
    notes.push({ message: `ZIP 이 아닌 압축이라 풀지 못한 파일 ${archives.length}건 — ${list(archives)} — ZIP 으로 다시 압축해 올려 주세요.` });
  }
  if (foreign.length > 0) notes.push({ message: `서류로 받지 않는 형식이라 뺀 파일 ${foreign.length}건 — ${list(foreign)}` });
  if (empty.length > 0) notes.push({ message: `빈 파일(0바이트)이라 뺀 파일 ${empty.length}건 — ${list(empty)}` });
  if (broken.length > 0) {
    notes.push({ message: `ZIP 안에서 깨져 꺼내지 못한 파일 ${broken.length}건 — ${list(broken)} — 다시 압축해 올려 주세요.` });
  }
  if (twice.length > 0) notes.push({ message: `같은 파일이 또 들어 있어 하나만 올린 것 ${twice.length}건 — ${list(twice)}` });
  if (deep.length > 0) {
    notes.push({ message: `ZIP 안의 ZIP 안에 든 ZIP 은 풀지 않았습니다 ${deep.length}건 — ${list(deep)} — 한 겹으로 압축해 올려 주세요.` });
  }
  return { files, notes };
}

/**
 * HEIC/HEIF → PNG 변환. heic-convert(libheif wasm)를 필요할 때만 동적 로드.
 * (JPEG 출력은 pdf-lib embedJpg가 거부하는 경우가 있어 PNG로 변환)
 */
/**
 * 사진 한 장을 PDF 로 — 판독은 PDF 로 보낸다(접수 ZIP 과 같은 변환). 사진이 아니면 null.
 * 기설치 증빙 대조(lib/legacy-evidence)가 칸에 올라온 사진을 읽을 때 쓴다.
 */
export async function imageFileToPdf(name: string, buffer: Buffer): Promise<NormalizedFile | null> {
  const lower = name.toLowerCase();
  const kind = /\.png$/.test(lower) ? 'png' : /\.jpe?g$/.test(lower) ? 'jpg' : /\.hei[cf]$/.test(lower) ? 'heic' : null;
  if (!kind) return null;
  const pdf = kind === 'heic' ? await imageToPdf(await heicToPng(buffer), 'png') : await imageToPdf(buffer, kind);
  return { name, buffer: pdf, hash: sha256(pdf), mimeType: 'application/pdf' };
}

async function heicToPng(heicBuffer: Buffer): Promise<Buffer> {
  const convert = (await import('heic-convert')).default;
  const out = await convert({ buffer: heicBuffer, format: 'PNG' });
  return Buffer.from(out);
}

async function imageToPdf(imageBuffer: Buffer, kind: 'png' | 'jpg'): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  /*
   * ★떼어 낸 사본으로 넘긴다★ (2026-12-03) — pdf-lib 의 JPEG 읽기는 `new DataView(bytes.buffer)` 로 ★바탕 메모리의 처음부터★
   * 읽는다. Node 는 4KB 아래 버퍼를 공유 풀에서 잘라 주므로(byteOffset ≠ 0) 작은 사진은 풀의 앞부분을 읽어 「SOI not found
   * in JPEG」로 실패했다(ZIP 에서 꺼낸 작은 사진 · 도장 그림). 사본은 제 메모리를 처음부터 갖는다.
   */
  const bytes = new Uint8Array(imageBuffer);
  const image = kind === 'png'
    ? await pdfDoc.embedPng(bytes)
    : await pdfDoc.embedJpg(bytes);
  const page = pdfDoc.addPage([image.width, image.height]);
  page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
  return Buffer.from(await pdfDoc.save());
}

function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

/**
 * 표준 파일명 생성: {현장명}_{카테고리}.{ext}
 * 파일명에 허용되지 않는 문자는 '_'로 대체. ext 기본값은 pdf.
 *
 * ★「기타」만 제목을 뒤에 붙인다 (한백 지적 2026-08-31).★ 나머지 스무 카테고리는 이름이
 * 곧 그 서류가 무엇인지를 말하지만, 기타는 「위 스무 개가 아니다」는 말뿐이라 무슨 서류인지
 * 이름에서 사라졌다 — 통합 PDF 에서 잘려 나온 조각은 원본 파일명조차 없어서, 열어 보기
 * 전에는 알 길이 없었다. 그래서 판독기가 읽은 문서 제목을 이름에 싣는다:
 *   {현장명}_기타_전기차 등록대수 확인 공문.pdf
 * 제목이 없으면(판독 실패·이름 규칙만으로 온 파일) 그냥 「기타」다 — 없는 것을 지어내지 않는다.
 */
export function buildStandardName(
  현장명: string,
  category: string,
  ext: string = 'pdf',
  /** 문서에 적힌 제목 — 기타일 때만 쓴다 */
  title?: string | null
): string {
  // 파일명용 카테고리 줄임말
  const categoryShort: Record<string, string> = {
    '계약서': '계약서',
    '계약서 초안': '계약서초안',
    '합의서': '합의서',
    '직인사용 동의서': '직인동의서',
    '행위신고 업무대행 동의서': '행위신고동의서',
    '전기차충전시설 설치신청서': '설치신청서',
    '개인정보 동의서': '개인정보동의서',
    '사전현장컨설팅 결과서': '사전컨설팅',
    '사진대지': '사진대지',
    '입주자대표회의 회의록': '회의록',
    '관리단 회의록': '관리단회의록',
    '한전 전기요금 청구서': '한전청구서',
    '건축물대장': '건축물대장',
    'K-apt 스크린샷': 'kapt스크린샷',
    '설치승인서': '설치승인서',
    // 2026-09-02 에 생긴 분류 넷 — 여기 빠져 있어 표준 파일명이 「기타」로 붙었다 (감사 M24)
    '기설치 충전기 설치이력': '기설치이력',
    '기설치 증빙자료': '기설치증빙',
    '별지2 사전체크리스트': '사전체크리스트',
    '설치승낙서': '설치승낙서',
    '사업자등록증': '사업자등록증',
    '고유번호증': '고유번호증',
    '실사보고서': '실사보고서',
    '견적서': '견적서',
    '기타': '기타',
  };

  const catShort = categoryShort[category] ?? '기타';
  // Windows/macOS 파일명 금지 문자 제거
  const clean = (v: string) => v.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  const safeName = clean(현장명);
  /*
   * 제목은 기타에만, 그리고 길이를 자른다 — 공문 제목이 한 문장인 일이 있어서
   * 그대로 붙이면 파일명이 화면 밖으로 나간다. 자를 때는 말줄임을 넣지 않는다(파일명이다).
   */
  const tail = catShort === '기타' && title?.trim()
    /* 공백 접기가 먼저다 — 뒤에 하면 줄바꿈이 금지 문자로 잡혀 「협조_요청」이 된다 */
    ? `_${clean(title.replace(/\s+/g, ' ')).slice(0, 40)}`
    : '';
  return `${safeName}_${catShort}${tail}.${ext}`;
}

/**
 * ZIP 안에서 이름이 겹치면 뒷것이 앞것을 조용히 덮는다 (감사 2026-09-04 M26) — 같은 이름은 「이름 (2).pdf」로 비켜 간다.
 * used 에 쓴 이름을 쌓아 두고 부른다.
 */
export function uniqueFileName(name: string, used: Set<string>): string {
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  let candidate = name;
  for (let n = 2; used.has(candidate); n += 1) candidate = `${base} (${n})${ext}`;
  used.add(candidate);
  return candidate;
}
