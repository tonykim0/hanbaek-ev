/**
 * 태양광 보드 화면 하나 — 실사관리 · 계약관리 · 시공관리가 이 머리 + SiteBoard 를 같이 쓴다(2026-12-07). 화면 셋은 board 만 다르다.
 * 상담 접수 단추는 일의 첫 칸이 있는 실사관리에만 선다(lib/solar/sites canRegisterSite — 한백 관리자 · 태양광 참여 협력사).
 * 누르면 부지 검토로 간다 — 상담 접수는 검토 결과에서 한다(2026-12-09 한백 「상담접수 하는 것도 부지검토로 넘겨서」 · components/solar/QuickAdd).
 * 보는 현장은 저장소가 거른다 — 한백은 전부, 협력사는 제 소속이 담당이거나 실사 협력사인 현장(lib/data/solar-sites).
 */
import { redirect } from 'next/navigation';
import { BtnLink } from '@/components/ui';
import { getSessionUser, viewerOf } from '@/lib/auth/session';
import { solarSiteStore } from '@/lib/data/solar-sites';
import { solarNoteStore } from '@/lib/data/solar-site-notes';
import { BOARD_HREF, BOARD_LABEL, type Board } from '@/lib/solar/progress';
import { canRegisterSite } from '@/lib/solar/sites';
import SiteBoard from './SiteBoard';

export default async function BoardPage({ board }: { board: Board }) {
  const session = await getSessionUser();
  if (!session) redirect(`/login?next=${BOARD_HREF[board]}`);
  const sites = await solarSiteStore.list(viewerOf(session));
  // 카드마다의 「지금 상황」 — 이 사람이 보는 현장의 것만(목록이 이미 걸렀다)
  const nows = await solarNoteStore.nows(sites.map((s) => s.id));
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="text-h1 font-black text-slate-900">{BOARD_LABEL[board]}</h1>
        {board === 'survey' && canRegisterSite(session) && (
          <BtnLink kind="do" size="md" href="/solar/check">
            부지 검토로 상담 접수 →
          </BtnLink>
        )}
      </div>
      <SiteBoard board={board} sites={sites} nows={nows} viewer={{ role: session.role, org: session.org }} />
    </div>
  );
}
