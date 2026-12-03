/**
 * 판독 한 번에 못 싣는 큰 묶음을 ★나눠 읽고 합친다★ (서버 전용).
 *
 * ★왜 필요한가★ 판독 요청 하나는 32MB 가 한도이고 base64 로 실으면 1.33배가 되므로
 * 원본 기준 20MB 씩만 보낸다. 그전에는 ZIP 안 PDF 합계가 20MB 를 넘으면 접수를 통째로
 * 거절했다 — 2026-10-01 에 32MB·42MB 묶음 둘이 그렇게 막혔고, 그 거절 문구는 화면
 * 맨 아래에 떠서 접수하는 사람은 「스캔 중」 뒤에 아무 일도 없는 것으로 봤다
 * (한백 지시 「그냥 50메가 이상 파일 받게 해」).
 *
 * ★나누는 법★ 파일은 통째로 묶음에 담는다(한 묶음 20MB · 100쪽 · 40파일까지). 한 파일이 혼자 한도를
 * 넘으면 쪽 단위로 잘라 조각을 따로 담는다 — 이름에 조각 표지를 붙이고, 판독이 돌려준
 * 쪽 번호에 조각의 시작 쪽을 더해 원본 파일의 쪽으로 되돌린다. 그래서 뒤 단계
 * (buildUploadItems 의 쪽대로 자르기)는 나눠 읽은 줄 모른다.
 *
 * ★합치는 법★ 서류 목록(files)은 이어 붙인다. 현장 값(현장명·주소·대수…)은 묶음 순서대로
 * 처음 나온 값을 쓴다 — 계약서가 든 묶음이 보통 앞이고(ZIP 안 순서), 값이 갈리면 사람이
 * 접수 화면에서 본다. 운영사는 합집합, 확신도는 큰 쪽.
 *
 * ★못 읽은 것은 말한다★ (2026-12-03 「모든 종류의 케이스에 대응」) — 여는 암호 · 판독이 받지 않은 파일 ·
 * 혼자 한도를 넘는 쪽 · 판독이 답하지 않은 쪽을 알릴 것(notes)으로 돌려준다. 그전에는 로그 한 줄뿐이었다.
 */
import { PDFDocument } from 'pdf-lib';
import type { ClassifiedFileInfo, ExtractedMetadata, FileCategory, FileNote } from '@/types/intake';
import { classifyAndExtract, isRejectedForContent } from './claude';
import type { NormalizedFile } from './files';
import { mbText, pagesText } from './page-list';
import { decryptInPlace, type PdfLock } from './pdf-decrypt';
import { dropUnusedImages } from './pdf-slim';

/** 한 번의 판독에 싣는 원본 크기 — base64(1.33배)로 32MB 요청 한도 아래에 선다 */
export const READ_BUDGET_BYTES = 20 * 1024 * 1024;
/**
 * 한 번의 판독에 싣는 쪽 수 — 요청 한도(600쪽)보다 훨씬 아래다. 쪽이 많으면 한 번 묻는 데 50초(CALL_TIMEOUT)를 넘겨
 * 세 번 다 시간 초과로 끝난다. 글자 위주 PDF 는 20MB 에 수백 쪽이 들어가 크기만으로는 막히지 않는다.
 */
export const READ_BUDGET_PAGES = 100;
/** 한 번의 판독에 싣는 파일 수 — 답(files 배열)이 길어져 자리(max_tokens)에서 잘리지 않게 */
export const READ_BUDGET_FILES = 40;
/**
 * 여기를 넘으면 받지 않는다 — 판독 호출이 열 번을 넘어 접수 시간(라우트 300초)을 넘긴다.
 * 이만큼 큰 묶음은 거의 언제나 해상도를 안 줄인 스캔이라 줄여 달라고 하는 편이 맞다.
 */
export const READ_MAX_TOTAL_BYTES = 160 * 1024 * 1024;
/** 동시에 도는 판독 수 — 한꺼번에 두드리면 과부하(529)로 되레 늦다. 나눠 다시 읽는 것도 이 자리를 같이 쓴다 */
const CONCURRENCY = 3;

/** 큰 파일에서 잘라 낸 조각 — 판독 결과를 원본으로 되돌릴 때 쓴다 */
export interface Part {
  file: NormalizedFile;
  /** 원본 파일 이름 */
  origin: string;
  /** 이 조각의 첫 쪽이 원본에서 몇 쪽 뒤인가 (0부터) */
  offset: number;
  pages: number;
  /** 원본의 전체 쪽수 — 판독에서 빠진 쪽을 채울 때 쓴다(cover) */
  total: number;
}

/** 판독이 못 읽은 것 · 손댄 것 — 접수 · PDF 분류가 화면에 띄운다. file 은 원본 파일 이름(어느 칸에 앉았는지 찾는 열쇠) */
export type ReadNote = FileNote;

export interface ChunkedRead {
  /** 한 묶음도 못 읽었으면 null — 까닭은 notes 에 */
  metadata: ExtractedMetadata | null;
  notes: ReadNote[];
}

/** 판독에서 빠진 쪽을 앞 서류에 붙인 기록(cover) */
export interface Covered {
  origin: string;
  page: number;
  /** 붙인 서류의 종류 */
  host: FileCategory;
}

/** 판독에 싣는 한 덩이 — 파일 통째 또는 조각 */
interface Unit {
  file: NormalizedFile;
  /** 모르면(pdf-lib 이 못 연 PDF) 1 로 센다 */
  pages: number;
}

const mb = (n: number) => Math.round(n / 1024 / 1024);
const range = (start: number, n: number) => Array.from({ length: n }, (_, i) => start + i);

/** 크기 때문에 거절할 때의 말 — 접수 화면이 ZIP 놓는 자리 바로 밑에 띄운다 */
export function tooLargeMessage(totalBytes: number): string {
  return `PDF 합계가 ${mb(totalBytes)}MB 라 읽을 수 없습니다(최대 ${mb(READ_MAX_TOTAL_BYTES)}MB). `
    + '스캔 해상도를 낮춰(200dpi·흑백 권장) 파일을 줄이거나 ZIP 을 나눠 올려 주세요.';
}

/**
 * 혼자 한도(크기 · 쪽)를 넘는 PDF 를 쪽 단위 조각으로 — 조각마다 한도 아래가 되게 줄여 가며 자른다.
 * 한 쪽이 혼자 크기 한도를 넘으면 그 쪽은 싣지 않고 tooBig 에 적는다 — 보내면 요청 전체가 실패한다.
 */
async function splitByBudget(file: NormalizedFile, src: PDFDocument, tooBig: number[]): Promise<Part[]> {
  // 쓰지 않는 그림을 먼저 걷는다 — 앞 쪽 사진을 다 이어 받은 스캔이 쪽마다 수십 MB 로 잘렸다(lib/pdf-slim)
  dropUnusedImages(src);
  const total = src.getPageCount();
  const parts: Part[] = [];
  let start = 0;
  let seq = 1;
  while (start < total) {
    // 쪽당 평균 크기로 첫 어림을 잡고, 넘으면 줄인다
    let take = Math.max(1, Math.floor((total - start) * (READ_BUDGET_BYTES / file.buffer.length) * 0.9));
    take = Math.min(take, total - start, READ_BUDGET_PAGES);
    for (;;) {
      const doc = await PDFDocument.create();
      for (const p of await doc.copyPages(src, range(start, take))) doc.addPage(p);
      const bytes = Buffer.from(await doc.save());
      if (bytes.length <= READ_BUDGET_BYTES || take === 1) {
        if (bytes.length <= READ_BUDGET_BYTES) {
          const stem = file.name.replace(/\.pdf$/i, '');
          parts.push({
            file: { ...file, name: `${stem}__조각${seq}.pdf`, buffer: bytes },
            origin: file.name,
            offset: start,
            pages: take,
            total,
          });
        } else {
          console.warn(`[intake] ${file.name} ${start + 1}쪽이 혼자 ${mb(bytes.length)}MB — 판독에서 뺍니다`);
          tooBig.push(start + 1);
        }
        start += take;
        seq += 1;
        break;
      }
      take = Math.max(1, Math.floor(take * (READ_BUDGET_BYTES / bytes.length) * 0.9));
    }
  }
  return parts;
}

/**
 * 판독에 실을 덩이를 만든다 — 파일마다 한 번 연다.
 *  · 보안 설정(암호)이 걸린 PDF 는 ★푼 사본★을 싣는다(원본은 그대로 저장된다). 판독이 암호 걸린 PDF 를 받는다는
 *    보장이 없고, 혼자 한도를 넘어 쪼갤 때 암호문을 옮기면 빈 쪽이 된다(lib/pdf-decrypt).
 *  · 여는 암호가 있으면 싣지 않는다 — 판독도 못 연다.
 *  · pdf-lib 이 못 여는 PDF 는 그대로 싣는다 — 판독은 열 수 있다. 거절되면 readBin 이 가려낸다.
 */
async function unitsOf(
  pdfs: NormalizedFile[],
  parts: Map<string, Part>,
  tooBig: Map<string, number[]>,
  notes: ReadNote[],
): Promise<Unit[]> {
  const units: Unit[] = [];
  for (const f of pdfs) {
    const opened = await openForRead(f.buffer);
    if (opened === 'locked') {
      notes.push({ file: f.name, message: `「${f.name}」 — 여는 암호가 걸린 PDF 라 읽지 못했습니다. 암호를 풀어 다시 올려 주세요.` });
      continue;
    }
    if (!opened) {
      if (f.buffer.length <= READ_BUDGET_BYTES) units.push({ file: f, pages: 1 });
      else notes.push({ file: f.name, message: `「${f.name}」 — 열리지 않는 ${mbText(f.buffer.length)} PDF 라 읽지 못했습니다. 파일이 깨졌을 수 있습니다.` });
      continue;
    }
    const { doc, lock, pages } = opened;
    const small = f.buffer.length <= READ_BUDGET_BYTES && pages <= READ_BUDGET_PAGES;
    if (lock === 'unsupported') {
      // 풀지 못한 암호문을 옮기면 빈 쪽이다 — 통째로만 싣는다
      if (small) units.push({ file: f, pages });
      else notes.push({ file: f.name, message: `「${f.name}」 — 풀 수 없는 보안이 걸린 ${mbText(f.buffer.length)} · ${pages}쪽 PDF 라 읽지 못했습니다. 보안을 풀어 다시 올려 주세요.` });
      continue;
    }
    /*
     * 쪽을 옮겨 새로 짓다 깨진 쪽에서 던질 수 있다 — 그 파일만 말하고 넘어간다. 그전에는 한 파일의 오류가 판독 전체를
     * 「자동 분류 실패」로 만들어 멀쩡한 서류까지 칸을 못 찾았다.
     */
    try {
      if (small) {
        units.push({ file: lock === 'opened' ? { ...f, buffer: Buffer.from(await doc.save()) } : f, pages });
        continue;
      }
      const skipped: number[] = [];
      const cut = await splitByBudget(f, doc, skipped);
      for (const part of cut) {
        parts.set(part.file.name.normalize('NFC'), part);
        units.push({ file: part.file, pages: part.pages });
      }
      if (skipped.length > 0) tooBig.set(f.name, skipped);
    } catch (err) {
      console.warn(`[intake] ${f.name} — 판독에 실을 사본을 짓지 못함:`, err);
      // 작으면 원본 그대로 보낸다 — 판독은 열 수도 있다(못 열면 readBin 이 가려 말한다)
      if (small) units.push({ file: f, pages });
      else notes.push({ file: f.name, message: `「${f.name}」 — ${mbText(f.buffer.length)} · ${pages}쪽 PDF 를 판독에 실을 만큼 나누지 못해 읽지 못했습니다. 파일이 깨졌을 수 있습니다.` });
    }
  }
  return units;
}

/**
 * 판독에 실을 PDF 를 연다 — 보안 설정은 풀고, 쪽 수까지 세어야 연 것이다. pdf-lib 은 깨진 파일도 너그럽게 「열고」 쪽을 셀 때
 * 던진다 — 그 오류가 접수 전체를 「자동 분류 실패」로 만들었다. 못 열면 null(그대로 보낼지는 부르는 쪽이 크기로 정한다).
 */
async function openForRead(buf: Buffer): Promise<{ doc: PDFDocument; lock: PdfLock; pages: number } | 'locked' | null> {
  try {
    const doc = await PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false });
    const lock = decryptInPlace(doc, buf);
    if (lock === 'locked') return 'locked';
    return { doc, lock, pages: doc.getPageCount() };
  } catch {
    return null;
  }
}

/** 판독 단위(묶음)를 만든다 — ZIP 안 순서를 지킨다(앞 묶음의 현장 값이 먼저다 · 머리말) */
function packBins(units: Unit[]): NormalizedFile[][] {
  const bins: NormalizedFile[][] = [];
  let cur: NormalizedFile[] = [];
  let size = 0;
  let pages = 0;
  for (const u of units) {
    if (cur.length > 0 && (
      size + u.file.buffer.length > READ_BUDGET_BYTES
      || pages + u.pages > READ_BUDGET_PAGES
      || cur.length >= READ_BUDGET_FILES
    )) {
      bins.push(cur);
      cur = [];
      size = 0;
      pages = 0;
    }
    cur.push(u.file);
    size += u.file.buffer.length;
    pages += u.pages;
  }
  if (cur.length > 0) bins.push(cur);
  return bins;
}

/** 판독 자리 n 개 — 나눠 다시 읽는 것도 같은 자리를 쓴다(자리를 쥔 채 자식을 기다리지 않는다) */
function slots(n: number) {
  let busy = 0;
  const waiting: Array<() => void> = [];
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (busy < n) busy += 1;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else busy -= 1;
    }
  };
}

interface BinRead {
  results: ExtractedMetadata[];
  /** 혼자 보내도 판독이 받지 않은 파일 */
  rejected: NormalizedFile[];
}

/**
 * 한 묶음을 읽는다. ★내용 때문에 거절되면 반씩 나눠 다시 읽는다★ — 깨진 PDF 한 장이 묶음 전체를 거절당하게 해,
 * 함께 실린 멀쩡한 서류까지 판독 결과 없이 기타로 떨어졌다. 혼자 남은 파일이 또 거절되면 그 파일만 못 읽은 것이다.
 * 시간 초과 · 과부하는 나눠도 낫지 않으므로 그 묶음만 버린다(classifyAndExtract 가 이미 다시 시도했다).
 */
async function readBin(bin: NormalizedFile[], tag: string, slot: ReturnType<typeof slots>): Promise<BinRead> {
  try {
    return { results: [await slot(() => classifyAndExtract(bin, tag))], rejected: [] };
  } catch (err) {
    if (!isRejectedForContent(err)) {
      console.warn(`[intake] 판독 실패 — ${bin.map((f) => f.name).join(' · ')}:`, err);
      return { results: [], rejected: [] };
    }
    if (bin.length === 1) return { results: [], rejected: bin };
    console.warn(`[intake] 판독이 ${bin.length}개 묶음을 거절 — 반씩 나눠 다시 읽습니다`);
    const mid = Math.ceil(bin.length / 2);
    const [a, b] = await Promise.all([readBin(bin.slice(0, mid), tag, slot), readBin(bin.slice(mid), tag, slot)]);
    return { results: [...a.results, ...b.results], rejected: [...a.rejected, ...b.rejected] };
  }
}

/** 조각 이름·쪽을 원본으로 되돌린다 */
function restore(info: ClassifiedFileInfo, parts: Map<string, Part>): ClassifiedFileInfo {
  const part = parts.get(info.originalName.normalize('NFC'));
  if (!part) return info;
  const pages = info.pages && info.pages.length > 0
    ? info.pages.filter((p) => p >= 1 && p <= part.pages)
    : Array.from({ length: part.pages }, (_, i) => i + 1);
  return { ...info, originalName: part.origin, pages: pages.map((p) => p + part.offset) };
}

export function mergeChunkResults(
  results: ExtractedMetadata[],
  parts: Map<string, Part>,
  /** 판독에서 빠져 앞 서류에 붙인 쪽을 여기 적는다 — 부르는 쪽이 알릴 것으로 바꾼다 */
  covered: Covered[] = [],
): ExtractedMetadata {
  const [first, ...rest] = results;
  const out: ExtractedMetadata = { ...first, files: [], confidence: { ...(first.confidence ?? {}) } };
  const scalar = out as unknown as Record<string, unknown>;
  for (const r of rest) {
    for (const [k, v] of Object.entries(r)) {
      if (k === 'files' || k === 'confidence' || k === 'CPO') continue;
      if ((scalar[k] === null || scalar[k] === undefined || scalar[k] === '') && v !== null && v !== '') {
        scalar[k] = v;
      }
    }
    out.CPO = [...new Set([...(out.CPO ?? []), ...(r.CPO ?? [])])];
    for (const [k, c] of Object.entries(r.confidence ?? {})) {
      out.confidence[k] = Math.max(out.confidence[k] ?? 0, c);
    }
  }
  out.files = coalesce(
    cover(results.flatMap((r) => (r.files ?? []).map((f) => restore(f, parts))), parts, covered),
    parts
  );
  return out;
}

/**
 * ★잘린 파일에서 이어지는 같은 종류는 하나로★ — 조각마다 따로 읽었으니 사진대지 한 권이
 * 조각 수만큼 갈려 나온다(76MB 실사자료보고서가 사진대지 8조각이 됐다, 2026-10-01 실측).
 * 그대로면 서류 칸에 여덟 장으로 올라간다. 쪽이 이어지고 종류가 같으면 합친다 —
 * 잃는 쪽은 없고, 진짜 두 서류였어도 한 파일에 다 들어 있다. 잘리지 않은 파일은 판독이
 * 나눈 그대로 둔다.
 */
function coalesce(files: ClassifiedFileInfo[], parts: Map<string, Part>): ClassifiedFileInfo[] {
  const chunked = new Set([...parts.values()].map((p) => p.origin));
  const out: ClassifiedFileInfo[] = [];
  for (const f of files) {
    const prev = out[out.length - 1];
    const pages = f.pages ?? [];
    const prevPages = prev?.pages ?? [];
    if (
      prev && chunked.has(f.originalName) && prev.originalName === f.originalName
      && prev.category === f.category && pages.length > 0 && prevPages.length > 0
      && Math.min(...pages) === Math.max(...prevPages) + 1
    ) {
      prev.pages = [...prevPages, ...pages];
      continue;
    }
    out.push(f);
  }
  return out;
}

/**
 * ★판독에서 빠진 쪽도 파일에 남긴다★ — 한 쪽이 혼자 한도를 넘어 못 보낸 쪽(사진 한 장이
 * 27MB 인 실사보고서가 실제로 왔다, 2026-10-01)이나 판독이 쪽 번호를 빠뜨린 쪽은 어느
 * 항목에도 없다. 뒤 단계가 항목의 쪽대로 자르므로 그대로 두면 그 쪽이 ★올라간 서류에서
 * 사라진다★. 바로 앞 쪽을 가진 항목에 붙인다(앞이 없으면 첫 항목) — 사진대지의 다음 장은
 * 대개 같은 서류다. 잘리지 않은 파일의 빠진 쪽은 접수의 쪽대로 자르기(lib/split-plan)가 같은 규칙으로 채운다.
 */
function cover(files: ClassifiedFileInfo[], parts: Map<string, Part>, covered: Covered[]): ClassifiedFileInfo[] {
  const totals = new Map<string, number>();
  for (const part of parts.values()) {
    totals.set(part.origin, Math.max(totals.get(part.origin) ?? 0, part.offset + part.pages, part.total));
  }
  for (const [origin, total] of totals) {
    const mine = files.filter((f) => f.originalName === origin);
    if (mine.length === 0) continue;
    const owner = new Map<number, ClassifiedFileInfo>();
    for (const f of mine) for (const p of f.pages ?? []) owner.set(p, f);
    for (let p = 1; p <= total; p += 1) {
      if (owner.has(p)) continue;
      let host: ClassifiedFileInfo | undefined;
      for (let q = p - 1; q >= 1 && !host; q -= 1) host = owner.get(q);
      host ??= mine[0];
      host.pages = [...(host.pages ?? []), p].sort((a, b) => a - b);
      owner.set(p, host);
      covered.push({ origin, page: p, host: host.category });
    }
  }
  return files;
}

/** 앞 서류에 붙인 쪽을 파일마다 한 줄로 — 혼자 커서 못 실은 쪽과 판독이 답하지 않은 쪽을 가른다 */
function coveredNotes(covered: Covered[], tooBig: Map<string, number[]>): ReadNote[] {
  const notes: ReadNote[] = [];
  for (const origin of new Set(covered.map((c) => c.origin))) {
    const mine = covered.filter((c) => c.origin === origin);
    const big = new Set(tooBig.get(origin) ?? []);
    const say = (list: Covered[], why: string) => {
      if (list.length === 0) return;
      const hosts = [...new Set(list.map((c) => c.host))];
      notes.push({
        file: origin,
        ...(hosts.length === 1 ? { category: hosts[0] } : {}),
        message: `「${origin}」 ${pagesText(list.map((c) => c.page))} — ${why} 앞 서류(${hosts.join(' · ')})에 붙였습니다.`,
      });
    };
    say(mine.filter((c) => big.has(c.page)), `한 쪽이 ${mb(READ_BUDGET_BYTES)}MB 를 넘어 읽지 못해`);
    say(mine.filter((c) => !big.has(c.page)), '판독이 어느 서류인지 답하지 않아');
  }
  return notes;
}

/**
 * classifyAndExtract 를 한도에 맞게 나눠 부르고 합친다. 합계가 READ_MAX_TOTAL_BYTES 를 넘으면 던진다
 * (부르는 쪽이 그 말을 그대로 화면에 낸다). 나머지 실패는 던지지 않는다 — 못 읽은 것은 notes 로, 한 묶음도
 * 못 읽었으면 metadata 가 null 이다.
 */
export async function classifyInChunks(
  pdfs: NormalizedFile[],
  onChunk?: (done: number, total: number) => void,
  /** 비용 줄의 부른 곳(classify:<tag>) — 접수 말고 PDF 분류·분할(pdf-sort)도 이 길로 읽는다 */
  tag = 'intake'
): Promise<ChunkedRead> {
  const total = pdfs.reduce((n, f) => n + f.buffer.length, 0);
  if (total > READ_MAX_TOTAL_BYTES) throw new Error(tooLargeMessage(total));

  const notes: ReadNote[] = [];
  const parts = new Map<string, Part>();
  const tooBig = new Map<string, number[]>();
  const bins = packBins(await unitsOf(pdfs, parts, tooBig, notes));
  if (bins.length === 0) return { metadata: null, notes };
  if (bins.length > 1) console.info(`[intake] PDF ${mb(total)}MB 를 ${bins.length}번에 나눠 읽습니다`);

  const slot = slots(CONCURRENCY);
  let done = 0;
  const reads = await Promise.all(bins.map(async (bin) => {
    const read = await readBin(bin, tag, slot);
    done += 1;
    onChunk?.(done, bins.length);
    return read;
  }));

  const originOf = (f: NormalizedFile) => parts.get(f.name.normalize('NFC'))?.origin ?? f.name;
  for (const name of new Set(reads.flatMap((r) => r.rejected).map(originOf))) {
    notes.push({ file: name, message: `「${name}」 — 판독이 열지 못한 PDF 입니다(깨졌거나 보안이 걸렸을 수 있습니다). 서류 칸을 직접 확인해 주세요.` });
  }
  const results = reads.flatMap((r) => r.results);
  if (results.length === 0) return { metadata: null, notes };

  const covered: Covered[] = [];
  const metadata = mergeChunkResults(results, parts, covered);
  notes.push(...coveredNotes(covered, tooBig));
  return { metadata, notes };
}
