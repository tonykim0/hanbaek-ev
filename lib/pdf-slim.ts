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
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';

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

/** 쪽을 떼어 낼 PDF 를 연다 — 연 뒤 쓰지 않는 그림을 걷는다 */
export async function loadForCopy(pdf: Buffer | Uint8Array): Promise<PDFDocument> {
  const doc = await PDFDocument.load(pdf, { ignoreEncryption: true });
  dropUnusedImages(doc);
  return doc;
}
