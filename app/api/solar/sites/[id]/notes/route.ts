/**
 * /api/solar/sites/[id]/notes — 태양광 현장의 진행현황 및 메모 (2026-12-08 · migrations/0150)
 *
 *   POST   { body, now?, due? }  남기기 — 그 현장을 보는 한백 관리자 · 태양광 참여 협력사(담당 · 실사). 그 현장을 같이 쓰는 사람 모두에게 알림.
 *                            now 면 그 글이 「지금 상황」이 된다(확인할 날 due 는 골라도 되고 비워도 된다 — 올리고 내리기는 ../now)
 *   PATCH  { noteId, body }  고치기 — 자기 쪽이 쓴 글만(「수정됨」이 붙는다)
 *   DELETE { noteId }        지우기 — 자기 쪽이 쓴 글만(감사 기록에 통째로 남는다)
 *
 * 열람 전용은 쓰기 껍데기가 403 으로 막고, 남의 현장 · 남의 글은 저장소가 422 로 막는다(lib/data/solar-site-notes — 판정은 한 곳).
 */
import { BadRequest, sessionWrite } from '@/lib/api/write-route';
import { solarNoteStore } from '@/lib/data/solar-site-notes';

type Params = { id: string };

export const POST = sessionWrite<Params, { body?: unknown; now?: unknown; due?: unknown }>(async ({ body, params, actor }) => {
  if (typeof body?.body !== 'string' || !body.body.trim()) throw new BadRequest('내용을 입력해주세요.');
  await solarNoteStore.add(params.id, body.body, actor, { now: body.now === true, due: body.due });
});

export const PATCH = sessionWrite<Params, { noteId?: unknown; body?: unknown }>(async ({ body, params, actor }) => {
  if (typeof body?.noteId !== 'string' || typeof body.body !== 'string' || !body.body.trim()) {
    throw new BadRequest('고칠 내용을 입력해주세요.');
  }
  await solarNoteStore.edit(params.id, body.noteId, body.body, actor);
});

export const DELETE = sessionWrite<Params, { noteId?: unknown }>(async ({ body, params, actor }) => {
  if (typeof body?.noteId !== 'string') throw new BadRequest('어느 기록인지 알 수 없습니다.');
  await solarNoteStore.remove(params.id, body.noteId, actor);
});
