'use client';

/**
 * 발전시간 검토의 그래프 둘 — 월별 발전시간 막대(4장 8번) · 시간대별 출력 선(5.17).
 *
 * 모양은 콘솔 대시보드의 월별 막대(app/(console)/dashboard MonthBars)를 따른다: 눈금 줄이 막대와 같은 자를 쓰고 role="img" 에 값 전부를
 * 적는다. 그 위에 dataviz 규칙 셋을 지킨다 — 숫자는 가장 큰 달 · 가장 작은 달에만(나머지는 손을 얹거나 초점을 두면 · 「표로 보기」),
 * 막대는 24px 를 넘지 않고 끝만 4px 둥글다, 계열이 하나라 범례가 없다. 색은 한 계열 sky-600(흰 바탕 4.1:1) · 견주는 선은 slate.
 * 시간대별은 한 달을 고르면 그 달 선 하나, 「전체」면 열두 달을 같은 색으로 옅게 겹친다(색을 열두 개 만들지 않는다).
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Choice, Th, Td, TEXT } from '@/components/ui';
import { fmtH } from '@/lib/pv-yield/view';

const MONTHS = Array.from({ length: 12 }, (_, i) => `${i + 1}월`);

/** 눈금 — 0 에서 시작해 끝이 깔끔한 수로 떨어지게(셋 · 넷 칸) */
export function ticksOf(max: number): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const top = Math.ceil(max / step - 1e-9) * step;
  const out: number[] = [];
  for (let v = 0; v <= top + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

const tickText = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

// ---------------------------------------------------------------- 월별 발전시간
/** 막대 그림 또는 표 — 머리(제목 · 「표로 보기」)는 판이 단다(YieldResult MonthlyCard — 다른 판과 같은 SectionHead) */
export function MonthBars({ hours, avg, table }: { hours: number[]; avg: number; table: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const ticks = ticksOf(Math.max(...hours, avg));
  const top = ticks[ticks.length - 1];
  const height = 176;
  const barArea = height - 24; // 꼭대기 숫자 자리
  const iMax = hours.indexOf(Math.max(...hours));
  const iMin = hours.indexOf(Math.min(...hours));
  const y = (v: number) => (v / top) * barArea;

  return (
    <div>
      {table ? (
        <div className="overflow-x-auto">
          <table className="w-full text-small">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                {MONTHS.map((m) => (
                  <Th key={m}>{m}</Th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {hours.map((h, i) => (
                  <Td key={i} num>
                    {fmtH(h)}
                  </Td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <div
          role="img"
          aria-label={`월별 발전시간(h/일): ${hours.map((h, i) => `${MONTHS[i]} ${fmtH(h)}`).join(', ')} · 연평균 ${fmtH(avg)}`}
          className="min-w-[320px]"
        >
          <div className="relative" style={{ height }}>
            <div aria-hidden className="absolute inset-0">
              {ticks.map((t) => (
                <div key={t} className="absolute inset-x-0 flex translate-y-1/2 items-center gap-2" style={{ bottom: `${y(t)}px` }}>
                  <span className="w-7 text-right text-tiny font-semibold tabular-nums text-slate-500">{tickText(t)}</span>
                  <div className="flex-1 border-t border-slate-100" />
                </div>
              ))}
              {/* 연평균 — 결과 머리의 h 와 같은 값. 이름은 막대 밖 오른쪽 자리에(막대 위 숫자와 겹치지 않게) */}
              <div className="absolute left-9 right-0 border-t border-slate-600" style={{ bottom: `${y(avg)}px` }}>
                <span className="absolute right-0 top-0 -translate-y-1/2 bg-white pl-1 text-tiny font-bold tabular-nums text-slate-700">평균 {fmtH(avg)}</span>
              </div>
            </div>
            {/* 값은 그림의 이름(role="img")과 「표로 보기」가 말한다 — 막대는 손을 얹을 때 숫자를 띄우는 자리일 뿐이라 누르는 것이 아니다 */}
            <div aria-hidden className="absolute inset-y-0 left-9 right-14 flex items-end gap-0.5" onMouseLeave={() => setHover(null)}>
              {hours.map((h, i) => {
                const label = i === iMax || i === iMin || hover === i;
                return (
                  <div key={i} onMouseEnter={() => setHover(i)} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
                    <span
                      className={`mb-1 whitespace-nowrap text-tiny font-bold tabular-nums ${label ? '' : 'invisible'} ${hover === i ? 'text-slate-900' : 'text-slate-600'}`}
                    >
                      {fmtH(h)}
                    </span>
                    <span
                      className={`block w-full max-w-[24px] rounded-t-[4px] transition-colors ${hover === i ? 'bg-sky-800' : 'bg-sky-600'}`}
                      style={{ height: `${Math.max(1, y(h))}px` }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
          <div className="ml-9 mr-14 mt-1 flex gap-0.5" aria-hidden>
            {MONTHS.map((m) => (
              <span key={m} className="min-w-0 flex-1 text-center text-tiny font-semibold text-slate-500">
                {m.replace('월', '')}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- 시간대별 출력
/** 상자의 지금 폭(px) — 그림을 그 폭에 맞춰 그린다(viewBox 로 늘이면 글자도 같이 늘고 준다) */
export function useWidth<T extends HTMLElement>(): [RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

const kwText = (v: number) => (v >= 100 ? Math.round(v).toLocaleString('ko-KR') : v.toFixed(1));

/**
 * 월평균 하루의 시간대별 kW(5.17) — 1시간 평균이라 맑은 날 · 순간 출력은 더 높다(그 말은 위 판의 최대 출력 칸이 한다).
 * x 는 0~24시, 값은 그 시간의 가운데(h + 0.5)에 둔다.
 */
export function HourlyChart({ kw, acKw, clipped, month, onMonth }: { kw: number[][]; acKw: number; clipped: boolean; month: number | 'all'; onMonth: (m: number | 'all') => void }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hourAt, setHourAt] = useState<number | null>(null);
  const H = 200;
  const pad = { l: 40, r: 12, t: 12, b: 24 };
  const W = Math.max(width, 320);
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const maxKw = Math.max(...kw.flat(), clipped ? acKw : 0);
  const ticks = ticksOf(maxKw);
  const top = ticks[ticks.length - 1];
  const x = (h: number) => pad.l + (h / 24) * iw;
  const y = (v: number) => pad.t + ih - (v / top) * ih;
  const path = (row: number[]) => row.map((v, h) => `${h ? 'L' : 'M'}${x(h + 0.5).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const shown = month === 'all' ? kw.map((_, i) => i) : [month];

  const readout = (() => {
    if (hourAt == null) return null;
    if (month !== 'all') return `${hourAt}시 · ${kwText(kw[month][hourAt])} kW`;
    const col = kw.map((r, i) => ({ v: r[hourAt], i }));
    const hi = col.reduce((a, b) => (b.v > a.v ? b : a));
    const lo = col.reduce((a, b) => (b.v < a.v ? b : a));
    return `${hourAt}시 · 최대 ${kwText(hi.v)} kW(${hi.i + 1}월) · 최소 ${kwText(lo.v)} kW(${lo.i + 1}월)`;
  })();

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-1">
        {MONTHS.map((m, i) => (
          <Choice key={m} on={month === i} onClick={() => onMonth(i)}>
            {m}
          </Choice>
        ))}
        <Choice on={month === 'all'} onClick={() => onMonth('all')}>
          전체
        </Choice>
      </div>
      <p className={`h-5 ${TEXT.body} font-bold tabular-nums`} aria-live="polite">
        {readout ?? ''}
      </p>
      <div ref={ref} className="w-full">
        <svg
          width={W}
          height={H}
          role="img"
          aria-label={`시간대별 출력(kW) — ${month === 'all' ? '열두 달 겹쳐 보기' : MONTHS[month]}. 값은 아래 12×24 표`}
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const h = Math.floor(((e.clientX - r.left - pad.l) / iw) * 24);
            setHourAt(h >= 0 && h < 24 ? h : null);
          }}
          onMouseLeave={() => setHourAt(null)}
          className="block"
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#f1f5f9" strokeWidth={1} />
              <text x={pad.l - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-slate-500 text-tiny font-semibold tabular-nums">
                {tickText(t)}
              </text>
            </g>
          ))}
          {[0, 6, 12, 18, 24].map((h) => (
            <text key={h} x={x(h)} y={H - 6} textAnchor="middle" className="fill-slate-500 text-tiny font-semibold">
              {h}시
            </text>
          ))}
          {clipped && (
            <g>
              <line x1={pad.l} x2={W - pad.r} y1={y(acKw)} y2={y(acKw)} stroke="#475569" strokeWidth={1} />
              <text x={W - pad.r} y={y(acKw) - 4} textAnchor="end" className="fill-slate-700 text-tiny font-bold tabular-nums">
                인버터 한도 {kwText(acKw)} kW
              </text>
            </g>
          )}
          {hourAt != null && <line x1={x(hourAt + 0.5)} x2={x(hourAt + 0.5)} y1={pad.t} y2={pad.t + ih} stroke="#94a3b8" strokeWidth={1} />}
          {shown.map((i) => (
            <path
              key={i}
              d={path(kw[i])}
              fill="none"
              stroke="#0284c7"
              strokeOpacity={month === 'all' ? 0.45 : 1}
              strokeWidth={month === 'all' ? 1.5 : 2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {hourAt != null && month !== 'all' && (
            <circle cx={x(hourAt + 0.5)} cy={y(kw[month][hourAt])} r={4} fill="#0284c7" stroke="#fff" strokeWidth={2} />
          )}
        </svg>
      </div>
    </div>
  );
}
