/**
 * 줄로 내려가 잠깐 비춘다 — 현장 상세 머리말의 「차례」(components/solar/SiteDetail · 줄 id 는 lib/solar/progress turnAnchorOf).
 * 값 줄은 이름 칸 · 값 칸 둘이고 줄 자체는 상자가 없는 contents 라(./facts) 두 칸을 감싸는 띠 하나를 페이지 위에 얹는다 — 칸마다 칠하면
 * 이름 칸은 첫 32px 만 칠해져(여러 줄 값 옆에서 ㄱ 자가 된다) 한 줄로 읽히지 않았다. 띠는 곱하기(multiply)로 섞어 글자를 가리지 않는다
 * (app/globals.css .row-flash-band). 내려간 뒤 그 줄의 첫 단추에 초점을 둔다 — 키보드로 온 사람이 바로 그 일을 한다.
 * 줄을 못 찾으면 false(부르는 쪽이 #id 로 내려가게 둔다).
 */
export function jumpToRow(id: string): boolean {
  const row = document.getElementById(id);
  if (!row) return false;
  const cells = getComputedStyle(row).display === 'contents' ? (Array.from(row.children) as HTMLElement[]) : [row];
  const boxes = cells.map((c) => c.getBoundingClientRect()).filter((r) => r.width > 0 || r.height > 0);
  if (boxes.length === 0) return false;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  cells[0].scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });

  document.querySelectorAll('.row-flash-band').forEach((b) => b.remove()); // 다시 누르면 처음부터
  const top = Math.min(...boxes.map((r) => r.top)) + window.scrollY;
  const bottom = Math.max(...boxes.map((r) => r.bottom)) + window.scrollY;
  const left = Math.min(...boxes.map((r) => r.left)) + window.scrollX;
  const right = Math.max(...boxes.map((r) => r.right)) + window.scrollX;
  const band = document.createElement('div');
  band.className = 'row-flash-band';
  band.setAttribute('aria-hidden', 'true');
  // 칸 밖으로 조금 — 판(PANEL p-5)의 안쪽 여백 안이다 · 줄 사이(4px)의 반을 넘지 않는다
  Object.assign(band.style, { top: `${top - 2}px`, left: `${left - 8}px`, width: `${right - left + 16}px`, height: `${bottom - top + 4}px` });
  band.addEventListener('animationend', () => band.remove(), { once: true });
  document.body.appendChild(band);

  row.querySelector<HTMLElement>('button:not([disabled]), input, textarea, select, a[href]')?.focus({ preventScroll: true });
  return true;
}
