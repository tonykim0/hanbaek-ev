// 5단계 투자분석 — 연도별 손익·현금흐름, 대출, 법인세, 지표, 민감도
import { type CostConfig, type CostResult, type Quantities, computeCosts } from './costs';
import { priceInYear, type PriceInput } from './finance';

export interface InvestConfig {
  years: number;
  /** NPV 할인율 % */
  discountRate: number;
  /** 연 효율저하 % */
  degradation: number;
  /** SMP 상승률 %/년 — SMP 로 파는 해(계약이 끝난 뒤 · SMP 만 · 기존 RPS) */
  smpEscalation: number;
  /** REC 상승률 %/년 — 기존 RPS 현물만 */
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

/** 매출의 입력 — 판매 단가(finance PriceInput)와 1년차 발전량 */
export type RevenueInput = PriceInput & {
  /** 1년차 발전량 kWh */
  kwhY1: number;
};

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
  /** 계약시장 매출(계약 단가 + 우대가격) */
  revContract: number;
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

/**
 * 내부수익률 — NPV 가 0 이 되는 할인율. ★NPV 가 줄어드는 쪽으로 0 을 지나는 가장 낮은 율★을 찾는다(투자 → 회수의 IRR).
 * 그전에는 −99% · 200% 두 끝만 견줘 마지막 현금흐름이 음수면(마지막 해 일시 상환 · 현물 단가가 떨어지는 긴 분석) 두 끝의 부호가 같아
 * 멀쩡한 IRR 도 비었다 — 낮은 끝에서는 할인 계수가 0.01^i 라 NPV 가 마지막 현금흐름의 부호를 따른다. 그래서 율을 촘촘히 훑어 부호가
 * 바뀌는 칸을 찾고 그 칸만 반으로 가른다.
 */
export function irr(cash: number[]): number | null {
  const npvAt = (r: number) => cash.reduce((s, c, i) => s + c / (1 + r) ** i, 0);
  if (!cash.some((c) => c > 0) || !cash.some((c) => c < 0)) return null;
  let prevR = -0.99;
  let prevV = npvAt(prevR);
  for (const r of IRR_GRID) {
    const v = npvAt(r);
    if (prevV > 0 && v <= 0) {
      let lo = prevR,
        hi = r;
      for (let i = 0; i < 100; i++) {
        const mid = (lo + hi) / 2;
        if (npvAt(mid) > 0) lo = mid;
        else hi = mid;
      }
      const root = (lo + hi) / 2;
      // 할인 없이도 돈이 안 돌아오는데(합 < 0) 양의 IRR 이 나오는 것은 뒤에 큰 지출이 있는 흐름의 둘째 근이다 — 그 율 밑의 어느 율에서도
      // 이득이 아니다(분석 기간이 대출 기간보다 짧아 마지막 해에 잔액을 한꺼번에 갚을 때 19% 처럼 보였다). 「셀 수 없음」으로 둔다
      if (root > 0 && cash.reduce((a, c) => a + c, 0) < 0) return null;
      return root;
    }
    prevR = r;
    prevV = v;
  }
  return null;
}

/** IRR 을 찾으며 훑는 율 — −98% ~ 100% 는 1%p 씩, 그 위는 성기게(1,000% 까지) */
const IRR_GRID: number[] = [
  ...Array.from({ length: 198 }, (_, i) => -0.98 + i * 0.01),
  ...[1.25, 1.5, 2, 3, 5, 10],
];

export function npv(rate: number, cash: number[]): number {
  return cash.reduce((s, c, i) => s + c / (1 + rate) ** i, 0);
}

/**
 * 회수기간 — 누적이 0 을 넘은 뒤 다시 밑으로 안 내려가는 때. 그전에는 처음 넘은 때였는데, 뒤에 큰 지출(마지막 해에 갚는 대출 잔액 · 인버터 교체)로
 * 누적이 다시 마이너스가 되어도 「4년」으로 보였다. 끝에 누적이 마이너스면 회수 못 함
 */
function payback(cash: number[]): number | null {
  let cum = cash[0];
  let at: number | null = cum >= 0 ? 0 : null;
  for (let y = 1; y < cash.length; y++) {
    const next = cum + cash[y];
    if (cum < 0 && next >= 0) at = y - 1 + -cum / cash[y];
    else if (next < 0) at = null;
    cum = next;
  }
  return at;
}

/**
 * 원리금 상환 스케줄. ★빚은 분석 기간 안에 다 갚는다★ — 두 경우를 그전에는 놓쳤다:
 * ① 대출 기간이 분석 기간보다 길면 마지막 해(years)에 남은 잔액을 한 번에 갚는다(balloon). 그전에는 잔액이 그대로 사라져
 *    자기자본 IRR 이 부풀었다(10년 분석 · 15년 대출 → 3.5억이 빠져 자기자본 NPV 가 +1.26억).
 * ② 거치가 대출 기간 이상이면 마지막 대출 해(tenor)에 한 번에 갚는다(거치를 tenor − 1 로 본다). 그전에는 원금을 한 번도 안 갚았다.
 * balloon 은 principal 에도 들어 있다 — 현금흐름은 principal 로, DSCR 은 정해진 원리금(principal − balloon)으로 센다.
 */
export function debtSchedule(
  debt: number,
  f: InvestConfig['financing'],
  years: number,
): { interest: number[]; principal: number[]; balance: number[]; balloon: number[] } {
  const interest: number[] = [],
    principal: number[] = [],
    balance: number[] = [],
    balloon: number[] = [];
  let bal = debt;
  const r = f.rate / 100;
  const tenor = Math.max(1, Math.round(f.tenor));
  const grace = Math.min(Math.max(0, Math.round(f.grace)), tenor - 1);
  const amortYears = tenor - grace;
  const annuity = r > 0 ? (debt * r) / (1 - (1 + r) ** -amortYears) : debt / amortYears;
  for (let y = 1; y <= years; y++) {
    const i = bal * r;
    let p = 0;
    if (y > grace && y <= tenor && bal > 0) {
      p = f.method === 'annuity' ? annuity - i : debt / amortYears;
      p = Math.min(p, bal);
    }
    // 대출 기간의 마지막 해 · 분석의 마지막 해에 남은 것(소수 찌꺼기 · 분석 기간 너머의 잔액)은 다 갚는다
    const rest = (y === tenor || y === years) && bal - p > 1e-6 ? bal - p : 0;
    bal -= p + rest;
    interest.push(i);
    principal.push(p + rest);
    balance.push(bal);
    balloon.push(y === years && y < tenor ? rest : 0);
  }
  return { interest, principal, balance, balloon };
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

  // 판매단가 민감도(adjust.price) — 계약시장은 입찰가만 바꾼다(우대가격 · 계약 뒤 SMP 는 그대로), 그 밖은 판매 단가 전부
  const bid = rv.saleMode === 'contract';
  const rvAt = bid ? { ...rv, contractPrice: rv.contractPrice * priceMul } : rv;
  const mul = bid ? 1 : priceMul;
  const priceAt = (y: number) => {
    const p = priceInYear(rvAt, y, { smp: inv.smpEscalation, rec: inv.recEscalation });
    return { contract: p.contract * mul, smp: p.smp * mul, rec: p.rec * mul };
  };
  const p1 = priceAt(1);
  const revenueY1 = kwhY1 * (p1.contract + p1.smp + p1.rec);
  const costs = computeCosts(cost, q, revenueY1);
  const capexMul = adj.capex ?? 1;
  const capex = costs.totalCapex * capexMul;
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
    const revContract = kwh * p.contract,
      revSmp = kwh * p.smp,
      revRec = kwh * p.rec;
    const revenue = revContract + revSmp + revRec;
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
    const dsScheduled = ds - sched.balloon[y - 1];
    const terminal = y === N ? terminalLand : 0;
    const projectCf = ebitda - taxUnlev + terminal;
    const equityCf = cfads - ds + terminal;
    eqCum += equityCf;
    prCum += projectCf;
    rows.push({
      year: y,
      kwh,
      price: p.contract + p.smp + p.rec,
      revContract,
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
      dscr: dsScheduled > 0 ? cfads / dsScheduled : null,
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
  // LCOE 는 땅값도 원가다 — 임대료를 세는 것과 맞춘다. 남는 땅값(잔존가치)만 그 현재가치를 뺀다. 그전에는 매입가 · 취득세를 통째로 빼
  // 매입 부지의 LCOE 가 임대 부지보다 낮게 나왔다(15,000㎡ · 10만원/㎡ 매입 · 잔존 없음 → 투자비 2.4배인데 LCOE 그대로)
  const pvCost = capex - terminalLand / (1 + dr) ** N + rows.reduce((s, r, i) => s + (r.opex + r.lease) / (1 + dr) ** (i + 1), 0);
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
    { key: 'price', label: base.revenue.saleMode === 'contract' ? '입찰가' : '판매단가', low: run({ price: 1 - step }), high: run({ price: 1 + step }), lowLabel: `-${pct}`, highLabel: `+${pct}` },
    { key: 'capex', label: '총투자비', low: run({ capex: 1 + step }), high: run({ capex: 1 - step }), lowLabel: `+${pct}`, highLabel: `-${pct}` },
    { key: 'opex', label: '운영비', low: run({ opex: 1 + step }), high: run({ opex: 1 - step }), lowLabel: `+${pct}`, highLabel: `-${pct}` },
  ];
  if (metric === 'equity' && base.inv.financing.mode === 'pf') rows.push({ key: 'rate', label: '대출금리', low: run({ rateDelta: 1 }), high: run({ rateDelta: -1 }), lowLabel: '+1%p', highLabel: '-1%p' });
  rows.sort((a, b) => Math.abs((b.high ?? 0) - (b.low ?? 0)) - Math.abs((a.high ?? 0) - (a.low ?? 0)));
  return { base: pick(runInvestment(base)), rows };
}

/**
 * 최저 입찰가 — 계약시장에서 프로젝트 IRR 이 목표(target, 0.07 = 7%)에 닿는 가장 낮은 계약 단가(원/kWh, 우대가격 별도).
 * 계약시장은 입찰가가 사업성을 정한다(낮게 써야 낙찰되고 높아야 남는다). 계약 단가만 바꿔 다시 세고 반으로 갈라 찾는다 — 0 ~ 1,000원 안에서
 * 못 닿으면 null. 계약시장이 아니면 null
 */
export const BID_CEIL = 1000;
export function minBidPrice(base: Parameters<typeof runInvestment>[0], target: number): number | null {
  if (base.revenue.saleMode !== 'contract') return null;
  const reaches = (price: number) => {
    const r = runInvestment({ ...base, revenue: { ...base.revenue, contractPrice: price } }).projectIrr;
    return r != null && r >= target;
  };
  if (!reaches(BID_CEIL)) return null;
  if (reaches(0)) return 0;
  let lo = 0,
    hi = BID_CEIL;
  while (hi - lo > 0.005) {
    const mid = (lo + hi) / 2;
    if (reaches(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

export function rowsToCsv(rows: YearRow[]): string {
  const head = ['연차', '발전량(kWh)', '단가(원/kWh)', '계약매출', 'SMP매출', 'REC매출', '매출', '운영비', '임대료', 'EBITDA', '감가상각', '이자', '원금상환', '대출잔액', '과세표준', '법인세', '당기순이익', 'DSCR', '프로젝트CF', '자기자본CF', '자기자본누적'];
  const fmt = (v: number | null) => (v == null ? '' : Math.round(v).toString());
  const lines = rows.map((r) =>
    [r.year, fmt(r.kwh), r.price.toFixed(2), fmt(r.revContract), fmt(r.revSmp), fmt(r.revRec), fmt(r.revenue), fmt(r.opex), fmt(r.lease), fmt(r.ebitda), fmt(r.depreciation), fmt(r.interest), fmt(r.principal), fmt(r.debtBalance), fmt(r.taxableIncome), fmt(r.tax), fmt(r.netIncome), r.dscr == null ? '' : r.dscr.toFixed(2), fmt(r.projectCf), fmt(r.equityCf), fmt(r.equityCum)].join(','),
  );
  return '﻿' + [head.join(','), ...lines].join('\n');
}
