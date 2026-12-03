/**
 * 쪽 번호를 사람이 읽는 말로 — 「4~6 · 9쪽」. 접수 · PDF 분류의 알릴 것이 같이 쓴다.
 */
export function pagesText(pages: readonly number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const runs: string[] = [];
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
    runs.push(j > i + 1 ? `${sorted[i]}~${sorted[j]}` : j === i + 1 ? `${sorted[i]} · ${sorted[j]}` : `${sorted[i]}`);
    i = j + 1;
  }
  return `${runs.join(' · ')}쪽`;
}

/** 바이트를 MB 로 — 한 자리까지(「20MB」 · 「3.4MB」) */
export function mbText(bytes: number): string {
  const mb = bytes / 1024 / 1024;
  return `${mb >= 10 ? Math.round(mb) : Math.round(mb * 10) / 10}MB`;
}
