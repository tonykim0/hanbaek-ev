'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Btn, BtnLink, Choice, Confirm, Empty, Err, FIELD, FIELD_BASE, GroupHead, HR, PANEL, SectionHead, TEXT } from '@/components/ui';
import { dayOf } from '@/lib/date';
import {
  extraWorkLabel, isNoGo, isRefused, isResurvey, reportNeeded, stageOf, SURVEY_LIMITS, turnOf, type SiteSurvey,
} from '@/lib/site-survey';
import type { CostRules } from '@/lib/site-survey-costs';
import { useAction } from '@/lib/use-action';
import { bizLabel } from '@/types/project';
import { ResultTag, StageBadge, dayLabel } from './bits';
import CostTable from './CostTable';
import InstallableTable from './Installable';
import RequestForm from './RequestForm';
import ResultForm from './ResultForm';
import SurveyFiles from './SurveyFiles';

/** 이 사람이 이 실사에 할 수 있는 일 — 서버가 lib/site-survey 의 판정으로 셈해 넘긴다(저장소가 같은 판정을 한 번 더 본다) */
export interface SurveyCan {
  editRequest: boolean;
  /** 시공팀 고르기 · 바꾸기 — 한백 관리자(결과 전) · 요청한 영업사(일정 전) */
  assignGc: boolean;
  /** 시공팀 비우기(지정 취소) — 한백 관리자만 */
  clearGc: boolean;
  schedule: boolean;
  record: boolean;
  contract: boolean;
  uncontract: boolean;
  intake: boolean;
  fail: boolean;
  reopen: boolean;
  remove: boolean;
}

/**
 * 실사 한 건 — 위에서 아래로 일의 차례다: ① 실사 요청(영업사) → ② 실사(시공팀 — 일정 · 결과 · 비용 내역 · 실사보고서) → ③ 계약(영업사).
 * 평소엔 글자, 고칠 때만 입력칸(화면 규칙 4). 지우기 · 계약 실패는 반대쪽 끝(규칙 8)이고 되묻는다.
 * 머리말의 「차례」가 지금 누구의 무슨 일인지다(내 차례면 사업 색) — 보드 카드의 마지막 줄과 같은 말.
 */
export default function SurveyDetail({
  survey: s,
  can,
  mine,
  rules,
  gcOrgs,
  requestedByName,
  surveyedByName,
}: {
  survey: SiteSurvey;
  can: SurveyCan;
  mine: boolean;
  /** 결과를 올릴 수 있을 때만 — 「＋ 품목 더하기」의 공사 단가 */
  rules: CostRules | null;
  /** 시공팀을 지정할 수 있을 때만(한백 관리자) — 고를 소속 */
  gcOrgs?: readonly string[];
  requestedByName: string;
  surveyedByName: string | null;
}) {
  const router = useRouter();
  const stage = stageOf(s);
  const turn = turnOf(s);
  const [editing, setEditing] = useState<'request' | 'result' | 'gc' | 'date' | null>(null);
  const [date, setDate] = useState(s.surveyDate ?? '');
  const [failing, setFailing] = useState(false);
  const [reason, setReason] = useState('');
  const [asking, setAsking] = useState(false);
  const act = useAction();
  const del = useAction();

  const patch = (op: string, extra: Record<string, unknown> = {}, fail = '처리하지 못했습니다.') =>
    act.run({ url: `/api/site-surveys/${s.id}`, method: 'PATCH', body: { op, ...extra }, fail, key: op });

  async function remove() {
    if (await del.run({ url: `/api/site-surveys/${s.id}`, method: 'DELETE', fail: '지우지 못했습니다.' })) router.push('/site-surveys');
  }

  /* 요청 보기는 요청 칸과 같은 차례다 — 현장(주소 · 주차면 · 기설치) → 그 밑에 설치 가능 대수 표 → 요청(운영사 …) */
  const siteFacts: [string, React.ReactNode][] = [
    ['주소', [s.address, s.addressDetail].filter(Boolean).join(' ')],
    ['주차면', s.parking ? `${s.parking.toLocaleString('ko-KR')}면` : <Empty kind="miss" />],
    ['기설치', `급속 ${s.existing.fast ?? '—'} · 완속 ${s.existing.slow ?? '—'} · 과금형 ${s.existing.billing ?? '—'}`],
  ];
  const requestFacts: [string, React.ReactNode][] = [
    ['운영사', s.cpo ?? <Empty kind="miss" />],
    ['사업구분', bizLabel(s.bizType) ?? <Empty kind="miss" />],
    ['설치 희망', s.qty ? `${s.qty}기` : <Empty kind="miss" />],
    ['현장 담당자', s.contactName ?? <Empty kind="wait" />],
    ['연락처', s.contactPhone ?? <Empty kind="wait" />],
    ['요청 메모', s.request ? <span className="whitespace-pre-line">{s.request}</span> : <Empty kind="wait" />],
    ['요청', `${dayOf(new Date(s.requestedAt))} · ${requestedByName}`],
  ];

  const scheduleLabel = isResurvey(s) ? '재실사 일정 잡기' : s.surveyDate ? '일정 바꾸기' : '일정 잡기';
  const scheduleBlock = !date ? '실사일 미선택 — 일정 불가' : date === s.surveyDate && !isResurvey(s) ? '같은 날 — 바꿀 것 없음' : null;
  /*
   * 실사일 칸 — 처음 잡을 때 · 재실사는 열려 있고(그것이 지금 할 일), 잡힌 뒤에는 글자에 「바꾸기」(화면 규칙 4 — 늘 열린 칸은
   * 지나가는 클릭에 값이 바뀐다).
   */
  const canMoveDate = can.schedule && !!s.surveyDate && !isResurvey(s);
  const dateOpen = can.schedule && (!canMoveDate || editing === 'date');

  return (
    <div className="max-w-4xl">
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <h1 className="text-h1 font-black text-slate-900">{s.name}</h1>
        <StageBadge stage={stage} size="lg" />
        <ResultTag result={s.result} />
        <span className={`${TEXT.meta} tabular-nums`}>{s.id}</span>
      </div>
      <p className={`mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 ${TEXT.body}`}>
        <span>
          영업사 <b className="font-bold">{s.salesOrg}</b>
        </span>
        <span aria-hidden className="text-slate-400">→</span>
        <span>
          시공팀 {s.gcOrg ? <b className="font-bold">{s.gcOrg}</b> : <Empty kind="miss" />}
        </span>
        {turn && (
          <span className={`ml-2 ${mine ? 'font-black text-brand-700' : 'font-semibold text-slate-600'}`}>
            차례 · {turn.who} — {turn.what}
          </span>
        )}
      </p>

      <div className="grid gap-4">
        {/* ① 실사 요청 */}
        <section className={`${PANEL} p-5`}>
          <SectionHead
            step={1}
            title="실사 요청"
            action={
              can.editRequest && editing !== 'request' ? (
                <Btn kind="quiet" size="sm" onClick={() => setEditing('request')}>
                  수정
                </Btn>
              ) : undefined
            }
          />
          <div className="mt-3">
            {editing === 'request' ? (
              <RequestForm survey={s} onDone={() => setEditing(null)} />
            ) : (
              <>
                <Facts rows={siteFacts} />
                <InstallableTable parking={s.parking} existing={s.existing} className="mt-4" />
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <Facts rows={requestFacts} />
                </div>
              </>
            )}
          </div>
        </section>

        {/* ② 실사 — 시공팀 · 일정 · 결과 · 실사보고서 */}
        <section className={`${PANEL} p-5`}>
          <SectionHead step={2} title="실사" />
          <div className="mt-3 grid gap-4">
            <Facts
              rows={[
                [
                  '시공팀',
                  <span key="gc" className="flex flex-wrap items-center gap-2">
                    {s.gcOrg ?? <Empty kind="miss" />}
                    {can.assignGc && editing !== 'gc' && (
                      <Btn kind="quiet" size="sm" onClick={() => setEditing('gc')}>
                        {s.gcOrg ? '바꾸기' : '지정'}
                      </Btn>
                    )}
                  </span>,
                ],
                [
                  '실사일',
                  <span key="date" className="flex flex-wrap items-center gap-2">
                    {s.surveyDate ? dayLabel(s.surveyDate) : <Empty kind="wait" />}
                    {canMoveDate && editing !== 'date' && (
                      <Btn
                        kind="quiet"
                        size="sm"
                        onClick={() => {
                          setDate(s.surveyDate ?? '');
                          setEditing('date');
                        }}
                      >
                        바꾸기
                      </Btn>
                    )}
                  </span>,
                ],
              ]}
            />
            {editing === 'gc' && (
              <div className="grid gap-2">
                <div role="group" aria-label="시공팀" className="flex flex-wrap gap-1.5">
                  {(gcOrgs ?? []).map((o) => (
                    <Choice
                      key={o}
                      on={s.gcOrg === o}
                      disabled={act.busy}
                      onClick={async () => {
                        if (o === s.gcOrg) return setEditing(null);
                        // 시공팀이 바뀌면 잡힌 실사일이 걷힌다 — 칸에 옛 날짜를 남겨 두지 않는다
                        if (await patch('gc', { org: o }, '시공팀을 바꾸지 못했습니다.')) {
                          setDate('');
                          setEditing(null);
                        }
                      }}
                    >
                      {o}
                    </Choice>
                  ))}
                  {(gcOrgs ?? []).length === 0 && <Empty kind="miss" label="시공 계정이 있는 협력사 0곳" />}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {s.gcOrg && can.clearGc && (
                    <Btn
                      kind="undo"
                      size="sm"
                      disabled={act.busy}
                      onClick={async () => {
                        if (await patch('gc', { org: null }, '시공팀을 비우지 못했습니다.')) {
                          setDate('');
                          setEditing(null);
                        }
                      }}
                    >
                      지정 취소
                    </Btn>
                  )}
                  <Btn kind="quiet" size="sm" disabled={act.busy} onClick={() => setEditing(null)}>
                    닫기
                  </Btn>
                  {s.surveyDate && <span className={TEXT.meta}>바꾸면 잡힌 실사일이 걷힙니다</span>}
                </div>
              </div>
            )}
            {dateOpen && (
              <div className="flex flex-wrap items-center gap-2">
                <input type="date" aria-label="실사일" className={`${FIELD_BASE} w-44 tabular-nums`} value={date} onChange={(e) => setDate(e.target.value)} />
                <Btn
                  kind={canMoveDate ? 'side' : 'do'}
                  disabled={!!scheduleBlock}
                  busy={act.busyKey === 'schedule'}
                  busyLabel="저장 중…"
                  onClick={async () => {
                    if (await patch('schedule', { date }, '일정을 잡지 못했습니다.')) setEditing(null);
                  }}
                >
                  {scheduleBlock ?? scheduleLabel}
                </Btn>
                {editing === 'date' && (
                  <Btn kind="quiet" disabled={act.busy} onClick={() => setEditing(null)}>
                    취소
                  </Btn>
                )}
              </div>
            )}

            <HR />
            <ResultArea s={s} can={can} rules={rules} editing={editing === 'result'} setEditing={(on) => setEditing(on ? 'result' : null)} surveyedByName={surveyedByName} />
            <HR />
            <SurveyFiles surveyId={s.id} files={s.files} canEdit={can.record} need={reportNeeded(s.result)} />
          </div>
        </section>

        {/* ③ 계약 */}
        <section className={`${PANEL} p-5`}>
          <SectionHead step={3} title="계약" />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {/* 알릴 단추가 서면 그 단추가 「아직」이라는 말이다 — 「—」를 곁에 또 두지 않는다 */}
            {!can.contract && <ContractState s={s} />}
            {can.contract && (
              <Btn busy={act.busyKey === 'contract'} busyLabel="알리는 중…" onClick={() => void patch('contract', {}, '계약 체결을 알리지 못했습니다.')}>
                계약 체결 알리기
              </Btn>
            )}
            {can.intake && (
              <BtnLink kind="do" size="md" href={`/projects/new?survey=${encodeURIComponent(s.id)}`}>
                계약 접수하기 →
              </BtnLink>
            )}
            {can.uncontract && (
              <Btn kind="undo" busy={act.busyKey === 'uncontract'} busyLabel="취소 중…" onClick={() => void patch('uncontract', {}, '체결을 취소하지 못했습니다.')}>
                체결 취소
              </Btn>
            )}
            {can.reopen && (
              <Btn kind="side" busy={act.busyKey === 'reopen'} busyLabel="여는 중…" onClick={() => void patch('reopen', {}, '다시 열지 못했습니다.')}>
                다시 진행
              </Btn>
            )}
            {can.fail && !failing && (
              <span className="ml-auto">
                <Btn kind="undo" onClick={() => setFailing(true)}>
                  계약 실패로 닫기
                </Btn>
              </span>
            )}
          </div>
          {failing && (
            <div className="mt-3 grid gap-2">
              <label className="grid gap-1.5">
                <span className={TEXT.label}>
                  실패 사유<span className="ml-1 text-red-700">*</span>
                </span>
                <textarea className={`${FIELD} min-h-[4rem]`} value={reason} maxLength={SURVEY_LIMITS.reason} onChange={(e) => setReason(e.target.value)} />
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <Btn
                  kind="stop"
                  disabled={!reason.trim()}
                  busy={act.busyKey === 'fail'}
                  busyLabel="닫는 중…"
                  onClick={async () => {
                    if (await patch('fail', { reason }, '계약 실패로 닫지 못했습니다.')) {
                      setFailing(false);
                      setReason('');
                    }
                  }}
                >
                  {reason.trim() ? '계약 실패로 닫기 확정' : '실패 사유 미입력 — 닫기 불가'}
                </Btn>
                <Btn kind="quiet" disabled={act.busy} onClick={() => setFailing(false)}>
                  취소
                </Btn>
              </div>
            </div>
          )}
          <Err className="mt-2 block">{act.error}</Err>
        </section>

        {can.remove && (
          <div className="flex">
            <span className="ml-auto">
              <Btn kind="undo" onClick={() => setAsking(true)}>
                실사 지우기
              </Btn>
            </span>
          </div>
        )}
      </div>

      <Confirm
        open={asking}
        title={`${s.name} 실사를 지울까요?`}
        detail={`${s.id} 의 요청 · 결과 · 실사보고서가 사라집니다. 번호는 다시 쓰지 않습니다.`}
        confirmLabel="지우기"
        busy={del.busy}
        busyLabel="지우는 중…"
        error={del.error}
        onConfirm={() => void remove()}
        onCancel={() => {
          setAsking(false);
          del.setError(null);
        }}
      />
    </div>
  );
}

/** 결과 — 올렸으면 글자와 비용 내역, 올릴 차례면 바로 폼(고치기는 「결과 고치기」) */
function ResultArea({
  s,
  can,
  rules,
  editing,
  setEditing,
  surveyedByName,
}: {
  s: SiteSurvey;
  can: SurveyCan;
  rules: CostRules | null;
  editing: boolean;
  setEditing: (on: boolean) => void;
  surveyedByName: string | null;
}) {
  const formOpen = can.record && rules && (editing || !s.surveyedAt);
  if (formOpen) {
    return (
      <div className="grid gap-3">
        <GroupHead title={s.surveyedAt ? '실사 결과 고치기' : '실사 결과'} />
        <ResultForm survey={s} rules={rules} reportCount={s.files.length} onDone={s.surveyedAt ? () => setEditing(false) : undefined} />
      </div>
    );
  }
  if (!s.surveyedAt || !s.result) {
    return (
      <div className="grid gap-2">
        <GroupHead title="실사 결과" />
        <Empty kind="wait" />
      </div>
    );
  }
  return (
    <div className="grid gap-3">
      <GroupHead
        title="실사 결과"
        action={
          can.record ? (
            <Btn kind="quiet" size="sm" onClick={() => setEditing(true)}>
              결과 고치기
            </Btn>
          ) : undefined
        }
      />
      <Facts
        rows={[
          ['결과', <ResultTag key="r" result={s.result} />],
          ['전력인입', isNoGo(s.result) ? <Empty kind="na" /> : (s.powerType ?? <Empty kind="miss" />)],
          [extraWorkLabel(s.result), s.extraWork ? <span className="whitespace-pre-line">{s.extraWork}</span> : <Empty kind="wait" />],
          ['실사', `${dayOf(new Date(s.surveyedAt))}${surveyedByName ? ` · ${surveyedByName}` : ''}`],
        ]}
      />
      {!isRefused(s.result) && (
        <div className="grid gap-2">
          <GroupHead title="비용 내역" meta="부가세 별도" />
          <CostTable mode="view" extraLines={s.extraLines} materialLines={s.materialLines} />
        </div>
      )}
    </div>
  );
}

/** 계약 칸의 지금 상태 — 글자 하나 */
function ContractState({ s }: { s: SiteSurvey }) {
  const stage = stageOf(s);
  if (stage === '접수 완료' && s.projectId) {
    return (
      <Link href={`/projects/${s.projectId}`} className="font-bold text-brand-800 underline decoration-brand-300 underline-offset-2">
        {s.projectId} 계약관리 →
      </Link>
    );
  }
  if (stage === '계약 체결 완료' && s.contractedAt) return <span className={TEXT.body}>체결 {dayOf(new Date(s.contractedAt))}</span>;
  if (stage === '계약 실패' && s.failedAt) {
    return (
      <span className={TEXT.body}>
        실패 {dayOf(new Date(s.failedAt))}
        {s.failReason && <span className="ml-1.5 whitespace-pre-line text-slate-600">— {s.failReason}</span>}
      </span>
    );
  }
  if (stage === '설치 불가') return <Empty kind="na" />;
  return <Empty kind="wait" />;
}

function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[6.5rem_1fr] gap-x-4 gap-y-2.5">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className={TEXT.label}>{label}</dt>
          <dd className={TEXT.body}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
