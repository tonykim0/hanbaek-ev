/**
 * PUT /api/solar/sites/[id]/review { review } — 부지 검토 반영 (2026-12-11 사용자 「부지검토하면서 나오는 설치가능용량이 실사관리에 떠야하는데
 * 안뜨는듯」).
 *
 * 현장 상세의 「다시 검토 →」가 부지 검토를 그 현장 번호와 같이 열고(?site=SL-…), 검토 결과의 「SL-… 에 반영」이 지금 검토(지도 빼고 화면에 선
 * 것 다 — 판정 · 용량 · 항목 · 계통 표 · 가정, lib/solar/site-review SiteReview)를 보낸다. 같은 부지가 이미 진행 중이라 상담 접수가 그 현장으로 이은 때도 같은 단추가 선다. 예상 용량도 그 검토의 설치 가능 용량으로 바뀐다(보드 카드의 용량).
 * 손은 상담 값을 고치는 쪽(한백 관리자 · 담당 협력사) — 저장소가 본다(lib/data/solar-sites setReview).
 */
import { BadRequest, sessionWrite } from '@/lib/api/write-route';
import { solarSiteStore } from '@/lib/data/solar-sites';

export const PUT = sessionWrite<{ id: string }, { review?: unknown }>(async ({ body, params, actor }) => {
  if (!body?.review || typeof body.review !== 'object') throw new BadRequest('반영할 부지 검토가 없습니다.');
  await solarSiteStore.setReview(params.id, body.review, actor);
});
