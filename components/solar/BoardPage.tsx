/**
 * 태양광 보드 화면 하나 — 실사관리 · 계약관리 · 시공관리가 이 머리 + SiteBoard 를 같이 쓴다(2026-12-07). 화면 셋은 board 만 다르다.
 * 상담 접수 단추는 일의 첫 칸이 있는 실사관리에만 선다(lib/solar/sites canRegisterSite — 한백 관리자 · 태양광 참여 협력사).
 * 누르면 부지 검토로 간다 — 상담 접수는 검토 결과에서 한다(2026-12-09 한백 「상담접수 하는 것도 부지검토로 넘겨서」 · components/solar/QuickAdd).
 * 보는 현장은 저장소가 거른다 — 한백은 전부, 협력사는 제 소속이 담당이거나 실사 협력사인 현장(lib/data/solar-sites).
 *
 * ★머리 오른쪽은 파이프라인 잠재물량이다★(2026-12-14 사용자 「지금 파이프라인에 있는 총 잠재물량 (kW) 도 표시해줘」) — 이 보드만이 아니라
 * 진행 중인 현장 전부의 합이라 세 화면이 같은 수를 말한다(lib/solar/pipeline · 칸마다의 합은 보드의 칸 머리).
 * ★실사관리는 표로도 본다★(같은 날 「칸반말고 표로도」 — `?view=table` · components/solar/SiteTable). 계약관리 · 시공관리는 아직 보드뿐이다.
 */
import { redirect } from 'next/navigation';
import { BtnLink } from '@/components/ui';
import { getSessionUser, viewerOf } from '@/lib/auth/session';
import { solarSiteStore } from '@/lib/data/solar-sites';
import { solarNoteStore } from '@/lib/data/solar-site-notes';
import { pipelineOf } from '@/lib/solar/pipeline';
import { BOARD_HREF, BOARD_LABEL, type Board } from '@/lib/solar/progress';
import { lightReview } from '@/lib/solar/site-review';
import { canRegisterSite } from '@/lib/solar/sites';
import { PipelineStat } from './progress-bits';
import SiteBoard from './SiteBoard';
import { siteRowsOf } from './site-rows';
import SiteTable from './SiteTable';
import ViewSwitch, { type BoardView } from './ViewSwitch';

/** 표 보기가 있는 보드 — 처음은 실사관리 하나(사용자가 거기서 물었다) */
const TABLE_BOARDS: readonly Board[] = ['survey'];

export default async function BoardPage({ board, view = 'board' }: { board: Board; view?: BoardView }) {
  const session = await getSessionUser();
  if (!session) redirect(`/login?next=${BOARD_HREF[board]}`);
  const sites = await solarSiteStore.list(viewerOf(session));
  // 카드마다의 「지금 상황」 — 이 사람이 보는 현장의 것만(목록이 이미 걸렀다)
  const nows = await solarNoteStore.nows(sites.map((s) => s.id));
  const viewer = { role: session.role, org: session.org };
  const tableable = TABLE_BOARDS.includes(board);
  const shown: BoardView = tableable && view === 'table' ? 'table' : 'board';
  return (
    <div>
      <div className={`${tableable ? 'mb-3' : 'mb-5'} flex flex-wrap items-center gap-x-3 gap-y-2`}>
        <h1 className="text-h1 font-black text-slate-900">{BOARD_LABEL[board]}</h1>
        {board === 'survey' && canRegisterSite(session) && (
          <BtnLink kind="do" size="md" href="/solar/check">
            부지 검토로 상담 접수 →
          </BtnLink>
        )}
        <div className="ml-auto">
          <PipelineStat sum={pipelineOf(sites)} />
        </div>
      </div>
      {tableable && (
        <div className="mb-4">
          <ViewSwitch view={shown} />
        </div>
      )}
      {shown === 'table' ? (
        <SiteTable rows={siteRowsOf(board, sites, nows, viewer)} label={`${BOARD_LABEL[board]} 현장`} />
      ) : (
        // 카드는 검토의 판정만 쓴다 — 검토 모습(항목 · 계통 표)은 현장마다 몇 KB 라 보드가 브라우저로 통째로 실어 보내지 않게 덜어 낸다
        <SiteBoard board={board} sites={sites.map((s) => (s.review ? { ...s, review: lightReview(s.review) } : s))} nows={nows} viewer={viewer} />
      )}
    </div>
  );
}
