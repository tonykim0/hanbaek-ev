/**
 * /api/solar/sites/[id]/notes — 태양광 현장의 진행현황 및 메모 (2026-12-08 · migrations/0150)
 *
 *   POST   { body, files?, now?, due? }  남기기 — 그 현장을 보는 한백 관리자 · 태양광 참여 협력사(담당 · 실사). 그 현장을 같이 쓰는 사람
 *                            모두에게 알림. now 면 그 글이 「지금 상황」이 된다(확인할 날 due 는 골라도 되고 비워도 된다 — 올리고 내리기는 ../now)
 *   PATCH  { noteId, body }      고치기 — 자기 쪽이 쓴 글만(「수정됨」이 붙는다)
 *   PATCH  { noteId, addFiles }  내 글에 파일 더 붙이기 — 부지 검토의 상담 접수가 첫 글(메모)에 고른 파일을 붙인다
 *   DELETE { noteId }            지우기 — 자기 쪽이 쓴 글만(감사 기록에 통째로 남는다 · 붙은 파일은 Blob 에서도 걷는다)
 *   DELETE { noteId, file }      내 글에서 파일 한 장 빼기(file = 주소)
 *
 * ★파일★(2026-12-11 · migrations/0154) — files · addFiles 는 [{ blobUrl, filename }]: 브라우저가 ./upload 의 토큰으로 Blob 에 바로 올린 것.
 * 브라우저가 준 주소를 적지 않는다 — 그 현장 자리(solar-sites/{현장}/)인지 보고 우리 저장소에서 다시 찾아 그 주소 · 크기를 적는다.
 * 파일이 붙으면 글이 비어도 된다.
 *
 * 열람 전용은 쓰기 껍데기가 403 으로 막고, 남의 현장 · 남의 글은 저장소가 422 로 막는다(lib/data/solar-site-notes — 판정은 한 곳).
 */
import { BadRequest, sessionWrite } from '@/lib/api/write-route';
import type { Actor } from '@/lib/auth/types';
import { solarNoteStore } from '@/lib/data/solar-site-notes';
import { dropBlob, ourBlob, ourBlobPathname } from '@/lib/intake-stage';
import { NOTE_FILES_MAX, siteFilePrefix, type SiteFile } from '@/lib/solar/sites';

type Params = { id: string };

/** 올린 파일들 → 우리 저장소에서 찾은 SiteFile. 모양이 틀리면 400, 저장소에 없으면 422(다시 올려 달라) */
async function foundFiles(siteId: string, raw: unknown, actor: Actor): Promise<SiteFile[]> {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new BadRequest('파일 목록을 읽을 수 없습니다.');
  if (raw.length > NOTE_FILES_MAX) throw new BadRequest(`글 하나에 파일은 ${NOTE_FILES_MAX}개까지입니다.`);
  const out: SiteFile[] = [];
  for (const x of raw) {
    const f = (x && typeof x === 'object' ? x : {}) as { blobUrl?: unknown; filename?: unknown };
    const pathname = typeof f.blobUrl === 'string' ? ourBlobPathname(f.blobUrl) : null;
    if (!pathname || !pathname.startsWith(siteFilePrefix(siteId))) throw new BadRequest('파일 주소가 올바르지 않습니다.');
    let found: { url: string; size: number };
    try {
      // 올라오지 않은 파일도 여기서 걸린다
      found = await ourBlob(pathname);
    } catch {
      throw new Error('올린 파일을 찾을 수 없습니다 — 다시 올려 주세요.');
    }
    const name = (typeof f.filename === 'string' ? f.filename : '').normalize('NFC').trim().slice(0, 200) || pathname.split('/').pop()!;
    out.push({ url: found.url, name, size: found.size, at: new Date().toISOString(), by: actor.id });
  }
  return out;
}

/** 기록을 고친 뒤에 Blob 을 걷는다 — 그 현장 자리에 있는 것만(dropBlob 은 실패를 삼킨다) */
async function dropAll(siteId: string, urls: readonly string[]): Promise<void> {
  for (const url of urls) if ((ourBlobPathname(url) ?? '').startsWith(siteFilePrefix(siteId))) await dropBlob(url);
}

export const POST = sessionWrite<Params, { body?: unknown; files?: unknown; now?: unknown; due?: unknown }>(async ({ body, params, actor }) => {
  const files = await foundFiles(params.id, body?.files, actor);
  const text = typeof body?.body === 'string' ? body.body : '';
  if (!text.trim() && files.length === 0) throw new BadRequest('내용을 입력하거나 파일을 붙여 주세요.');
  await solarNoteStore.add(params.id, text, actor, { now: body?.now === true, due: body?.due, files });
});

export const PATCH = sessionWrite<Params, { noteId?: unknown; body?: unknown; addFiles?: unknown }>(async ({ body, params, actor }) => {
  if (typeof body?.noteId !== 'string') throw new BadRequest('어느 기록인지 알 수 없습니다.');
  if (body.addFiles !== undefined) {
    const files = await foundFiles(params.id, body.addFiles, actor);
    if (files.length === 0) throw new BadRequest('붙일 파일이 없습니다.');
    await solarNoteStore.addFiles(params.id, body.noteId, files, actor);
    return;
  }
  if (typeof body.body !== 'string') throw new BadRequest('고칠 내용을 입력해주세요.');
  await solarNoteStore.edit(params.id, body.noteId, body.body, actor);
});

export const DELETE = sessionWrite<Params, { noteId?: unknown; file?: unknown }>(async ({ body, params, actor }) => {
  if (typeof body?.noteId !== 'string') throw new BadRequest('어느 기록인지 알 수 없습니다.');
  if (typeof body.file === 'string') {
    const gone = await solarNoteStore.dropFile(params.id, body.noteId, body.file, actor);
    await dropAll(params.id, [gone.url]);
    return;
  }
  await dropAll(params.id, await solarNoteStore.remove(params.id, body.noteId, actor));
});
