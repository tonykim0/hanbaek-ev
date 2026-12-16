/**
 * 태양광 보드 화면 하나 — 실사관리 · 시공관리가 이 머리 + SiteBoard 를 같이 쓴다(2026-12-07 · 2026-12-16 계약관리를 실사관리에 합쳤다 —
 * lib/solar/progress 머리 주석). 상담 접수 단추는 일의 첫 칸이 있는 실사관리에만 선다(lib/solar/sites canRegisterSite — 한백 관리자 · 태양광
 * 참여 협력사). 누르면 부지 검토로 간다 — 상담 접수는 검토 결과에서 한다(2026-12-09 · components/solar/QuickAdd).
 * 보는 현장은 저장소가 거른다 — 한백은 전부, 협력사는 제 소속이 담당이거나 실사 협력사인 현장(lib/data/solar-sites).
 *
 * ★제목 밑은 숫자 띠다★(2026-12-16 사용자 「파이프라인 총 용량이 … 오른쪽 구석에 박아놓으니 잘 안보여 · 중요한건 영업 파이프라인이 지속되고
 * 이걸 클로징 하는게 실사관리에서의 목적」 — components/solar/PipelineBand). 실사관리는 영업 중 · 계약 체결 · 챙길 것, 시공관리는 시공 중 ·
 * 상업운전. 그전의 「잠재물량」(세 보드가 같은 수)은 걷었다.
 * ★실사관리는 갈래가 셋이다 — 진행 중 · 보류 · 닫힘★(`?show=hold|closed` — lib/solar/pipeline showOf · SHOW_STAGES): 오래 쉬는 영업(보류)과
 * 닫힌 현장(설치 불가 · 계약 실패)을 진행 중 칸 옆에서 내렸다. 표(`?view=table` · components/solar/SiteTable)도 같은 갈래를 따른다.
 * 시공관리는 아직 보드뿐이다(열이 실사관리의 것이다).
 */
import { redirect } from 'next/navigation';
import { BtnLink } from '@/components/ui';
import { getSessionUser, viewerOf } from '@/lib/auth/session';
import { today } from '@/lib/date';
import { solarSiteStore } from '@/lib/data/solar-sites';
import { solarNoteStore } from '@/lib/data/solar-site-notes';
import { buildBandOf, followOf, salesBandOf, SHOW_LABEL, SHOW_STAGES, SHOWS, showOf, type Follow, type Show } from '@/lib/solar/pipeline';
import { BOARD_HREF, BOARD_LABEL, BOARD_STAGES, stageOf, type Board } from '@/lib/solar/progress';
import { lightReview } from '@/lib/solar/site-review';
import { canRegisterSite } from '@/lib/solar/sites';
import { BuildBandView, SalesBandView } from './PipelineBand';
import SiteBoard from './SiteBoard';
import { siteRowsOf } from './site-rows';
import SiteTable from './SiteTable';
import ViewSwitch, { VIEW_OPTIONS, type BoardView } from './ViewSwitch';

/** 표 보기가 있는 보드 — 처음은 실사관리 하나(사용자가 거기서 물었다) */
const TABLE_BOARDS: readonly Board[] = ['survey'];

export default async function BoardPage({ board, view = 'board', show = 'open' }: { board: Board; view?: BoardView; show?: Show }) {
  const session = await getSessionUser();
  if (!session) redirect(`/login?next=${BOARD_HREF[board]}`);
  const sites = await solarSiteStore.list(viewerOf(session));
  const ids = sites.map((s) => s.id);
  // 카드마다의 「지금 상황」과 마지막 글의 날 — 이 사람이 보는 현장의 것만(목록이 이미 걸렀다) · 차례로 읽는다(코드 규칙)
  const nows = await solarNoteStore.nows(ids);
  const noteDays = await solarNoteStore.lastDays(ids);
  const follows: Record<string, Follow> = Object.fromEntries(sites.map((s) => [s.id, followOf(s, nows[s.id]?.due ?? null, noteDays[s.id] ?? null)]));
  const viewer = { role: session.role, org: session.org };
  const day = today();
  const survey = board === 'survey';
  const tableable = TABLE_BOARDS.includes(board);
  const shown: BoardView = tableable && view === 'table' ? 'table' : 'board';
  const band = survey ? salesBandOf(sites, follows, day) : null;

  // 이 보기에 서는 칸과 현장 — 실사관리는 갈래로, 시공관리는 그 보드의 칸으로
  const stages = survey ? SHOW_STAGES[show] : BOARD_STAGES[board];
  const here = survey ? sites.filter((s) => showOf(s) === show) : sites.filter((s) => stages.includes(stageOf(s)));
  const query: Record<string, string> = { ...(shown === 'table' ? { view: 'table' } : {}), ...(survey && show !== 'open' ? { show } : {}) };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-h1 font-black text-slate-900">{BOARD_LABEL[board]}</h1>
        {survey && canRegisterSite(session) && (
          <BtnLink kind="do" size="md" href="/solar/check">
            부지 검토로 상담 접수 →
          </BtnLink>
        )}
      </div>
      {band ? <SalesBandView band={band} year={day.slice(0, 4)} /> : <BuildBandView band={buildBandOf(sites, day)} year={day.slice(0, 4)} />}
      {(survey || tableable) && (
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          {band && (
            <ViewSwitch
              param="show"
              value={show}
              options={SHOWS.map((v) => ({ value: v, label: SHOW_LABEL[v], count: band.shows[v] }))}
              query={query}
            />
          )}
          {tableable && <ViewSwitch param="view" value={shown} options={VIEW_OPTIONS} query={query} />}
        </div>
      )}
      {shown === 'table' ? (
        <SiteTable rows={siteRowsOf(stages, here, nows, follows, viewer)} label={`${BOARD_LABEL[board]}${survey ? ` ${SHOW_LABEL[show]}` : ''} 현장`} />
      ) : (
        // 카드는 검토의 판정만 쓴다 — 검토 모습(항목 · 계통 표)은 현장마다 몇 KB 라 보드가 브라우저로 통째로 실어 보내지 않게 덜어 낸다
        <SiteBoard
          board={board}
          stages={stages}
          sites={here.map((s) => (s.review ? { ...s, review: lightReview(s.review) } : s))}
          nows={nows}
          follows={follows}
          viewer={viewer}
          compact={survey && show !== 'open'}
          empty={`${SHOW_LABEL[show]} 0건`}
        />
      )}
    </div>
  );
}
