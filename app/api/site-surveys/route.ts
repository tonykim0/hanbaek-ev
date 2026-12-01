/**
 * POST /api/site-surveys — 실사 요청 { name, address, addressDetail?, parking, existing{fast,slow,billing}, cpo, bizType, qty,
 * contactName?, contactPhone?, request?, salesOrg?·gcOrg?(한백 관리자만) }
 *
 * 쓰기 껍데기(sessionWrite)가 로그인 · 열람 전용을 보고, 누가 요청할 수 있는지(영업사 · 턴키 · 한백 관리자)와 영업사 · 시공팀은
 * 저장소가 정한다(lib/data/site-surveys). 돌려주는 것은 새 번호(SV-연도-순번).
 */
import { sessionWrite } from '@/lib/api/write-route';
import { siteSurveyStore } from '@/lib/data/site-surveys';

export const POST = sessionWrite<Record<string, never>, unknown>(async ({ body, actor }) => {
  const s = await siteSurveyStore.create(body, actor);
  return { id: s.id };
});
