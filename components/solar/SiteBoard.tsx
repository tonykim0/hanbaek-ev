/**
 * 태양광 진행 보드 — 실사관리 · 시공관리 두 화면이 같은 칸 모양 · 같은 카드를 쓴다 (한백 지시 2026-12-07 「실사관리 / 계약관리 /
 * 시공관리로 나눠줘. 태양광 공정에 맞춰서」 · 전기차 실사관리 보드를 본떴다 · 2026-12-16 계약관리를 실사관리에 합쳤다 — lib/solar/progress).
 *
 * 칸은 사람이 한 일에서 셈한다(lib/solar/progress stageOf) — 카드를 끌어 옮기지 않는다. 실사관리는 갈래(진행 중 · 보류 · 닫힘)마다 칸이
 * 다르다 — BoardPage 가 그 갈래의 칸(stages)과 현장을 넘긴다(lib/solar/pipeline SHOW_STAGES).
 * ★칸 안의 차례는 따라가기다★(2026-12-16 — 그전에는 오래 머문 것이 위): 다음에 볼 날(지금 상황의 확인할 날 · 보류의 재접촉일)이 이른 것이
 * 위(지난 것이 맨 위) → 그 날이 없으면 오래 조용한 것이 위(lib/solar/pipeline followOrder). 끝 칸은 최근 것이 위이고 최근 30장만 세운다(쌓이기만
 * 하는 칸 — 건수는 머리에 다 센다).
 *
 * ★카드는 아이콘이 붙은 칸이다★(전기차 보드 2026-12-02 「카드 안에 다 줄글이고 텍스트여서 보기 어렵다」와 같은 꼴): 이름(+ 소식) →
 * 주소 → 칸(진행 플랫폼 / 용량 / 협력사) → 꼬리표 → 차례. 차례는 내 차례면 사업 색. 훅이 없어 서버 화면이 그대로 그린다.
 * 진행 플랫폼(사업자 · 상품)은 상담 때부터 적힌다 — 비면 노란 「플랫폼 미정」(끝 칸 카드는 안 적는다 · 2026-12-07 「실사관리에서 용량이랑
 * 어디 플랫폼으로 진행하는지 적어줘야 할거같은데」). 용량은 계약 → 실사 → 예상 중 가장 뒤에 정해진 것이다(capacityOf).
 * ★「지금 상황」이 차례 위에 선다★(2026-12-10 · lib/solar/site-now) — 진행현황에서 올린 글 하나(두 줄까지) · 쓴 쪽 · 며칠 전 · 확인할 날.
 * 확인할 날이 지났으면 빨강, 오늘이면 노랑 — 현장을 열지 않고 기다리는 일을 훑는 자리다. 「N일 전」은 그 글을 쓴 날부터다.
 * ★이름 옆은 「소식 N일 전」이다★(2026-12-16 · 그전 「N일 경과」는 그 칸에 머문 날 — 태양광 영업은 호흡이 길어 칸마다 다 컸다): 마지막으로
 * 무엇이 적힌 날(진행 · 체크리스트 · 파일 · 상담 값 · 진행현황 글 — lib/solar/pipeline followOf)부터 · 30일 넘으면 노랑.
 * ★보류 카드는 재접촉일과 사유를 말한다★ — 재접촉일이 오면 빨강(담당 협력사의 「재접촉하기」 차례).
 * ★실사관리 카드는 상담 · 실사 체크리스트를 말한다★(2026-12-11 사용자 「실사관리 칸반도 다시 재정비 … 상담,실사내용과 안맞고」 → 「남은 수 +
 * 걸리는 답」): 「상담 7/12 · 실사 3/7」(실사는 실사일이 잡힌 뒤부터 — 그 전엔 실사 협력사가 현장에 안 갔다)과 걸리는 답의 꼬리표(현장
 * 상세의 접힌 줄과 같은 flagsOf — 「집합건물」 · 「근저당 등 있음」 · 「지붕 재질 슬레이트」). 셈은 실사 완료까지다 — 제안 대기는 칸이
 * 「다 참」을 말하고 제안 · 계약 체결은 다 차야 지나온 칸이라(걸리는 답의 꼬리표는 남긴다). 설치 불가 · 계약 실패는 둘 다 안 적는다.
 * 시공관리는 적지 않는다(제안 뒤에는 체크리스트가 닫힌 일이다).
 * ★칸 머리에 그 칸의 용량 합★(2026-12-14 사용자 「지금 파이프라인에 있는 총 잠재물량 (kW) 도 표시해줘」 — 보드 위의 잠재물량이 어느 칸에
 * 있는지): 카드의 용량과 같은 셈(lib/solar/pipeline kwSumOf)이고, 용량이 없는 카드는 「미정 N」으로 따로 센다. 멈춘 칸은 적지 않는다.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { IcBuilding, IcClipboardCheck, IcClock, IcHourglass, IcListChecks, IcMessage, IcPause, IcSun, IcUsers } from '@/components/icons';
import { Tag, TEXT } from '@/components/ui';
import { today } from '@/lib/date';
import { END_STAGES, isHeld, isMyTurn, stageOf, stageSince, turnOf, type Board, type ProgressViewer, type Stage } from '@/lib/solar/progress';
import { countOf, flagsOf } from '@/lib/solar/checklist';
import { SITE_KIND_LABEL, type SolarSite } from '@/lib/solar/sites';
import { agoLabel, dueStateOf, type SiteNow } from '@/lib/solar/site-now';
import { dueStateOf as followState, followOrder, kwSumOf, STOPPED_STAGES, touchOf, type Follow } from '@/lib/solar/pipeline';
import { capacityOf, dayLabel, KwSumText, ResultTag, reviewTone, whoOf } from './progress-bits';

/** 칸의 가장 좁은 폭 — 실사관리 여섯 칸이 1280 화면(본문 1,040px)에 가로 스크롤 없이 들어가는 폭(6 × 160 + 틈 5 × 12) */
const COL_MIN = 160;

/** 끝 칸에 세우는 카드 수 — 넘는 것은 머리의 건수와 칸 밑 한 줄로 */
const END_CAP = 30;

export default function SiteBoard({
  board, stages, sites, nows = {}, follows, viewer, compact = false, empty,
}: {
  board: Board;
  /** 세울 칸 — 그 보드(실사관리는 그 갈래)의 칸 */
  stages: readonly Stage[];
  sites: SolarSite[];
  /** 현장 번호 → 지금 상황(lib/data/solar-site-notes nows) */
  nows?: Readonly<Record<string, SiteNow>>;
  /** 현장 번호 → 다음 확인 · 마지막 소식(lib/solar/pipeline followOf) */
  follows: Readonly<Record<string, Follow>>;
  viewer: ProgressViewer;
  /** 현장이 선 칸만 세운다 — 실사관리의 보류 · 닫힘 갈래 */
  compact?: boolean;
  /** compact 에서 칸이 하나도 없을 때의 말 */
  empty?: string;
}) {
  const byStage = new Map<Stage, SolarSite[]>(stages.map((s) => [s, []]));
  for (const s of sites) byStage.get(stageOf(s))?.push(s);
  for (const [stage, list] of byStage) {
    const ended = END_STAGES.includes(stage);
    list.sort((a, b) => (ended ? stageSince(b).localeCompare(stageSince(a)) : followOrder(follows[a.id], follows[b.id])));
  }

  // 갈래(보류 · 닫힘)는 현장이 선 칸만 세운다 — 보류가 두 곳인데 빈 칸 넷이 화면을 다 덮었다. 칸이 적어도 진행 중 보드의 칸 폭을 넘지 않는다
  const cols = compact ? stages.filter((st) => byStage.get(st)!.length > 0) : stages;
  if (cols.length === 0) return <p className={`rounded-panel border border-dashed border-slate-200 px-4 py-6 text-center ${TEXT.meta}`}>{empty ?? '0건'}</p>;
  return (
    <div className="-mx-5 overflow-x-auto px-5 pb-1 sm:-mx-7 sm:px-7">
      <div
        className="grid min-h-[24rem] gap-3"
        style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(${COL_MIN}px, ${compact ? '16rem' : '1fr'}))` }}
      >
        {cols.map((stage) => {
          const here = byStage.get(stage)!;
          const ended = END_STAGES.includes(stage);
          const shown = ended ? here.slice(0, END_CAP) : here;
          return (
            <section key={stage} aria-label={stage} className="flex min-w-0 flex-col rounded-panel border border-slate-200 bg-slate-50/60 p-2.5">
              <header className="px-1.5 pb-2">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-base font-black tracking-[-0.01em] text-slate-800">{stage}</h3>
                  <span className={`text-lead font-black tabular-nums ${here.length ? 'text-slate-800' : 'text-slate-500'}`}>{here.length}</span>
                </div>
                {/* 칸의 용량 합 — 멈춘 칸(설치 불가 · 계약 실패)은 물량이 아니라 안 적는다 · 끝 칸도 세운 카드가 아니라 칸 전체를 더한다 */}
                {here.length > 0 && !STOPPED_STAGES.includes(stage) && (
                  <p className="mt-0.5 text-tiny font-semibold text-slate-500">
                    <span className="sr-only">용량 합 </span>
                    <KwSumText sum={kwSumOf(here)} />
                  </p>
                )}
              </header>
              {here.length === 0 ? (
                <p className="flex flex-1 items-center justify-center rounded-box border border-dashed border-slate-200 text-tiny text-slate-500">0건</p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {shown.map((s) => (
                    <li key={s.id}>
                      <Card s={s} board={board} viewer={viewer} now={nows[s.id] ?? null} follow={follows[s.id]} />
                    </li>
                  ))}
                  {here.length > shown.length && <li className={`px-1.5 ${TEXT.meta}`}>최근 {shown.length}건 · 모두 {here.length}건</li>}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** 줄머리 아이콘 + 값 — 무엇의 칸인지는 화면 읽기에 이름으로 준다(아이콘은 aria-hidden · 전기차 보드의 Fact 와 같다) */
function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <span className="flex min-w-0 items-start gap-1">
      <span className="mt-px text-slate-500">{icon}</span>
      <span className="sr-only">{label}</span>
      <span className="min-w-0 break-keep">{children}</span>
    </span>
  );
}

/** 넣어야 하는데 안 넣은 값 — 노랑(화면 규칙 10 「미지정」) */
function Unset({ children }: { children: ReactNode }) {
  return <span className="font-bold text-amber-700">{children}</span>;
}

/** 체크리스트 셈을 카드에 적는 칸 */
const COUNTED: readonly Stage[] = ['상담', '실사 예정', '실사 완료'];

function Card({ s, board, viewer, now, follow }: { s: SolarSite; board: Board; viewer: ProgressViewer; now: SiteNow | null; follow: Follow }) {
  const day = today();
  const stage = stageOf(s);
  const turn = turnOf(s, day);
  const mine = isMyTurn(viewer, s, day);
  const ended = END_STAGES.includes(stage);
  const held = isHeld(s);
  // 마지막 소식 — 끝 칸은 더 기다릴 것이 없다
  const touch = ended ? null : touchOf(follow.touch, day);
  const kw = capacityOf(s);
  // 실사관리의 체크리스트 — 살아 있는 칸에서만(설치 불가 · 계약 실패는 끝났다). 셈은 제안 대기 앞까지 — 제안 대기는 칸 이름이 「다 참」이고,
  // 제안 · 계약 체결은 다 차야 지나온 칸이라 「12/12 · 7/7」이 같은 말만 한다(걸리는 답의 꼬리표는 그대로 남긴다)
  const checks = board === 'survey' && !ended;
  const counts = checks && COUNTED.includes(stage) ? checkCounts(s) : null;
  const flags = checks ? [...flagsOf(s.checklist, s.kind, 'consult'), ...flagsOf(s.checklist, s.kind, 'survey')] : [];
  // 협력사 줄 — 실사관리는 「담당 → 실사 협력사」, 그 뒤 보드는 담당만(제 현장이면 안 적는다 — 카드마다 제 이름이 선다)
  const people =
    board === 'survey' ? (
      <Fact icon={<IcUsers />} label="담당 협력사 → 실사 협력사">
        {s.org ?? <Unset>담당 미지정</Unset>}
        <span aria-hidden className="text-slate-500"> → </span>
        {s.surveyOrg ?? <Unset>실사 협력사 미지정</Unset>}
      </Fact>
    ) : !viewer.org || viewer.org !== s.org ? (
      <Fact icon={<IcUsers />} label="담당 협력사">
        {s.org ?? <Unset>담당 미지정</Unset>}
      </Fact>
    ) : null;

  return (
    <Link
      href={`/solar/sites/${s.id}`}
      className="block rounded-box border border-slate-200 bg-white p-3 transition hover:border-brand-300 hover:bg-brand-50/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
    >
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 break-keep text-lead font-bold leading-snug text-slate-900">{s.name}</p>
        {touch && (
          <span
            className={`inline-flex shrink-0 items-center gap-0.5 pt-0.5 text-tiny font-semibold tabular-nums ${touch.quiet ? 'text-amber-700' : 'text-slate-500'}`}
            title="마지막 소식 — 진행 · 체크리스트 · 파일 · 진행현황 글"
          >
            <IcClock />
            <span className="sr-only">마지막 소식 </span>
            {touch.label}
          </span>
        )}
      </div>
      <p className="mt-0.5 truncate text-tiny text-slate-500">{s.address}</p>
      <div className="mt-2 flex flex-col gap-1 text-tiny leading-snug text-slate-600">
        {s.partner ? (
          <Fact icon={<IcBuilding />} label="진행 플랫폼">
            {s.partner}
            <span aria-hidden className="text-slate-500"> · </span>
            <b className="font-bold text-slate-800">{s.product}</b>
          </Fact>
        ) : (
          // 넣어야 하는데 안 넣은 값 — 멈춘 · 끝난 카드에는 적지 않는다(더 할 일이 없다)
          !ended && (
            <Fact icon={<IcBuilding />} label="진행 플랫폼">
              <Unset>플랫폼 미정</Unset>
            </Fact>
          )
        )}
        {kw && (
          <Fact icon={<IcSun />} label="용량">
            {kw}
          </Fact>
        )}
        {people}
        {counts && (
          <Fact icon={<IcClipboardCheck />} label="체크리스트">
            {counts}
          </Fact>
        )}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-1">
        <Tag>{SITE_KIND_LABEL[s.kind]}</Tag>
        {/* 부지 검토 판정은 실사 결과가 서기 전까지만 — 결과가 서면 그것이 이 부지의 답이다 */}
        {board === 'survey' && !s.surveyedAt && s.review && <Tag tone={reviewTone(s.review.verdict)}>검토 {s.review.verdict}</Tag>}
        {stage === '실사 예정' && s.surveyDate && <Tag tone="stage">실사 {dayLabel(s.surveyDate)}</Tag>}
        {(board === 'survey' || s.surveyResult === '조건부 가능') && <ResultTag result={s.surveyResult} />}
        {flags.map((f) => (
          <Tag key={f.key} tone={f.tone}>
            {f.text}
          </Tag>
        ))}
      </div>
      {(held || now || turn) && (
        <div className="mt-2.5 flex flex-col gap-2 border-t border-slate-100 pt-2.5">
          {held && <HoldLine s={s} due={follow.due} day={day} />}
          {now && <NowLine now={now} />}
          {turn && (
            <p className={`flex items-start gap-1 text-tiny leading-snug ${mine ? 'font-black text-brand-700' : 'font-semibold text-slate-600'}`}>
              {mine ? <IcListChecks className="mt-px h-3 w-3 shrink-0" /> : <IcHourglass className="mt-px h-3 w-3 shrink-0" />}
              <span className="min-w-0">
                {whoOf(turn.who, s)} · {turn.what}
              </span>
            </p>
          )}
        </div>
      )}
    </Link>
  );
}

/** 「상담 7/12 · 실사 3/7」 — 실사는 실사일이 잡힌 뒤부터. 다 찬 묶음은 옅게(남은 쪽이 먼저 읽히게) */
function checkCounts(s: SolarSite): ReactNode {
  const groups = [['상담', countOf(s.checklist, s.kind, 'consult')] as const];
  const all = s.surveyDate ? [...groups, ['실사', countOf(s.checklist, s.kind, 'survey')] as const] : groups;
  return all.map(([name, c], i) => (
    <span key={name} className={c.done === c.total ? 'text-slate-500' : ''}>
      {i > 0 && <span aria-hidden className="text-slate-500"> · </span>}
      {name} <span className="tabular-nums">{c.done}/{c.total}</span>
    </span>
  ));
}

/** 보류 한 줄 — 재접촉일(그날부터 빨강) · 사유(두 줄까지) */
function HoldLine({ s, due, day }: { s: SolarSite; due: string | null; day: string }) {
  const late = followState(due, true, day) === 'late';
  return (
    <div className="flex items-start gap-1 text-tiny leading-snug">
      <IcPause className={`mt-px h-3 w-3 shrink-0 ${late ? 'text-red-700' : 'text-slate-500'}`} />
      <span className="min-w-0">
        <span className={`font-bold ${late ? 'text-red-700' : 'text-slate-800'}`}>
          보류{due && ` · ${dayLabel(due)} 재접촉`}
          {late && ' · 지남'}
        </span>
        {s.holdReason && <span className="mt-0.5 line-clamp-2 block break-keep text-slate-600">{s.holdReason}</span>}
      </span>
    </div>
  );
}

/** 지금 상황 한 줄 — 글(두 줄까지) · 쓴 쪽 · 며칠 전 · 확인할 날(지남 빨강 · 오늘 노랑) */
function NowLine({ now }: { now: SiteNow }) {
  const state = dueStateOf(now.due, today());
  return (
    <div className="flex items-start gap-1 text-tiny leading-snug">
      <IcMessage className="mt-px h-3 w-3 shrink-0 text-slate-500" />
      <span className="min-w-0">
        <span className="sr-only">지금 상황 </span>
        <span className="line-clamp-2 break-keep font-semibold text-slate-800">{now.body}</span>
        <span className="mt-0.5 block text-slate-500">
          {now.author} · {agoLabel(now.at)}
          {now.due && (
            <>
              {' · '}
              <span
                className={`whitespace-nowrap ${state === 'late' ? 'font-bold text-red-700' : state === 'today' ? 'font-bold text-amber-700' : ''}`}
              >
                {dayLabel(now.due)} 확인{state === 'late' ? ' · 지남' : state === 'today' ? ' · 오늘' : ''}
              </span>
            </>
          )}
        </span>
      </span>
    </div>
  );
}
