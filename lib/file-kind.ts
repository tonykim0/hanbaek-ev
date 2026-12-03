/**
 * 파일의 형식 — 미리보기를 그릴 수 있는가 · 사진인가. 전기차 서류 칸(components/DocFiles)과 태양광 첨부파일
 * (components/solar/SiteFiles)이 같은 기준을 쓴다(2026-11-03 태양광에 미리보기를 붙이며 DocFiles 에서 꺼냈다).
 */

/** 이름(없으면 주소)의 확장자 — 소문자. 못 읽으면 pdf 로 본다(서류 칸의 옛 기록에는 이름이 없는 장이 있다) */
export function extOf(file: { name?: string | null; url?: string | null }): string {
  const from = file.name ?? file.url ?? '';
  const m = from.match(/\.([a-z0-9]{2,5})(?:\?|$)/i);
  return m ? m[1].toLowerCase() : 'pdf';
}

/** 브라우저가 탭에서 그려주는 형식 — 그 밖(엑셀 · 워드 · 한글)은 내려받아야 열린다 */
export const PREVIEWABLE = ['pdf', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'txt'];
/** 줄에서 바로 그려 보여줄 수 있는 형식 — 사진 */
export const THUMBNAIL = ['jpg', 'jpeg', 'png', 'gif', 'webp'];

export const isImageFile = (file: { name?: string | null; url?: string | null }): boolean => THUMBNAIL.includes(extOf(file));
export const canPreviewFile = (file: { name?: string | null; url?: string | null }): boolean => PREVIEWABLE.includes(extOf(file));

/**
 * 글자 파일(txt)인가 — ★창(iframe)에 띄우지 않고 읽어서 보인다★(components/TextFile).
 *
 * 저장소는 txt 를 받기(attachment · application/octet-stream)로 내준다 — 올릴 때 형식을 확장자로 정하는데
 * (types/project docContentType) txt 는 그 표에 없다. 그래서 창에 띄우면 미리보기 대신 내려받기가 시작됐다
 * (2026-12-03 사용자 「한국전력 전기요금 청구서에 마우스를 올리면 자동으로 다운로드」 — 서류 칸의 덧창이 손을 얹을
 * 때마다 받았다). 이미 올라간 파일의 형식은 못 바꾸니 보는 쪽이 읽는다.
 */
export const isTextFile = (file: { name?: string | null; url?: string | null }): boolean => extOf(file) === 'txt';

/** 글자 파일을 보일 때의 상한 — 서류 칸의 txt 는 몇 줄이다. 넘으면 자르고 「…」 */
export const TEXT_PREVIEW_MAX = 50_000;

/** 글자 파일의 바이트 → 글자. UTF-8 이 아니면 CP949(윈도우 메모장의 「ANSI」 — WHATWG 의 euc-kr 이 그것이다)로 읽는다 */
export function decodeText(buf: ArrayBuffer | Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    text = new TextDecoder('euc-kr').decode(buf);
  }
  return text.length > TEXT_PREVIEW_MAX ? `${text.slice(0, TEXT_PREVIEW_MAX)}\n…` : text;
}

/** .docx 인가 — 이름으로 본다(옛 .doc 은 XML 이 아니라 lib/docx-check 가 보지 않는다) */
export const isDocxName = (name: string): boolean => /\.docx$/i.test(name.trim());

/** 크기 — 1MB 부터 소수 한 자리 MB, 그 밑은 KB(0 이어도 1KB) */
export const sizeLabel = (bytes: number): string =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(bytes / 1024))}KB`;
