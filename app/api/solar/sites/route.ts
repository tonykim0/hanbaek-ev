/**
 * POST /api/solar/sites — 태양광 상담 접수 { name, address, kind, customer?, phone?, memo?, org?(한백 관리자만), review? }
 *
 * 쓰기 껍데기(sessionWrite)가 로그인 · 열람 전용을 보고, 누가 접수할 수 있는지(태양광 참여)와 담당은 저장소가 본다
 * (lib/data/solar-sites). 돌려주는 것은 새 번호(SL-연도-순번)와, 메모를 적었으면 그것이 된 진행현황 첫 글의 id(noteId — 고른 첨부파일을
 * 그 글에 붙인다 · 2026-12-11).
 *
 * review 는 부지 검토의 「상담 접수」가 싣는 그때의 판정 · 용량 · 계통 · 검토 항목(lib/solar/sites SiteReview — 2026-12-07 · 항목은 12-11). 그 부지가 이미
 * 진행 중이면 새로 넣지 않고 { id, existing: true } 로 그 현장을 알려 준다 — 검토 화면이 그리로 잇는다.
 */
import { sessionWrite } from '@/lib/api/write-route';
import { DuplicateSiteError, solarSiteStore } from '@/lib/data/solar-sites';

export const POST = sessionWrite<Record<string, never>, unknown>(async ({ body, actor }) => {
  try {
    const { site, noteId } = await solarSiteStore.create(body, actor);
    return { id: site.id, noteId };
  } catch (err) {
    if (err instanceof DuplicateSiteError) return { id: err.siteId, existing: true };
    throw err;
  }
});
