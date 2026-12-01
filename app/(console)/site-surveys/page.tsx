/**
 * 실사관리 — 실사의 단계 칸 보드(한백 지시 2026-12-01 「진행 밑에 실사관리를 하나 페이지 두고 칸반 만들고싶어」).
 *
 *   실사 요청 → 실사 예정 → 실사 완료 → 계약 체결 완료 | 접수 완료 · 설치 불가 · 계약 실패
 *
 * 칸은 사람이 한 일에서 셈한다(lib/site-survey stageOf) — 카드를 끌어 옮기지 않는다. 카드의 마지막 줄이 지금 누구의 무슨 차례인지다
 * (내 차례면 사업 색). 한백은 전부, 협력사는 제 소속이 영업사거나 시공팀인 실사만 본다(lib/data/site-surveys).
 * 끝 칸 셋은 최근 것만 세운다 — 쌓이기만 하는 칸이라 다 세우면 보드가 그 칸의 길이가 된다(건수는 머리에 다 센다).
 */
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ResultTag, dayLabel } from '@/components/site-survey/bits';
import { BtnLink, Tag, TEXT } from '@/components/ui';
import { getSessionUser, viewerOf } from '@/lib/auth/session';
import { siteSurveyStore } from '@/lib/data/site-surveys';
import { dayOf, elapsedLabel } from '@/lib/date';
import { canWrite } from '@/lib/roles';
import { BOARD, canRequest, ENDS, isMyTurn, stageOf, stageSince, turnOf, type SiteSurvey, type Stage } from '@/lib/site-survey';
import { bizLabel } from '@/types/project';

export const metadata = { title: '실사관리' };
export const dynamic = 'force-dynamic';

/** 끝 칸에 세우는 카드 수 — 넘는 것은 머리의 건수와 칸 밑 한 줄로 */
const END_CAP = 30;

export default async function SiteSurveysPage() {
  const session = await getSessionUser();
  if (!session) redirect('/login?next=/site-surveys');
  const viewer = { role: session.role, org: session.org };
  const all = await siteSurveyStore.list(viewerOf(session));
  const byStage = new Map<Stage, SiteSurvey[]>(BOARD.map((s) => [s, []]));
  for (const s of all) byStage.get(stageOf(s))!.push(s);
  // 칸 안의 차례 — 오래 머문 것이 위(정체가 먼저 눈에 걸린다), 끝 칸은 최근 것이 위
  for (const [stage, list] of byStage) {
    const ended = (ENDS as readonly Stage[]).includes(stage);
    list.sort((a, b) => (ended ? stageSince(b).localeCompare(stageSince(a)) : stageSince(a).localeCompare(stageSince(b))));
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="text-h1 font-black text-slate-900">실사관리</h1>
        {canRequest(session.role) && canWrite(session.role) && (
          <BtnLink kind="do" size="md" href="/site-surveys/new">
            실사 요청
          </BtnLink>
        )}
        {session.role === 'admin' && (
          <BtnLink kind="quiet" size="md" href="/admin/survey-costs">
            공사 단가
          </BtnLink>
        )}
      </div>
      <div className="-mx-5 overflow-x-auto px-5 pb-1 sm:-mx-7 sm:px-7">
        <div className="grid min-h-[24rem] gap-3" style={{ gridTemplateColumns: `repeat(${BOARD.length}, minmax(188px, 1fr))` }}>
          {BOARD.map((stage) => {
            const here = byStage.get(stage)!;
            const ended = (ENDS as readonly Stage[]).includes(stage);
            const shown = ended ? here.slice(0, END_CAP) : here;
            return (
              <section key={stage} aria-label={stage} className="flex min-w-0 flex-col rounded-panel border border-slate-200 bg-slate-50/60 p-2.5">
                <header className="flex items-baseline justify-between gap-2 px-1.5 pb-2">
                  <h3 className="text-base font-black tracking-[-0.01em] text-slate-800">{stage}</h3>
                  <span className={`text-lead font-black tabular-nums ${here.length ? 'text-slate-800' : 'text-slate-300'}`}>{here.length}</span>
                </header>
                {here.length === 0 ? (
                  <p className="flex flex-1 items-center justify-center rounded-box border border-dashed border-slate-200 text-tiny text-slate-400">0건</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {shown.map((s) => (
                      <li key={s.id}>
                        <Card s={s} mine={isMyTurn(viewer, s)} />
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
    </div>
  );
}

function Card({ s, mine }: { s: SiteSurvey; mine: boolean }) {
  const stage = stageOf(s);
  const turn = turnOf(s);
  const since = elapsedLabel(dayOf(new Date(stageSince(s))));
  return (
    <Link
      href={`/site-surveys/${s.id}`}
      className="block rounded-box border border-slate-200 bg-white p-2.5 transition hover:border-brand-300 hover:bg-brand-50/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
    >
      <p className="truncate text-base font-bold text-slate-900">{s.name}</p>
      <p className="mt-0.5 truncate text-tiny text-slate-500">{s.address}</p>
      <p className="mt-1.5 flex flex-wrap items-center gap-1">
        {s.cpo && <Tag>{s.cpo}</Tag>}
        {s.bizType && <Tag>{bizLabel(s.bizType)}</Tag>}
        {s.qty !== null && <Tag>{s.qty}기</Tag>}
        <ResultTag result={s.result} />
        {stage === '실사 예정' && s.surveyDate && <Tag tone="stage">실사 {dayLabel(s.surveyDate)}</Tag>}
        {stage === '접수 완료' && s.projectId && <Tag tone="ok">{s.projectId}</Tag>}
      </p>
      <p className={`mt-1.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 ${TEXT.meta}`}>
        <span className="truncate">{s.salesOrg}</span>
        <span aria-hidden>→</span>
        {s.gcOrg ? <span className="truncate">{s.gcOrg}</span> : <Tag tone="warn">시공팀 미지정</Tag>}
      </p>
      {(turn || since) && (
        <p className="mt-1 flex items-center gap-2">
          {turn && (
            <span className={`min-w-0 truncate text-tiny ${mine ? 'font-black text-brand-700' : 'font-semibold text-slate-600'}`}>
              {turn.who} · {turn.what}
            </span>
          )}
          {since && <span className="ml-auto shrink-0 text-micro font-semibold tabular-nums text-slate-500">{since}</span>}
        </p>
      )}
    </Link>
  );
}
