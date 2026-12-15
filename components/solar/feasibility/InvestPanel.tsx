'use client';

/**
 * 「5 투자」 — IRR · NPV · 회수 · LCOE · DSCR, 민감도, 연도별 손익 · 현금흐름. 셈은 lib/solar-map/invest.
 * 판정은 꼬리표 글로 말한다(색만으로 말하지 않는다). 그림의 색은 상태 색이다 — 유리한 쪽 초록(ok) · 불리한 쪽 노랑(amber) — 사업 색(귤)과 섞이지 않게.
 */
import { useState } from 'react';
import { Btn, Note, Td, Th, TEXT, type Tone } from '@/components/ui';
import { won } from '@/lib/solar-map/finance';
import { rowsToCsv, type InvestConfig, type InvestResult, type SensitivityRow, type YearRow } from '@/lib/solar-map/invest';
import { Block, KV, Pick, Stat, download, fmt, pct } from './fields';

const yrs = (v: number | null) => (v == null ? '회수 못 함' : `${v.toFixed(1)}년`);
type View = 'summary' | 'pl' | 'cash';

function irrTag(v: number | null, th: number, thLabel: string): { tone: Tone; text: string } {
  if (v == null) return { tone: 'stop', text: '셀 수 없음' };
  if (v >= th) return { tone: 'ok', text: `${thLabel} 넘음` };
  return v >= 0 ? { tone: 'warn', text: `${thLabel} 밑` } : { tone: 'stop', text: '손실' };
}

export default function InvestPanel({
  res,
  inv,
  sens,
  sensStep,
  setSensStep,
  siteLabel,
  shadePending,
}: {
  res: InvestResult;
  inv: InvestConfig;
  sens: { base: number | null; rows: SensitivityRow[] };
  sensStep: number;
  setSensStep: (v: number) => void;
  siteLabel: string;
  /** 연간 음영을 아직 세는 중 — 지표는 음영 0% 로 센 값이다 */
  shadePending: boolean;
}) {
  const [view, setView] = useState<View>('summary');
  const pf = inv.financing.mode === 'pf';
  const irrLabel = inv.tax.enabled ? '세후' : '세전';
  const y1 = res.rows[0];
  const sell = y1?.price ?? 0;
  const keep = res.costs.margin + res.costs.overhead;

  return (
    <>
      <Block
        title="투자 지표"
        meta={`${inv.years}년 · ${irrLabel}${shadePending ? ' · 음영 반영 전' : ''}`}
        action={
          <Btn kind="quiet" size="sm" onClick={() => download(`사업성_연도별_${siteLabel.replace(/[\\/:*?"<>|\s]+/g, '_')}.csv`, rowsToCsv(res.rows), 'text/csv;charset=utf-8')}>
            연도별 CSV 받기
          </Btn>
        }
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label={`프로젝트 IRR`} value={pct(res.projectIrr, 2)} tag={irrTag(res.projectIrr, inv.discountRate / 100, '할인율')} sub="무차입 기준" />
          <Stat
            label="자기자본 IRR"
            value={pct(res.equityIrr, 2)}
            tag={irrTag(res.equityIrr, 0.1, '10%')}
            sub={pf ? `대출 ${inv.financing.debtRatio}% · ${inv.financing.rate}%` : '대출 없음'}
          />
          <Stat
            label={`NPV (${inv.discountRate}%)`}
            value={won(res.npv)}
            tag={res.npv >= 0 ? { tone: 'ok', text: '0 넘음' } : { tone: 'stop', text: '0 밑' }}
            sub="프로젝트 현금흐름"
          />
          <Stat label="투자 회수" value={yrs(pf ? res.equityPayback : res.projectPayback)} sub={pf ? '자기자본 기준' : '프로젝트 기준'} />
          <Stat label="총투자비" value={won(res.capex)} sub={pf ? `대출 ${won(res.debt)} · 자기자본 ${won(res.equity)}` : '자기자본 100%'} />
          <Stat label="1년차 매출" value={won(res.revenueY1)} sub={`${fmt((y1?.kwh ?? 0) / 1000)} MWh`} />
          <Stat
            label="LCOE (발전원가)"
            value={`${res.lcoe.toFixed(1)}원/kWh`}
            tag={res.lcoe < sell ? { tone: 'ok', text: '판매 단가 밑' } : { tone: 'stop', text: '판매 단가 넘음' }}
            sub={`판매 단가 ${sell.toFixed(1)}원`}
          />
          <Stat
            label="DSCR 최소 · 평균"
            value={res.minDscr != null && res.avgDscr != null ? `${res.minDscr.toFixed(2)} · ${res.avgDscr.toFixed(2)}` : '—'}
            tag={
              res.minDscr == null
                ? null
                : res.minDscr >= 1.2
                  ? { tone: 'ok', text: '1.2 넘음' }
                  : res.minDscr >= 1
                    ? { tone: 'warn', text: '1.2 밑' }
                    : { tone: 'stop', text: '1 밑' }
            }
            sub={pf ? '보통 1.2 이상을 요구' : '대출 없음'}
          />
        </div>
        {res.costs.landPurchase > 0 && res.terminalLand === 0 && <Note tone="warn">토지 매입비를 회수하지 않는 셈 — 「4 비용」의 토지에서 바꾼다</Note>}
      </Block>

      <Block title="한백(EPC) 몫">
        <KV
          rows={[
            ['EPC 공사비 (VAT 별도)', won(res.costs.epc)],
            ['이 중 이윤 + 일반관리비', `${won(keep)} · ${res.costs.epc ? ((keep / res.costs.epc) * 100).toFixed(1) : '0'}%`],
          ]}
        />
      </Block>

      <Block
        title="민감도"
        meta={sens.base == null ? undefined : `기준 ${pf ? '자기자본' : '프로젝트'} IRR ${pct(sens.base, 2)} — 하나씩만 바꿨을 때`}
        action={
          <Pick
            label="바꾸는 폭"
            value={String(sensStep)}
            onPick={(v) => setSensStep(Number(v))}
            options={[
              { value: '0.1', label: '±10%' },
              { value: '0.2', label: '±20%' },
            ]}
          />
        }
      >
        <Tornado base={sens.base} rows={sens.rows} />
      </Block>

      <Block
        title="연도별 손익 · 현금흐름"
        meta="백만원"
        action={
          <Pick
            label="표"
            value={view}
            onPick={setView}
            options={[
              { value: 'summary', label: '요약' },
              { value: 'pl', label: '손익' },
              { value: 'cash', label: '현금흐름' },
            ]}
          />
        }
      >
        <CumChart rows={res.rows} start={pf ? -res.equity : -res.capex} field={pf ? 'equityCum' : 'projectCum'} label={pf ? '자기자본 누적 현금흐름' : '프로젝트 누적 현금흐름'} payback={pf ? res.equityPayback : res.projectPayback} />
        <YearTable res={res} view={view} />
        <p className={TEXT.meta}>
          프로젝트 현금흐름은 무차입 기준의 세금, 자기자본 현금흐름은 이자 손금 · 결손금 이월을 반영한 세금이다. 인버터 교체비는 그 연차의 운영비에 든다.
        </p>
      </Block>
    </>
  );
}

/** 토네이도 — 기준선(가운데)에서 왼쪽은 불리한 쪽, 오른쪽은 유리한 쪽. 양 끝에 그때의 IRR 글자 */
function Tornado({ base, rows }: { base: number | null; rows: SensitivityRow[] }) {
  if (base == null) return <Note tone="warn">기준 IRR 을 셀 수 없어 민감도 해당없음</Note>;
  const vals = rows.flatMap((r) => [r.low, r.high]).filter((v): v is number => v != null);
  const span = Math.max(0.005, ...vals.map((v) => Math.abs(v - base)));
  // 막대는 가운데 76% 안에 — 양 끝 12% 는 값 글자 자리
  const x = (v: number | null) => (v == null ? 50 : 50 + ((v - base) / span) * 38);
  return (
    <div className="space-y-2">
      <ul className="space-y-1">
        {rows.map((r) => {
          const a = x(r.low);
          const b = x(r.high);
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          return (
            <li key={r.key} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2">
              <span className={TEXT.label}>{r.label}</span>
              <div className="relative h-7" title={`${r.label} ${r.lowLabel} → ${pct(r.low, 2)} · ${r.highLabel} → ${pct(r.high, 2)}`}>
                <span className="sr-only">
                  {r.label}: {r.lowLabel}이면 {pct(r.low, 2)}, {r.highLabel}이면 {pct(r.high, 2)}
                </span>
                <span aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-slate-300" />
                <span aria-hidden className="absolute top-1.5 h-4 rounded-l-[3px] bg-amber-400" style={{ left: `${Math.min(a, 50)}%`, width: `${Math.max(0, Math.abs(50 - a) - 0.3)}%` }} />
                <span aria-hidden className="absolute top-1.5 h-4 rounded-r-[3px] bg-ok-500" style={{ left: `${Math.min(b, 50) + 0.3}%`, width: `${Math.max(0, Math.abs(b - 50) - 0.3)}%` }} />
                <span aria-hidden className="absolute top-1 -translate-x-full pr-1 text-tiny font-bold tabular-nums text-slate-700" style={{ left: `${lo}%` }}>
                  {pct(Math.min(r.low ?? base, r.high ?? base), 1)}
                </span>
                <span aria-hidden className="absolute top-1 pl-1 text-tiny font-bold tabular-nums text-slate-700" style={{ left: `${hi}%` }}>
                  {pct(Math.max(r.low ?? base, r.high ?? base), 1)}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <p className={`flex flex-wrap gap-x-4 gap-y-1 ${TEXT.meta}`}>
        <span className="inline-flex items-center gap-1.5">
          <i aria-hidden className="inline-block h-2.5 w-3.5 rounded-sm bg-amber-400" />
          불리한 쪽(투자비 · 운영비 늘고 발전량 · 단가 줄면)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i aria-hidden className="inline-block h-2.5 w-3.5 rounded-sm bg-ok-500" />
          유리한 쪽
        </span>
      </p>
    </div>
  );
}

/** 누적 현금흐름 — 0년차(투자)부터. 0 밑은 노랑 · 위는 초록. 막대마다 손을 얹으면 그해 금액 */
function CumChart({
  rows,
  start,
  field,
  label,
  payback,
}: {
  rows: YearRow[];
  start: number;
  field: 'equityCum' | 'projectCum';
  label: string;
  payback: number | null;
}) {
  const cum = [start, ...rows.map((r) => r[field])];
  const min = Math.min(0, ...cum);
  const max = Math.max(0, ...cum);
  const H = 90;
  const W = 600;
  const bw = W / cum.length;
  const y = (v: number) => H - ((v - min) / (max - min || 1)) * H;
  const last = cum[cum.length - 1];
  const summary = `${label} — 0년차 ${won(start)}, ${cum.length - 1}년차 ${won(last)}, ${payback == null ? '회수 못 함' : `${payback.toFixed(1)}년에 회수`}`;
  return (
    <figure className="space-y-1">
      <figcaption className="flex flex-wrap items-baseline gap-x-2">
        <span className={TEXT.label}>{label}</span>
        <span className={TEXT.meta}>0년차 = 투자 · {payback == null ? '회수 못 함' : `${payback.toFixed(1)}년에 회수`}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-24 w-full" preserveAspectRatio="none" role="img" aria-label={summary}>
        <line x1={0} x2={W} y1={y(0)} y2={y(0)} className="stroke-slate-300" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {cum.map((v, i) => (
          <rect
            key={i}
            x={i * bw + 1}
            width={Math.max(1, bw - 2)}
            y={Math.min(y(v), y(0))}
            height={Math.max(1, Math.abs(y(v) - y(0)))}
            className={v >= 0 ? 'fill-ok-600' : 'fill-amber-400'}
          >
            <title>{`${i}년차 ${won(v)}`}</title>
          </rect>
        ))}
      </svg>
      <div className={`flex justify-between ${TEXT.meta}`} aria-hidden>
        <span>0년</span>
        <span>{cum.length - 1}년</span>
      </div>
    </figure>
  );
}

/** 연도별 표 — 열이 아홉 · 열이라 칸은 dense(가로 여백 px-2). 판(바깥 폭의 58% — FeasibilityTool SPLIT)이 1,366 폭부터 가로로 밀리지 않는다 */
function YearTable({ res, view }: { res: InvestResult; view: View }) {
  const m = (v: number) => (Math.abs(v) < 0.5e6 ? (v === 0 ? '-' : (v / 1e6).toFixed(1)) : fmt(Math.round(v / 1e6)));
  type Col = { h: string; f: (r: YearRow) => string; money?: boolean; zero?: string };
  const cols: Col[] =
    view === 'summary'
      ? [
          { h: '발전량 MWh', f: (r) => fmt(r.kwh / 1000) },
          { h: '매출', f: (r) => m(r.revenue), money: true },
          { h: '운영비 + 임대', f: (r) => m(r.opex + r.lease), money: true },
          { h: 'EBITDA', f: (r) => m(r.ebitda), money: true },
          { h: '법인세', f: (r) => m(r.tax), money: true },
          { h: '원리금', f: (r) => m(r.interest + r.principal), money: true },
          { h: '자기자본 CF', f: (r) => m(r.equityCf), money: true, zero: m(-res.equity) },
          { h: 'DSCR', f: (r) => (r.dscr == null ? '-' : r.dscr.toFixed(2)) },
        ]
      : view === 'pl'
        ? [
            { h: '계약 매출', f: (r) => m(r.revContract), money: true },
            { h: 'SMP 매출', f: (r) => m(r.revSmp), money: true },
            { h: 'REC 매출', f: (r) => m(r.revRec), money: true },
            { h: '운영비', f: (r) => m(r.opex), money: true },
            { h: '임대료', f: (r) => m(r.lease), money: true },
            { h: '감가상각', f: (r) => m(r.depreciation), money: true },
            { h: '이자', f: (r) => m(r.interest), money: true },
            { h: '과세표준', f: (r) => m(r.taxableIncome), money: true },
            { h: '법인세', f: (r) => m(r.tax), money: true },
            { h: '순이익', f: (r) => m(r.netIncome), money: true },
          ]
        : [
            { h: 'EBITDA', f: (r) => m(r.ebitda), money: true },
            { h: '법인세', f: (r) => m(r.tax), money: true },
            { h: 'CFADS', f: (r) => m(r.cfads), money: true },
            { h: '이자', f: (r) => m(r.interest), money: true },
            { h: '원금', f: (r) => m(r.principal), money: true },
            { h: '대출 잔액', f: (r) => m(r.debtBalance), money: true, zero: m(res.debt) },
            { h: '프로젝트 CF', f: (r) => m(r.projectCf), money: true, zero: m(-res.capex) },
            { h: '자기자본 CF', f: (r) => m(r.equityCf), money: true, zero: m(-res.equity) },
            { h: '누적', f: (r) => m(r.equityCum), money: true, zero: m(-res.equity) },
          ];
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] text-small">
        <thead className="bg-slate-50 text-slate-600">
          <tr>
            <Th dense left>연차</Th>
            {cols.map((c) => (
              <Th key={c.h} dense money={c.money}>
                {c.h}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          <tr className="text-slate-600">
            <Td dense left tight className="py-1.5">
              0 <span className={TEXT.meta}>투자</span>
            </Td>
            {cols.map((c) => (
              <Td key={c.h} dense money={c.money} num={!c.money} tight className="py-1.5">
                {c.zero ?? ''}
              </Td>
            ))}
          </tr>
          {res.rows.map((r) => (
            <tr key={r.year} className={r.inverterReplace ? 'bg-amber-50' : ''}>
              <Td dense left tight className="whitespace-nowrap py-1.5">
                {r.year}
                {r.inverterReplace ? <span className={`ml-1.5 ${TEXT.meta}`}>인버터 교체</span> : null}
              </Td>
              {cols.map((c) => (
                <Td key={c.h} dense money={c.money} num={!c.money} tight className="py-1.5">
                  {c.f(r)}
                </Td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
