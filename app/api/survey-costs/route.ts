/**
 * PUT    /api/survey-costs — 공사 단가 저장 { gc?: 시공사 소속(없으면 공통), rules: { freeM, wire, pipe, items } } (한백 관리자)
 * DELETE /api/survey-costs — 그 시공사가 따로 정한 단가를 걷는다 { gc } — 그 뒤로는 공통을 따른다 (한백 관리자)
 *
 * 실사 결과 추가공사비 · 자재비의 기본값이다(lib/site-survey-costs). 시공사마다 따로 둘 수 있다(한백 2026-12-01).
 * 값은 DB 에만 — 저장소가 공개라 코드에 두지 않는다.
 */
import { adminWrite, BadRequest } from '@/lib/api/write-route';
import { siteSurveyStore } from '@/lib/data/site-surveys';

type Body = { gc?: unknown; rules?: unknown } | undefined;

const DENY = '공사 단가는 한백 관리자가 고칩니다.';

function gcOf(body: Body): string | null {
  if (body?.gc === undefined || body.gc === null) return null;
  if (typeof body.gc !== 'string') throw new BadRequest('시공사를 읽을 수 없습니다.');
  return body.gc;
}

export const PUT = adminWrite<Record<string, never>, Body>(DENY, async ({ body, actor }) => {
  if (!body || typeof body !== 'object') throw new BadRequest('공사 단가를 읽을 수 없습니다.');
  // 시공사별 단가 전에 짜인 화면(배포 전에 열어 둔 탭)은 단가표를 맨 몸으로 보냈다 — 그것은 공통이다
  if (!('rules' in body)) return void (await siteSurveyStore.saveCostRules(body, actor, null));
  await siteSurveyStore.saveCostRules(body.rules, actor, gcOf(body));
});

export const DELETE = adminWrite<Record<string, never>, Body>(DENY, async ({ body, actor }) => {
  const gc = gcOf(body);
  if (!gc) throw new BadRequest('어느 시공사의 단가를 걷을지 적어 주세요.');
  await siteSurveyStore.dropCostRules(gc, actor);
});
