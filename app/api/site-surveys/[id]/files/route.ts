/**
 * 실사의 파일(실사보고서 · 사진) — 올리기(두 단계)와 한 장 빼기.
 *
 *   POST ?step=token { pathname }          올리기 토큰 — 자리는 site-surveys/{실사}/ 아래만
 *   POST { blobUrl, filename }             올린 결과를 실사에 붙인다 — 주소는 우리 저장소에서 다시 찾은 것을 쓴다
 *   DELETE { url }                         한 장 빼기 — 기록을 먼저 빼고 Blob 을 걷는다
 *
 * 태양광 현장의 파일(app/api/solar/sites/[id]/files)과 같은 길이다 — 브라우저가 Blob 에 바로 올리고 주소만 알려준다(서버리스 본문
 * 한도 4.5MB). 누가 하는지(그 실사의 시공팀 · 한백 관리자, 결과를 올릴 수 있는 동안)는 저장소가 본다(lib/data/site-surveys).
 *
 * ★쓰기 껍데기를 쓰지 않는 이유★ 토큰 발급 실패는 500 이다(Blob 설정 — 사람이 고칠 수 없다). 그래서 열람 전용 막기(canWrite)를 손으로 적는다.
 */
import { NextResponse } from 'next/server';
import { BadRequest, isUnexpectedError, SERVER_ERROR_MESSAGE } from '@/lib/api/errors';
import { actorOf, getSessionUser } from '@/lib/auth/session';
import type { SessionPayload } from '@/lib/auth/types';
import { siteSurveyStore } from '@/lib/data/site-surveys';
import { dropBlob, ourBlob, ourBlobPathname } from '@/lib/intake-stage';
import { canWrite } from '@/lib/roles';
import { SURVEY_FILE_MAX_BYTES, surveyFilePrefix } from '@/lib/site-survey';
import { clientUploadToken } from '@/lib/blob/server';

/** 토큰이 묶일 자리 — 그 실사의 폴더 바로 밑, 영문 · 숫자 이름만(surveyFilePathname 이 짓는 모양) */
const PATH_RE = /^site-surveys\/SV-\d{4}-\d+\/[A-Za-z0-9.-]+$/;

type Gate = { ok: true; session: SessionPayload } | { ok: false; denied: NextResponse };

async function gate(): Promise<Gate> {
  const session = await getSessionUser();
  if (!session) return { ok: false, denied: NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 }) };
  if (!canWrite(session.role)) {
    return { ok: false, denied: NextResponse.json({ error: '열람 전용 계정입니다 — 보기만 할 수 있습니다.' }, { status: 403 }) };
  }
  return { ok: true, session };
}

/** 쓰기 껍데기와 같은 가르기 — 규칙 위반 422 · 값 잘못 400 · 그 밖은 500 과 [survey-files] 한 줄 */
function failed(err: unknown) {
  if (isUnexpectedError(err)) {
    console.error('[survey-files]', err);
    return NextResponse.json({ error: SERVER_ERROR_MESSAGE }, { status: 500 });
  }
  return NextResponse.json({ error: (err as Error).message }, { status: err instanceof BadRequest ? 400 : 422 });
}

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const g = await gate();
  if (!g.ok) return g.denied;
  const actor = actorOf(g.session);
  const body = (await request.json().catch(() => null)) as { pathname?: string; blobUrl?: string; filename?: string } | null;
  if (!body) return NextResponse.json({ error: '요청을 읽을 수 없습니다.' }, { status: 400 });

  // ── 1단계: 토큰 ────────────────────────────────────────────────
  if (new URL(request.url).searchParams.get('step') === 'token') {
    const pathname = body.pathname ?? '';
    // 자리를 서버가 정한 모양으로 못 박는다 — 아니면 남의 실사 폴더에 올릴 수 있다
    if (!pathname.startsWith(surveyFilePrefix(params.id)) || !PATH_RE.test(pathname)) {
      return NextResponse.json({ error: '올릴 자리가 올바르지 않습니다.' }, { status: 400 });
    }
    try {
      await siteSurveyStore.assertFilesEditable(params.id, actor);
    } catch (err) {
      return failed(err);
    }
    try {
      const token = await clientUploadToken({
        pathname,
        validUntil: Date.now() + 10 * 60 * 1000,
        maximumSizeInBytes: SURVEY_FILE_MAX_BYTES,
      });
      return NextResponse.json({ token });
    } catch (err) {
      console.error('[survey-files] 토큰 발급 실패:', err);
      return NextResponse.json({ error: '업로드 준비에 실패했습니다.' }, { status: 500 });
    }
  }

  // ── 2단계: 붙이기 ──────────────────────────────────────────────
  const pathname = ourBlobPathname(body.blobUrl ?? '');
  if (!pathname || !pathname.startsWith(surveyFilePrefix(params.id))) {
    return NextResponse.json({ error: '파일 주소가 올바르지 않습니다.' }, { status: 400 });
  }
  let found: { url: string; size: number };
  try {
    // 브라우저가 준 주소를 적지 않는다 — 우리 저장소에서 그 자리를 찾아 그 주소 · 크기를 쓴다
    found = await ourBlob(pathname);
  } catch {
    return NextResponse.json({ error: '올린 파일을 찾을 수 없습니다. 다시 올려주세요.' }, { status: 422 });
  }
  const name = (body.filename ?? '').normalize('NFC').trim().slice(0, 200) || pathname.split('/').pop()!;
  try {
    const { already } = await siteSurveyStore.attachFile(
      params.id,
      { url: found.url, name, size: found.size, at: new Date().toISOString(), by: actor.id },
      actor,
    );
    return NextResponse.json({ ok: true, already });
  } catch (err) {
    return failed(err);
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  const g = await gate();
  if (!g.ok) return g.denied;
  const body = (await request.json().catch(() => null)) as { url?: string } | null;
  if (!body?.url) return NextResponse.json({ error: '뺄 파일 주소가 없습니다.' }, { status: 400 });
  try {
    const gone = await siteSurveyStore.removeFile(params.id, body.url, actorOf(g.session));
    if ((ourBlobPathname(gone.url) ?? '').startsWith(surveyFilePrefix(params.id))) await dropBlob(gone.url);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return failed(err);
  }
}
