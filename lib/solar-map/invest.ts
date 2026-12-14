// 5단계 투자분석 — 연도별 손익·현금흐름, 대출, 법인세, 지표, 민감도
import { type CostConfig, type CostResult, type Quantities, computeCosts } from './costs';

export interface InvestConfig {
  years: number;
  /** NPV 할인율 % */
  discountRate: number;
  /** 연 효율저하 % */
  degradation: number;
  /** SMP·REC 단가 상승률 %/년 (현물 판매일 때만) */
  smpEscalation: number;
  recEscalation: number;
  financing: {
    mode: 'equity' | 'pf';
    /** 대출 비율 % (총투자비 대비) */
    debtRatio: number;
    /** 금리 %/년 */
    rate: number;
    /** 대출 기간(년, 거치 포함) */
    tenor: number;
    /** 거치 기간(년) — 이자만 */
    grace: number;
    method: 'annuity' | 'equalPrincipal';
    /** 취급수수료 % (대출액 대비, 착공 시) */
    feePct: number;
  };
  tax: { enabled: boolean };
}

export function defaultInvest(): InvestConfig {
  return {
    years: 20,
    discountRate: 6,
    degradation: 0.5,
    smpEscalation: 0,
    recEscalation: 0,
    financing: { mode: 'pf', debtRatio: 70, rate: 5.5, tenor: 15, grace: 1, method: 'annuity', feePct: 1 },
    tax: { enabled: true },
  };
}

export interface RevenueInput {
  /** 1년차 발전량 kWh */
  kwhY1: number;
  saleMode: 'fixed' | 'spot';
  /** 고정가격 (SMP+1REC, 원/kWh) */
  fixedPrice: number;
  smp: number;
  /** REC 원/REC */
  recPrice: number;
  weight: number;
}

/** 2026년 이후 개시 사업연도 법인세 + 지방소득세(10%) 합산 누진세율 */
export const TAX_BRACKETS: [number, number][] = [
  [2e8, 0.11],
  [200e8, 0.22],
  [3000e8, 0.242],
  [Infinity, 0.275],
];
export function corporateTax(taxable: number): number {
  if (taxable <= 0) return 0;
  let prev = 0,
    tax = 0;
  for (const [upto, r] of TAX_BRACKETS) {
    const part = Math.min(taxable, upto) - prev;
    if (part <= 0) break;
    tax += part * r;
    prev = upto;
  }
  return tax;
}

export interface YearRow {
  year: number;
  kwh: number;
  price: number;
  revSmp: number;
  revRec: number;
  revenue: number;
  opex: number;
  lease: number;
  inverterReplace: number;
  ebitda: number;
  depreciation: number;
  interest: number;
  principal: number;
  debtBalance: number;
  taxableIncome: number;
  tax: number;
  netIncome: number;
  /** 대출 상환 전 현금흐름(세후, 레버리지 기준 세금) */
  cfads: number;
  dscr: number | null;
  /** 프로젝트(무차입) 세후 현금흐름 */
  projectCf: number;
  /** 자기자본 현금흐름 */
  equityCf: number;
  equityCum: number;
  projectCum: number;
}

export interface InvestResult {
  costs: CostResult;
  rows: YearRow[];
  capex: number;
  debt: number;
  fee: number;
  equity: number;
  terminalLand: number;
  projectIrr: number | null;
  equityIrr: number | null;
  npv: number;
  equityNpv: number;
  projectPayback: number | null;
  equityPayback: number | null;
  minDscr: number | null;
  avgDscr: number | null;
  /** 균등화발전원가 원/kWh (세전, 할인율 적용) */
  lcoe: number;
  revenueY1: number;
  totalNet: number;
}

export function irr(cash: number[]): number | null {
  const npvAt = (r: number) => cash.reduce((s, c, i) => s + c / (1 + r) ** i, 0);
  if (!cash.some((c) => c > 0) || !cash.some((c) => c < 0)) return null;
  let lo = -0.99,
    hi = 2;
  if (npvAt(lo) * npvAt(hi) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (npvAt(lo) * npvAt(mid) <= 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

export function npv(rate: number, cash: number[]): number {
  return cash.reduce((s, c, i) => s + c / (1 + rate) ** i, 0);
}

function payback(cash: number[]): number | null {
  let cum = cash[0];
  for (let y = 1; y < cash.length; y++) {
    const next = cum + cash[y];
    if (next >= 0 && cash[y] > 0) return y - 1 + -cum / cash[y];
    cum = next;
  }
  return null;
}

/** 원리금 상환 스케줄 */
export function debtSchedule(debt: number, f: InvestConfig['financing'], years: number): { interest: number[]; principal: number[]; balance: number[] } {
  const interest: number[] = [],
    principal: number[] = [],
    balance: number[] = [];
  let bal = debt;
  const r = f.rate / 100;
  const amortYears = Math.max(1, f.tenor - f.grace);
  const annuity = r > 0 ? (debt * r) / (1 - (1 + r) ** -amortYears) : debt / amortYears;
  for (let y = 1; y <= years; y++) {
    const i = bal * r;
    let p = 0;
    if (y > f.grace && y <= f.tenor && bal > 0) {
      p = f.method === 'annuity' ? annuity - i : debt / amortYears;
      p = Math.min(p, bal);
    }
    bal -= p;
    interest.push(i);
    principal.push(p);
    balance.push(bal);
  }
  return { interest, principal, balance };
}

export interface Adjust {
  capex?: number;
  kwh?: number;
  price?: number;
  opex?: number;
  rateDelta?: number;
}

export function runInvestment(opts: { revenue: RevenueInput; cost: CostConfig; q: Quantities; inv: InvestConfig; adjust?: Adjust }): InvestResult {
  const { revenue: rv, cost, q, inv } = opts;
  const adj = opts.adjust ?? {};
  const N = Math.max(1, Math.round(inv.years));
  const kwhY1 = rv.kwhY1 * (adj.kwh ?? 1);
  const priceMul = adj.price ?? 1;

  const priceAt = (y: number) => {
    if (rv.saleMode === 'fixed') {
      const recPart = rv.fixedPrice - rv.smp;
      return { smp: rv.smp * priceMul, rec: recPart * rv.weight * priceMul };
    }
    return {
      smp: rv.smp * (1 + inv.smpEscalation / 100) ** (y - 1) * priceMul,
      rec: (rv.recPrice / 1000) * rv.weight * (1 + inv.recEscalation / 100) ** (y - 1) * priceMul,
    };
  };
  const p1 = priceAt(1);
  const revenueY1 = kwhY1 * (p1.smp + p1.rec);
  const costs = computeCosts(cost, q, revenueY1);
  const capexMul = adj.capex ?? 1;
  const capex = costs.totalCapex * capexMul;
  const landBasis = (costs.landPurchase + costs.landTax) * capexMul;
  const depGroups = costs.depreciation.map((d) => ({ ...d, amount: d.amount * capexMul }));

  const pf = inv.financing.mode === 'pf';
  const fin = { ...inv.financing, rate: Math.max(0, inv.financing.rate + (adj.rateDelta ?? 0)) };
  const debt = pf ? (capex * fin.debtRatio) / 100 : 0;
  const fee = pf ? (debt * fin.feePct) / 100 : 0;
  const equity = capex - debt + fee;
  const sched = debtSchedule(debt, fin, N);
  const terminalLand = cost.land.mode === 'buy' && cost.land.residual ? costs.landPurchase * capexMul * (1 + cost.land.landGrowthPct / 100) ** N : 0;

  const rows: YearRow[] = [];
  let lossLev = 0,
    lossUnlev = 0;
  let eqCum = -equity,
    prCum = -capex;
  for (let y = 1; y <= N; y++) {
    const kwh = kwhY1 * (1 - inv.degradation / 100) ** (y - 1);
    const p = priceAt(y);
    const revSmp = kwh * p.smp,
      revRec = kwh * p.rec;
    const revenue = revSmp + revRec;
    const opexBase = costs.opexY1 * (1 + cost.opexEscalationPct / 100) ** (y - 1) * (adj.opex ?? 1);
    const lease =
      cost.land.mode !== 'lease'
        ? 0
        : cost.land.leaseBasis === 'revenuePct'
          ? (revenue * cost.land.leaseRate) / 100
          : costs.leaseY1 * (1 + cost.land.leaseEscalationPct / 100) ** (y - 1);
    const inverterReplace = cost.inverterReplace.enabled && y === cost.inverterReplace.year ? (costs.inverterCost * cost.inverterReplace.pctOfInverter) / 100 : 0;
    const opex = opexBase + inverterReplace;
    const ebitda = revenue - opex - lease;
    const depreciation = depGroups.reduce((s, d) => s + (y <= d.life ? d.amount / d.life : 0), 0);
    const interest = sched.interest[y - 1];
    const principal = sched.principal[y - 1];
    const feeExp = y === 1 ? fee : 0;

    let tax = 0,
      taxUnlev = 0,
      taxable = 0;
    if (inv.tax.enabled) {
      // 레버리지 기준 (이자·수수료 손금), 결손금 이월
      const pre = ebitda - depreciation - interest - feeExp;
      if (pre < 0) {
        lossLev += -pre;
        taxable = 0;
      } else {
        const use = Math.min(lossLev, pre);
        lossLev -= use;
        taxable = pre - use;
      }
      tax = corporateTax(taxable);
      // 무차입 기준
      const preU = ebitda - depreciation;
      let taxableU = 0;
      if (preU < 0) lossUnlev += -preU;
      else {
        const use = Math.min(lossUnlev, preU);
        lossUnlev -= use;
        taxableU = preU - use;
      }
      taxUnlev = corporateTax(taxableU);
    } else taxable = ebitda - depreciation - interest - feeExp;

    const netIncome = ebitda - depreciation - interest - feeExp - tax;
    const cfads = ebitda - tax;
    const ds = interest + principal;
    const terminal = y === N ? terminalLand : 0;
    const projectCf = ebitda - taxUnlev + terminal;
    const equityCf = cfads - ds + terminal;
    eqCum += equityCf;
    prCum += projectCf;
    rows.push({
      year: y,
      kwh,
      price: p.smp + p.rec,
      revSmp,
      revRec,
      revenue,
      opex,
      lease,
      inverterReplace,
      ebitda,
      depreciation,
      interest,
      principal,
      debtBalance: sched.balance[y - 1],
      taxableIncome: taxable,
      tax,
      netIncome,
      cfads,
      dscr: ds > 0 ? cfads / ds : null,
      projectCf,
      equityCf,
      equityCum: eqCum,
      projectCum: prCum,
    });
  }

  const projectCash = [-capex, ...rows.map((r) => r.projectCf)];
  const equityCash = [-equity, ...rows.map((r) => r.equityCf)];
  const dscrs = rows.map((r) => r.dscr).filter((d): d is number => d != null);
  const dr = inv.discountRate / 100;
  const pvCost = capex - landBasis + rows.reduce((s, r, i) => s + (r.opex + r.lease) / (1 + dr) ** (i + 1), 0);
  const pvKwh = rows.reduce((s, r, i) => s + r.kwh / (1 + dr) ** (i + 1), 0);
  return {
    costs,
    rows,
    capex,
    debt,
    fee,
    equity,
    terminalLand,
    projectIrr: irr(projectCash),
    equityIrr: pf ? irr(equityCash) : irr(projectCash),
    npv: npv(dr, projectCash),
    equityNpv: npv(dr, equityCash),
    projectPayback: payback(projectCash),
    equityPayback: payback(equityCash),
    minDscr: dscrs.length ? Math.min(...dscrs) : null,
    avgDscr: dscrs.length ? dscrs.reduce((a, b) => a + b, 0) / dscrs.length : null,
    lcoe: pvKwh > 0 ? pvCost / pvKwh : 0,
    revenueY1,
    totalNet: projectCash.reduce((a, b) => a + b, 0),
  };
}

export interface SensitivityRow {
  key: string;
  label: string;
  low: number | null;
  high: number | null;
  lowLabel: string;
  highLabel: string;
}

/** 토네이도 민감도 — 변수 ±step 일 때 지표(IRR) */
export function sensitivity(base: Parameters<typeof runInvestment>[0], step = 0.1, metric: 'project' | 'equity' = 'project'): { base: number | null; rows: SensitivityRow[] } {
  const pick = (r: InvestResult) => (metric === 'equity' ? r.equityIrr : r.projectIrr);
  const run = (adjust: Adjust) => pick(runInvestment({ ...base, adjust }));
  const pct = `${Math.round(step * 100)}%`;
  const rows: SensitivityRow[] = [
    { key: 'kwh', label: '발전량', low: run({ kwh: 1 - step }), high: run({ kwh: 1 + step }), lowLabel: `-${pct}`, highLabel: `+${pct}` },
    { key: 'price', label: '판매단가', low: run({ price: 1 - step }), high: run({ price: 1 + step }), lowLabel: `-${pct}`, highLabel: `+${pct}` },
    { key: 'capex', label: '총투자비', low: run({ capex: 1 + step }), high: run({ capex: 1 - step }), lowLabel: `+${pct}`, highLabel: `-${pct}` },
    { key: 'opex', label: '운영비', low: run({ opex: 1 + step }), high: run({ opex: 1 - step }), lowLabel: `+${pct}`, highLabel: `-${pct}` },
  ];
  if (metric === 'equity' && base.inv.financing.mode === 'pf') rows.push({ key: 'rate', label: '대출금리', low: run({ rateDelta: 1 }), high: run({ rateDelta: -1 }), lowLabel: '+1%p', highLabel: '-1%p' });
  rows.sort((a, b) => Math.abs((b.high ?? 0) - (b.low ?? 0)) - Math.abs((a.high ?? 0) - (a.low ?? 0)));
  return { base: pick(runInvestment(base)), rows };
}

export function rowsToCsv(rows: YearRow[]): string {
  const head = ['연차', '발전량(kWh)', '단가(원/kWh)', 'SMP매출', 'REC매출', '매출', '운영비', '임대료', 'EBITDA', '감가상각', '이자', '원금상환', '대출잔액', '과세표준', '법인세', '당기순이익', 'DSCR', '프로젝트CF', '자기자본CF', '자기자본누적'];
  const fmt = (v: number | null) => (v == null ? '' : Math.round(v).toString());
  const lines = rows.map((r) =>
    [r.year, fmt(r.kwh), r.price.toFixed(2), fmt(r.revSmp), fmt(r.revRec), fmt(r.revenue), fmt(r.opex), fmt(r.lease), fmt(r.ebitda), fmt(r.depreciation), fmt(r.interest), fmt(r.principal), fmt(r.debtBalance), fmt(r.taxableIncome), fmt(r.tax), fmt(r.netIncome), r.dscr == null ? '' : r.dscr.toFixed(2), fmt(r.projectCf), fmt(r.equityCf), fmt(r.equityCum)].join(','),
  );
  return '﻿' + [head.join(','), ...lines].join('\n');
}

/** 기존 computeCosts 재노출 (화면에서 직접 쓰기 위해) */
export { computeCosts };
