'use client';

/**
 * 「4 비용」 — 투자비(CAPEX) · 운영비(OPEX) · 토지 · 계통연계 · 자금조달. 물량(용량 · 모듈 · 면적 · 둘레)은 배치에서 들어오고 단가만 사람이 고친다.
 * ★처음 단가는 가정치다★ — 한백 단가로 고쳐 「이 브라우저에 저장」하면 같은 부지 유형을 고를 때 그 값으로 연다(서버에는 아무것도 안 남긴다).
 * 다른 사람과 나눌 때는 JSON 으로 받아 건넨다. 저장본은 restoreCosts 가 칸마다 보고 되살린다.
 */
import { useRef, useState } from 'react';
import { Btn, Clear, Err, FIELD_CELL_BASE, Note, Saved, TEXT } from '@/components/ui';
import {
  BASIS,
  CAPEX_CATEGORIES,
  defaultCosts,
  newId,
  restoreCosts,
  safetyCost,
  type CapexItem,
  type CostConfig,
  type CostResult,
  type OpexItem,
  type QtyBasis,
  type Quantities,
} from '@/lib/solar-map/costs';
import { won } from '@/lib/solar-map/finance';
import type { InvestConfig } from '@/lib/solar-map/invest';
import { SITE_TYPES, type SiteType } from '@/lib/solar-map/layout';
import { Block, Check, Field, KV, NumInput, Pick, Stat, download, fmt } from './fields';

const PRESET_KEY = (t: SiteType) => `hb-feasibility-cost:${t}`;

/** 이 브라우저에 저장해 둔 그 유형의 단가 — 없거나 깨졌으면 null */
export function loadPreset(t: SiteType): CostConfig | null {
  try {
    const s = localStorage.getItem(PRESET_KEY(t));
    return s ? restoreCosts(JSON.parse(s), t) : null;
  } catch {
    return null;
  }
}

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export default function CostPanel({
  siteType,
  cost,
  setCost,
  inv,
  setInv,
  q,
  res,
  jigaAvg,
}: {
  siteType: SiteType;
  cost: CostConfig;
  setCost: (f: (c: CostConfig) => CostConfig) => void;
  inv: InvestConfig;
  setInv: (f: (c: InvestConfig) => InvestConfig) => void;
  q: Quantities;
  res: CostResult;
  jigaAvg: number | null;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [done, setDone] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const setLand = <K extends keyof CostConfig['land']>(k: K, v: CostConfig['land'][K]) => setCost((c) => ({ ...c, land: { ...c.land, [k]: v } }));
  const setGrid = <K extends keyof CostConfig['grid']>(k: K, v: CostConfig['grid'][K]) => setCost((c) => ({ ...c, grid: { ...c.grid, [k]: v } }));
  const setFin = <K extends keyof InvestConfig['financing']>(k: K, v: InvestConfig['financing'][K]) =>
    setInv((c) => ({ ...c, financing: { ...c.financing, [k]: v } }));
  const updCapex = (id: string, patch: Partial<CapexItem>) => setCost((c) => ({ ...c, capex: c.capex.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const updOpex = (id: string, patch: Partial<OpexItem>) => setCost((c) => ({ ...c, opex: c.opex.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  // kW 당 금액 — 모듈을 깔기 전(0kW)에는 나눌 것이 없다
  const perKw = (v: number) => (q.kwp > 0 ? `${fmt(v / q.kwp / 10000, 1)}만원/kW` : '배치 전 — kW당 해당없음');
  const typeLabel = SITE_TYPES.find((t) => t.key === siteType)?.label ?? siteType;

  const say = (ok: string | null, bad: string | null) => {
    setDone(ok);
    setErr(bad);
  };
  const savePreset = () => {
    try {
      localStorage.setItem(PRESET_KEY(siteType), JSON.stringify(cost));
      say(`${typeLabel} 단가를 이 브라우저에 저장함 · ${hhmm(new Date())}`, null);
    } catch {
      say(null, '이 브라우저에 저장하지 못했습니다 — JSON 받기로 보관');
    }
  };
  const importJson = async (f: File) => {
    try {
      const c = restoreCosts(JSON.parse(await f.text()), siteType);
      if (!c) throw new Error('단가 목록 없음');
      setCost(() => c);
      say(`「${f.name}」 단가를 불러옴`, null);
    } catch (e) {
      say(null, `단가 파일이 아닙니다 — ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const leaseY1 = res.leaseY1;
  const fin = inv.financing;
  // 빚은 분석 기간 안에 다 갚는다고 센다(lib/solar-map/invest debtSchedule) — 그 자리를 칸 밑에 적는다
  const tenorPast = fin.tenor > inv.years;
  const graceAll = fin.grace >= fin.tenor;

  return (
    <>
      <Block
        title="비용"
        meta="단가 가정치 · VAT 별도"
        action={
          <>
            <Btn kind="quiet" size="sm" onClick={savePreset}>
              이 브라우저에 저장
            </Btn>
            <Btn kind="quiet" size="sm" onClick={() => download(`한백_사업성_단가_${typeLabel}.json`, JSON.stringify({ siteType, cost }, null, 2), 'application/json')}>
              JSON 받기
            </Btn>
            <Btn kind="quiet" size="sm" onClick={() => fileRef.current?.click()}>
              JSON 불러오기
            </Btn>
            <Btn
              kind="quiet"
              size="sm"
              onClick={() => {
                setCost(() => defaultCosts(siteType));
                say(`${typeLabel} 처음 단가로 되돌림`, null);
              }}
            >
              처음 단가로
            </Btn>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importJson(f);
                e.target.value = '';
              }}
            />
          </>
        }
      >
        {(done || err) && (
          <p className="-mt-1">
            {done && <Saved>{done}</Saved>}
            <Err>{err}</Err>
          </p>
        )}
        <div className="grid grid-cols-3 gap-2">
          <Stat label="총투자비" value={won(res.totalCapex)} sub={perKw(res.totalCapex)} />
          <Stat label="EPC 공사비" value={won(res.epc)} sub={perKw(res.epc)} />
          <Stat label="1년차 운영비" value={won(res.opexY1 + leaseY1)} sub={leaseY1 ? `임대료 ${won(leaseY1)} 포함` : '임대료 없음'} />
        </div>
      </Block>

      <Block title="분석 가정">
        <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3">
          <Field label="분석 기간 (년)">
            <NumInput label="분석 기간" value={inv.years} min={1} max={40} int onChange={(v) => setInv((c) => ({ ...c, years: v }))} />
          </Field>
          <Field label="할인율 (%)">
            <NumInput label="할인율" value={inv.discountRate} min={0} max={30} onChange={(v) => setInv((c) => ({ ...c, discountRate: v }))} />
          </Field>
          <Field label="효율 저하 (%/년)">
            <NumInput label="효율 저하" value={inv.degradation} min={0} max={5} onChange={(v) => setInv((c) => ({ ...c, degradation: v }))} />
          </Field>
          <Field label="SMP 상승률 (%/년)" hint="SMP 로 파는 해 · 계약시장은 계약 기간 뒤">
            <NumInput label="SMP 상승률" value={inv.smpEscalation} min={-20} max={20} onChange={(v) => setInv((c) => ({ ...c, smpEscalation: v }))} />
          </Field>
          <Field label="REC 상승률 (%/년)" hint="기존 RPS 현물만">
            <NumInput label="REC 상승률" value={inv.recEscalation} min={-20} max={20} onChange={(v) => setInv((c) => ({ ...c, recEscalation: v }))} />
          </Field>
          <Field label="운영비 물가 (%/년)">
            <NumInput label="운영비 물가" value={cost.opexEscalationPct} min={-10} max={20} onChange={(v) => setCost((c) => ({ ...c, opexEscalationPct: v }))} />
          </Field>
        </div>
      </Block>

      <Block title="자금조달 · 세금">
        <Pick
          label="자금조달"
          value={fin.mode}
          onPick={(v) => setFin('mode', v)}
          options={[
            { value: 'equity', label: '자기자본 100%' },
            { value: 'pf', label: 'PF 대출' },
          ]}
        />
        {fin.mode === 'pf' && (
          <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3">
            <Field label="대출 비율 (%)" hint="총투자비 대비">
              <NumInput label="대출 비율" value={fin.debtRatio} min={0} max={100} onChange={(v) => setFin('debtRatio', v)} />
            </Field>
            <Field label="금리 (%/년)">
              <NumInput label="금리" value={fin.rate} min={0} max={30} onChange={(v) => setFin('rate', v)} />
            </Field>
            <Field label="취급 수수료 (%)">
              <NumInput label="취급 수수료" value={fin.feePct} min={0} max={10} onChange={(v) => setFin('feePct', v)} />
            </Field>
            <Field
              label="대출 기간 (년)"
              hint={tenorPast ? <span className="text-amber-900">분석 {inv.years}년 넘음 — 남은 잔액은 {inv.years}년차에 한 번에 갚음</span> : '거치 포함'}
            >
              <NumInput label="대출 기간" value={fin.tenor} min={1} max={40} int onChange={(v) => setFin('tenor', v)} />
            </Field>
            <Field label="거치 (년)" hint={graceAll ? <span className="text-amber-900">대출 기간 이상 — {fin.tenor}년차에 한 번에 갚음</span> : undefined}>
              <NumInput label="거치" value={fin.grace} min={0} max={10} int onChange={(v) => setFin('grace', v)} />
            </Field>
            <Field label="상환 방식">
              <Pick
                label="상환 방식"
                value={fin.method}
                onPick={(v) => setFin('method', v)}
                options={[
                  { value: 'annuity', label: '원리금 균등' },
                  { value: 'equalPrincipal', label: '원금 균등' },
                ]}
              />
            </Field>
          </div>
        )}
        <Check
          on={inv.tax.enabled}
          onChange={(v) => setInv((c) => ({ ...c, tax: { enabled: v } }))}
          label="법인세 · 감가상각 반영"
          hint="2026 사업연도부터의 세율(지방세 포함) 2억 이하 11% · 200억 이하 22% · 3,000억 이하 24.2% · 넘으면 27.5% · 결손금 이월공제 — 끄면 세전 IRR"
        />
      </Block>

      <Block title="토지">
        <Pick
          label="토지"
          value={cost.land.mode}
          onPick={(v) => {
            setLand('mode', v);
            if (v === 'buy' && !cost.land.buyPricePerM2 && jigaAvg) setLand('buyPricePerM2', Math.round(jigaAvg));
          }}
          options={[
            { value: 'lease', label: '임대' },
            { value: 'buy', label: '매입' },
            { value: 'none', label: '자가 · 비용 없음' },
          ]}
        />
        {cost.land.mode === 'buy' && (
          <>
            <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3">
              <Field label="매입 단가 (원/㎡)" hint={jigaAvg ? `공시지가 평균 ${fmt(jigaAvg)}원/㎡` : '공시지가 — 필지를 고르면'}>
                <NumInput label="매입 단가" value={cost.land.buyPricePerM2} min={0} max={1e9} onChange={(v) => setLand('buyPricePerM2', v)} />
              </Field>
              <Field label="취득세 등 (%)">
                <NumInput label="취득세 등" value={cost.land.acquisitionTaxPct} min={0} max={30} onChange={(v) => setLand('acquisitionTaxPct', v)} />
              </Field>
              <Field label="지가 상승률 (%/년)">
                <NumInput label="지가 상승률" value={cost.land.landGrowthPct} min={-20} max={30} onChange={(v) => setLand('landGrowthPct', v)} />
              </Field>
            </div>
            <Check on={cost.land.residual} onChange={(v) => setLand('residual', v)} label="사업이 끝나면 토지 가치 회수" hint="끄면 매입비를 매몰비용으로 — IRR 이 크게 낮아진다" />
            <KV
              rows={[
                [`부지 ${fmt(q.landArea)}㎡ × ${fmt(cost.land.buyPricePerM2)}원`, won(res.landPurchase)],
                ['취득세 등', won(res.landTax)],
              ]}
            />
          </>
        )}
        {cost.land.mode === 'lease' && (
          <>
            <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3">
              <Field label="임대료 기준">
                <Pick
                  label="임대료 기준"
                  value={cost.land.leaseBasis}
                  onPick={(v) => setLand('leaseBasis', v)}
                  options={[
                    { value: 'perM2', label: '㎡당' },
                    { value: 'perKw', label: 'kW당' },
                    { value: 'revenuePct', label: '매출의 %' },
                  ]}
                />
              </Field>
              <Field
                label={cost.land.leaseBasis === 'revenuePct' ? '매출 대비 (%)' : cost.land.leaseBasis === 'perM2' ? '원/㎡ · 년' : '원/kW · 년'}
                hint={cost.land.leaseBasis === 'perM2' ? `평당 약 ${fmt(cost.land.leaseRate * 3.3058)}원 · 년` : undefined}
              >
                <NumInput
                  label="임대료"
                  value={cost.land.leaseRate}
                  min={0}
                  max={cost.land.leaseBasis === 'revenuePct' ? 100 : 1e9}
                  onChange={(v) => setLand('leaseRate', v)}
                />
              </Field>
              <Field label="인상률 (%/년)">
                <NumInput label="임대료 인상률" value={cost.land.leaseEscalationPct} min={-20} max={30} onChange={(v) => setLand('leaseEscalationPct', v)} />
              </Field>
            </div>
            <KV rows={[['1년차 임대료', won(leaseY1)]]} />
          </>
        )}
      </Block>

      <Block title="계통연계">
        <Pick
          label="계통연계비"
          value={cost.grid.mode}
          onPick={(v) => setGrid('mode', v)}
          options={[
            { value: 'estimate', label: '거리로 어림' },
            { value: 'manual', label: '금액 직접' },
          ]}
        />
        {cost.grid.mode === 'estimate' ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3">
            <Field label="연계 거리 (km)">
              <NumInput label="연계 거리" value={cost.grid.distanceKm} min={0} max={100} onChange={(v) => setGrid('distanceKm', v)} />
            </Field>
            <Field label="선로 단가 (만원/km)">
              <NumInput label="선로 단가" value={cost.grid.perKm / 10000} min={0} max={1e6} onChange={(v) => setGrid('perKm', v * 10000)} />
            </Field>
            <Field label="기본 (만원)" hint="개폐기 · 계량 등">
              <NumInput label="기본 비용" value={cost.grid.base / 10000} min={0} max={1e6} onChange={(v) => setGrid('base', v * 10000)} />
            </Field>
          </div>
        ) : (
          <Field label="계통연계비 (만원)" hint="한전 공사비 안내의 금액">
            <NumInput label="계통연계비" value={cost.grid.manual / 10000} min={0} max={1e7} width="w-40" onChange={(v) => setGrid('manual', v * 10000)} />
          </Field>
        )}
        <KV rows={[['계통연계비', `${won(res.grid)} · ${cost.grid.life}년 상각`]]} />
      </Block>

      <Block title="투자비 (CAPEX)" meta={won(res.totalCapex)}>
        {CAPEX_CATEGORIES.map((cat) => {
          const lines = res.capexLines.filter((l) => l.item.category === cat.key);
          return (
            <div key={cat.key} className="space-y-1.5">
              <p className="flex items-baseline justify-between gap-2">
                <span className={TEXT.label}>{cat.label}</span>
                <span className="text-small font-bold tabular-nums text-slate-700">{won(res.byCategory[cat.key])}</span>
              </p>
              <ItemTable
                lines={lines.map((l) => ({ id: l.item.id, label: l.item.label, basis: l.item.basis, rate: l.item.rate, qty: l.qty, amount: l.amount, life: l.item.life }))}
                onLabel={(id, v) => updCapex(id, { label: v })}
                onRate={(id, v) => updCapex(id, { rate: v })}
                onBasis={(id, v) => updCapex(id, { basis: v })}
                onLife={(id, v) => updCapex(id, { life: v })}
                onRemove={(id) => setCost((c) => ({ ...c, capex: c.capex.filter((x) => x.id !== id) }))}
              />
              <Btn
                kind="quiet"
                size="sm"
                onClick={() =>
                  setCost((c) => ({ ...c, capex: [...c.capex, { id: newId(), category: cat.key, label: '새 항목', basis: 'kwp', rate: 0, life: 16, custom: true }] }))
                }
              >
                ＋ {cat.label} 항목 더하기
              </Btn>
            </div>
          );
        })}
        <KV
          rows={[
            ['직접비', won(res.direct)],
            [
              '일반관리비',
              <span key="oh" className="inline-flex items-center gap-2">
                <NumInput label="일반관리비 비율" value={cost.overheadPct} min={0} max={50} unit="%" cell width="w-16" onChange={(v) => setCost((c) => ({ ...c, overheadPct: v }))} />
                <span className="w-24 text-right">{won(res.overhead)}</span>
              </span>,
            ],
            [
              '이윤(EPC 마진)',
              <span key="mg" className="inline-flex items-center gap-2">
                <NumInput label="이윤 비율" value={cost.marginPct} min={0} max={50} unit="%" cell width="w-16" onChange={(v) => setCost((c) => ({ ...c, marginPct: v }))} />
                <span className="w-24 text-right">{won(res.margin)}</span>
              </span>,
            ],
            ['EPC 공사비', won(res.epc)],
            ['계통연계', won(res.grid)],
            res.landPurchase > 0 && ['토지 매입 · 취득세', won(res.landPurchase + res.landTax)],
            ['총투자비', <span key="tc" className="font-black">{won(res.totalCapex)}</span>],
          ]}
        />
        <Field
          label="DC/AC 비"
          hint={`인버터 ${fmt(q.kwac)}kW · 모듈 ${fmt(q.modules)}장 · 설치 구역 ${fmt(q.siteArea)}㎡ · 둘레 ${fmt(q.perimeter)}m${q.steepArea ? ` · 정지 ${fmt(q.steepArea)}㎡` : ''}`}
        >
          <NumInput label="DC/AC 비" value={cost.dcAcRatio} min={0.5} max={2} width="w-24" onChange={(v) => setCost((c) => ({ ...c, dcAcRatio: v }))} />
        </Field>
      </Block>

      <Block title="운영비 (OPEX)" meta={`1년차 ${won(res.opexY1 + leaseY1)}`}>
        <ItemTable
          lines={res.opexLines.map((l) => ({ id: l.item.id, label: l.item.label, basis: l.item.basis, rate: l.item.rate, qty: l.qty, amount: l.amount }))}
          onLabel={(id, v) => updOpex(id, { label: v })}
          onRate={(id, v) => updOpex(id, { rate: v })}
          onBasis={(id, v) => updOpex(id, { basis: v })}
          onRemove={(id) => setCost((c) => ({ ...c, opex: c.opex.filter((x) => x.id !== id) }))}
        />
        <Btn kind="quiet" size="sm" onClick={() => setCost((c) => ({ ...c, opex: [...c.opex, { id: newId('o'), label: '새 항목', basis: 'kwp', rate: 0, custom: true }] }))}>
          ＋ 운영비 항목 더하기
        </Btn>
        {q.kwp >= 1000 && cost.opex.some((o) => o.id === 'safety' && o.rate < safetyCost(q.kwp)) && (
          <Note tone="warn">1MW 이상은 전기안전관리자 선임 대상 — 연 {won(safetyCost(q.kwp))} 수준</Note>
        )}
        <Check
          on={cost.inverterReplace.enabled}
          onChange={(v) => setCost((c) => ({ ...c, inverterReplace: { ...c.inverterReplace, enabled: v } }))}
          label="인버터 교체비"
          hint="정한 연차의 운영비에 인버터 비용의 일부를 더한다"
        />
        {cost.inverterReplace.enabled && (
          <div className="grid grid-cols-2 gap-x-3 gap-y-3">
            <Field label="교체 연차">
              <NumInput
                label="교체 연차"
                value={cost.inverterReplace.year}
                min={1}
                max={40}
                int
                onChange={(v) => setCost((c) => ({ ...c, inverterReplace: { ...c.inverterReplace, year: v } }))}
              />
            </Field>
            <Field label="인버터 비용 대비 (%)" hint={won((res.inverterCost * cost.inverterReplace.pctOfInverter) / 100)}>
              <NumInput
                label="인버터 비용 대비"
                value={cost.inverterReplace.pctOfInverter}
                min={0}
                max={200}
                onChange={(v) => setCost((c) => ({ ...c, inverterReplace: { ...c.inverterReplace, pctOfInverter: v } }))}
              />
            </Field>
          </div>
        )}
      </Block>
    </>
  );
}

interface LineView {
  id: string;
  label: string;
  basis: QtyBasis;
  rate: number;
  qty: number;
  amount: number;
  life?: number;
}

/** 항목 줄 — 이름 · 수량 기준 · 단가 · 상각 연수를 칸에서 고친다(표의 칸은 늘 열린 칸 — 화면 규칙 4 의 예외). 금액은 셈이다 */
/*
 * 항목 표 — 입력 칸이 한 줄에 다섯이라 콘솔 표 칸(Td · px-3)으로는 판 폭(42rem)을 넘는다. 칸 여백만 줄인 맨 칸을 쓰고 정렬은 화면 규칙 13 그대로:
 * 항목은 왼쪽, 단가 · 금액은 오른쪽, 나머지는 가운데. 수량은 고른 기준의 설계 물량이라 고칠 수 없다(기준을 바꾼다).
 */
const ITEM_TH = 'whitespace-nowrap px-1.5 py-2 font-bold';
const ITEM_TD = 'px-1.5 py-1 align-middle';

function ItemTable({
  lines,
  onLabel,
  onRate,
  onBasis,
  onLife,
  onRemove,
}: {
  lines: LineView[];
  onLabel: (id: string, v: string) => void;
  onRate: (id: string, v: number) => void;
  onBasis: (id: string, v: QtyBasis) => void;
  onLife?: (id: string, v: number) => void;
  onRemove: (id: string) => void;
}) {
  if (!lines.length) return <p className={TEXT.meta}>0건</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-small">
        <thead className="bg-slate-50 text-slate-600">
          <tr>
            <th className={`${ITEM_TH} text-left`}>항목</th>
            <th className={`${ITEM_TH} text-center`}>수량 기준</th>
            <th className={`${ITEM_TH} text-center`}>수량</th>
            <th className={`${ITEM_TH} text-right`}>단가(원)</th>
            <th className={`${ITEM_TH} text-right`}>금액</th>
            {onLife && <th className={`${ITEM_TH} text-center`}>상각(년)</th>}
            <th className={ITEM_TH}>
              <span className="sr-only">빼기</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {lines.map((l) => (
            <tr key={l.id}>
              <td className={`${ITEM_TD} text-left`}>
                <input
                  aria-label="항목 이름"
                  value={l.label}
                  maxLength={60}
                  title={l.label}
                  onChange={(e) => onLabel(l.id, e.target.value)}
                  className={`${FIELD_CELL_BASE} w-full min-w-[6rem]`}
                />
              </td>
              <td className={`${ITEM_TD} text-center`}>
                <select
                  aria-label="수량 기준"
                  value={l.basis}
                  onChange={(e) => onBasis(l.id, e.target.value as QtyBasis)}
                  className={`${FIELD_CELL_BASE} w-[7rem]`}
                >
                  {(Object.keys(BASIS) as QtyBasis[]).map((k) => (
                    <option key={k} value={k}>
                      {BASIS[k].label}
                    </option>
                  ))}
                </select>
              </td>
              <td className={`${ITEM_TD} whitespace-nowrap text-center tabular-nums text-slate-700`}>
                {fmt(l.qty, l.basis === 'kwac' || l.basis === 'kwp' ? 1 : 0)} {BASIS[l.basis].unit}
              </td>
              <td className={`${ITEM_TD} text-right`}>
                <NumInput label={`단가 ${BASIS[l.basis].rateUnit}`} value={l.rate} min={0} max={1e10} cell width="w-24" onChange={(v) => onRate(l.id, v)} />
              </td>
              <td className={`${ITEM_TD} whitespace-nowrap text-right font-bold tabular-nums text-slate-900`}>{won(l.amount)}</td>
              {onLife && (
                <td className={`${ITEM_TD} text-center`}>
                  <NumInput label="상각 연수" value={l.life ?? 16} min={1} max={50} int cell width="w-12" onChange={(v) => onLife(l.id, v)} />
                </td>
              )}
              <td className={`${ITEM_TD} whitespace-nowrap text-right`}>
                <Clear size="chip" onClick={() => onRemove(l.id)}>
                  빼기
                </Clear>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
