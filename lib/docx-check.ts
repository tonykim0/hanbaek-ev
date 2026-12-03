/**
 * 워드(.docx)가 워드에서 열리는 꼴인가 — 서류 칸 · 접수에 올리기 전에 본다.
 *
 * ★왜★ (2026-12-03 사용자 「응 그렇게 해줘」) — HB-2026-328 의 「계약서 초안 (워드)」가 워드에서 안 열렸다. 콘솔의
 * 계약서 작성이 만든 파일을 다른 편집기가 다시 저장하며 본문(word/document.xml)의 체크박스 칸 셋을 두 번씩 닫았다
 * (`</w:sdtContent></w:sdt>` 가 겹침 — 여는 태그 56 · 닫는 태그 59). 워드는 짝이 안 맞는 XML 을 열지 않는다. 그 파일이
 * 칸에 앉으면 아무도 못 열고, 나이스 계약서 초안 메일은 그것을 운영사에 붙여 보낸다. 그래서 올리는 자리에서 거절한다.
 *
 * 보는 것은 ★태그의 여닫는 짝★이다 — 실제로 깨진 꼴이 그것이었고, 브라우저(DOMParser)와 서버(접수 ZIP)가 같은 답을
 * 내야 해서 파서 없이 센다. 엔터티 · 이름공간까지 보는 완전한 검사는 아니다.
 */
import JSZip from 'jszip';

/** 이름이 끝나는 글자 — 빈칸 · / · > */
const nameEnds = (c: string): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '/' || c === '>';

/**
 * XML 글의 여닫는 짝이 맞는가 — 맞으면 null, 아니면 처음 어긋난 자리의 말(고치는 사람이 볼 말).
 * 주석 · CDATA · 처리 지시 · 선언은 건너뛰고, 따옴표 안의 `>` 는 태그의 끝으로 보지 않는다.
 */
export function xmlTagProblem(xml: string): string | null {
  const stack: string[] = [];
  const n = xml.length;
  let i = 0;
  for (;;) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) break;
    const skip = (open: string, close: string): number | null => {
      if (!xml.startsWith(open, lt)) return null;
      const end = xml.indexOf(close, lt + open.length);
      return end < 0 ? -1 : end + close.length;
    };
    const skipped = skip('<!--', '-->') ?? skip('<![CDATA[', ']]>') ?? skip('<?', '?>') ?? skip('<!', '>');
    if (skipped !== null) {
      if (skipped < 0) return `${lt}번째 글자에서 연 표시가 닫히지 않음`;
      i = skipped;
      continue;
    }
    const closing = xml[lt + 1] === '/';
    let j = lt + (closing ? 2 : 1);
    const nameStart = j;
    while (j < n && !nameEnds(xml[j])) j++;
    const name = xml.slice(nameStart, j);
    if (!name) return `${lt}번째 글자의 태그에 이름이 없음`;
    let quote = '';
    for (; j < n; j++) {
      const c = xml[j];
      if (quote) { if (c === quote) quote = ''; }
      else if (c === '"' || c === "'") quote = c;
      else if (c === '>') break;
    }
    if (j >= n) return `<${name}> 가 끝나지 않음`;
    if (closing) {
      const top = stack.pop();
      if (top !== name) return top ? `</${name}> 앞에서 <${top}> 가 닫히지 않음` : `여는 짝 없는 </${name}>`;
    } else if (xml[j - 1] !== '/') {
      stack.push(name);
    }
    i = j + 1;
  }
  return stack.length ? `<${stack[stack.length - 1]}> 가 닫히지 않음` : null;
}

/** 거절할 때의 말 — 파일 이름 뒤에 붙는다 */
export const DOCX_BROKEN = '워드에서 열리지 않는 파일입니다(속 내용이 깨져 있음)';

/**
 * 워드 파일이 열리는 꼴인가 — 열리면 null, 아니면 사람이 읽을 까닭. 어느 부분이 어떻게 깨졌는지는 `detail`.
 * 브라우저(서류 칸 · 접수의 한 장 올리기)와 서버(접수 ZIP)가 같이 부른다.
 */
export async function docxProblem(
  data: ArrayBuffer | Uint8Array,
): Promise<{ reason: string; detail: string } | null> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    return { reason: '워드 파일이 아닙니다(압축을 풀지 못함)', detail: 'zip' };
  }
  if (!zip.file('word/document.xml')) return { reason: '워드 파일이 아닙니다(본문이 없음)', detail: 'word/document.xml 없음' };
  const parts = Object.values(zip.files).filter((f) => !f.dir && /\.(xml|rels)$/i.test(f.name));
  for (const part of parts) {
    const where = xmlTagProblem(await part.async('string'));
    if (where) return { reason: DOCX_BROKEN, detail: `${part.name}: ${where}` };
  }
  return null;
}

/**
 * 거절 말 — 계약서 초안 칸은 고치는 길이 하나 더 있다(계약서 작성에서 다시 만든다). 「워드에서 다시 저장」은 안 된다 —
 * 깨진 파일은 워드가 열지 않는다.
 */
export function docxRefusal(fileName: string, reason: string, kind?: string | null): string {
  const fix = kind === 'contractDraft'
    ? '계약서 작성에서 다시 만든 파일을 그대로 올려 주세요'
    : '만든 프로그램에서 다시 저장해 올려 주세요';
  return `${fileName} — ${reason}. ${fix}.`;
}
