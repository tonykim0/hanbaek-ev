/**
 * /api/solar/sites/[id]/now — 태양광 현장의 「지금 상황」 (2026-12-10 · migrations/0152 · lib/solar/site-now)
 *
 *   PUT { noteId, due }   그 글을 지금 상황으로 올린다(앞의 것은 시간 순 자리로 내려간다) · 이미 지금 상황이면 확인할 날만 바꾼다.
 *                         due 는 YYYY-MM-DD(오늘부터) 또는 null. noteId 가 null 이면 내린다.
 *
 * 남길 수 있는 사람 모두가 한다 — 그 현장을 보는 한백 관리자 · 태양광 참여 협력사(담당 · 실사), 남의 글도. 열람 전용은 쓰기 껍데기가
 * 403, 남의 현장 · 없는 글은 저장소가 422(lib/data/solar-site-notes setNow).
 */
import { BadRequest, sessionWrite } from '@/lib/api/write-route';
import { solarNoteStore } from '@/lib/data/solar-site-notes';

type Params = { id: string };

export const PUT = sessionWrite<Params, { noteId?: unknown; due?: unknown }>(async ({ body, params, actor }) => {
  const noteId = body?.noteId;
  if (noteId !== null && (typeof noteId !== 'string' || !noteId)) throw new BadRequest('어느 기록인지 알 수 없습니다.');
  await solarNoteStore.setNow(params.id, noteId, body?.due ?? null, actor);
});
