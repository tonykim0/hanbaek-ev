/**
 * 브라우저에서 — 파일 한 장을 그 실사의 자리에 올리고 붙인다(실사 상세의 「실사보고서」).
 *
 * 세 걸음은 태양광 현장 첨부파일(lib/solar/site-upload)과 같다: 토큰(자리는 우리가 짓는다 — surveyFilePathname) → Blob 에 바로
 * 올리기(서버리스 본문 한도 4.5MB 를 피한다) → 붙이기(서버가 우리 저장소에서 그 자리를 다시 찾아 적는다).
 * 실패하면 그 까닭(한글)을 던진다 — 부르는 쪽이 누른 자리 옆에 띄운다.
 */
import { docContentType } from '@/types/project';
import { BLOB_ACCESS } from '@/lib/blob/path';
import { SURVEY_FILE_MAX_BYTES, surveyFilePathname } from '@/lib/site-survey';

const mb = (n: number) => Math.round((n / 1024 / 1024) * 10) / 10;

export async function uploadSurveyFile(surveyId: string, file: File, onPct?: (pct: number) => void): Promise<void> {
  if (file.size > SURVEY_FILE_MAX_BYTES) throw new Error(`${file.name} — ${mb(file.size)}MB · ${mb(SURVEY_FILE_MAX_BYTES)}MB 까지입니다.`);
  const pathname = surveyFilePathname(surveyId, file.name);
  const json = { 'Content-Type': 'application/json' };

  const t = await fetch(`/api/site-surveys/${surveyId}/files?step=token`, { method: 'POST', headers: json, body: JSON.stringify({ pathname }) });
  const tb = (await t.json().catch(() => ({}))) as { token?: string; error?: string };
  if (!t.ok || !tb.token) throw new Error(tb.error ?? '업로드 준비에 실패했습니다.');

  const { put } = await import('@vercel/blob/client');
  const blob = await put(pathname, file, {
    access: BLOB_ACCESS,
    token: tb.token,
    contentType: docContentType(file.name, file.type),
    onUploadProgress: ({ percentage }) => onPct?.(Math.round(percentage)),
  });

  const c = await fetch(`/api/site-surveys/${surveyId}/files`, { method: 'POST', headers: json, body: JSON.stringify({ blobUrl: blob.url, filename: file.name }) });
  if (!c.ok) {
    const cb = (await c.json().catch(() => ({}))) as { error?: string };
    throw new Error(cb.error ?? '올린 파일을 실사에 붙이지 못했습니다.');
  }
}
