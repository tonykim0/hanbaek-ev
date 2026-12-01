/**
 * PUT /api/survey-costs — 공사 단가 저장 { freeM, wire, pipe, items } (한백 관리자)
 *
 * 실사 결과 추가공사비 · 자재비의 기본값이다(lib/site-survey-costs). 값은 DB 에만 — 저장소가 공개라 코드에 두지 않는다.
 */
import { adminWrite } from '@/lib/api/write-route';
import { siteSurveyStore } from '@/lib/data/site-surveys';

export const PUT = adminWrite<Record<string, never>, unknown>('공사 단가는 한백 관리자가 고칩니다.', async ({ body, actor }) => {
  await siteSurveyStore.saveCostRules(body, actor);
});
