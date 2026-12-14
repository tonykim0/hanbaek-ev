/**
 * 태양광 진행 표의 줄 — 보드와 같은 현장을 표로 볼 때(2026-12-14 사용자 「실사관리에서 칸반말고 표로도 실사관리를 볼 수 있게해줘」).
 *
 * 줄은 서버가 짓는다 — 칸 · 머문 날 · 용량 · 체크리스트 셈 · 차례를 보드 카드와 같은 함수로 셈해(stageOf · stageSince · siteKwOf · countOf ·
 * flagsOf · turnOf · isMyTurn) 표가 그리는 값만 실어 보낸다. 표(SiteTable)는 줄 세우기만 하는 화면 쪽 부품이라, 현장 전체(파일 · 부지 검토 ·
 * 체크리스트 답)를 브라우저로 보내지 않고 셈하는 모듈도 싣지 않는다. 훅이 없는 모듈이다 — 서버 화면(BoardPage)이 부른다.
 */
import { dayOf, elapsedLabel, today } from '@/lib/date';
import { countOf, flagsOf } from '@/lib/solar/checklist';
import { siteKwOf, type KwBasis } from '@/lib/solar/pipeline';
import {
  BOARD_STAGES, END_STAGES, isMyTurn, stageOf, stageSince, turnOf, type Board, type ProgressViewer, type Stage, type SurveyResult,
} from '@/lib/solar/progress';
import { agoLabel, dueStateOf, type DueState, type SiteNow } from '@/lib/solar/site-now';
import { SITE_KIND_LABEL, type SolarSite } from '@/lib/solar/sites';
import { platformLabel, whoOf } from './progress-labels';

export type SiteRow = {
  id: string;
  name: string;
  address: string;
  /** 지붕형 · 지상형 */
  kind: string;
  stage: Stage;
  /** 보드의 칸 차례 — 단계로 줄 세울 때 */
  stageIdx: number;
  /** 그 칸에 들어온 날(YYYY-MM-DD) — 머문 날로 줄 세울 때 */
  since: string;
  /** 「12일 경과」 · 「오늘」 — 끝 칸이거나 앞날(실사 예정일)이면 null */
  sinceLabel: string | null;
  /** 끝 칸(설치 불가 · 계약 실패 · 상업운전) — 잠재물량에 안 든다 */
  ended: boolean;
  /** 접수일(YYYY-MM-DD · 한국 날짜) */
  createdAt: string;
  /** 「에이치에너지 · 모햇」 — 미정이면 null */
  platform: string | null;
  kw: number | null;
  basis: KwBasis | null;
  org: string | null;
  surveyOrg: string | null;
  surveyDate: string | null;
  surveyResult: SurveyResult | null;
  /** 「상담 7/12 · 실사 3/7」 — 실사는 실사일이 잡힌 뒤부터. 끝 칸은 null(더 할 일이 없다) */
  checks: { name: '상담' | '실사'; done: number; total: number }[] | null;
  /** 걸리는 답의 꼬리표 — 끝 칸은 비운다 */
  flags: { key: string; text: string; tone: 'warn' | 'stop' }[];
  /** 지금 상황 — 확인할 날(due)은 날짜 그대로, 「12월 15일 (화)」 꼴은 표가 짓는다 */
  now: { body: string; meta: string; due: string | null; dueState: DueState | null } | null;
  /** 차례 한 줄 — 「한백 · 실사 협력사 배정」. mine 이면 사업 색 */
  turn: { text: string; mine: boolean } | null;
};

/** 그 보드에 서는 현장의 줄 — 보드와 같은 현장들(칸이 그 보드의 것) */
export function siteRowsOf(
  board: Board,
  sites: readonly SolarSite[],
  nows: Readonly<Record<string, SiteNow>>,
  viewer: ProgressViewer,
): SiteRow[] {
  const stages = BOARD_STAGES[board];
  const day = today();
  const rows: SiteRow[] = [];
  for (const s of sites) {
    const stage = stageOf(s);
    const stageIdx = stages.indexOf(stage);
    if (stageIdx < 0) continue;
    const ended = END_STAGES.includes(stage);
    const since = stageSince(s);
    const kw = siteKwOf(s);
    const turn = turnOf(s);
    const now = nows[s.id] ?? null;
    const dueState = now ? dueStateOf(now.due, day) : null;
    rows.push({
      id: s.id,
      name: s.name,
      address: s.address,
      kind: SITE_KIND_LABEL[s.kind],
      stage,
      stageIdx,
      since,
      sinceLabel: ended ? null : elapsedLabel(since),
      ended,
      createdAt: dayOf(new Date(s.createdAt)),
      platform: platformLabel(s),
      kw: kw?.kw ?? null,
      basis: kw?.basis ?? null,
      org: s.org,
      surveyOrg: s.surveyOrg,
      surveyDate: s.surveyDate,
      surveyResult: s.surveyResult,
      checks: ended
        ? null
        : [
            { name: '상담' as const, ...countOf(s.checklist, s.kind, 'consult') },
            ...(s.surveyDate ? [{ name: '실사' as const, ...countOf(s.checklist, s.kind, 'survey') }] : []),
          ],
      flags: ended ? [] : [...flagsOf(s.checklist, s.kind, 'consult'), ...flagsOf(s.checklist, s.kind, 'survey')],
      now: now && { body: now.body, meta: `${now.author} · ${agoLabel(now.at)}`, due: now.due, dueState },
      turn: turn && { text: `${whoOf(turn.who, s)} · ${turn.what}`, mine: isMyTurn(viewer, s) },
    });
  }
  return rows;
}
