/**
 * POST /api/solar/sites/[id]/notes/upload { pathname } — 진행현황 글에 붙일 파일의 올리기 토큰 (2026-12-11 사용자 「첨부파일 넣는것도 진행현황 및
 * 메모에 넣을 수 있도록」).
 *
 * 브라우저가 Blob 에 바로 올리고(서버리스 본문 한도 4.5MB 를 피한다) 남길 때 그 주소를 ../ 에 보낸다 — 현장 파일(../../files)과 같은 길 · 같은
 * 자리(solar-sites/{현장}/)다. 토큰은 그 글을 남길 수 있는 사람(한백 관리자 · 그 현장의 태양광 참여 협력사 — lib/data/solar-site-notes)에게만.
 *
 * ★쓰기 껍데기를 쓰지 않는 이유★ 토큰 발급이 실패하면 500 이다(Blob 설정 문제 — 사람이 고칠 수 없다) — 현장 파일 라우트와 같다. 그래서 열람 전용
 * 막기(canWrite)를 여기서 손으로 적는다.
 */
import { NextResponse } from 'next/server';
import { BadRequest, isUnexpectedError, SERVER_ERROR_MESSAGE } from '@/lib/api/errors';
import { actorOf, getSessionUser } from '@/lib/auth/session';
import { solarNoteStore } from '@/lib/data/solar-site-notes';
import { canWrite } from '@/lib/roles';
import { SITE_FILE_MAX_BYTES, siteFilePrefix } from '@/lib/solar/sites';
import { clientUploadToken } from '@/lib/blob/server';

/** 토큰이 묶일 자리 — 그 현장의 폴더 바로 밑, 영문 · 숫자 이름만(siteFilePathname 이 짓는 모양) */
const PATH_RE = /^solar-sites\/SL-\d{4}-\d+\/[A-Za-z0-9.-]+$/;

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const session = await getSessionUser();
  if (!session) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  if (!canWrite(session.role)) {
    return NextResponse.json({ error: '열람 전용 계정입니다 — 보기만 할 수 있습니다.' }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as { pathname?: unknown } | null;
  const pathname = typeof body?.pathname === 'string' ? body.pathname : '';
  // 자리를 서버가 정한 모양으로 못 박는다 — 아니면 남의 현장 폴더에 올릴 수 있다
  if (!pathname.startsWith(siteFilePrefix(params.id)) || !PATH_RE.test(pathname)) {
    return NextResponse.json({ error: '올릴 자리가 올바르지 않습니다.' }, { status: 400 });
  }
  try {
    await solarNoteStore.assertPostable(params.id, actorOf(session));
  } catch (err) {
    if (isUnexpectedError(err)) {
      console.error('[solar-notes]', err);
      return NextResponse.json({ error: SERVER_ERROR_MESSAGE }, { status: 500 });
    }
    return NextResponse.json({ error: (err as Error).message }, { status: err instanceof BadRequest ? 400 : 422 });
  }
  try {
    const token = await clientUploadToken({ pathname, validUntil: Date.now() + 10 * 60 * 1000, maximumSizeInBytes: SITE_FILE_MAX_BYTES });
    return NextResponse.json({ token });
  } catch (err) {
    console.error('[solar-notes] 토큰 발급 실패:', err);
    return NextResponse.json({ error: '업로드 준비에 실패했습니다.' }, { status: 500 });
  }
}
