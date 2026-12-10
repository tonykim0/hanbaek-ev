'use client';

import { useState, type ReactNode } from 'react';
import { DatePicker } from '@/components/DatePicker';
import { Btn, Choice, Clear, EditValue, Empty, Err, FIELD, FIELD_BASE, HR, TEXT } from '@/components/ui';
import { today } from '@/lib/date';
import {
  BUILD_STEPS, buildRowId, doneOf, NOTE_MAX, ROW_ID, sectionsOf, stageOf, SURVEY_RESULTS,
  type ActionName, type FileSlot, type ProgressAction, type Stage, type SurveyResult,
} from '@/lib/solar/progress';
import { checkGate, flagsOf, type CheckGroup } from '@/lib/solar/checklist';
import type { SolarSite } from '@/lib/solar/sites';
import { useAction } from '@/lib/use-action';
import PlatformPick, { PICK_LABEL, type PlatformValue } from './PlatformPick';
import { Facts, FACT_FLOW, Row } from './facts';
import Fold from './Fold';
import { clip, dayLabel, FoldSummary, kwLabel, ResultTag } from './progress-bits';
import SiteChecklist from './SiteChecklist';
import SiteFiles from './SiteFiles';

/** 이 사람이 이 현장에 할 수 있는 일 — 서버가 lib/solar/progress canAct · sidesOf 로 셈해 넘긴다(저장소가 한 번 더 본다) */
export type ProgressCan = Record<ActionName, boolean> & {
  files: Record<FileSlot, boolean>;
  /** 체크리스트 묶음마다 — 상담은 담당 협력사, 실사는 실사 협력사(lib/solar/checklist CHECK_SIDE · 한백 관리자는 둘 다) */
  check: Record<CheckGroup, boolean>;
};

/**
 * 태양광 현장의 진행 — ② 실사 ③ 계약 ④ 시공 (2026-12-07 · 실사관리 · 계약관리 · 시공관리). 위에서 아래로 일의 차례다.
 * ③ ④ 는 그 일이 올 때부터 선다(lib/solar/progress sectionsOf — 2026-12-09 한백 「실사관리에서 시공관련 내용은 필요없어」):
 * 실사 단계 현장은 ② 까지, 실사 완료부터 ③(다음 일 「제안」), 사업자 접수부터 ④.
 *
 * 단추는 쪽마다다(can) — 그 쪽이 아니면 값이 글자로만 선다. 지금 할 차례인 일은 칸이 열려 있고(실사일 · 결과 · 제안 · 계약 · 사업자
 * 접수), 이미 적힌 값은 눌러야 열린다(화면 규칙 4 · EditValue). 못 하는 까닭은 단추 이름이다(규칙 3). 무르는 길은 그 칸 안의
 * 「… 무르기」다(규칙 7) — 뒤 일이 적힌 채 앞 일을 무를 수는 없다(lib/solar/progress progressPatch 가 까닭을 말한다).
 */
export default function SiteProgress({ site, can, orgs }: { site: SolarSite; can: ProgressCan; orgs?: readonly string[] }) {
  const stage = stageOf(site);
  const show = sectionsOf(site);
  const done = doneOf(site);
  return (
    <>
      <SurveySection s={site} can={can} orgs={orgs} done={done.survey} />
      {show.contract && <ContractSection s={site} can={can} stage={stage} done={done.contract} />}
      {show.build && <BuildSection s={site} can={can} done={done.build} />}
    </>
  );
}

/** 한 현장의 진행 한 걸음 — 실패 문구는 그 구역 밑(누른 자리 가까이 · 규칙 9) */
function useStep(siteId: string) {
  const act = useAction();
  const send = (body: ProgressAction, fail: string) =>
    act.run({ url: `/api/solar/sites/${siteId}/progress`, method: 'PATCH', body, fail, key: body.action });
  return { ...act, send };
}

const Req = () => <span className="ml-1 text-red-700">*</span>;

/** 용량 칸의 글 → 수 — 비었거나 0 이하면 null */
const kwOf = (raw: string): number | null => {
  const n = Number(raw.replace(/,/g, '').trim());
  return raw.trim() && Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * 날짜 한 칸 — 비었으면 달력 단추가 곧장 서고(그것이 지금 할 일), 적혔으면 값을 눌러야 달력이 열린다. 달력의 「지우기」가 무르기다.
 * 못 고치는 사람에게는 글자다.
 */
function DateValue({
  label, value, editable, busy, onSave, empty,
}: {
  label: string;
  value: string | null;
  editable: boolean;
  busy: boolean;
  /** null = 무르기 */
  onSave: (v: string | null) => Promise<boolean>;
  /** 못 고칠 때 빈 값의 말 */
  empty?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  if (!editable) return <>{value ? dayLabel(value) : (empty ?? <Empty kind="wait" />)}</>;
  if (value && !open) {
    return (
      <EditValue label={label} onClick={() => setOpen(true)}>
        {dayLabel(value)}
      </EditValue>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <DatePicker
        ariaLabel={label}
        value={value}
        disabled={busy}
        autoOpen={open}
        onChange={async (v) => {
          if (v === value) return setOpen(false);
          if (v === null && !value) return;
          if (await onSave(v)) setOpen(false);
        }}
      />
      {open && (
        <Clear size="chip" disabled={busy} onClick={() => setOpen(false)}>
          취소
        </Clear>
      )}
    </span>
  );
}

// ── ② 실사 ─────────────────────────────────────────────────────────────

function SurveySection({ s, can, orgs, done }: { s: SolarSite; can: ProgressCan; orgs?: readonly string[]; done: boolean }) {
  const step = useStep(s.id);
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState(false);
  const surveyed = !!s.surveyedAt;
  // 결과가 서면 협력사 · 실사일은 굳는다 — 바꾸려면 결과를 먼저 무른다(progressPatch)
  const assignable = can.assign && !surveyed;
  const schedulable = can.schedule && !surveyed && !!s.surveyOrg;
  const resultLocked = !!(s.proposedAt || s.failedAt);
  const recordable = can.result && !!s.surveyDate && !resultLocked;
  const formOpen = recordable && (!surveyed || editing);

  return (
    <Fold
      step={2}
      title="실사"
      done={done}
      summary={
        <FoldSummary
          lead={<ResultTag result={s.surveyResult} />}
          parts={[s.surveyOrg, s.surveyedAt && dayLabel(s.surveyedAt), s.surveyKw !== null && kwLabel(s.surveyKw), s.surveyNote && clip(s.surveyNote)]}
          flags={flagsOf(s.checklist, s.kind, 'survey')}
        />
      }
    >
      <div className="mt-3 grid gap-4">
        <Facts>
          <Row id={ROW_ID.assign} label="실사 협력사">
            {assignable && picking ? (
              // 고르는 칩이 그 줄 안에서 열린다 — 끝에 테두리 없는 「취소 · 지정 취소」(체크리스트의 고치는 줄과 같은 꼴)
              <div className="flex flex-wrap items-center gap-1.5">
                <div role="group" aria-label="실사 협력사" className="flex flex-wrap gap-1.5">
                  {(orgs ?? []).map((o) => (
                    <Choice
                      key={o}
                      on={s.surveyOrg === o}
                      disabled={step.busy}
                      onClick={async () => {
                        if (o === s.surveyOrg) return setPicking(false);
                        if (await step.send({ action: 'assign', org: o }, '실사 협력사를 배정하지 못했습니다.')) setPicking(false);
                      }}
                    >
                      {o}
                    </Choice>
                  ))}
                  {(orgs ?? []).length === 0 && <Empty kind="miss" label="태양광 참여 협력사 0곳" />}
                </div>
                <span className="inline-flex items-center sm:ml-1">
                  <Clear size="chip" disabled={step.busy} onClick={() => setPicking(false)}>
                    취소
                  </Clear>
                  {s.surveyOrg && (
                    <>
                      <span aria-hidden className="text-slate-300">
                        ·
                      </span>
                      <Clear
                        size="chip"
                        disabled={step.busy}
                        onClick={async () => {
                          if (await step.send({ action: 'assign', org: null }, '지정을 취소하지 못했습니다.')) setPicking(false);
                        }}
                      >
                        지정 취소
                      </Clear>
                    </>
                  )}
                </span>
                {s.surveyDate && <span className={TEXT.meta}>바꾸면 잡힌 실사일이 걷힙니다</span>}
              </div>
            ) : assignable ? (
              <EditValue
                label="실사 협력사"
                empty={!s.surveyOrg}
                hint={s.surveyDate ? '바꾸면 잡힌 실사일이 걷힌다' : undefined}
                onClick={() => setPicking(true)}
              >
                {s.surveyOrg ?? <Empty kind="miss" />}
              </EditValue>
            ) : (
              (s.surveyOrg ?? <Empty kind="miss" label={can.assign ? undefined : '한백 배정 전'} />)
            )}
          </Row>
          <Row id={ROW_ID.schedule} label="실사일">
            <DateValue
              label="실사일"
              value={s.surveyDate}
              editable={schedulable}
              busy={step.busy}
              empty={!s.surveyOrg ? <Empty kind="wait" label="실사 협력사 배정 뒤" /> : undefined}
              onSave={(date) => step.send({ action: 'schedule', date }, '실사일을 적지 못했습니다.')}
            />
          </Row>
          {/* 실사 결과도 같은 목록의 한 줄이다 — 따로 선 덩이(묶음 머리 + 값)로 두면 한 카드에 이름 · 값의 꼴이 둘이 된다 */}
          <Row id={ROW_ID.result} label="실사 결과">
            {formOpen ? (
              <ResultForm
                s={s}
                busy={step.busy}
                onSave={async (body) => {
                  if (await step.send(body, '실사 결과를 올리지 못했습니다.')) setEditing(false);
                }}
                onUndo={async () => {
                  if (await step.send({ action: 'result', result: null }, '실사 결과를 무르지 못했습니다.')) setEditing(false);
                }}
                onClose={surveyed ? () => setEditing(false) : undefined}
              />
            ) : surveyed ? (
              <ResultView
                s={s}
                onEdit={recordable ? () => setEditing(true) : undefined}
                locked={can.result && resultLocked ? (s.proposedAt ? '제안 뒤 잠김' : '계약 실패 — 잠김') : null}
              />
            ) : (
              <Empty kind="wait" label={s.surveyDate ? undefined : '실사일 잡은 뒤'} />
            )}
          </Row>
        </Facts>

        <HR />
        <SiteChecklist site={s} group="survey" canEdit={can.check.survey} />

        <HR />
        <SiteFiles siteId={s.id} files={s.files} canEdit={can.files.survey} slot="survey" />
      </div>
      <Err className="mt-2 block">{step.error}</Err>
    </Fold>
  );
}

function ResultView({ s, onEdit, locked }: { s: SolarSite; onEdit?: () => void; locked: string | null }) {
  const head = (
    <span className="inline-flex flex-wrap items-center gap-2">
      <ResultTag result={s.surveyResult} size="value" />
      {s.surveyKw !== null && <b className="font-bold tabular-nums text-slate-800">{kwLabel(s.surveyKw)}</b>}
    </span>
  );
  return (
    <div className={FACT_FLOW}>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {onEdit ? (
          <EditValue label="실사 결과" onClick={onEdit}>
            {head}
          </EditValue>
        ) : (
          head
        )}
        {s.surveyedAt && <span className={TEXT.meta}>{dayLabel(s.surveyedAt)} 올림</span>}
        {locked && <span className={TEXT.meta}>{locked}</span>}
      </p>
      {s.surveyNote && <p className="mt-1 whitespace-pre-line">{s.surveyNote}</p>}
    </div>
  );
}

function ResultForm({
  s, busy, onSave, onUndo, onClose,
}: {
  s: SolarSite;
  busy: boolean;
  onSave: (body: ProgressAction) => void;
  onUndo: () => void;
  /** 이미 올린 결과를 고치는 중일 때만 — 닫으면 글자로 돌아간다 */
  onClose?: () => void;
}) {
  const [result, setResult] = useState<SurveyResult | null>(s.surveyResult);
  const [kw, setKw] = useState(s.surveyKw !== null ? String(s.surveyKw) : '');
  const [note, setNote] = useState(s.surveyNote ?? '');
  const needsKw = result !== null && result !== '설치 불가';
  const block = !result
    ? '결과 미선택 — 올리기 불가'
    : needsKw && kwOf(kw) === null
      ? '실사 용량 미입력 — 올리기 불가'
      : result === '조건부 가능' && !note.trim()
        ? '조건 미입력 — 올리기 불가'
        : result === '설치 불가' && !note.trim()
          ? '불가 사유 미입력 — 올리기 불가'
          : null;
  // 상담 때 적은 예상 용량(부지 검토에서 넣었으면 그때의 용량)을 칸에 비춰 둔다 — 실사로 본 값을 적는다
  const expectedKw = s.expectedKw;

  return (
    <div className="grid w-full gap-3">
      <div role="group" aria-label="실사 결과" className="flex flex-wrap gap-1.5">
        {SURVEY_RESULTS.map((r) => (
          <Choice key={r} on={result === r} disabled={busy} onClick={() => setResult(r)}>
            {r}
          </Choice>
        ))}
      </div>
      {needsKw && (
        <label className="grid gap-1.5">
          <span className={TEXT.label}>
            실사 용량 (kW)
            <Req />
          </span>
          <input
            inputMode="decimal"
            className={`${FIELD_BASE} w-40 tabular-nums`}
            value={kw}
            placeholder={expectedKw !== null ? `예상 ${expectedKw.toLocaleString('ko-KR')}` : undefined}
            onChange={(e) => setKw(e.target.value)}
          />
        </label>
      )}
      {result && (
        <label className="grid gap-1.5">
          <span className={TEXT.label}>
            {result === '조건부 가능' ? '조건' : result === '설치 불가' ? '불가 사유' : '메모'}
            {result !== '설치 가능' && <Req />}
          </span>
          <textarea className={`${FIELD} min-h-[4rem]`} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Btn
          disabled={!!block}
          busy={busy}
          busyLabel="올리는 중…"
          onClick={() => result && onSave({ action: 'result', result, kw: needsKw ? kwOf(kw) : null, note: note.trim() || null })}
        >
          {block ?? (s.surveyedAt ? '결과 고치기' : '결과 올리기')}
        </Btn>
        {onClose && (
          <Btn kind="quiet" disabled={busy} onClick={onClose}>
            취소
          </Btn>
        )}
        {s.surveyedAt && (
          <span className="ml-auto">
            <Btn kind="undo" disabled={busy} onClick={onUndo}>
              결과 무르기
            </Btn>
          </span>
        )}
      </div>
    </div>
  );
}

// ── ③ 계약 ─────────────────────────────────────────────────────────────

/** 실패로 닫을 수 있는 칸 — 실사 완료부터 사업자 접수 전까지(progressPatch 와 같다) */
const FAILABLE: readonly Stage[] = ['실사 완료', '제안', '계약 체결'];

function ContractSection({ s, can, stage, done }: { s: SolarSite; can: ProgressCan; stage: Stage; done: boolean }) {
  const step = useStep(s.id);
  const [proposing, setProposing] = useState(false);
  const [contracting, setContracting] = useState(false);
  const [failing, setFailing] = useState(false);
  const [reason, setReason] = useState('');

  const proposable = can.propose && !s.contractedAt && !s.failedAt && (stage === '실사 완료' || stage === '제안');
  const contractable = can.contract && !!s.proposedAt && !s.handedAt && !s.failedAt;
  const handable = can.handover && !!s.contractedAt && !s.failedAt && !s.permitAt;
  const proposeOpen = proposable && (!s.proposedAt || proposing);
  const contractOpen = contractable && (!s.contractedAt || contracting);

  return (
    <Fold
      step={3}
      title="계약"
      done={done}
      summary={
        <FoldSummary
          parts={[
            s.contractedAt && `계약 ${dayLabel(s.contractedAt)}`,
            s.contractKw !== null && kwLabel(s.contractKw),
            s.handedAt && `사업자 접수 ${dayLabel(s.handedAt)}`,
          ]}
        />
      }
    >
      <div className="mt-3 grid gap-4">
        <Facts>
          {/*
            지금 할 차례면 그 칸이 곧 입력 자리다 — 적힌 값은 눌러야 다시 열린다(화면 규칙 4). 제안한 사업자 · 상품은 진행 플랫폼이라
            ①에 적혀 있다 — 여기는 날짜만(같은 값을 두 번 적지 않는다 · 화면 규칙 5)
          */}
          <Row id={ROW_ID.propose} label="제안">
            {proposeOpen ? (
              <ProposeForm
                s={s}
                busy={step.busy}
                onSave={async (body) => {
                  if (await step.send(body, '제안을 적지 못했습니다.')) setProposing(false);
                }}
                onUndo={async () => {
                  if (await step.send({ action: 'propose', partner: null }, '제안을 무르지 못했습니다.')) setProposing(false);
                }}
                onClose={s.proposedAt ? () => setProposing(false) : undefined}
              />
            ) : s.proposedAt ? (
              proposable ? (
                <EditValue label="제안" onClick={() => setProposing(true)}>
                  {dayLabel(s.proposedAt)}
                </EditValue>
              ) : (
                dayLabel(s.proposedAt)
              )
            ) : (
              <Empty kind="wait" label={stage === '상담 접수' || stage === '실사 예정' ? '실사 완료 뒤' : undefined} />
            )}
          </Row>
          <Row id={ROW_ID.contract} label="계약 체결">
            {contractOpen ? (
              <ContractForm
                s={s}
                busy={step.busy}
                onSave={async (body) => {
                  if (await step.send(body, '계약 체결을 적지 못했습니다.')) setContracting(false);
                }}
                onUndo={async () => {
                  if (await step.send({ action: 'contract', date: null }, '계약 체결을 무르지 못했습니다.')) setContracting(false);
                }}
                onClose={s.contractedAt ? () => setContracting(false) : undefined}
              />
            ) : s.contractedAt ? (
              contractable ? (
                <EditValue label="계약 체결" onClick={() => setContracting(true)}>
                  {contractText(s)}
                </EditValue>
              ) : (
                contractText(s)
              )
            ) : (
              <Empty kind="wait" label={!s.proposedAt ? '제안 뒤' : undefined} />
            )}
          </Row>
          <Row id={ROW_ID.handover} label="사업자 접수">
            <DateValue
              label="사업자 접수일"
              value={s.handedAt}
              editable={handable}
              busy={step.busy}
              empty={!s.contractedAt ? <Empty kind="wait" label="계약 체결 뒤" /> : undefined}
              onSave={(date) => step.send({ action: 'handover', date }, '사업자 접수를 적지 못했습니다.')}
            />
          </Row>
          {s.failedAt && (
            <Row label="계약 실패" flow>
              <span className="font-bold text-slate-800">{dayLabel(s.failedAt)}</span>
              {s.failReason && <span className="mt-1 block">{s.failReason}</span>}
            </Row>
          )}
        </Facts>

        {/* 실패로 닫기 · 다시 진행 — 반대쪽 끝(규칙 8) · 닫는 것은 사유를 받는다 */}
        {can.fail && (s.failedAt || FAILABLE.includes(stage)) && (
          <div className="flex flex-wrap items-center gap-2">
            {s.failedAt ? (
              <Btn kind="side" busy={step.busyKey === 'fail'} busyLabel="여는 중…" onClick={() => void step.send({ action: 'fail', reason: null }, '다시 열지 못했습니다.')}>
                다시 진행
              </Btn>
            ) : !failing ? (
              <span className="ml-auto">
                <Btn kind="undo" onClick={() => setFailing(true)}>
                  계약 실패로 닫기
                </Btn>
              </span>
            ) : null}
          </div>
        )}
        {failing && !s.failedAt && (
          <div className="grid gap-2">
            <label className="grid gap-1.5">
              <span className={TEXT.label}>
                실패 사유
                <Req />
              </span>
              <textarea className={`${FIELD} min-h-[4rem]`} maxLength={NOTE_MAX} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Btn
                kind="stop"
                disabled={!reason.trim()}
                busy={step.busyKey === 'fail'}
                busyLabel="닫는 중…"
                onClick={async () => {
                  if (await step.send({ action: 'fail', reason }, '계약 실패로 닫지 못했습니다.')) {
                    setFailing(false);
                    setReason('');
                  }
                }}
              >
                {reason.trim() ? '계약 실패로 닫기 확정' : '실패 사유 미입력 — 닫기 불가'}
              </Btn>
              <Btn kind="quiet" disabled={step.busy} onClick={() => setFailing(false)}>
                취소
              </Btn>
            </div>
          </div>
        )}

        <HR />
        <SiteFiles siteId={s.id} files={s.files} canEdit={can.files.contract} slot="contract" />
      </div>
      <Err className="mt-2 block">{step.error}</Err>
    </Fold>
  );
}

const contractText = (s: SolarSite): string =>
  [s.contractedAt && dayLabel(s.contractedAt), s.contractKw !== null && kwLabel(s.contractKw)].filter(Boolean).join(' · ');

function ProposeForm({
  s, busy, onSave, onUndo, onClose,
}: {
  s: SolarSite;
  busy: boolean;
  onSave: (body: ProgressAction) => void;
  onUndo: () => void;
  onClose?: () => void;
}) {
  // 상담 때 적은 진행 플랫폼을 이어받는다 — 바꿀 수 있고, 미정이면 여기서 고른다
  const [pick, setPick] = useState<PlatformValue>({ partner: s.partner, product: s.product });
  const [date, setDate] = useState<string>(s.proposedAt ?? today());
  // 처음 제안은 체크리스트가 다 차야 한다(progressPatch 와 같다) — 위의 ①② 에 있으니 그것이 먼저 걸리는 까닭이다
  const gate = s.proposedAt ? null : checkGate(s.checklist, s.kind);
  const block = gate ?? (!pick.partner || !pick.product ? '사업자 · 상품 미선택 — 제안 불가' : null);
  // 제안일 · 단추도 사업자 이름 칸(PICK_LABEL) 뒤에 선다 — 칩 · 달력 · 단추가 한 세로줄
  return (
    <div className="grid w-full gap-1.5">
      <PlatformPick value={pick} disabled={busy} label="제안할 사업자 · 상품" onChange={setPick} />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`${PICK_LABEL} ${TEXT.label}`}>제안일</span>
        <DatePicker ariaLabel="제안일" value={date} disabled={busy} onChange={(v) => setDate(v ?? today())} />
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-2 sm:pl-[6.375rem]">
        <Btn
          disabled={!!block}
          busy={busy}
          busyLabel="적는 중…"
          onClick={() => pick.partner && onSave({ action: 'propose', partner: pick.partner, product: pick.product, date })}
        >
          {block ?? (s.proposedAt ? '제안 고치기' : '제안 적기')}
        </Btn>
        {onClose && (
          <Btn kind="quiet" disabled={busy} onClick={onClose}>
            취소
          </Btn>
        )}
        {s.proposedAt && (
          <span className="ml-auto">
            <Btn kind="undo" disabled={busy} onClick={onUndo}>
              제안 무르기
            </Btn>
          </span>
        )}
      </div>
    </div>
  );
}

function ContractForm({
  s, busy, onSave, onUndo, onClose,
}: {
  s: SolarSite;
  busy: boolean;
  onSave: (body: ProgressAction) => void;
  onUndo: () => void;
  onClose?: () => void;
}) {
  const [date, setDate] = useState<string | null>(s.contractedAt);
  // 계약 용량은 실사로 본 용량에서 시작한다 — 계약서의 용량으로 고친다
  const [kw, setKw] = useState(s.contractKw !== null ? String(s.contractKw) : s.surveyKw !== null ? String(s.surveyKw) : '');
  const block = !date ? '계약일 미선택 — 적을 수 없음' : kwOf(kw) === null ? '계약 용량 미입력 — 적을 수 없음' : null;
  return (
    <div className="grid w-full gap-3">
      <div className="flex flex-wrap items-end gap-4">
        <div className="grid gap-1.5">
          <span className={TEXT.label}>
            계약일
            <Req />
          </span>
          <DatePicker ariaLabel="계약일" value={date} disabled={busy} onChange={setDate} />
        </div>
        <label className="grid gap-1.5">
          <span className={TEXT.label}>
            계약 용량 (kW)
            <Req />
          </span>
          <input inputMode="decimal" className={`${FIELD_BASE} w-40 tabular-nums`} value={kw} onChange={(e) => setKw(e.target.value)} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Btn
          disabled={!!block}
          busy={busy}
          busyLabel="적는 중…"
          onClick={() => date && onSave({ action: 'contract', date, kw: kwOf(kw) })}
        >
          {block ?? (s.contractedAt ? '계약 고치기' : '계약 체결 적기')}
        </Btn>
        {onClose && (
          <Btn kind="quiet" disabled={busy} onClick={onClose}>
            취소
          </Btn>
        )}
        {s.contractedAt && (
          <span className="ml-auto">
            <Btn kind="undo" disabled={busy} onClick={onUndo}>
              계약 체결 무르기
            </Btn>
          </span>
        )}
      </div>
    </div>
  );
}

// ── ④ 시공 ─────────────────────────────────────────────────────────────

/** 사업자 접수부터 선다(sectionsOf) — 계약 실패는 그 전에만 닫혀 여기 오지 않는다 */
function BuildSection({ s, can, done }: { s: SolarSite; can: ProgressCan; done: boolean }) {
  const step = useStep(s.id);
  return (
    <Fold step={4} title="시공" done={done} summary={<FoldSummary parts={[s.operatingAt && `상업운전 ${dayLabel(s.operatingAt)}`]} />}>
      <div className="mt-3 grid gap-4">
        {/* 칸마다 날짜 하나 — 앞 칸이 적혀야 열리고, 뒤 칸이 적힌 칸은 굳는다(그것을 먼저 지운다) */}
        <Facts>
          {BUILD_STEPS.map((b, i) => {
            const prev = i === 0 ? s.handedAt : s[BUILD_STEPS[i - 1].key];
            const next = BUILD_STEPS[i + 1] ? s[BUILD_STEPS[i + 1].key] : null;
            return (
              <Row key={b.key} id={buildRowId(b.key)} label={b.label}>
                <DateValue
                  label={b.label}
                  value={s[b.key]}
                  editable={can.build && !!prev && !next}
                  busy={step.busy}
                  empty={!prev ? <Empty kind="wait" label={i === 0 ? '사업자 접수 뒤' : '—'} /> : undefined}
                  onSave={(date) => step.send({ action: 'build', key: b.key, date }, `${b.label}을(를) 적지 못했습니다.`)}
                />
              </Row>
            );
          })}
        </Facts>
        <HR />
        <SiteFiles siteId={s.id} files={s.files} canEdit={can.files.build} slot="build" />
      </div>
      <Err className="mt-2 block">{step.error}</Err>
    </Fold>
  );
}
