'use client';

import { useState } from 'react';
import { Btn, Choice, EditValue, Empty, Err, FIELD_BASE, GroupHead, Tag, TEXT } from '@/components/ui';
import {
  answered, CHECK_GROUP_LABEL, CHECK_NOTE_MAX, checkLock, itemNo, itemsOf, optionOf,
  type CheckAnswer, type CheckGroup, type CheckItem,
} from '@/lib/solar/checklist';
import type { SolarSite } from '@/lib/solar/sites';
import { useAction } from '@/lib/use-action';

/**
 * 상담 · 실사 체크리스트 한 묶음 (2026-12-10 · lib/solar/checklist) — ① 상담에 상담 7개(담당 협력사), ② 실사에 실사 6개(실사 협력사).
 * 13개에 다 답해야 ③ 계약의 「제안」이 열린다 — 그 단추 이름이 남은 수를 말한다.
 *
 * 답이 빈 항목은 칩이 곧장 선다(그것이 지금 할 일 — 실사일 칸과 같은 꼴) · 답한 항목은 값을 눌러야 칩이 열린다(화면 규칙 4). 칩을 누르면
 * 곧 저장된다 — 메모 칸이 있는 답(「있음」이면 무엇이 있는지)만 메모 칸과 「저장」이 선다. 빈 답은 「미지정」(넣어야 하는 값 · 규칙 10).
 * ★답은 모두 꼬리표다★(2026-12-10 사용자 「어떤건 그냥 폰트이고, 어떤건 태그같은거야. 통일해줘」 — 처음엔 걸리는 답만 꼬리표였다) —
 * 색이 뜻을 가른다: 통과 초록 · 정보 회색 · 걸림 노랑 · 막힘 빨강(선택지의 tone). 같은 화면의 실사 결과 꼬리표와 같은 꼴이다.
 * 지우기는 반대쪽 끝(규칙 8)이고 제안 전까지만 선다(제안 뒤에는 다른 답으로만 고친다 — checkPatch).
 */
export default function SiteChecklist({ site, group, canEdit }: { site: SolarSite; group: CheckGroup; canEdit: boolean }) {
  const items = itemsOf(group);
  const done = items.filter((i) => answered(site.checklist, i)).length;
  const lock = checkLock(site);
  return (
    <div>
      <GroupHead title={CHECK_GROUP_LABEL[group]} meta={[`${done}/${items.length}`, canEdit && lock].filter(Boolean).join(' · ')} />
      <dl className="mt-2 grid gap-x-4 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
        {items.map((item) => (
          <CheckRow key={item.key} site={site} item={item} editable={canEdit && !lock} />
        ))}
      </dl>
    </div>
  );
}

function CheckRow({ site, item, editable }: { site: SolarSite; item: CheckItem; editable: boolean }) {
  const act = useAction();
  const [open, setOpen] = useState(false);
  // 메모 칸이 있는 답을 고른 채 — 메모를 적고 「저장」을 눌러야 나간다
  const [pick, setPick] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const value = site.checklist[item.key];
  const has = answered(site.checklist, item);
  const picked = pick ? optionOf(item, pick) : null;

  const close = () => {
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
    if (ok) close();
  };

  const choosing = editable && (!has || open);
  const on = pick ?? (has ? value!.answer : null);
  return (
    <div className="contents">
      {/* 칩이 선 줄은 이름을 칩 글자 줄에 맞춘다(칩은 py-1.5) — 답 글자 줄은 그대로 */}
      <dt className={`${TEXT.label} ${choosing ? 'sm:pt-1.5' : 'sm:pt-0.5'}`}>
        <span className="tabular-nums">{itemNo(item)}.</span> {item.label}
      </dt>
      <dd className={`${TEXT.body} min-w-0`}>
        {choosing ? (
          <div className="grid gap-2">
            <div role="group" aria-label={item.label} className="flex flex-wrap gap-1.5">
              {item.options.map((o) => (
                <Choice
                  key={o.label}
                  on={on === o.label}
                  disabled={act.busy}
                  onClick={() => {
                    if (o.note) {
                      setPick(o.label);
                      setNote(value?.answer === o.label ? (value.note ?? '') : '');
                      return;
                    }
                    // 같은 답을 다시 누르면 닫기만 — 메모 칸이 없는 답이라 바뀔 것이 없다
                    if (has && value!.answer === o.label) return close();
                    void send(o.label);
                  }}
                >
                  {o.label}
                </Choice>
              ))}
            </div>
            {picked?.note && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  className={`${FIELD_BASE} w-full sm:w-80`}
                  maxLength={CHECK_NOTE_MAX}
                  value={note}
                  placeholder={picked.note}
                  aria-label={`${item.label} — ${picked.note}`}
                  onChange={(e) => setNote(e.target.value)}
                />
                <Btn size="sm" disabled={!note.trim()} busy={act.busy} busyLabel="저장 중…" onClick={() => void send(picked.label, note.trim())}>
                  {note.trim() ? '저장' : `${picked.note} 미입력 — 저장 불가`}
                </Btn>
              </div>
            )}
            {(has || pick) && (
              <div className="flex flex-wrap items-center gap-2">
                <Btn kind="quiet" size="sm" disabled={act.busy} onClick={close}>
                  {has ? '닫기' : '취소'}
                </Btn>
                {has && !site.proposedAt && (
                  <span className="ml-auto">
                    <Btn kind="undo" size="sm" disabled={act.busy} onClick={() => void send(null)}>
                      답 지우기
                    </Btn>
                  </span>
                )}
              </div>
            )}
          </div>
        ) : has ? (
          editable ? (
            <EditValue label={item.label} onClick={() => setOpen(true)}>
              <AnswerView item={item} value={value!} />
            </EditValue>
          ) : (
            <AnswerView item={item} value={value!} />
          )
        ) : (
          <Empty kind="miss" />
        )}
        <Err className="mt-1 block">{act.error}</Err>
      </dd>
    </div>
  );
}

function AnswerView({ item, value }: { item: CheckItem; value: CheckAnswer }) {
  // 선택지의 뜻 그대로 — 통과 초록 · 정보(개인 · 법인 · 해당없음) 회색 · 걸림 노랑 · 막힘 빨강. 실사 결과(ResultTag)와 같은 꼬리표다
  const tone = optionOf(item, value.answer)?.tone ?? 'mute';
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <Tag tone={tone}>{value.answer}</Tag>
      {value.note && <span className="whitespace-pre-line">{value.note}</span>}
    </span>
  );
}
