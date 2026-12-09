/**
 * 태양광 현장의 「지금 상황」 — 순수 (2026-12-10 사용자 「현장별로 특이사항이라 진척상황에 대해 매번 업데이트 하고 이걸 잘 파악해야할거같은데」
 * → 「응 그렇게 해줘」 · migrations/0152).
 *
 * 진행현황 글 하나를 「지금 상황」으로 올리면 진행현황 맨 위와 보드 카드에 선다. ★현장마다 하나뿐이다★ — 새로 올리면 앞의 것은 시간 순
 * 자리로 돌아간다. 특이사항을 여러 개 고정하는 꼴은 해결된 것이 안 내려져 쌓이고 낡아 아무도 안 읽게 되므로 고르지 않았다.
 * 확인할 날은 골라도 되고 비워도 된다 — 지나면 보드 카드 · 진행현황에서 빨갛다(기다리는 일을 놓치지 않게).
 *
 * 저장 · 문은 lib/data/solar-site-notes(setNow · add 의 now) — 여기는 날짜 판정과 말만 둔다.
 */
import { daysSince } from '@/lib/date';

// lib/solar/progress 를 부르지 않는다 — 진행현황 부품(components/NoteThread)이 전기차 화면에도 실려 그 무게를 같이 지게 된다
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (d: string): boolean => {
  const t = Date.parse(`${d}T00:00:00Z`);
  return DAY_RE.test(d) && !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
};

/** 보드 카드에 서는 지금 상황 — 그 현장의 올린 글 */
export type SiteNow = {
  siteId: string;
  /** 쓴 쪽 — 「한백」 또는 협력사 이름 */
  author: string;
  body: string;
  /** 글을 남긴 시각 (YYYY-MM-DD HH:mm) — 올린 때가 아니라 쓴 때다(무엇이 언제의 사정인지) */
  at: string;
  /** 확인할 날 (YYYY-MM-DD) */
  due: string | null;
};

/** 확인할 날 — 비우면 null, 있는 날이어야 하고 오늘부터다(지난 날을 확인할 날로 고를 까닭이 없다) */
export function cleanDue(raw: unknown, today: string): string | null {
  if (raw === null || raw === undefined || (typeof raw === 'string' && !raw.trim())) return null;
  const d = typeof raw === 'string' ? raw.trim() : '';
  if (!isDay(d)) throw new Error('확인할 날을 날짜(YYYY-MM-DD)로 넣어 주세요.');
  if (d < today) throw new Error(`확인할 날은 오늘(${today})부터 고릅니다.`);
  return d;
}

/** 확인할 날의 자리 — 지남(빨강) · 오늘(노랑) · 앞으로(회색) */
export type DueState = 'late' | 'today' | 'later';

export function dueStateOf(due: string | null, today: string): DueState | null {
  if (!due) return null;
  return due < today ? 'late' : due === today ? 'today' : 'later';
}

/** 글을 남긴 지 — 「오늘」 · 「N일 전」 (보드 카드의 「N일 경과」는 그 칸에 머문 날이라 말을 가른다) */
export function agoLabel(at: string, now: Date = new Date()): string {
  const n = daysSince(at.slice(0, 10), now);
  return n === 0 ? '오늘' : `${n}일 전`;
}
