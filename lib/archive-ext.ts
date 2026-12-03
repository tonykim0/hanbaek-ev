/**
 * ZIP 말고 다른 압축 — 알집 · 반디집의 egg · alz 가 흔하다. 풀 수 없으니 ZIP 으로 다시 압축해 달라고 한다
 * (2026-12-03 — 그전에는 접수 화면이 「ZIP 이 아닙니다 — 서류 한 장은 아래 서류 칸에」로, ZIP 안에서는 「서류로 받지 않는
 * 형식」으로 뭉뚱그렸다). 접수 화면(components/IntakeForm)과 ZIP 풀기(lib/files)가 같이 본다 — 화면이 서버 모듈을
 * 부르지 않게 따로 둔다.
 */
export const OTHER_ARCHIVE_EXT = /\.(egg|alz|rar|7z|tar|gz|tgz|bz2|xz|lzh|cab)$/i;

/** 「서류.egg」 → 「EGG」 — 압축이 아니면 null */
export function otherArchiveOf(name: string): string | null {
  const m = OTHER_ARCHIVE_EXT.exec(name);
  return m ? m[1].toUpperCase() : null;
}
