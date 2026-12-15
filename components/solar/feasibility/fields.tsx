'use client';

/**
 * 사업성 검토의 작은 칸 — 콘솔 부품(components/ui) 위에 이 화면만 쓰는 모양.
 * 숫자 칸은 적는 동안의 글을 그대로 두고, 범위 안의 값만 바로 넘긴다(범위 밖은 칸을 떠날 때 끝으로 당긴다) —
 * 「1」을 적고 「15」로 가는 중에 최솟값으로 튀지 않게.
 */
import { useState, type ReactNode } from 'react';
import { Choice, FIELD_BASE, FIELD_CELL_BASE, TEXT, Tag, type Tone } from '@/components/ui';

export const fmt = (v: number, d = 0) => v.toLocaleString('ko-KR', { maximumFractionDigits: d });
export const pct = (v: number | null, d = 1) => (v == null ? '—' : `${(v * 100).toFixed(d)}%`);

/** 칸 하나 — 이름 위 · 값 아래(좁은 판이라). 칩 묶음도 들어가므로 label 요소가 아니다(숫자 칸은 제 이름을 aria-label 로 단다) */
export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <p className={TEXT.label}>{label}</p>
      {children}
      {hint && <p className={TEXT.meta}>{hint}</p>}
    </div>
  );
}

const parse = (s: string): number => {
  const t = s.replace(/,/g, '').trim();
  return t === '' || t === '-' || t === '.' ? NaN : Number(t);
};

export function NumInput({
  value,
  onChange,
  label,
  min,
  max,
  unit,
  int = false,
  cell = false,
  width = 'w-full',
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
  min?: number;
  max?: number;
  unit?: string;
  int?: boolean;
  /** 표 안의 좁은 칸 */
  cell?: boolean;
  width?: string;
}) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (Number.isFinite(value) ? String(value) : '');
  const inRange = (v: number) => Number.isFinite(v) && (min === undefined || v >= min) && (max === undefined || v <= max);
  const norm = (v: number) => (int ? Math.round(v) : v);
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        value={shown}
        onFocus={(e) => {
          setText(shown);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          setText(e.target.value);
          const v = norm(parse(e.target.value));
          if (inRange(v)) onChange(v);
        }}
        onBlur={() => {
          if (text !== null) {
            const v = norm(parse(text));
            if (Number.isFinite(v)) {
              const c = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
              if (c !== value) onChange(c);
            }
          }
          setText(null);
        }}
        className={`${cell ? FIELD_CELL_BASE : FIELD_BASE} ${width} min-w-0 text-right tabular-nums`}
      />
      {unit && <span className={`shrink-0 ${TEXT.meta}`}>{unit}</span>}
    </span>
  );
}

/** 고르는 칩 묶음 — 값과 이름이 다른 갈래(ui 의 Segments 는 이름이 곧 값이다) */
export function Pick<T extends string>({
  value,
  options,
  onPick,
  label,
}: {
  value: T;
  options: ReadonlyArray<{ value: T; label: string; title?: string; disabled?: boolean }>;
  onPick: (v: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map((o) => (
        <Choice key={o.value} on={o.value === value} disabled={o.disabled} title={o.title} onClick={() => onPick(o.value)}>
          {o.label}
        </Choice>
      ))}
    </div>
  );
}

/**
 * 켜고 끄는 칸 — 체크. mark 는 이름 앞의 작은 그림(지도 겹의 색 — MapTools 범례). 못 켜는 칸은 왜 못 켜는지를 이름에 적는다(화면 규칙 3)
 */
export function Check({
  on,
  onChange,
  label,
  hint,
  mark,
  disabled = false,
  className = '',
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: ReactNode;
  mark?: ReactNode;
  disabled?: boolean;
  /** 바깥 칸 — 가로 줄(지도 범례)에서는 shrink-0 을 준다. 안 주면 줄이 모자랄 때 이름이 칸 밖으로 삐져나간다 */
  className?: string;
}) {
  const name = `text-small font-bold ${disabled ? 'text-slate-500' : 'text-slate-700'}`;
  return (
    <label className={`flex items-start gap-2 ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'} ${className}`}>
      <input
        type="checkbox"
        checked={on}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600 disabled:cursor-not-allowed"
      />
      <span className="min-w-0">
        {mark ? (
          <span className={`inline-flex items-center gap-1.5 ${name}`}>
            {mark}
            {label}
          </span>
        ) : (
          <span className={name}>{label}</span>
        )}
        {hint && <span className={`block ${TEXT.meta}`}>{hint}</span>}
      </span>
    </label>
  );
}

/** 머리 숫자 하나 — 판정은 꼬리표 글로(색만으로 말하지 않는다) */
export function Stat({ label, value, sub, tag }: { label: string; value: ReactNode; sub?: ReactNode; tag?: { tone: Tone; text: string } | null }) {
  return (
    <div className="min-w-0 rounded-box bg-slate-50 px-3 py-2.5">
      <p className="flex flex-wrap items-center gap-1.5">
        <span className={TEXT.label}>{label}</span>
        {tag && <Tag tone={tag.tone}>{tag.text}</Tag>}
      </p>
      <p className="mt-0.5 break-keep text-h3 font-black tabular-nums text-slate-900">{value}</p>
      {sub && <p className={`mt-0.5 ${TEXT.meta}`}>{sub}</p>}
    </div>
  );
}

/** 이름 · 값 줄들 — 값은 오른쪽(숫자의 끝이 선다) */
export function KV({ rows }: { rows: ReadonlyArray<readonly [ReactNode, ReactNode] | null | false> }) {
  const shown = rows.filter((r): r is readonly [ReactNode, ReactNode] => !!r);
  return (
    <dl className="divide-y divide-slate-100">
      {shown.map(([k, v], i) => (
        <div key={i} className="flex items-baseline justify-between gap-3 py-1.5">
          <dt className={`shrink-0 ${TEXT.label}`}>{k}</dt>
          <dd className="min-w-0 text-right text-base font-bold tabular-nums text-slate-900">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 판 안의 한 구역 — 구역 사이는 얇은 선(상자 안에 상자를 넣지 않는다). 단추는 제목 바로 뒤(GroupHead 와 같은 까닭) */
export function Block({ title, action, meta, children }: { title: string; action?: ReactNode; meta?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-slate-100 px-4 py-4 first:border-t-0 sm:px-5">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 className={TEXT.group}>{title}</h3>
        {action && <span className="flex flex-wrap gap-1">{action}</span>}
        {meta !== undefined && meta !== null && <span className={`${TEXT.meta} tabular-nums`}>{meta}</span>}
      </div>
      {children}
    </section>
  );
}

/** 파일로 받기 — 브라우저에서 지은 글을 그대로 */
export function download(name: string, body: BlobPart, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
