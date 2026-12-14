/**
 * 표를 페이지와 같이 스크롤하는 훅 — 전기차 계약관리 · 시공관리 표(components/ProjectTable)에서 꺼냈다(2026-12-14 · 태양광 실사관리 표가
 * 같은 꼴을 쓴다 — components/solar/SiteTable). 쓰는 꼴: 레일(rail — overflow 없이 표의 온 높이만큼 자리) 안에 상자(box — sticky ·
 * top var(--console-top) · overflow-x auto · overflow-y hidden)를 두고 상자의 첫 자식이 표다. 머리 줄은 thead 를 sticky top-0 로.
 */
import { useEffect, type RefObject } from 'react';

/*
 * ★표는 페이지와 같이 스크롤한다 — 머리 줄 · 현장 열 · 가로 스크롤 막대는 화면에 붙어 있다★ (한백 2026-12-01 「현장페이지가
 * 일정 수준 이상 넘어가면 작은 창 안에서 스크롤 하게끔 되어있는데 전체 화면에 다 보여주고 스크롤 하게끔해줘」).
 * 11-11(「페이지 스크롤 내려도 맨위에있는 속성들은 고정되게 해줘」)에는 표를 제 상자 안에서 스크롤하게 했다 — 상자 높이를 화면 아래
 * 끝까지로 묶었더니 위의 제목 · 보기 · 필터 줄이 자리를 먹어 상자가 작았고, 페이지와 상자 두 겹으로 스크롤했다.
 *
 * 지금: 레일(rail)이 표의 온 높이만큼 페이지에 자리를 잡고, 상자(box)는 그 안에서 상단 바 밑에 붙는다(sticky · 높이는 화면에서 상단
 * 바를 뺀 만큼). 페이지가 내려간 만큼 상자 안을 같이 민다(scrollTop) — 표는 페이지와 한 몸으로 움직이고, 위의 제목 · 필터 줄은 페이지와
 * 같이 올라가 표가 화면을 다 쓴다. 표 끝이 화면 안으로 올라오면 상자가 거기까지 줄어든다 — 머리 줄은 끝까지 붙어 있다(상자가 레일을
 * 넘으면 sticky 가 풀려 페이지 아래 여백만큼 머리 줄이 상단 바 밑으로 밀려 갔다). 표가 짧으면 상자는 표 높이 그대로라 아무것도 붙지 않는다.
 * 왜 이렇게 하나: 가로로 미는 상자(overflow-x auto)는 세로로도 스크롤 상자가 되어(한 축이 auto 면 다른 축도) 그 안의 머리 줄(sticky)은
 * 페이지에 붙지 못한다 — 머리 줄이 처음 sticky 였을 때 한 번도 안 붙은 까닭이다. 상자를 화면에 붙이고 안을 페이지에 맞춰 밀면 머리 줄 ·
 * 현장 열은 상자 안에서 그대로 붙고, 가로 스크롤 막대도 늘 화면 밑에 선다(표의 마지막 줄 밑이 아니라 — 마우스로 가로를 미는 자리).
 *
 * 상자는 세로로 스스로 스크롤하지 않는다(overflow-y hidden) — 휠 · 터치 · 키보드의 세로 이동은 페이지로 가고 가로만 상자가 받는다.
 * 찾기(⌘F) · 칸 초점처럼 브라우저가 상자를 직접 밀면 페이지를 그만큼 옮겨 맞춘다(우리가 민 값은 expected 로 가른다 — 안 가르면 빠르게
 * 내릴 때 한 박자 늦은 값을 보고 페이지를 되돌렸다). 높이는 그 자리에서 잰다: 표의 크기(필터 · 열 고르기 · 사이드바 접기)와 창 크기가
 * 바뀔 때마다. 첫 그림(서버)은 표의 온 높이 그대로라 높이를 잡아도 페이지 길이가 안 바뀐다. 화면이 아주 낮으면 상자는 FIT_MIN 을 지킨다.
 */
const FIT_MIN = 320;

export function usePageScroll(rail: RefObject<HTMLDivElement>, box: RefObject<HTMLDivElement>, on: boolean) {
  useEffect(() => {
    const r = rail.current;
    const b = box.current;
    const table = b?.firstElementChild;
    if (!on || !r || !b || !table) return;
    /** 우리가 마지막으로 민 자리 — 상자의 scroll 이 우리 것인지 브라우저(찾기 · 초점) 것인지 가른다 */
    let expected = b.scrollTop;
    /** 레일 높이 = 표 + 테두리 · 가로 스크롤 막대 */
    let full = 0;
    // 붙는 자리는 sticky top 이 쥔다(상단 바 · 대행 띠 — ConsoleShell 의 --console-top)
    const stickTop = () => parseFloat(getComputedStyle(b).top) || 0;
    // 표 높이는 내린 정수로 센다 — 표 높이는 소수(4320.625)라 scrollHeight − clientHeight 로 끝까지 밀면 상자가 소수 자리
    // (3570.625)에 서고, 그때 크롬이 그 위의 휠을 상자에 붙잡아 정수로 1px 만 맞추고 삼켰다(맨 아래에서 위로 안 올라감).
    const tableH = () => Math.floor(table.getBoundingClientRect().height);
    const end = () => Math.max(0, tableH() - b.clientHeight);
    /** 페이지가 레일 머리를 지나간 만큼 — 상자가 붙기 전에는 음수 */
    const passed = () => Math.round(stickTop() - r.getBoundingClientRect().top);
    const want = () => Math.max(0, Math.min(end(), passed()));
    const sync = () => {
      const top = stickTop();
      // 높이: 붙는 자리부터 화면 끝까지, 레일 끝이 그보다 위면 레일 끝까지 — 상자가 레일 안에 있어야 붙은 채로 남는다
      const left = Math.floor(r.getBoundingClientRect().bottom - top);
      const px = `${Math.min(full, Math.max(FIT_MIN, Math.min(window.innerHeight - top, left)))}px`;
      if (b.style.height !== px) b.style.height = px;
      const w = want();
      if (b.scrollTop !== w) b.scrollTop = w;
      expected = b.scrollTop;
    };
    const size = () => {
      full = tableH() + b.offsetHeight - b.clientHeight;
      r.style.height = `${full}px`;
      sync();
    };
    const onBox = () => {
      if (b.scrollTop === expected) return; // 가로로 민 것 · 우리가 민 것
      // 한두 픽셀은 브라우저가 맞춘 반올림이다 — 페이지를 밀지 않고 상자를 제자리로
      if (Math.abs(b.scrollTop - want()) < 2) sync();
      else {
        // 브라우저가 상자 위 끝에 세운 자리(scrollTop)가 붙은 상자의 위 끝에 오도록 페이지를 옮긴다 — 붙기 전이면 그 사이 거리까지
        // (want 로 재면 맨 위에서 마지막 줄에 초점을 줄 때 상자가 붙기까지의 거리만큼 덜 내려가 줄이 화면 밖에 남았다).
        // 바로 옮긴다 — html 의 scroll-behavior smooth 를 따르면 페이지가 천천히 따라오는 동안 sync 가 상자를 되돌려 표가 튄다
        window.scrollBy({ top: b.scrollTop - passed(), behavior: 'instant' });
        expected = b.scrollTop;
      }
    };
    size();
    // 다음 그림에서 잰다 — 잰 값이 높이를 바꾸면 그 자리에서 또 불려 「ResizeObserver loop」가 난다
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(size);
    };
    const ro = new ResizeObserver(later);
    ro.observe(table);
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', later);
    b.addEventListener('scroll', onBox, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener('scroll', sync);
      window.removeEventListener('resize', later);
      b.removeEventListener('scroll', onBox);
      b.style.height = '';
      r.style.height = '';
    };
  }, [rail, box, on]);
}
