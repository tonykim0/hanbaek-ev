import type { ReactNode } from 'react';
import { TEXT } from '@/components/ui';

/**
 * 태양광 현장 상세의 값 줄 — ①~④ 의 사실 · 부지 검토 · 상담 · 실사 체크리스트가 이 틀 하나다(2026-12-10 사용자 「지금 UI가 … 뭔가
 * 맞지 않고 어색해」 · 「best practice 맞아?」). 그전에는 한 카드 안에 틀이 넷이었다 — 재 보니(1280px) 값이 시작하는 자리가 둘
 * (사실 361px · 체크리스트 473px — 이름 칸 7rem · 14rem), 값 글자가 둘(13px · 12px), 줄 높이가 셋(21 · 19 · 32px — 답한 줄 · 고르는 칩이
 * 선 줄)이라 같은 목록이 줄마다 들쭉날쭉했다.
 *
 * ★이름 칸 폭 하나 · 줄 높이 하나 · 값 글자 하나★
 * - 이름 칸은 13rem — 가장 긴 이름(「9. 의사결정 (이사회 · 관리단 · 주무관청)」 약 190px)이 한 줄에 든다. 폰(sm 밑)은 이름 위 · 값 아래이고
 *   아래의 32px 줄도 sm 부터다 — 폰에서 글 값까지 32px 로 띄우면 「—」 하나에 58px 씩 목록이 늘어졌다.
 * - 줄은 32px(min-h-8) — 고르는 칩(Choice) · 달력 단추 · 「취소」 글자 단추가 다 32px 이라, 값을 눌러 고치는 칸이 열려도 줄이 안 커진다.
 *   글 값은 그 32px 의 가운데, 이름도 첫 32px 의 가운데에 선다(여러 줄 값이면 첫 줄에 맞춘다 — FACT_FLOW). 줄 사이는 4px —
 *   없으면 칩이 선 줄끼리 테두리가 맞붙는다(빈 답이 이어진 체크리스트).
 * - 값은 13px(TEXT.body) — 꼬리표가 값인 자리도 13px(Tag size value). 이름은 12px 굵게(TEXT.label).
 */
export const FACTS_DL = 'grid grid-cols-1 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-x-4 sm:gap-y-1';
export const FACT_DT = `${TEXT.label} pt-2 sm:flex sm:min-h-8 sm:items-center sm:self-start sm:pt-0`;
export const FACT_DD = `${TEXT.body} flex min-w-0 flex-col items-start justify-center sm:min-h-8`;
/**
 * 여러 줄이 될 수 있는 글 값 — 첫 줄이 한 줄 값과 같은 높이에 서게 위아래를 (32 − 20.8) / 2 만큼 띄운다(13px × 1.6 = 20.8).
 * 한 줄이면 꼭 32px 이다.
 */
export const FACT_FLOW = 'sm:py-[5.6px]';

export function Facts({ children }: { children: ReactNode }) {
  return <dl className={FACTS_DL}>{children}</dl>;
}

/** id — 머리말의 「차례」가 내려오는 자리(lib/solar/progress ROW_ID). 줄은 contents 라 상자가 없다 — 비추는 띠는 jumpToRow 가 두 칸을 감싸 얹는다 */
export function Row({ id, label, children, flow = false }: { id?: string; label: ReactNode; children: ReactNode; flow?: boolean }) {
  return (
    <div id={id} className="contents">
      <dt className={FACT_DT}>{label}</dt>
      <dd className={FACT_DD}>{flow ? <div className={`${FACT_FLOW} w-full whitespace-pre-line`}>{children}</div> : children}</dd>
    </div>
  );
}
