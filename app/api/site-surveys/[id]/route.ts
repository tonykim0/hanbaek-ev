/**
 * PATCH  /api/site-surveys/[id] — 실사의 일 하나 { op, … }
 *   request  { …요청 칸 }        요청 고치기(영업사 — 결과 전 · 한백 관리자 — 체결 전)
 *   gc       { org | null }      시공팀 지정 · 바꾸기 · 비우기(한백 관리자 — 결과 전)
 *   schedule { date }            실사 일정(시공팀) — 실사 거부 뒤면 재실사
 *   result   { result, powerType, extraWork, extraLines, materialLines }   실사 결과 올리기 · 고치기(시공팀 — 체결 전)
 *   contract · uncontract        계약 체결 알리기 · 취소(영업사)
 *   fail     { reason }          계약 실패로 닫기(영업사)
 *   reopen                       다시 진행(영업사)
 * DELETE /api/site-surveys/[id] — 지우기(한백 관리자 · 일정 전의 영업사). 기록을 지운 뒤에 붙은 파일을 걷는다.
 *
 * 누가 무엇을 하는지는 저장소가 잠근 줄로 본다(lib/site-survey 의 판정 — 화면이 단추를 세우는 판정과 같다).
 */
import { BadRequest, sessionWrite } from '@/lib/api/write-route';
import { siteSurveyStore } from '@/lib/data/site-surveys';
import { dropBlob, ourBlobPathname } from '@/lib/intake-stage';
import { surveyFilePrefix } from '@/lib/site-survey';

type Body = { op?: string; org?: string | null; date?: string; reason?: string } & Record<string, unknown>;

export const PATCH = sessionWrite<{ id: string }, Body | undefined>(async ({ body, params, actor }) => {
  const b = body ?? {};
  switch (b.op) {
    case 'request':
      return void (await siteSurveyStore.updateRequest(params.id, b, actor));
    case 'gc':
      return void (await siteSurveyStore.assignGc(params.id, b.org ?? null, actor));
    case 'schedule':
      return void (await siteSurveyStore.schedule(params.id, b.date, actor));
    case 'result':
      return void (await siteSurveyStore.record(params.id, b, actor));
    case 'contract':
      return void (await siteSurveyStore.contract(params.id, actor));
    case 'uncontract':
      return void (await siteSurveyStore.uncontract(params.id, actor));
    case 'fail':
      return void (await siteSurveyStore.fail(params.id, b.reason, actor));
    case 'reopen':
      return void (await siteSurveyStore.reopen(params.id, actor));
    default:
      throw new BadRequest('무엇을 할지(op) 모르는 요청입니다.');
  }
});

export const DELETE = sessionWrite<{ id: string }, undefined>(async ({ params, actor }) => {
  const urls = await siteSurveyStore.remove(params.id, actor);
  // 기록을 지운 뒤에 파일을 걷는다 — 그 실사 자리에 있는 것만(순서를 바꾸면 열 수 없는 파일이 목록에 남는다)
  for (const url of urls) {
    if ((ourBlobPathname(url) ?? '').startsWith(surveyFilePrefix(params.id))) await dropBlob(url);
  }
});
