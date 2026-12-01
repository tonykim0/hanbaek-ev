'use client';

/**
 * 실사 결과의 비용 내역 — 추가공사비 · 자재비의 줄과 합계를 ★표 하나★로(에코일렉 앱의 「비용 내역」을 옮겼다 · 한백 지시 2026-12-01
 * 「에코일렉 앱처럼 추가공사비 및 자재비 품목별로 설정해서 세부 추가공사비 내역을 웹에서 바로 볼 수있게」).
 *
 *   열     품목 · 수량 · 단가 · 금액(고칠 때는 끝에 빼기) — 금액 열만 오른쪽(화면 규칙 13), 품목은 줄을 찾는 열쇠라 왼쪽
 *   묶음   추가공사비 · 자재비 — 묶음 줄에 건수 · 소계, 고칠 때는 줄 밑에 「＋ 품목 더하기」(공사 단가의 품목 · 배선 · 배관 초과분 굵기 · 직접 입력)
 *   맨 밑  합계(추가공사비 + 자재비) — 영업사가 관리사무소에 설명할 금액
 *
 * 품목을 고르면 공사 단가(/admin/survey-costs)의 기본 단가가 단가 칸에 들어간다 — 고칠 수 있다. 자재는 설치 희망 대수만큼 찬다.
 * 빈 줄 · 단가 없는 줄은 「실사 완료」 단추가 이름으로 막는다(lib/site-survey resultBlocker). 보기(view)는 같은 표에서 칸만 글자다.
 */
import { useState } from 'react';
import { FIELD_BASE, FIELD_CELL_BASE, TEXT, Td, Th } from '@/components/ui';
import { COST_KIND_LABEL, costPicks, lineAmount, linesTotal, type CostKind, type CostLine, type CostRules } from '@/lib/site-survey-costs';

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const qtyText = (l: CostLine) => `${l.qty.toLocaleString('ko-KR')}${l.per ?? '개'}`;
const newLineId = () => Math.random().toString(36).slice(2, 10);

export default function CostTable({
  mode,
  extraLines,
  materialLines,
  rules,
  siteQty,
  onExtra,
  onMaterial,
}: {
  mode: 'edit' | 'view';
  extraLines: CostLine[];
  materialLines: CostLine[];
  /** 고칠 때만 — 「＋ 품목 더하기」의 고를 것과 기본 단가 */
  rules?: CostRules;
  /** 설치 희망 대수 — 자재의 기본 수량 */
  siteQty?: number | null;
  onExtra?: (v: CostLine[]) => void;
  onMaterial?: (v: CostLine[]) => void;
}) {
  const edit = mode === 'edit';
  const groups: Array<{ kind: CostKind; lines: CostLine[]; set?: (v: CostLine[]) => void }> = [
    { kind: 'extra', lines: extraLines, set: onExtra },
    { kind: 'material', lines: materialLines, set: onMaterial },
  ];
  const cols = edit ? 5 : 4;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] text-base">
        <thead>
          <tr className={`border-b border-slate-200 ${TEXT.label}`}>
            <Th left>품목</Th>
            <Th>수량</Th>
            <Th money>단가</Th>
            <Th money>금액</Th>
            {edit && <Th className="w-10"><span className="sr-only">빼기</span></Th>}
          </tr>
        </thead>
        {groups.map((g) => (
          <Group key={g.kind} edit={edit} cols={cols} kind={g.kind} lines={g.lines} set={g.set} rules={rules} siteQty={siteQty} />
        ))}
        <tfoot>
          <tr className="border-t-2 border-slate-300">
            <Td left colSpan={3} className="font-black text-slate-900">
              합계 <span className={`ml-1 ${TEXT.meta}`}>추가공사비 + 자재비 · 부가세 별도</span>
            </Td>
            <Td money className="whitespace-nowrap font-black text-slate-900">
              {won(linesTotal(extraLines) + linesTotal(materialLines))}
            </Td>
            {edit && <Td />}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function Group({
  edit,
  cols,
  kind,
  lines,
  set,
  rules,
  siteQty,
}: {
  edit: boolean;
  cols: number;
  kind: CostKind;
  lines: CostLine[];
  set?: (v: CostLine[]) => void;
  rules?: CostRules;
  siteQty?: number | null;
}) {
  const label = COST_KIND_LABEL[kind];
  const put = (i: number, p: Partial<CostLine>) => set?.(lines.map((l, k) => (k === i ? { ...l, ...p } : l)));
  const nameOf = (l: CostLine, i: number) => l.name.trim() || `${label} ${i + 1}`;
  return (
    <tbody>
      <tr className="bg-slate-50">
        <Td left colSpan={3} className="font-bold text-slate-900">
          {label} <span className="font-normal tabular-nums text-slate-500">{lines.length}건</span>
        </Td>
        <Td money className="whitespace-nowrap font-bold text-slate-900">
          {won(linesTotal(lines))}
        </Td>
        {edit && <Td />}
      </tr>
      {lines.map((l, i) =>
        edit ? (
          <tr key={l.id} className="border-t border-slate-100">
            <Td left>
              <input
                aria-label={`${label} ${i + 1} 품목`}
                value={l.name}
                maxLength={60}
                onChange={(e) => put(i, { name: e.target.value })}
                placeholder="품목"
                className={`${FIELD_CELL_BASE} w-full min-w-[10rem]`}
              />
            </Td>
            <Td>
              <QtyField key={l.id} label={`${nameOf(l, i)} 수량`} value={l.qty} per={l.per ?? '개'} onChange={(v) => put(i, { qty: v })} />
            </Td>
            <Td money>
              <WonField label={`${nameOf(l, i)} 단가`} value={l.unit} onChange={(v) => put(i, { unit: v })} />
            </Td>
            <Td money className="whitespace-nowrap font-semibold text-slate-900">
              {won(lineAmount(l))}
            </Td>
            <Td>
              <button
                type="button"
                aria-label={`${nameOf(l, i)} 빼기`}
                onClick={() => set?.(lines.filter((_, k) => k !== i))}
                className="rounded-ctl px-1.5 text-lead leading-none text-slate-500 transition hover:bg-red-50 hover:text-red-700"
              >
                ×
              </button>
            </Td>
          </tr>
        ) : (
          <tr key={l.id} className="border-t border-slate-100">
            <Td left className="break-keep font-semibold text-slate-900">
              {l.name}
            </Td>
            <Td num className="whitespace-nowrap text-slate-700">
              {qtyText(l)}
            </Td>
            <Td money className="whitespace-nowrap text-slate-700">
              {won(l.unit)}
            </Td>
            <Td money className="whitespace-nowrap font-semibold text-slate-900">
              {won(lineAmount(l))}
            </Td>
          </tr>
        ),
      )}
      {edit && rules && set && (
        <tr>
          <Td left colSpan={cols} className="!pt-1">
            <AddLine kind={kind} rules={rules} siteQty={siteQty} onAdd={(l) => set([...lines, l])} />
          </Td>
        </tr>
      )}
    </tbody>
  );
}

/** 품목 더하기 — 한 칸. 공사 단가의 품목은 기본 단가가 찬 채로, 추가공사비에는 배선 · 배관 초과분 굵기마다, 맨 끝이 직접 입력 */
function AddLine({ kind, rules, siteQty, onAdd }: { kind: CostKind; rules: CostRules; siteQty?: number | null; onAdd: (l: CostLine) => void }) {
  const picks = costPicks(kind, rules);
  const groups = [...new Set(picks.map((p) => p.group))];
  const label = COST_KIND_LABEL[kind];
  const add = (key: string) => {
    const id = newLineId();
    if (key === 'direct') return onAdd({ id, name: '', per: kind === 'extra' ? '식' : '개', unit: 0, qty: 1 });
    const p = picks.find((x) => x.key === key);
    if (p) onAdd({ id, name: p.name, per: p.per, unit: p.unit, qty: p.qty === 'site' ? (siteQty ?? 1) : p.qty });
  };
  return (
    <select
      aria-label={`${label} 품목 더하기`}
      value=""
      onChange={(e) => {
        if (e.target.value) add(e.target.value);
      }}
      className={`${FIELD_BASE} w-full text-small font-semibold text-brand-800 sm:w-auto`}
    >
      <option value="">＋ {label} 품목 더하기</option>
      {groups.map((g) => (
        <optgroup key={g} label={g}>
          {picks
            .filter((p) => p.group === g)
            .map((p) => (
              <option key={p.key} value={p.key}>
                {p.name.replace(/^(배선|배관) 초과분 — /, '')}
                {p.unit ? ` · ${p.per === 'm' ? 'm당 ' : ''}${p.unit.toLocaleString('ko-KR')}원` : ' · 단가 미입력'}
              </option>
            ))}
        </optgroup>
      ))}
      <option value="direct">직접 입력</option>
    </select>
  );
}

/** 수량 — 소수(배선 12.5m)를 적는 동안 글자로 쥔다(「12.」가 12 로 접히지 않게) */
function QtyField({ label, value, per, onChange }: { label: string; value: number; per: string; onChange: (v: number) => void }) {
  const [text, setText] = useState(value ? String(value) : '');
  return (
    <div className="relative mx-auto w-24">
      <input
        aria-label={label}
        inputMode="decimal"
        value={text}
        placeholder="0"
        onChange={(e) => {
          const t = e.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1').slice(0, 9);
          setText(t);
          const n = Number(t);
          onChange(Number.isFinite(n) ? Math.round(n * 100) / 100 : 0);
        }}
        className={`${FIELD_CELL_BASE} w-full pr-7 text-right tabular-nums`}
      />
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-tiny text-slate-500">
        {per}
      </span>
    </div>
  );
}

/** 단가 — 원, 자릿수 쉼표 */
function WonField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="relative ml-auto w-32">
      <input
        aria-label={label}
        inputMode="numeric"
        value={value ? value.toLocaleString('ko-KR') : ''}
        placeholder="0"
        onChange={(e) => {
          const d = e.target.value.replace(/\D/g, '').slice(0, 10);
          onChange(d ? Number(d) : 0);
        }}
        className={`${FIELD_CELL_BASE} w-full pr-7 text-right tabular-nums`}
      />
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-tiny text-slate-500">
        원
      </span>
    </div>
  );
}
