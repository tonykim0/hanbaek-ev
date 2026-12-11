'use client';

import { useEffect, useRef, useState } from 'react';
import { IcCheck, IcCircleX, IcTriangleAlert } from '@/components/icons';
import { Btn, Choice, Clear, EditValue, Empty, Err, FIELD_BASE, GroupHead, Tag } from '@/components/ui';
import {
  answered, CHECK_GROUP_LABEL, CHECK_NOTE_MAX, checkLock, clashesOf, itemNo, itemsOf, optionOf,
  type CheckAnswer, type CheckClash, type CheckGroup, type CheckItem,
} from '@/lib/solar/checklist';
import { checkRowId } from '@/lib/solar/progress';
import type { SolarSite } from '@/lib/solar/sites';
import { useAction } from '@/lib/use-action';
import { FACT_DD, FACT_DT, FACT_FLOW, FACTS_DL } from './facts';

/**
 * 상담 · 실사 체크리스트 한 묶음 (2026-12-10 · lib/solar/checklist) — ① 상담에 상담 12개(담당 협력사 · 실사 전에), ② 실사에 실사 7개
 * (지붕 · 구조 · 전기 · 실사 협력사 — 2026-12-11 · 지붕 다섯은 지붕형에만이라 지상형은 2개). 그 현장의 형태에 서는 항목만 그리고 번호도
 * 그것만 센다(itemsOf · itemNo). 다 답해야 ③ 계약의 「제안」이 열린다 — 그 단추 이름이 남은 수를 말한다.
 *
 * 답이 빈 항목은 칩이 곧장 선다(그것이 지금 할 일 — 실사일 칸과 같은 꼴) · 답한 항목은 값을 눌러야 칩이 열린다(화면 규칙 4). 칩을 누르면
 * 곧 저장된다 — 메모 칸이 있는 답(「있음」이면 무엇이 있는지)만 메모 칸과 「저장」이 선다. 빈 답은 「미지정」(넣어야 하는 값 · 규칙 10).
 * ★답은 글자이고, 판정은 답 앞의 표지와 답 글자의 색이다★(2026-12-11 사용자 「있음 없음 이렇게 나오긴 하는데 색깔로 구분해줘야할듯」 —
 * 같은 「있음」이 도면 · 화재보험에서는 통과, 근저당 · 누수에서는 확인할 것이라 글자만으로는 좋은 답인지 한눈에 안 갈렸다): 통과는 초록 체크 ·
 * 확인할 것은 노랑 세모 · 위험은 빨강 동그라미 ×, 판정 없는 답(임대인 「개인」 · 지붕 재질 「철근콘크리트」 · 보증 「해당없음」)은 회색 점이다.
 * 걸리는 답은 그 뒤에 무엇을 확인할지(「— 토지 소유자 동의 확인」 · CheckOption.check)가 선다 — 같은 날 사용자 「확인필요라고 뜨는건 뭐야?」:
 * 그전에는 「확인 필요」 · 「위험」 꼬리표뿐이라 무엇을 하라는지 몰랐다. 모양이 셋 다 달라 색을 못 보는 사람도 가리고, 화면 읽기에는
 * 판정 이름(sr-only)이 간다. 꼬리표는 걷었다 — 답 하나에 표지 · 색 · 꼬리표가 다 서면 같은 말을 세 번 한다.
 * 그 전 판들: 12-10 밤 「통일해줘」 → 모든 답을 꼬리표로(13줄이 다 상태처럼) → 「best practice야?」 → 답은 글자, 걸리는 답만 꼬리표 · 통과에 초록 없음.
 * 메모는 답 밑 줄이다(실사 결과의 조건 · 메모와 같다). 접힌 구간의 한 줄은 그대로 걸리는 답만 꼬리표다(flagsOf).
 * ★줄은 현장 상세의 값 줄 틀 그대로다★(./facts — 같은 날 사용자 「뭔가 맞지 않고 어색해」 · 「best practice 맞아?」): 이름 칸 13rem · 줄 32px ·
 * 이름 12px 굵게 · 값 13px. 처음엔 이 목록만 이름 칸 14rem · 글자 12px 이라 같은 카드의 사실(7rem · 13px)과 값이 시작하는 자리 · 크기가
 * 갈렸고, 답한 줄(19px)과 칩이 선 줄(32px)의 높이가 달라 목록이 들쭉날쭉했다. 지금은 답 꼬리표(Tag value)와 메모가 다른 값과 같은 13px,
 * 칩이 서도 줄이 32px 그대로다.
 * ★고치는 줄은 칩 한 줄이다★(같은 날 사용자 「닫기와 답 지우기 이 UXUI가 어색해」) — 그전에는 칩 밑에 줄이 하나 더 서서 테두리 있는
 * 「닫기」가 고르는 칩처럼 읽히고, 「답 지우기」는 그 줄의 오른쪽 끝(넓은 화면에서 칩과 1,000px 떨어짐)에 홀로 섰다. 지금은 칩 줄 끝에
 * 테두리 없는 「취소 · 답 지우기」(Clear chip — 칩과 같은 높이)이고, Esc · 바깥 누르기로도 닫힌다(적다 만 메모가 있으면 바깥 누르기는
 * 두고, Esc · 취소는 버린다). 메모가 있는 답을 열면 메모 칸이 그 글로 같이 열린다 — 그전에는 칩만 서서 적어 둔 메모가 안 보였다.
 * 「답 지우기」는 제안 전까지만 선다(제안 뒤에는 다른 답으로만 고친다 — checkPatch) · 지운 답은 감사기록에 앞뒤 답 · 메모로 남는다.
 * ★어긋나는 답★(같은 날 — clashesOf)은 「없다」 쪽 줄의 답 밑에 한 줄씩 노란 「어긋남」 + 상대 번호 · 확인할 것(「4번 집합건물 — 관리단 결의 확인」).
 * 답 뒤에 이어 붙이면 둘이 겹칠 때 한 줄이 화면 끝까지 늘어나 어디까지가 답인지 안 읽혔다.
 */
export default function SiteChecklist({ site, group, canEdit }: { site: SolarSite; group: CheckGroup; canEdit: boolean }) {
  const items = itemsOf(site.kind, group);
  const done = items.filter((i) => answered(site.checklist, i)).length;
  const lock = checkLock(site);
  const clashes = clashesOf(site.checklist, site.kind);
  return (
    <div>
      <GroupHead title={CHECK_GROUP_LABEL[group]} meta={[`${done}/${items.length}`, canEdit && lock].filter(Boolean).join(' · ')} />
      <dl className={`mt-1 ${FACTS_DL}`}>
        {items.map((item) => (
          <CheckRow
            key={item.key}
            site={site}
            item={item}
            editable={canEdit && !lock}
            clashes={clashes.filter((c) => c.key === item.key)}
          />
        ))}
      </dl>
    </div>
  );
}

function CheckRow({ site, item, editable, clashes }: { site: SolarSite; item: CheckItem; editable: boolean; clashes: CheckClash[] }) {
  const act = useAction();
  const [open, setOpen] = useState(false);
  // 메모 칸이 있는 답을 고른 채 — 메모를 적고 「저장」을 눌러야 나간다
  const [pick, setPick] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const rowRef = useRef<HTMLDivElement>(null);
  // 칩이 걷히면 값(연필) 단추로 초점을 돌려준다(키보드로 고치던 자리를 잃지 않게)
  const backFocus = useRef(false);
  const value = site.checklist[item.key];
  const has = answered(site.checklist, item);
  const picked = pick ? optionOf(item, pick) : null;
  const choosing = editable && (!has || open);
  const on = pick ?? (has ? value!.answer : null);
  // 적다 만 메모 — 바깥을 눌러도 버리지 않는다(Esc · 취소는 버린다)
  const savedNote = pick && pick === value?.answer ? (value.note ?? '') : '';
  const dirty = note.trim() !== savedNote;

  // 고치기를 열면 지금 답의 메모 칸도 같이 연다 — 메모가 숨은 채로는 무엇을 적었는지 안 보인다
  const start = () => {
    const o = optionOf(item, value?.answer);
    setPick(o?.note ? o.label : null);
    setNote(o?.note ? (value?.note ?? '') : '');
    setOpen(true);
  };
  // refocus — 답이 선 줄만(빈 줄은 칩이 그대로 남는다 · 남은 표시가 나중에 엉뚱한 때 초점을 옮기지 않게)
  const close = (refocus = false) => {
    backFocus.current = refocus;
    setOpen(false);
    setPick(null);
    setNote('');
  };
  const send = async (answer: string | null, memo: string | null = null) => {
    const ok = await act.run({
      url: `/api/solar/sites/${site.id}/checklist`,
      method: 'PATCH',
      body: { key: item.key, answer, note: memo },
      fail: answer ? '답을 적지 못했습니다.' : '답을 지우지 못했습니다.',
    });
    if (ok) close(true);
  };

  // 열린 동안: 바깥을 누르면 닫는다(다른 줄을 고치러 가면 이 줄은 접힌다) — 적다 만 메모가 있으면 둔다
  const live = open || pick !== null;
  const busy = act.busy;
  useEffect(() => {
    if (!live) return;
    const away = (e: PointerEvent) => {
      if (busy || dirty || rowRef.current?.contains(e.target as Node)) return;
      setOpen(false);
      setPick(null);
      setNote('');
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [live, dirty, busy]);
  // 열면 고른 칩(없으면 첫 칩)에 초점
  useEffect(() => {
    if (!open) return;
    const group = rowRef.current?.querySelector('[role=group]');
    (group?.querySelector<HTMLButtonElement>('button[aria-pressed=true]') ?? group?.querySelector<HTMLButtonElement>('button'))?.focus();
  }, [open]);
  // 칩이 걷히면 값(연필) 단추로 — 취소 · Esc · 저장한 뒤(그때 값 칸의 단추는 그것 하나다)
  useEffect(() => {
    if (choosing || !backFocus.current) return;
    backFocus.current = false;
    rowRef.current?.querySelector<HTMLButtonElement>('dd button')?.focus();
  }, [choosing]);

  return (
    <div
      ref={rowRef}
      id={checkRowId(item.key)}
      className="contents"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && live && !act.busy) {
          e.stopPropagation();
          close(has);
        }
      }}
    >
      {/* 줄은 32px — 칩(32px)이 서도 답(꼬리표 · 메모)이 서도 높이가 같다(./facts) */}
      <dt className={FACT_DT}>
        <span>
          <span className="tabular-nums">{itemNo(item, site.kind)}.</span> {item.label}
        </span>
      </dt>
      <dd className={FACT_DD}>
        {choosing ? (
          <div className="grid w-full gap-2">
            {/* 칩 줄 끝의 「취소 · 답 지우기」는 테두리 없는 글자다 — 테두리가 있으면 고르는 칩 하나로 읽힌다.
                취소가 칩 쪽, 답 지우기가 바깥쪽(되돌리기 쉬운 것을 손 가까이 — 규칙 8 · 지운 답은 감사기록에 남는다) */}
            <div className="flex flex-wrap items-center gap-1.5">
              <div role="group" aria-label={item.label} className="flex flex-wrap gap-1.5">
                {item.options.map((o) => (
                  <Choice
                    key={o.label}
                    on={on === o.label}
                    disabled={act.busy}
                    onClick={() => {
                      if (o.note) {
                        if (pick === o.label) return;
                        setPick(o.label);
                        setNote(value?.answer === o.label ? (value.note ?? '') : '');
                        return;
                      }
                      // 같은 답을 다시 누르면 닫기만 — 메모 칸이 없는 답이라 바뀔 것이 없다
                      if (has && value!.answer === o.label) return close(true);
                      void send(o.label);
                    }}
                  >
                    {o.label}
                  </Choice>
                ))}
              </div>
              {(has || pick) && (
                <span className="inline-flex items-center sm:ml-1">
                  <Clear size="chip" disabled={act.busy} onClick={() => close(has)}>
                    취소
                  </Clear>
                  {has && !site.proposedAt && (
                    <>
                      <span aria-hidden className="text-slate-300">
                        ·
                      </span>
                      <Clear size="chip" disabled={act.busy} onClick={() => void send(null)}>
                        답 지우기
                      </Clear>
                    </>
                  )}
                </span>
              )}
            </div>
            {picked?.note && (
              <div className="flex w-full flex-wrap items-center gap-2">
                {/* 메모는 200자까지 — 320px 칸은 한 문장도 다 안 보였다. 값 칸 폭을 쓰되 한 줄로 읽히는 폭(36rem)까지 */}
                <input
                  className={`${FIELD_BASE} w-full min-w-0 sm:w-auto sm:max-w-xl sm:flex-1`}
                  maxLength={CHECK_NOTE_MAX}
                  value={note}
                  placeholder={picked.note}
                  aria-label={`${item.label} — ${picked.note}`}
                  autoFocus={!open || pick !== value?.answer}
                  onChange={(e) => setNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing && note.trim()) {
                      e.preventDefault();
                      if (pick === value?.answer && !dirty) close(true);
                      else void send(picked.label, note.trim());
                    }
                  }}
                />
                <Btn
                  size="sm"
                  disabled={!note.trim()}
                  busy={act.busy}
                  busyLabel="저장 중…"
                  onClick={() => (pick === value?.answer && !dirty ? close(true) : void send(picked.label, note.trim()))}
                >
                  {note.trim() ? '저장' : `${picked.note} 미입력 — 저장 불가`}
                </Btn>
              </div>
            )}
          </div>
        ) : has ? (
          <div className={FACT_FLOW}>
            <p>
              {editable ? (
                <EditValue label={item.label} onClick={start}>
                  <AnswerHead item={item} value={value!} />
                </EditValue>
              ) : (
                <AnswerHead item={item} value={value!} />
              )}
            </p>
            {/* 메모는 답 밑 — 답이 한 세로줄로 읽힌다(실사 결과의 조건 · 메모와 같은 자리) */}
            {/* 메모 · 어긋남은 답 글자와 같은 세로줄 — 표지(14px) + 틈(6px)만큼 들인다(ANSWER_INDENT) */}
            {value!.note && <p className={`mt-1 whitespace-pre-line ${ANSWER_INDENT}`}>{value!.note}</p>}
            {/* 어긋남 — 답 밑에 한 줄씩, 고치는 값(연필) 밖에 둔다: 이 답을 고치라는 말이 아니라 상대 번호와 같이 보라는 말이다 */}
            {clashes.map((c) => (
              <p key={c.other} className={`mt-1 flex flex-wrap items-center gap-x-2 ${ANSWER_INDENT}`}>
                <Tag size="value" tone="warn">
                  어긋남
                </Tag>
                <span className="text-slate-700">{c.text}</span>
              </p>
            ))}
          </div>
        ) : (
          <Empty kind="miss" />
        )}
        <Err className="mt-1 block">{act.error}</Err>
      </dd>
    </div>
  );
}

/** 답 밑 줄(메모 · 어긋남)을 답 글자에 맞추는 들임 — 표지 h-3.5(14px) + gap-1.5(6px) */
const ANSWER_INDENT = 'pl-5';

/** 판정마다의 표지 · 색 · 화면 읽기 이름 — 판정 없는 답(tone null)은 회색 점(답한 줄이 같은 자리에서 시작하게) */
const LOOK = {
  ok: { Icon: IcCheck, color: 'text-ok-700', say: '통과' },
  warn: { Icon: IcTriangleAlert, color: 'text-amber-700', say: '확인할 것' },
  stop: { Icon: IcCircleX, color: 'text-red-700', say: '위험' },
} as const;

/** 답 한 줄 — 표지 + 판정 색의 답, 걸리는 답은 「— 무엇을 확인」(머리 주석) */
function AnswerHead({ item, value }: { item: CheckItem; value: CheckAnswer }) {
  const option = optionOf(item, value.answer);
  const look = option?.tone ? LOOK[option.tone] : null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={`inline-flex items-center gap-1.5 font-semibold ${look?.color ?? 'text-slate-900'}`}>
        {look ? (
          <look.Icon className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <span aria-hidden className="flex h-3.5 w-3.5 shrink-0 items-center justify-center">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />
          </span>
        )}
        {value.answer}
        {look && <span className="sr-only"> — {look.say}</span>}
      </span>
      {option?.check && <span className="text-slate-700">— {option.check}</span>}
    </span>
  );
}
