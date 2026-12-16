/**
 * 태양광 진행 표의 줄 — 보드와 같은 현장을 표로 볼 때(2026-12-14 사용자 「실사관리에서 칸반말고 표로도 실사관리를 볼 수 있게해줘」).
 *
 * 줄은 서버가 짓는다 — 칸 · 소식 · 다음 확인 · 용량 · 체크리스트 셈 · 차례를 보드 카드와 같은 함수로 셈해(stageOf · followOf · siteKwOf ·
 * countOf · flagsOf · turnOf · isMyTurn) 표가 그리는 값만 실어 보낸다. 표(SiteTable)는 줄 세우기만 하는 화면 쪽 부품이라, 현장 전체(파일 · 부지 검토 ·
 * 체크리스트 답)를 브라우저로 보내지 않고 셈하는 모듈도 싣지 않는다. 훅이 없는 모듈이다 — 서버 화면(BoardPage)이 부른다.
 */
import { dayOf, today } from '@/lib/date';
import { countOf, flagsOf } from '@/lib/solar/checklist';
import { dueStateOf as followState, siteKwOf, touchOf, type Follow, type KwBasis } from '@/lib/solar/pipeline';
import { END_STAGES, isHeld, isMyTurn, stageOf, stageSince, turnOf, type ProgressViewer, type Stage, type SurveyResult } from '@/lib/solar/progress';
import { agoLabel, type DueState, type SiteNow } from '@/lib/solar/site-now';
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
  /** 그 칸에 들어온 날(YYYY-MM-DD) — 끝 칸은 최근 것이 위 */
  since: string;
  /** 다음 확인 · 마지막 소식 — 칸 안의 차례(lib/solar/pipeline followOrder) */
  follow: Follow;
  /** 「12일 전」 · 「오늘」 — quiet 이면 노랑(30일 넘게 조용) · 끝 칸은 null */
  touch: { label: string; quiet: boolean } | null;
  /** 다음 확인의 자리 — 지남 빨강 · 오늘 노랑(보류는 재접촉일 — 그날부터 빨강) */
  dueState: DueState | null;
  /** 보류 — 재접촉일은 follow.due 가 말한다 */
  hold: { reason: string } | null;
  /** 끝 칸(설치 불가 · 계약 실패 · 상업운전) */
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
  /** 지금 상황 — 확인할 날은 「다음 확인」 열이 말한다(같은 값을 두 번 적지 않는다) */
  now: { body: string; meta: string } | null;
  /** 차례 한 줄 — 「한백 · 실사 협력사 배정」. mine 이면 사업 색 */
  turn: { text: string; mine: boolean } | null;
};

/** 보드에 서는 현장의 줄 — 보드와 같은 현장 · 같은 칸들(BoardPage 가 갈래로 거른 것) */
export function siteRowsOf(
  stages: readonly Stage[],
  sites: readonly SolarSite[],
  nows: Readonly<Record<string, SiteNow>>,
  follows: Readonly<Record<string, Follow>>,
  viewer: ProgressViewer,
): SiteRow[] {
  const day = today();
  const rows: SiteRow[] = [];
  for (const s of sites) {
    const stage = stageOf(s);
    const stageIdx = stages.indexOf(stage);
    if (stageIdx < 0) continue;
    const ended = END_STAGES.includes(stage);
    const since = stageSince(s);
    const kw = siteKwOf(s);
    const turn = turnOf(s, day);
    const now = nows[s.id] ?? null;
    const follow = follows[s.id] ?? { due: null, touch: dayOf(new Date(s.createdAt)) };
    const held = isHeld(s);
    rows.push({
      id: s.id,
      name: s.name,
      address: s.address,
      kind: SITE_KIND_LABEL[s.kind],
      stage,
      stageIdx,
      since,
      follow,
      touch: ended ? null : touchOf(follow.touch, day),
      dueState: followState(follow.due, held, day),
      hold: held ? { reason: s.holdReason ?? '' } : null,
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
      now: now && { body: now.body, meta: `${now.author} · ${agoLabel(now.at)}` },
      turn: turn && { text: `${whoOf(turn.who, s)} · ${turn.what}`, mine: isMyTurn(viewer, s, day) },
    });
  }
  return rows;
}
