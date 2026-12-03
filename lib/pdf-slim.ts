/**
 * 쪽마다 ★제 쪽이 그리지 않는 그림★을 쪽의 자원 목록에서 걷는다 (서버 전용).
 *
 * ★왜 필요한가★ (2026-12-03 경기 양평 더리버파크공동주택 접수 — 「pdf 분류랑 분할이 잘 안되네」)
 * 어떤 스캔 앱의 PDF(만든 곳 pdf-lib · 11쪽 39MB)는 쪽을 더할 때마다 자원 목록(/Resources /XObject)을
 * 앞 쪽 것까지 이어 받아, N쪽의 목록에 Im1…ImN 이 다 들어 있다. 그려지는 것은 제 쪽 그림 하나뿐인데
 * 쪽을 떼어 내면(pdf-lib copyPages 는 목록이 가리키는 것을 다 따라간다) 앞 쪽 사진이 전부 딸려 와,
 * 11쪽 하나가 38MB 가 됐다. 그래서 ① 방향 판정이 2~11쪽을 「너무 크다」로 건너뛰고 ② 나눠 읽기가
 * 5~11쪽을 「혼자 20MB 넘음」으로 판독에서 빼 그 일곱 쪽이 4쪽 서류에 붙었고 ③ 종류대로 자른 파일도
 * 앞 사진을 다 싣고 올라갔다. 제 그림만 남기면 한 쪽이 2~5MB 다.
 *
 * ★걷는 것은 쪽 내용이 한 번도 부르지 않는(/이름 Do) 그림뿐이다★ — 내용을 못 풀었거나(모르는 필터),
 * 부른 이름이 목록에 없으면(이름을 잘못 읽었을 수 있다) 그 쪽은 그대로 둔다. 틀려서 그림이 빠지는 것보다
 * 큰 채로 두는 편이 낫다. 자원 목록은 다른 쪽과 같이 쓸 수 있으므로 고치지 않고 쪽마다 새로 단다.
 */
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFStream, decodePDFRawStream } from 'pdf-lib';
import { decryptInPlace, type PdfLock } from './pdf-decrypt';

const XOBJECT = PDFName.of('XObject');
const RESOURCES = PDFName.of('Resources');

/** 내용 스트림에서 「/이름 Do」로 부른 이름들 — #xx 는 풀어서 */
export function drawnNames(content: string): Set<string> {
  const names = new Set<string>();
  for (const m of content.matchAll(/\/([^\s/[\]()<>{}%]+)\s+Do(?![^\s/[\]()<>{}%])/g)) {
    names.add(m[1].replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))));
  }
  return names;
}

/** 쪽의 내용 스트림을 글로 — 못 풀면 null(그 쪽은 건드리지 않는다) */
function contentOf(doc: PDFDocument, contents: unknown): string | null {
  const items = contents instanceof PDFArray ? contents.asArray() : [contents];
  let out = '';
  for (const item of items) {
    const stream = doc.context.lookup(item as never);
    if (!(stream instanceof PDFRawStream)) return null;
    try {
      out += Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1') + '\n';
    } catch {
      return null;
    }
  }
  return out;
}

/**
 * 자원 목록(/Resources)이 없는 그리기 — 옛 방식(PDF 1.1)에서는 쪽의 목록을 빌려 쓴다. 그 안에서 「/Im5 Do」를 부르면
 * 쪽이 직접 부르지 않아도 Im5 가 필요하다. 폼(/Form) · 서식 3 글꼴 · 주석의 모양이 그렇다.
 */
function borrowsPageResources(obj: unknown): boolean {
  if (!(obj instanceof PDFStream)) return false;
  const subtype = obj.dict.lookup(PDFName.of('Subtype'));
  return subtype instanceof PDFName && subtype.decodeText() === 'Form' && !obj.dict.has(RESOURCES);
}

function type3WithoutResources(resources: PDFDict): boolean {
  const fonts = resources.lookupMaybe(PDFName.of('Font'), PDFDict);
  if (!fonts) return false;
  return fonts.keys().some((k) => {
    const font = fonts.lookup(k);
    if (!(font instanceof PDFDict)) return false;
    const subtype = font.lookup(PDFName.of('Subtype'));
    return subtype instanceof PDFName && subtype.decodeText() === 'Type3' && !font.has(RESOURCES);
  });
}

function annotationsWithoutResources(node: PDFDict): boolean {
  const annots = node.lookup(PDFName.of('Annots'));
  if (!(annots instanceof PDFArray)) return false;
  for (const a of annots.asArray()) {
    const annot = node.context.lookup(a);
    if (!(annot instanceof PDFDict)) continue;
    const ap = annot.lookup(PDFName.of('AP'));
    if (!(ap instanceof PDFDict)) continue;
    for (const key of ap.keys()) {
      const v = ap.lookup(key);
      // 상태마다 모양이 따로면(/N << /On … /Off … >>) 한 겹 더 들어간다
      const streams = v instanceof PDFDict ? v.keys().map((k) => v.lookup(k)) : [v];
      if (streams.some((st) => st instanceof PDFStream && !st.dict.has(RESOURCES))) return true;
    }
  }
  return false;
}

/**
 * 문서의 쪽마다 쓰지 않는 그림을 자원 목록에서 걷는다(문서를 고친다). 걷은 쪽 수를 돌려준다.
 * 저장하지 않는다 — 쪽을 떼어 낼 때(copyPages) 딸려 가지 않게 하는 것이 목적이다.
 */
export function dropUnusedImages(doc: PDFDocument): number {
  let slimmed = 0;
  for (const page of doc.getPages()) {
    const node = page.node;
    const resources = node.Resources();
    const xobjects = resources?.lookupMaybe(XOBJECT, PDFDict);
    if (!resources || !xobjects) continue;
    const keys = xobjects.keys();
    if (keys.length <= 1) continue;
    const contents = node.Contents();
    if (!contents) continue;
    const text = contentOf(doc, contents);
    if (text === null) continue;

    const drawn = drawnNames(text);
    const byName = new Map(keys.map((k) => [k.decodeText(), k] as const));
    if ([...drawn].some((n) => !byName.has(n))) continue;
    if (drawn.size >= keys.length) continue;
    // 쪽의 목록을 빌려 쓰는 그리기가 있으면 그것이 무엇을 부를지 모른다 — 그 쪽은 그대로 둔다
    if ([...drawn].some((n) => borrowsPageResources(xobjects.lookup(byName.get(n)!)))) continue;
    if (type3WithoutResources(resources) || annotationsWithoutResources(node)) continue;

    const kept = doc.context.obj({}) as PDFDict;
    for (const name of drawn) {
      const key = byName.get(name)!;
      kept.set(key, xobjects.get(key)!);
    }
    const fresh = resources.clone(doc.context);
    fresh.set(XOBJECT, kept);
    node.set(RESOURCES, fresh);
    slimmed += 1;
  }
  return slimmed;
}

/** 암호를 못 풀어 쪽을 떼거나 돌릴 수 없는 PDF — 부르는 쪽은 원본을 그대로 둔다 */
export class PdfLockedError extends Error {
  constructor(readonly lock: Extract<PdfLock, 'locked' | 'unsupported'>) {
    super(lock === 'locked' ? '여는 암호가 걸린 PDF 입니다.' : '풀 수 없는 방식의 보안이 걸린 PDF 입니다.');
    this.name = 'PdfLockedError';
  }
}

/**
 * PDF 를 열고 보안 설정(암호)을 푼다 — 'locked' · 'unsupported' 면 던진다(PdfLockedError).
 *
 * ★updateMetadata 를 끈다★ — 켜 두면 pdf-lib 이 여는 순간 정보 사전에 평문(Producer · ModDate)을 써 넣고,
 * 그 뒤 푸는 일이 그것까지 「암호문」으로 보고 풀어 쓰레기로 만든다(lib/pdf-decrypt).
 */
export async function loadOpened(pdf: Buffer | Uint8Array): Promise<{ doc: PDFDocument; lock: 'plain' | 'opened' }> {
  const doc = await PDFDocument.load(pdf, { ignoreEncryption: true, updateMetadata: false });
  const lock = decryptInPlace(doc, pdf);
  if (lock === 'locked' || lock === 'unsupported') throw new PdfLockedError(lock);
  /*
   * ★쪽 목록까지 열려야 연 것이다★ — pdf-lib 은 깨진 파일도 너그럽게 「열고」 쪽을 셀 때 던진다(「reading 'Pages'」).
   * 여기서 던지게 해 부르는 쪽이 「열지 못함」 한 길로 받게 한다 — 그 말이 화면에 그대로 나가지 않게.
   */
  try {
    doc.getPageCount();
  } catch (err) {
    throw new Error(`PDF 의 쪽 목록을 읽지 못했습니다: ${(err as Error).message}`);
  }
  return { doc, lock };
}

/**
 * 쪽을 떼어 내거나 돌릴 PDF 를 연다 — 암호를 풀고(lib/pdf-decrypt) 쓰지 않는 그림을 걷는다.
 *
 * ★암호가 걸린 채로 쪽을 떼면 빈 쪽이 된다★ — pdf-lib 은 암호문을 그대로 새 문서로 옮긴다(2026-12-03, 정부24 건축물대장).
 * 못 풀면 던진다 — 떼거나 돌린 결과가 틀리느니 부르는 쪽이 원본을 그대로 두는 편이 낫다.
 */
export async function loadForCopy(pdf: Buffer | Uint8Array): Promise<PDFDocument> {
  const { doc } = await loadOpened(pdf);
  dropUnusedImages(doc);
  return doc;
}
