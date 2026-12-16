'use client';

/**
 * 보류 — 오래 쉬는 영업을 진행 중 보드에서 내려 둔다 (2026-12-16 사용자 「태양광은 호흡이 좀 길다」 · 「영업 파이프라인이 지속되고 이걸 클로징
 * 하는게 실사관리에서의 목적」 → 「응」 · lib/solar/progress hold · migrations/0155).
 *
 * 재접촉일(내일부터)과 사유를 받는다 — 둘 다 없으면 못 건다(단추 이름이 까닭 · 화면 규칙 3). 단계는 그대로라 「다시 진행」하면 제 칸이다(규칙 7).
 * 재접촉일이 오면 빨갛고 담당 협력사의 차례(「재접촉하기」 — 머리말의 차례 고리가 이 줄로 내려온다 · ROW_ID.hold). 실사일을 잡거나 제안 · 계약을
 * 적는 등 일이 적히면 보류는 저절로 풀린다(그 현장은 다시 움직인다 — progressPatch).
 * 거는 손은 담당 협력사와 한백 관리자(ACTION_SIDE.hold — 저장소가 한 번 더 본다). 손이 없는 사람에게는 보류 줄이 글자로만 선다.
 * 자리는 머리말 밑 — 보류는 현장 전체의 상태라 ①~④ 어느 칸의 일도 아니다. 거는 단추는 머리말 줄 끝(SiteDetail · HoldButton).
 */
import { useState } from 'react';
import { IcPause } from '@/components/icons';
import { DatePicker } from '@/components/DatePicker';
import { Btn, Err, FIELD, TEXT } from '@/components/ui';
import { today } from '@/lib/date';
import { dueStateOf } from '@/lib/solar/pipeline';
import { NOTE_MAX, ROW_ID } from '@/lib/solar/progress';
import type { SolarSite } from '@/lib/solar/sites';
import { useAction } from '@/lib/use-action';
import { dayLabel } from './progress-bits';

export default function SiteHold({
  site, held, canHold, open, onClose,
}: {
  site: SolarSite;
  /** 보류 중인가(lib/solar/progress isHeld) */
  held: boolean;
  /** 걸고 고치고 풀 수 있는가 */
  canHold: boolean;
  /** 거는 폼이 열렸나 — 머리말의 「보류」 단추가 연다 */
  open: boolean;
  onClose: () => void;
}) {
  const act = useAction();
  const [editing, setEditing] = useState(false);
  const send = (until: string | null, reason?: string) =>
    act.run({ url: `/api/solar/sites/${site.id}/progress`, method: 'PATCH', body: { action: 'hold', until, reason }, fail: '보류를 적지 못했습니다.', key: until ? 'hold' : 'resume' });

  if (!held && !open) return null;
  const formOpen = open || editing;
  const late = held && dueStateOf(site.holdUntil, true, today()) === 'late';

  return (
    <div id={ROW_ID.hold} className="mt-3 scroll-mt-20 rounded-box border border-slate-200 bg-slate-50 px-4 py-3">
      {held && !editing && (
        <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1">
            <p className={`flex items-center gap-1.5 text-base font-bold ${late ? 'text-red-700' : 'text-slate-800'}`}>
              <IcPause className="h-3.5 w-3.5 shrink-0" />
              보류 · {site.holdUntil ? `${dayLabel(site.holdUntil)} 재접촉` : '재접촉일 미지정'}
              {late && ' · 지남'}
            </p>
            <p className={`mt-0.5 break-keep ${TEXT.body}`}>{site.holdReason}</p>
            {site.heldAt && <p className={`mt-0.5 ${TEXT.meta}`}>{dayLabel(site.heldAt)}부터</p>}
          </div>
          {canHold && (
            <div className="flex flex-wrap items-center gap-2">
              <Btn kind="quiet" disabled={act.busy} onClick={() => setEditing(true)}>
                재접촉일 · 사유 고치기
              </Btn>
              <Btn kind="side" busy={act.busyKey === 'resume'} busyLabel="여는 중…" onClick={() => void send(null)}>
                다시 진행
              </Btn>
            </div>
          )}
        </div>
      )}
      {formOpen && (
        <HoldForm
          site={site}
          busy={act.busyKey === 'hold'}
          editing={held}
          onSave={async (until, reason) => {
            if (await send(until, reason)) {
              setEditing(false);
              onClose();
            }
          }}
          onCancel={() => {
            setEditing(false);
            onClose();
            act.setError(null);
          }}
        />
      )}
      <Err className="mt-2 block">{act.error}</Err>
    </div>
  );
}

function HoldForm({
  site, busy, editing, onSave, onCancel,
}: {
  site: SolarSite;
  busy: boolean;
  /** 이미 보류 중 — 고치기 */
  editing: boolean;
  onSave: (until: string, reason: string) => void;
  onCancel: () => void;
}) {
  const [until, setUntil] = useState<string | null>(site.holdUntil);
  const [reason, setReason] = useState(site.holdReason ?? '');
  const day = today();
  const blocker = !until ? '재접촉일 미지정' : until <= day ? '재접촉일은 내일부터' : !reason.trim() ? '사유 미입력' : null;
  return (
    <div className="grid gap-3">
      <p className={TEXT.group}>{editing ? '보류 고치기' : '보류'}</p>
      <label className="grid gap-1.5">
        <span className={TEXT.label}>
          재접촉일
          <span className="ml-1 text-red-700">*</span>
        </span>
        <span>
          <DatePicker ariaLabel="재접촉일" value={until} disabled={busy} onChange={setUntil} />
        </span>
      </label>
      <label className="grid gap-1.5">
        <span className={TEXT.label}>
          사유
          <span className="ml-1 text-red-700">*</span>
        </span>
        <textarea
          className={`${FIELD} min-h-[4rem]`}
          maxLength={NOTE_MAX}
          value={reason}
          placeholder="예) 내년 3월 이사회 뒤 결정 — 그때 다시 연락"
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Btn kind="do" disabled={!!blocker} busy={busy} busyLabel="저장 중…" onClick={() => until && onSave(until, reason)}>
          {blocker ? `${blocker} — ${editing ? '저장' : '보류'} 불가` : editing ? '저장' : '보류하기'}
        </Btn>
        <Btn kind="quiet" disabled={busy} onClick={onCancel}>
          취소
        </Btn>
      </div>
    </div>
  );
}
