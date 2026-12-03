/**
 * 돌아간 스캔을 판독 전에 바로 세운다 (서버 전용).
 *
 * ★왜 필요한가★ 협력사가 종이를 거꾸로 물려 스캔한 묶음이 실제로 온다. 그 PDF 는
 * 글자가 없는 이미지라 뒤집힌 채로 모델에 들어가고, 모델은 **읽지 못한다고 말하지 않는다** —
 * 그럴듯한 딴 값을 만들어 낸다. 실측(2026-08-26, 형석아파트 15쪽 스캔):
 *
 *   똑바로 → 현장명 「형석아파트」 · 청주시 흥덕구 사운로 283 · 현대엔지니어링
 *   180°  → 현장명 「충주시청자미디어센터」 · 충주시 단월동 283 · 에버온  ← 전부 가짜
 *
 * 접수 화면은 이 값을 그대로 칸에 채우므로, 사람이 못 알아채면 엉뚱한 현장이 만들어진다.
 * 「뒤집혀 있어도 읽어라」를 프롬프트로 부탁하는 길은 비결정적이라 버렸다(같은 파일이
 * 통과했다 실패했다 했다). 대신 **방향만 판정해 PDF 의 /Rotate 로 물리적으로 세운다** —
 * 방향 판정은 내용 판독보다 훨씬 쉬운 일이라 빠른 모델로 충분하고, 세운 뒤의 판독은
 * 똑바로 들어온 서류와 완전히 같은 길을 간다. 세운 파일이 그대로 저장되므로 사람이
 * 현장 상세에서 여는 서류도 바로 서 있다.
 *
 * ★판정은 「몇 도 돌아갔나」를 묻지 않고 네 방향을 나란히 보여주고 고르게 한다.★
 * 물어보는 방식은 옆으로 누운 페이지에서 90°와 270°를 못 가렸다 — 60쪽 실측:
 *
 *   방식                      0°      180°    90°/270°
 *   페이지 하나만 보여주고 질문   맞음     맞음     ★방향 반대로 답함 (13/15)★
 *   여러 쪽을 한 번에 질문      맞음   ★8/15 놓침★  —
 *   네 방향을 견주게 함(이것)    맞음     맞음     맞음  ← 60쪽 전부 정확
 *
 * 여러 쪽을 한 PDF 로 묶어 한 번에 묻는 길은 뒷페이지를 조용히 흘렸다(15쪽 중 8쪽을
 * 「똑바름」으로 답했고 3회 모두 그랬다). 틀린 방향은 없는 것보다 나쁘다 — 바로 선
 * 페이지를 눕혀 놓기 때문이다. 그래서 페이지마다 견주고, 실패하면 그 페이지만 원본대로 둔다.
 *
 * 이 단계는 판독을 막지 않는다 — 감지가 실패하면 원본 그대로 넘긴다.
 */
import Anthropic from '@anthropic-ai/sdk';
import { PDFDocument, degrees } from 'pdf-lib';
import type { FileNote } from '@/types/intake';
import type { NormalizedFile } from './files';
import { logLlmCall } from './llm-usage';
import { pagesText } from './page-list';
import { loadForCopy } from './pdf-slim';

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

/** effort 는 이 SDK(0.52)의 타입에 없다 — 본문은 받은 그대로 실려 간다 */
type CreateWithOutputConfig = Anthropic.MessageCreateParamsNonStreaming & {
  output_config?: { effort?: 'low' | 'medium' | 'high' };
};

/**
 * 방향만 보면 되므로 빠르고 싼 모델을 쓴다.
 *
 * ★Haiku 5.5 (2026-10-30, 4.5 에서 옮김)★ — 같은 요청에 토큰도 같고(쪽당 ~8.8천) 단가가 1/10 이다. 바로 선 실제 쪽
 * 77장(스캔 54 · 가로 16 · 옆으로 누운 스캔 포함)을 네 방향으로 돌려 두 번 물었더니 616번 중 611번 맞았다 — 틀리거나
 * 답을 못 낸 4번은 가로로 스캔한 건축 도면 한 장이고(나머지 하나는 연결 오류), 그 쪽은 4.5 도 틀렸다. 같은 15쪽에서는
 * 둘 다 58/60 이었고, 실제 여러 쪽 파일 넷(34쪽)은 두 모델의 답이 한 쪽도 안 갈렸다.
 * ★생각은 끄지 않고 effort low★ — 끄면 같은 시험에서 7번 틀렸다(계약서 · 가로 표 · 도면). 생각도 max_tokens 에
 * 들어가므로 넉넉히 둔다(200 이면 생각하다 답 없이 끝난다). 답을 못 내면 그 쪽은 원본 방향으로 남는다(아래).
 */
const ORIENTATION_MODEL = 'claude-haiku-5-5';
const ORIENTATION_MAX_TOKENS = 1024;
const ORIENTATION_TIMEOUT_MS = 60_000;

/**
 * 한꺼번에 날아가는 방향 판정 요청의 상한 — 파일을 가리지 않고 같이 쓴다.
 *
 * ★쪽을 묶음으로 기다리지 않는다★ (2026-10-30) — 5.5 는 한 번 묻는 데 4.5 의 두 배쯤 걸린다(중앙 2.4초 · p90 6초).
 * 여섯 쪽씩 묶어 묶음마다 기다리면 13쪽 계약서가 9초에서 13.5초가 됐고, 쪽을 한꺼번에 물으니 8.5초로 지금과 같았다.
 * 그래서 쪽마다 자리가 나는 대로 묻는다. 상한을 정하는 것은 메모리다 — 요청 하나가 쪽을 네 장으로 싣는다(실측 중앙
 * 1MB · p99 10MB, base64 와 본문까지 세 배쯤). 전에는 파일 둘 × 여섯 쪽 = 12 였다. API 한도(분당 1만 요청 ·
 * 입력 500만 토큰)는 멀다.
 */
const MAX_IN_FLIGHT = 16;
/** 한 ZIP 안에서 동시에 여는 파일 수 — 한두 쪽짜리 파일 여럿이 차례를 기다리지 않게. 요청 수는 위 상한이 막는다 */
const FILE_CONCURRENCY = 4;
/**
 * 여기까지만 판정한다. 페이지마다 한 번씩 부르므로 아주 긴 스캔은 접수 시간을 잡아먹는다.
 * 넘는 페이지는 원본 방향으로 남는다 — 잘못 돌리는 것보다 그대로 두는 편이 안전하다.
 */
const MAX_DETECT_PAGES = 60;
/** 네 후보를 합친 원본 크기 상한 — base64(1.33배)로 32MB 요청 한도 아래에 선다 */
const ORIENT_REQUEST_BUDGET = 20 * 1024 * 1024;

const ROTATION_CANDIDATES = [
  { id: 'A', rotation: 0 },
  { id: 'B', rotation: 90 },
  { id: 'C', rotation: 180 },
  { id: 'D', rotation: 270 },
] as const;

type RotationFix = { page: number; targetRotation: number };

/** 파일 하나의 방향 판정에 쓴 토큰 — 쪽마다 부른 것을 모은다 */
type Spent = { pages: number; input: number; output: number };

/* 모든 방향 판정이 같이 쓰는 자리 MAX_IN_FLIGHT 개 — 끝난 것이 기다리던 다음 것에 자리를 바로 넘긴다 */
let inFlight = 0;
const waiting: Array<() => void> = [];
async function inSlot<T>(work: () => Promise<T>): Promise<T> {
  if (inFlight < MAX_IN_FLIGHT) inFlight += 1;
  else await new Promise<void>((resolve) => waiting.push(resolve));
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else inFlight -= 1;
  }
}

/** 바로 세운 결과 — 방향을 보지 못한 쪽까지 */
export interface Upright {
  buffer: Buffer;
  /**
   * 방향을 보지 못한 쪽(1부터) — MAX_DETECT_PAGES 뒤 · 너무 큰 쪽 · 판정이 실패한 쪽. 원본 방향 그대로다.
   * 파일을 열지 못했으면 비어 있다(그 파일은 판독 · 쪽 떼기도 못 하고, 그 단계가 말한다).
   */
  unchecked: number[];
}

/**
 * PDF 한 개를 바로 세운다. 고칠 페이지가 없으면 원본 버퍼를 그대로 돌려준다
 * (부르는 쪽이 「그대로인가」를 참조 비교로 알 수 있다).
 *
 * @param tag 로그 앞에 붙는 부르는 곳 이름 (intake · claude-import …)
 */
export async function uprightPdf(pdf: Buffer, tag: string): Promise<Buffer> {
  return (await uprightPdfChecked(pdf, tag)).buffer;
}

/** uprightPdf 와 같고, 방향을 보지 못한 쪽을 같이 돌려준다 — 접수 · PDF 분류가 화면에 말한다 */
export async function uprightPdfChecked(pdf: Buffer, tag: string): Promise<Upright> {
  let doc: PDFDocument;
  try {
    /*
     * 쪽마다 네 방향 후보를 떼어 내므로 쓰지 않는 그림을 먼저 걷는다(lib/pdf-slim) — 앞 쪽 사진을 다 이어 받은
     * 스캔은 그대로 떼면 쪽마다 수십 MB 라 아래 「너무 크다」로 방향을 못 묻는다(2026-12-03 더리버파크 11쪽).
     */
    doc = await loadForCopy(pdf);
  } catch (err) {
    console.warn(`[${tag}] 회전 감지 — 파일을 열지 못해 원본으로 진행:`, err);
    return { buffer: pdf, unchecked: [] };
  }
  try {
    const { fixes, unchecked } = await detectRotationFixes(doc, tag);

    const pages = doc.getPages();
    const changed: RotationFix[] = [];
    for (const fix of fixes) {
      const target = pages[fix.page - 1];
      if (!target) continue;
      if (normalizedDegrees(target.getRotation().angle) === fix.targetRotation) continue;
      target.setRotation(degrees(fix.targetRotation));
      changed.push(fix);
    }
    if (changed.length === 0) return { buffer: pdf, unchecked };

    const bytes = await doc.save();
    console.info(
      `[${tag}] 회전 정규화:`,
      changed.map((fix) => `${fix.page}p→${fix.targetRotation}°`).join(' ')
    );
    return { buffer: Buffer.from(bytes), unchecked };
  } catch (err) {
    console.warn(`[${tag}] 회전 감지 실패 — 원본으로 진행:`, err);
    // 쪽 수는 연 때 이미 셌다(loadOpened) — 여기서는 던지지 않는다
    return { buffer: pdf, unchecked: Array.from({ length: doc.getPageCount() }, (_, i) => i + 1) };
  }
}

/** 방향을 보지 못한 쪽을 사람에게 — 접수 · PDF 분류가 같은 말을 쓴다 */
export function uncheckedNote(name: string, unchecked: readonly number[]): FileNote | null {
  if (unchecked.length === 0) return null;
  return {
    file: name,
    message: `「${name}」 ${pagesText(unchecked)} — 스캔 방향을 확인하지 못했습니다. 뒤집히거나 누운 쪽이 있으면 바로 세워 다시 올려 주세요.`,
  };
}

/**
 * 파일 목록에서 PDF 만 바로 세운다. 순서와 PDF 아닌 파일은 그대로 둔다 —
 * 뒤에서 이름으로 판독 결과를 맞추므로(buildUploadItems) 순서가 바뀌면 안 된다.
 *
 * 한 파일이 실패해도 그 파일만 원본으로 남는다.
 */
export async function uprightPdfFiles(
  files: NormalizedFile[],
  tag: string
): Promise<NormalizedFile[]> {
  return (await uprightPdfFilesChecked(files, tag)).files;
}

/** uprightPdfFiles 와 같고, 방향을 보지 못한 쪽을 파일마다 한 줄로 같이 돌려준다 */
export async function uprightPdfFilesChecked(
  files: NormalizedFile[],
  tag: string
): Promise<{ files: NormalizedFile[]; notes: FileNote[] }> {
  const out = [...files];
  const notes: (FileNote | null)[] = files.map(() => null);
  const targets = files
    .map((file, index) => ({ file, index }))
    .filter(({ file }) => file.mimeType === 'application/pdf');

  for (let i = 0; i < targets.length; i += FILE_CONCURRENCY) {
    await Promise.all(
      targets.slice(i, i + FILE_CONCURRENCY).map(async ({ file, index }) => {
        const upright = await uprightPdfChecked(file.buffer, tag);
        if (upright.buffer !== file.buffer) out[index] = { ...file, buffer: upright.buffer };
        notes[index] = uncheckedNote(file.name, upright.unchecked);
      })
    );
  }
  return { files: out, notes: notes.filter((n): n is FileNote => n !== null) };
}

/** 페이지마다 「어느 방향이 똑바른가」를 물어 /Rotate 목표값으로 바꾼다 */
async function detectRotationFixes(
  doc: PDFDocument,
  tag: string
): Promise<{ fixes: RotationFix[]; unchecked: number[] }> {
  const pageCount = doc.getPageCount();
  const limit = Math.min(pageCount, MAX_DETECT_PAGES);
  if (pageCount > limit) {
    console.warn(`[${tag}] ${pageCount}쪽 중 ${limit}쪽만 방향을 봅니다 — 나머지는 원본 방향`);
  }
  // 보지 못한 쪽 — 한도 뒤는 처음부터, 너무 크거나 실패한 쪽은 아래에서 더한다
  const unchecked = Array.from({ length: pageCount - limit }, (_, i) => limit + i + 1);

  const pages = doc.getPages();
  const fixes: RotationFix[] = [];
  const started = Date.now();
  const spent: Spent = { pages: 0, input: 0, output: 0 };

  // 쪽마다 자리가 나는 대로 — 후보도 자리 안에서 만든다(날아가는 것만 메모리에 있게)
  const found = await Promise.all(
    Array.from({ length: limit }, (_, pageIndex) => inSlot(async () => {
      try {
        const candidates = await buildRotationCandidates(doc, pageIndex);
        /*
         * ★한 쪽이 너무 크면 묻지 않는다★ (2026-10-01) — 같은 쪽을 네 장으로 실어 보내므로
         * 사진 한 장이 27MB 인 쪽은 요청이 100MB 를 넘는다. 거절만 당하는 게 아니라 그 연결
         * 오류(HTTP/2 ENHANCE_YOUR_CALM)가 같은 클라이언트의 판독 호출까지 끊었다.
         * 그 쪽은 원본 방향으로 둔다 — 잘못 돌리는 것보다 그대로 두는 편이 안전하다(머리말).
         */
        const bytes = candidates.reduce((n, c) => n + c.pdf.length, 0);
        if (bytes > ORIENT_REQUEST_BUDGET) {
          console.warn(`[${tag}] ${pageIndex + 1}p 가 ${Math.round(bytes / 1024 / 1024)}MB 라 방향을 묻지 않습니다 — 원본 방향 유지`);
          unchecked.push(pageIndex + 1);
          return null;
        }
        const upright = await selectUprightRotation(candidates, spent);
        /*
         * 후보는 원래 회전을 덮어쓴 절대값이다 — 똑바르게 보인 후보의 값이 곧 목표값이다.
         * (원래 값에 더하면 두 번 돌아간다)
         */
        return { page: pageIndex + 1, targetRotation: upright };
      } catch (err) {
        console.warn(`[${tag}] ${pageIndex + 1}p 회전 감지 실패 — 원본 방향 유지:`, err);
        unchecked.push(pageIndex + 1);
        return null;
      }
    }))
  );
  for (const fix of found) {
    if (fix && pages[fix.page - 1]) fixes.push(fix);
  }
  /*
   * ★파일 하나에 한 줄★ (2026-10-30) — 쪽마다 남기면 60쪽 스캔이 60줄이다. 이 단계는 그동안 아무것도
   * 남기지 않아, 비용 검토에서 판독비의 절반쯤으로 추정됐는데도 로그로는 0원이었다. 경로에 부른 곳을
   * 붙인다(orient:intake · orient:parking-check …) — 올릴 때 세운 파일을 대조가 다시 세우는 것이 보인다.
   * pages 는 판정한 쪽 수다(쪽마다 네 장으로 보낸다).
   */
  if (spent.pages > 0) {
    logLlmCall({
      route: `orient:${tag}`, model: ORIENTATION_MODEL, ms: Date.now() - started, pages: spent.pages,
      usage: { input_tokens: spent.input, output_tokens: spent.output },
    });
  }
  return { fixes, unchecked: unchecked.sort((a, b) => a - b) };
}

type RotationCandidate = {
  id: (typeof ROTATION_CANDIDATES)[number]['id'];
  /** 이 후보를 보여줄 때 쓴 /Rotate 값 (원래 회전을 덮어쓴 절대값) */
  rotation: number;
  pdf: Buffer;
};

async function buildRotationCandidates(
  source: PDFDocument,
  pageIndex: number
): Promise<RotationCandidate[]> {
  const candidates: RotationCandidate[] = [];
  for (const candidate of ROTATION_CANDIDATES) {
    const doc = await PDFDocument.create();
    const [page] = await doc.copyPages(source, [pageIndex]);
    page.setRotation(degrees(candidate.rotation));
    doc.addPage(page);
    candidates.push({ ...candidate, pdf: Buffer.from(await doc.save()) });
  }
  return candidates;
}

/**
 * 같은 페이지를 네 방향으로 보여주고 똑바른 것을 고르게 한다.
 * 「몇 도 돌아갔나」를 절대값으로 묻는 것보다 안정적이다 — 위 실측표를 보라.
 */
async function selectUprightRotation(candidates: RotationCandidate[], spent: Spent): Promise<number> {
  const content: Anthropic.ContentBlockParam[] = [
    {
      type: 'text',
      text: '아래 A, B, C, D는 같은 문서 페이지를 서로 다른 방향으로 표시한 후보입니다.',
    },
  ];
  for (const candidate of candidates) {
    content.push(
      { type: 'text', text: `후보 ${candidate.id}` },
      {
        type: 'document',
        source: {
          type: 'base64',
          media_type: 'application/pdf',
          data: candidate.pdf.toString('base64'),
        },
      }
    );
  }
  content.push({
    type: 'text',
    text:
      '한글과 표 제목이 위에서 아래로 똑바르게 읽히는 후보 하나를 고르세요. '
      + '내용은 추출하지 말고 JSON 하나만 출력하세요: {"candidate":"A"}',
  });

  const params: CreateWithOutputConfig = {
    model: ORIENTATION_MODEL,
    max_tokens: ORIENTATION_MAX_TOKENS,
    output_config: { effort: 'low' },
    messages: [{ role: 'user', content }],
  };
  const message = await anthropic.messages.create(params, { timeout: ORIENTATION_TIMEOUT_MS });
  // 답을 못 읽어도 낸 토큰은 센다 — 고르기 전에 더한다
  spent.pages += 1;
  spent.input += message.usage?.input_tokens ?? 0;
  spent.output += message.usage?.output_tokens ?? 0;

  const parsed = parseJson(message) as { candidate?: unknown };
  const selectedId = String(parsed.candidate ?? '').trim().toUpperCase();
  const selected = candidates.find((candidate) => candidate.id === selectedId);
  if (!selected) {
    throw new Error(`올바른 회전 후보를 찾을 수 없습니다: ${String(parsed.candidate)}`);
  }
  return selected.rotation;
}

function normalizedDegrees(angle: number): number {
  return ((angle % 360) + 360) % 360;
}

/** 방향 판정 응답에서 JSON 을 뽑는다 */
function parseJson(message: Anthropic.Message): unknown {
  const text = message.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('\n');

  const cleaned = text.replace(/```(?:json)?/gi, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error(`응답에서 JSON을 찾을 수 없습니다: ${text.slice(0, 200)}`);
  }
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    throw new Error(`JSON 파싱 실패: ${cleaned.slice(start, start + 200)}`);
  }
}
