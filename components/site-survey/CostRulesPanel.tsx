'use client';

/**
 * 공사 단가(/admin/survey-costs) — 실사 결과 추가공사비 · 자재비의 기본 단가. 에코일렉 앱의 「공사 단가」를 옮겼다(한백 지시 2026-12-01).
 * 평소엔 글자, 「수정」을 눌러야 칸이 열린다(화면 규칙 4).
 *
 * ★시공사마다 따로 둘 수 있다★(같은 날 「공사단가는 시공사별로 따로 기준을 갖고 갈 수 있나」) — 위의 칩으로 「공통」과 시공사를 고른다.
 * 따로 정하지 않은 시공사는 공통을 따르고(칩에 꼬리가 없다), 「이 시공사 단가 따로 정하기」가 공통을 바탕으로 그 시공사의 단가를 연다.
 * 따로 정한 시공사는 칩 끝에 「따로」 — 「공통으로 되돌리기」로 걷는다. 실사 결과는 그 실사 시공팀의 단가로 줄을 채운다(store costRulesFor).
 * 고른 칩은 주소(?gc=)에 남는다 — 값은 다 받아 두었으니 칩을 바꿔도 서버를 다시 부르지 않는다.
 *
 *   기본 전기공사  배선 · 배관이 무료인 길이(m) — 넘은 만큼이 추가공사비(「＋ 품목 더하기」의 배선 · 배관 묶음 이름에 적힌다)
 *   배선 · 배관   굵기마다 m당 단가(F-CV 4C 6 ~ 50㎟ · 1C 70 ~ 150㎟ 네 가닥 · 아연도 16 ~ 104mm)
 *   공사 · 자재   터파기 · 분전반(추가공사비) · 스탠드 · 캐노피 · 볼라드(자재비)와 더한 품목 — 단위 · 기본 단가
 *
 * ★값은 DB 에만 있다★(survey_cost_rules) — 저장소가 공개라 코드에 단가를 적지 않는다. 넣기 전의 단가는 「미지정」이고 시공팀이 줄마다 적는다.
 * 바꾸면 그 뒤에 더하는 줄부터 쓴다 — 이미 올린 실사 결과의 단가는 그대로다.
 */
import { useState, type ReactNode } from 'react';
import { Btn, Choice, Confirm, Empty, Err, FIELD_BASE, FIELD_CELL_BASE, GroupHead, PANEL, Saved, SectionHead, Td, Th, TEXT } from '@/components/ui';
import { useAction } from '@/lib/use-action';
import {
  COST_KIND_LABEL, costRulesBlocker, PIPE_SIZES, pipeName, WIRE_SIZES, wireName, type CostItem, type CostKind, type CostRules,
} from '@/lib/site-survey-costs';

const digits = (raw: string) => Number(raw.replace(/\D/g, '').slice(0, 10) || '0');
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const newItemId = () => `ci-${Math.random().toString(36).slice(2, 10)}`;

/** 단가 한 벌 — 값과 마지막 저장(「12-01 · 이름」) */
export interface CostSheet {
  rules: CostRules;
  updated: string | null;
}

export default function CostRulesBoard({ common, own, gcOrgs, initial }: {
  common: CostSheet;
  /** 시공사마다 따로 정한 단가 — 없는 시공사는 공통을 따른다 */
  own: Record<string, CostSheet>;
  /** 시공 계정이 있는 소속 + 따로 정한 줄이 남은 소속 */
  gcOrgs: string[];
  /** 주소의 ?gc= — 없거나 모르는 소속이면 공통 */
  initial: string | null;
}) {
  const [gc, setGc] = useState<string | null>(initial);
  const pick = (v: string | null) => {
    setGc(v);
    window.history.replaceState(null, '', v ? `?gc=${encodeURIComponent(v)}` : window.location.pathname);
  };
  return (
    <div className="flex w-full max-w-[40rem] flex-col gap-3">
      <div role="group" aria-label="단가 고르기" className="flex flex-wrap items-center gap-1.5">
        <Choice on={gc === null} onClick={() => pick(null)}>
          공통
        </Choice>
        <span aria-hidden className="mx-1 h-5 w-px bg-slate-200" />
        {gcOrgs.length ? (
          gcOrgs.map((o) => (
            <Choice key={o} on={gc === o} onClick={() => pick(o)}>
              {o}
              {own[o] ? ' · 따로' : ''}
            </Choice>
          ))
        ) : (
          <Empty kind="miss" label="시공사 0곳" />
        )}
      </div>
      <CostRulesPanel key={gc ?? ''} gc={gc} own={gc ? (own[gc] ?? null) : common} common={common} followers={gcOrgs.filter((o) => !own[o]).length} />
    </div>
  );
}

function CostRulesPanel({ gc, own, common, followers }: {
  /** null 이면 공통 */
  gc: string | null;
  /** 보는 단가 — 공통이면 공통, 시공사면 그 시공사가 따로 정한 것(없으면 null — 공통을 따른다) */
  own: CostSheet | null;
  common: CostSheet;
  /** 공통을 따르는 시공사 수 — 공통의 곁글 */
  followers: number;
}) {
  const follows = gc !== null && own === null;
  const sheet = own ?? common;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<CostRules>(sheet.rules);
  const [saved, setSaved] = useState(false);
  const [dropping, setDropping] = useState(false);
  const act = useAction();
  const drop = useAction();
  const r = editing ? draft : sheet.rules;

  /** 따로 정하기는 공통에서 시작한다 — 다른 것만 고친다 */
  const start = () => {
    setDraft(sheet.rules);
    act.setError(null);
    setSaved(false);
    setEditing(true);
  };
  const block = editing ? costRulesBlocker(draft) : null;
  async function save() {
    if (block) return;
    if (await act.run({ url: '/api/survey-costs', method: 'PUT', body: { gc, rules: draft }, fail: '저장하지 못했습니다.' })) {
      setEditing(false);
      setSaved(true);
    }
  }
  async function unset() {
    if (await drop.run({ url: '/api/survey-costs', method: 'DELETE', body: { gc }, fail: '되돌리지 못했습니다.' })) {
      setDropping(false);
      setSaved(false);
    }
  }
  const price = (v: number) => (v > 0 ? <span className="font-semibold text-slate-900">{won(v)}</span> : <Empty kind="miss" />);
  const priceInput = (label: string, v: number, on: (n: number) => void) => (
    <input
      inputMode="numeric"
      aria-label={label}
      value={v ? v.toLocaleString('ko-KR') : ''}
      placeholder="0"
      onChange={(e) => on(digits(e.target.value))}
      className={`${FIELD_CELL_BASE} w-32 text-right tabular-nums`}
    />
  );
  const setItem = (id: string, p: Partial<CostItem>) => setDraft((d) => ({ ...d, items: d.items.map((x) => (x.id === id ? { ...x, ...p } : x)) }));

  return (
    <section className={`${PANEL} flex w-full flex-col gap-5 p-5`}>
      <SectionHead
        title={gc ? `${gc} 단가` : '공통 단가'}
        meta={[
          follows ? (editing ? '공통에서 시작' : '공통을 따름') : gc ? '따로 정함' : `따르는 시공사 ${followers}곳`,
          '부가세 별도',
          !follows && sheet.updated ? `${sheet.updated} 저장` : null,
        ]
          .filter(Boolean)
          .join(' · ')}
        action={
          editing ? undefined : follows ? (
            <Btn kind="side" size="sm" onClick={start}>
              이 시공사 단가 따로 정하기
            </Btn>
          ) : (
            <Btn kind="quiet" size="sm" onClick={start}>
              수정
            </Btn>
          )
        }
      >
        {saved && !editing && <Saved />}
      </SectionHead>

      <div className="flex flex-wrap items-center gap-3">
        <span className={TEXT.group}>기본 전기공사</span>
        {editing ? (
          <label className={`flex items-center gap-2 ${TEXT.body}`}>
            배선 · 배관
            <input
              inputMode="numeric"
              aria-label="기본 전기공사 무료 길이"
              value={draft.freeM ? String(draft.freeM) : ''}
              placeholder="0"
              onChange={(e) => {
                const n = digits(e.target.value);
                setDraft((d) => ({ ...d, freeM: n > 0 ? Math.min(n, 1000) : null }));
              }}
              className={`${FIELD_BASE} w-20 py-1.5 text-right tabular-nums`}
            />
            m 까지 무료
          </label>
        ) : (
          <span className={`tabular-nums ${TEXT.body}`}>배선 · 배관 {r.freeM ? <b>{r.freeM}m</b> : <Empty kind="miss" />} 까지 무료</span>
        )}
      </div>

      <SizeTable
        title="배선 — m당"
        rows={WIRE_SIZES.map((s) => ({ key: String(s), name: wireName(s), v: r.wire[String(s)] ?? 0 }))}
        editing={editing}
        price={price}
        input={(row) => priceInput(`${row.name} m당 단가`, row.v, (n) => setDraft((d) => ({ ...d, wire: { ...d.wire, [row.key]: n } })))}
      />
      <SizeTable
        title="배관 — m당"
        rows={PIPE_SIZES.map((s) => ({ key: String(s), name: pipeName(s), v: r.pipe[String(s)] ?? 0 }))}
        editing={editing}
        price={price}
        input={(row) => priceInput(`${row.name} m당 단가`, row.v, (n) => setDraft((d) => ({ ...d, pipe: { ...d.pipe, [row.key]: n } })))}
      />

      {(['extra', 'material'] as CostKind[]).map((kind) => {
        const list = r.items.filter((x) => x.kind === kind);
        return (
          <div key={kind} className="flex flex-col gap-2">
            <GroupHead title={kind === 'extra' ? '그 밖의 공사' : '자재'} meta={`${COST_KIND_LABEL[kind]} · ${list.length}건`} />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[28rem] text-base">
                <thead>
                  <tr className={`border-b border-slate-200 ${TEXT.label}`}>
                    <Th left>품목</Th>
                    <Th className="w-20">단위</Th>
                    <Th money className="w-40">
                      기본 단가
                    </Th>
                    {editing && <Th className="w-16"><span className="sr-only">빼기</span></Th>}
                  </tr>
                </thead>
                <tbody>
                  {list.map((x) => (
                    <tr key={x.id} className="border-t border-slate-100">
                      <Td left className="font-semibold text-slate-900">
                        {editing && !x.builtin ? (
                          <input aria-label="품목 이름" value={x.name} maxLength={60} onChange={(e) => setItem(x.id, { name: e.target.value })} className={`${FIELD_CELL_BASE} w-full`} />
                        ) : (
                          x.name
                        )}
                      </Td>
                      <Td>
                        {editing && !x.builtin ? (
                          <input aria-label={`${x.name || '품목'} 단위`} value={x.per} maxLength={4} onChange={(e) => setItem(x.id, { per: e.target.value })} className={`${FIELD_CELL_BASE} w-14 text-center`} />
                        ) : (
                          x.per
                        )}
                      </Td>
                      <Td money>{editing ? priceInput(`${x.name || '품목'} 기본 단가`, x.unit, (n) => setItem(x.id, { unit: n })) : price(x.unit)}</Td>
                      {editing && (
                        <Td>
                          {!x.builtin && (
                            <Btn kind="undo" size="sm" onClick={() => setDraft((d) => ({ ...d, items: d.items.filter((y) => y.id !== x.id) }))}>
                              빼기
                            </Btn>
                          )}
                        </Td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {editing && (
              <div>
                <Btn
                  kind="side"
                  size="sm"
                  onClick={() => setDraft((d) => ({ ...d, items: [...d.items, { id: newItemId(), kind, name: '', per: kind === 'extra' ? '식' : '개', unit: 0 }] }))}
                >
                  ＋ {kind === 'extra' ? '공사 품목 더하기' : '자재 품목 더하기'}
                </Btn>
              </div>
            )}
          </div>
        );
      })}

      {editing && (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          <Btn disabled={!!block} busy={act.busy} busyLabel="저장 중…" onClick={() => void save()}>
            {block ?? (gc ? `${gc} 단가 저장` : '공통 단가 저장')}
          </Btn>
          <Btn kind="quiet" disabled={act.busy} onClick={() => setEditing(false)}>
            취소
          </Btn>
          <Err>{act.error}</Err>
        </div>
      )}
      {/* 따로 정한 단가를 걷는 자리 — 고치기(수정)와 떨어진 맨 아래 오른쪽(화면 규칙 8) */}
      {gc && !follows && !editing && (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          <Err>{drop.error}</Err>
          <Btn kind="undo" size="sm" className="ml-auto" onClick={() => setDropping(true)}>
            공통으로 되돌리기
          </Btn>
        </div>
      )}
      <Confirm
        open={dropping}
        title={`${gc} 단가를 걷을까요?`}
        detail="그 뒤로 이 시공사의 실사는 공통 단가로 줄을 채웁니다. 이미 올린 실사 결과의 단가는 그대로입니다."
        confirmLabel="공통으로 되돌리기"
        busy={drop.busy}
        busyLabel="되돌리는 중…"
        error={drop.error}
        onConfirm={() => void unset()}
        onCancel={() => setDropping(false)}
      />
    </section>
  );
}

type SizeRow = { key: string; name: string; v: number };

/** 굵기마다 m당 단가 — 품목 · 단가 */
function SizeTable({ title, rows, editing, price, input }: { title: string; rows: SizeRow[]; editing: boolean; price: (v: number) => ReactNode; input: (row: SizeRow) => ReactNode }) {
  const empty = rows.filter((x) => !x.v).length;
  return (
    <div className="flex flex-col gap-2">
      <GroupHead title={title} meta={empty ? `미지정 ${empty}건` : `${rows.length}건`} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[28rem] text-base">
          <thead>
            <tr className={`border-b border-slate-200 ${TEXT.label}`}>
              <Th left>품목</Th>
              <Th money className="w-40">
                m당 단가
              </Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-t border-slate-100">
                <Td left className="font-semibold text-slate-900">
                  {row.name}
                </Td>
                <Td money>{editing ? input(row) : price(row.v)}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
