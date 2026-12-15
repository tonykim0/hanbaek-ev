/**
 * 사업성 검토 — 투자 지표(lib/solar-map/invest · costs). 원형의 tests/invest.test.ts 를 옮기며 숫자는 지어낸 것으로 바꿨다
 * (원형은 남의 화면에 뜬 실제 부지의 값을 재현했다 — 공개 저장소에 두지 않는다). 대신 기대값을 공식으로 따로 센다.
 */
import { describe, expect, it } from 'vitest';
import { type CostConfig, computeCosts, defaultCosts, restoreCosts } from '@/lib/solar-map/costs';
import { corporateTax, debtSchedule, defaultInvest, irr, minBidPrice, npv, runInvestment, sensitivity, type InvestConfig, type RevenueInput } from '@/lib/solar-map/invest';

const lumpCost = (capex: number, opex: number): CostConfig => ({
  ...defaultCosts('rooftop'),
  capex: [{ id: 'x', category: 'other', label: '총액', basis: 'lump', rate: capex, life: 16 }],
  overheadPct: 0,
  marginPct: 0,
  grid: { mode: 'manual', distanceKm: 0, perKm: 0, base: 0, manual: 0, life: 10 },
  land: { ...defaultCosts('rooftop').land, mode: 'none' },
  opex: [{ id: 'o', label: '운영비', basis: 'lump', rate: opex }],
  opexEscalationPct: 0,
  inverterReplace: { enabled: false, year: 12, pctOfInverter: 0 },
});
// 지어낸 1MW 현장
const q = { kwp: 1000, kwac: 800, modules: 1613, siteArea: 20_000, perimeter: 600, steepArea: 0, landArea: 20_000 };
const plain: InvestConfig = { ...defaultInvest(), years: 20, discountRate: 6, degradation: 0, financing: { ...defaultInvest().financing, mode: 'equity' }, tax: { enabled: false } };
// 판매 단가의 바탕 — 지어낸 값(한백 실제 단가가 아니다)
const noSale = { contractPrice: 0, bonusPrice: 0, termYears: 20, rpsMode: 'fixed', fixedPrice: 0, recPrice: 0, weight: 1 } as const;
const rv: RevenueInput = { ...noSale, kwhY1: 1_300_000, saleMode: 'rps', rpsMode: 'spot', smp: 120, recPrice: 40_000, weight: 0.9 };
const annuity = (r: number, n: number) => (1 - (1 + r) ** -n) / r;

describe('투자 지표', () => {
  it('세전 · 무차입 · 열화 0 이면 NPV 가 연금 공식과 같고, IRR 에서 NPV 가 0 이다', () => {
    const capex = 2_500_000_000;
    const opex = 30_000_000;
    const r = runInvestment({ revenue: rv, cost: lumpCost(capex, opex), q, inv: plain });
    const net = rv.kwhY1 * (rv.smp + (rv.recPrice / 1000) * rv.weight) - opex; // 연 순현금 = 매출 − 운영비
    expect(r.capex).toBe(capex);
    expect(Math.abs(r.npv - (-capex + net * annuity(0.06, 20)))).toBeLessThan(1);
    expect(r.projectIrr).not.toBeNull();
    expect(Math.abs(npv(r.projectIrr!, [-capex, ...Array(20).fill(net)]))).toBeLessThan(1e3);
    expect(r.projectPayback!).toBeCloseTo(capex / net, 6);
  });

  it('회수 못 하는 투자면 회수기간이 없다', () => {
    const r = runInvestment({ revenue: rv, cost: lumpCost(30_000_000_000, 30_000_000), q, inv: plain });
    expect(r.projectIrr!).toBeLessThan(0);
    expect(r.npv).toBeLessThan(0);
    expect(r.projectPayback).toBeNull();
  });

  it('토지를 사면 종료 때 토지가치 회수가 NPV 에 든다', () => {
    const base = lumpCost(3_000_000_000, 30_000_000);
    const buy: CostConfig = { ...base, land: { ...base.land, mode: 'buy', buyPricePerM2: 150_000, acquisitionTaxPct: 0, residual: true, landGrowthPct: 0 } };
    const noRes: CostConfig = { ...buy, land: { ...buy.land, residual: false } };
    const a = runInvestment({ revenue: rv, cost: buy, q, inv: plain });
    const b = runInvestment({ revenue: rv, cost: noRes, q, inv: plain });
    expect(a.capex).toBe(3_000_000_000 + 20_000 * 150_000);
    const landPv = (20_000 * 150_000) / 1.06 ** 20;
    expect(Math.abs(a.npv - b.npv - landPv)).toBeLessThan(1e3);
    expect(a.projectIrr!).toBeGreaterThan(b.projectIrr!);
  });

  it('대출 원리금균등: 거치 1년, 15년 만기에 잔액 0, 상환기간 원리금 일정', () => {
    const s = debtSchedule(100, { mode: 'pf', debtRatio: 70, rate: 5, tenor: 15, grace: 1, method: 'annuity', feePct: 0 }, 20);
    expect(s.principal[0]).toBe(0);
    expect(Math.abs(s.interest[0] - 5)).toBeLessThan(1e-9);
    expect(Math.abs(s.principal.reduce((x, y) => x + y, 0) - 100)).toBeLessThan(1e-6);
    expect(s.balance[14]).toBeLessThan(1e-6);
    expect(s.principal[15]).toBe(0);
    const ds = s.principal.map((p, i) => p + s.interest[i]).slice(1, 15);
    expect(Math.max(...ds) - Math.min(...ds)).toBeLessThan(1e-6);
  });

  it('법인세 누진(지방세 포함): 과세표준 10억 → 1.98억', () => {
    expect(Math.abs(corporateTax(10e8) - 1.98e8)).toBeLessThan(1);
    expect(corporateTax(-5)).toBe(0);
  });

  it('PF · 법인세 켠 1MW 노지: 지표가 상식 범위, 레버리지 효과, 12년차 인버터 교체', () => {
    const cost = defaultCosts('ground');
    const qq = { kwp: 1000, kwac: 1000 / 1.2, modules: 1613, siteArea: 12_000, perimeter: 450, steepArea: 0, landArea: 12_000 };
    const c = computeCosts(cost, qq);
    expect(c.epc / qq.kwp).toBeGreaterThan(900_000);
    expect(c.epc / qq.kwp).toBeLessThan(1_300_000);
    const revenue: RevenueInput = { ...noSale, kwhY1: 1000 * 3.6 * 365, saleMode: 'rps', rpsMode: 'fixed', fixedPrice: 146.92, smp: 110, recPrice: 71_000, weight: 1.02 };
    const r = runInvestment({ revenue, cost, q: qq, inv: defaultInvest() });
    expect(r.projectIrr!).toBeGreaterThan(0.02);
    expect(r.projectIrr!).toBeLessThan(0.2);
    expect(r.equityIrr!).toBeGreaterThan(r.projectIrr!);
    expect(r.minDscr!).toBeGreaterThan(0.8);
    expect(r.minDscr!).toBeLessThan(3);
    expect(r.lcoe).toBeGreaterThan(60);
    expect(r.lcoe).toBeLessThan(200);
    expect(r.rows.every((x) => x.tax >= 0)).toBe(true);
    expect(r.rows[11].inverterReplace).toBeGreaterThan(0);
    expect(r.rows[10].inverterReplace).toBe(0);
    for (const row of sensitivity({ revenue, cost, q: qq, inv: defaultInvest() }).rows) expect(row.high!, row.label).toBeGreaterThan(row.low!);
    const se = sensitivity({ revenue, cost, q: qq, inv: defaultInvest() }, 0.1, 'equity');
    expect(se.rows.some((x) => x.key === 'rate')).toBe(true);
    for (const row of se.rows) expect(row.high!, row.label).toBeGreaterThan(row.low!);
  });
});

describe('저장해 둔 단가 되살리기', () => {
  it('그대로 저장한 것은 그대로 · JSON 받기 모양({ siteType, cost })도 받는다', () => {
    const c = { ...defaultCosts('ground'), overheadPct: 7, marginPct: 9 };
    expect(restoreCosts(JSON.parse(JSON.stringify(c)), 'ground')).toEqual(c);
    expect(restoreCosts({ siteType: 'ground', cost: c }, 'ground')).toEqual(c);
  });

  it('단가 목록이 없으면 단가 파일이 아니다', () => {
    expect(restoreCosts(null, 'ground')).toBeNull();
    expect(restoreCosts('x', 'ground')).toBeNull();
    expect(restoreCosts({ capex: [] }, 'ground')).toBeNull();
    expect(restoreCosts([1, 2], 'ground')).toBeNull();
  });

  it('맞지 않는 줄은 빼고 맞지 않는 칸은 처음 값으로', () => {
    const d = defaultCosts('rooftop');
    const r = restoreCosts(
      {
        capex: [
          { id: 'a', category: 'equipment', label: ' 모듈 ', basis: 'kwp', rate: 1000, life: 99 },
          { id: 'b', category: '없는 분류', label: '버림', basis: 'kwp', rate: 1, life: 16 },
          { id: 'c', category: 'other', label: '음수', basis: 'lump', rate: -5, life: 16 },
          { id: 'd', category: 'other', label: '', basis: 'lump', rate: 5, life: 16 },
        ],
        opex: [{ id: 'o', label: '운영', basis: 'kwp', rate: 10 }, { id: 'p', label: '형식', basis: 'zz', rate: 1 }],
        dcAcRatio: 9,
        grid: { mode: '없음', manual: 5 },
        land: { mode: 'buy', residual: 'yes' },
      },
      'rooftop',
    );
    expect(r).not.toBeNull();
    expect(r!.capex).toEqual([{ id: 'a', category: 'equipment', label: '모듈', basis: 'kwp', rate: 1000, life: 16 }]);
    expect(r!.opex.map((o) => o.id)).toEqual(['o']);
    expect(r!.dcAcRatio).toBe(d.dcAcRatio);
    expect(r!.grid).toEqual({ ...d.grid, manual: 5 });
    expect(r!.land.mode).toBe('buy');
    expect(r!.land.residual).toBe(d.land.residual);
    // 되살린 것으로 셈이 돈다
    expect(computeCosts(r!, q).direct).toBe(1000 * q.kwp);
  });
});

describe('투자 지표 — 2026-12-15 검토에서 바로잡은 것', () => {
  const pfInv = (years: number, tenor: number, grace: number): InvestConfig => ({
    ...plain,
    years,
    financing: { mode: 'pf', debtRatio: 70, rate: 5.5, tenor, grace, method: 'annuity', feePct: 0 },
  });
  const sumP = (r: ReturnType<typeof runInvestment>) => r.rows.reduce((a, x) => a + x.principal, 0);

  it('대출 기간이 분석 기간보다 길면 마지막 해에 남은 잔액을 다 갚는다 — 잔액이 사라지지 않는다', () => {
    const s = debtSchedule(1000, { mode: 'pf', debtRatio: 70, rate: 5, tenor: 15, grace: 1, method: 'annuity', feePct: 0 }, 10);
    expect(s.balance[9]).toBeCloseTo(0, 6);
    expect(s.principal.reduce((a, b) => a + b, 0)).toBeCloseTo(1000, 6);
    expect(s.balloon[9]).toBeGreaterThan(0);
    expect(s.balloon.slice(0, 9).every((b) => b === 0)).toBe(true);
    const r = runInvestment({ revenue: rv, cost: lumpCost(2_500_000_000, 30_000_000), q, inv: pfInv(10, 15, 1) });
    expect(sumP(r)).toBeCloseTo(r.debt, 0);
    // DSCR 은 정해진 원리금으로 — 일시 상환이 마지막 해 DSCR 을 0 가까이 떨어뜨리지 않는다
    expect(r.rows[9].dscr!).toBeCloseTo(r.rows[8].dscr!, 1);
  });

  it('거치가 대출 기간 이상이면 마지막 대출 해에 한 번에 갚는다', () => {
    const s = debtSchedule(1000, { mode: 'pf', debtRatio: 70, rate: 5, tenor: 5, grace: 5, method: 'annuity', feePct: 0 }, 20);
    expect(s.principal.slice(0, 4).every((p) => p === 0)).toBe(true);
    expect(s.principal[4]).toBeCloseTo(1000, 6);
    expect(s.balance[4]).toBeCloseTo(0, 6);
    const r = runInvestment({ revenue: rv, cost: lumpCost(2_500_000_000, 30_000_000), q, inv: pfInv(20, 5, 5) });
    expect(sumP(r)).toBeCloseTo(r.debt, 0);
  });

  it('마지막 현금흐름이 음수여도 IRR 을 찾는다', () => {
    const r = irr([-100, 50, 50, 50, -1])!;
    expect(r).not.toBeNull();
    expect(Math.abs(npv(r, [-100, 50, 50, 50, -1]))).toBeLessThan(1e-6);
    expect(r).toBeGreaterThan(0.2);
    expect(r).toBeLessThan(0.25);
    // 늘 있던 모양은 그대로
    const plainIrr = irr([-1000, ...Array(20).fill(100)])!;
    expect(Math.abs(npv(plainIrr, [-1000, ...Array(20).fill(100)]))).toBeLessThan(1e-6);
    expect(irr([100, 50])).toBeNull();
    expect(irr([-100, -50])).toBeNull();
    // 손해 보는 보통 흐름은 음의 IRR 그대로
    expect(irr([-100, 30, 30, 30])!).toBeLessThan(0);
  });

  it('할인 없이도 돈이 안 돌아오면 양의 IRR · 회수기간을 내지 않는다 — 마지막 해에 대출 잔액을 한꺼번에 갚는 흐름', () => {
    // 1~9년차 +, 10년차 잔액 상환으로 큰 − — 합은 마이너스인데 3~18% 에서는 NPV 가 + 라 18% 언저리에 「근」이 하나 더 있다
    const flows = [-17_306, ...Array(9).fill(5_550), -34_167];
    expect(flows.reduce((a, b) => a + b, 0)).toBeLessThan(0);
    expect(npv(0.1, flows)).toBeGreaterThan(0);
    expect(npv(0.2, flows)).toBeLessThan(0);
    expect(irr(flows)).toBeNull();
    const r = runInvestment({ revenue: rv, cost: lumpCost(2_500_000_000, 30_000_000), q, inv: { ...pfInv(10, 15, 1), years: 10 } });
    expect(r.rows.reduce((a, x) => a + x.equityCf, -r.equity)).toBeLessThan(0);
    expect(r.equityIrr === null || r.equityIrr <= 0).toBe(true);
    expect(r.equityPayback).toBeNull();
  });

  it('LCOE 에 땅 매입비가 든다 — 잔존가치가 없으면 매입 부지의 LCOE 가 더 높다', () => {
    const base = lumpCost(1_000_000_000, 30_000_000);
    const lease = runInvestment({ revenue: rv, cost: base, q, inv: plain });
    const buyCost: CostConfig = { ...base, land: { ...base.land, mode: 'buy', buyPricePerM2: 100_000, acquisitionTaxPct: 0, residual: false } };
    const buy = runInvestment({ revenue: rv, cost: buyCost, q, inv: plain });
    expect(buy.capex).toBeGreaterThan(lease.capex);
    expect(buy.lcoe).toBeGreaterThan(lease.lcoe);
    // 잔존가치를 켜면 그 현재가치만큼만 낮아진다
    const kept = runInvestment({ revenue: rv, cost: { ...buyCost, land: { ...buyCost.land, residual: true, landGrowthPct: 0 } }, q, inv: plain });
    expect(kept.lcoe).toBeLessThan(buy.lcoe);
    expect(kept.lcoe).toBeGreaterThan(lease.lcoe);
  });

  it('고정가격계약: SMP 가 계약 단가를 넘으면 REC 몫은 0 — 판매 단가는 SMP 밑으로 안 내려간다', () => {
    const hot: RevenueInput = { ...noSale, kwhY1: 1_000_000, saleMode: 'rps', rpsMode: 'fixed', fixedPrice: 146.92, smp: 160, weight: 1.5 };
    const r = runInvestment({ revenue: hot, cost: lumpCost(1_000_000_000, 0), q, inv: plain });
    expect(r.rows[0].price).toBeCloseTo(160, 9);
  });
});

describe('계약시장 (2027년~ RPS 폐지 뒤)', () => {
  const bid: RevenueInput = { ...noSale, kwhY1: 1_000_000, saleMode: 'contract', contractPrice: 140, bonusPrice: 16, termYears: 20, smp: 100, weight: 1.5 };
  const long: InvestConfig = { ...plain, years: 25, smpEscalation: 2 };

  it('계약 기간 안에는 SMP · 가중치와 상관없이 입찰가 + 우대가격, 끝난 해부터 SMP', () => {
    const r = runInvestment({ revenue: bid, cost: lumpCost(1_000_000_000, 0), q, inv: long });
    expect(r.rows[0].price).toBeCloseTo(156, 9);
    expect(r.rows[19].price).toBeCloseTo(156, 9);
    expect(r.rows[19].revSmp).toBe(0);
    expect(r.rows[19].revRec).toBe(0);
    expect(r.rows[20].price).toBeCloseTo(100 * 1.02 ** 20, 9);
    expect(r.rows[20].revContract).toBe(0);
    // SMP 가 입찰가보다 높아도 입찰가까지만(차액정산)
    const hot = runInvestment({ revenue: { ...bid, smp: 200 }, cost: lumpCost(1_000_000_000, 0), q, inv: long });
    expect(hot.rows[0].price).toBeCloseTo(156, 9);
  });

  it('기존 RPS 설비는 REC 남은 해가 끝나면 SMP 만', () => {
    const left: RevenueInput = { ...noSale, kwhY1: 1_000_000, saleMode: 'rps', rpsMode: 'spot', smp: 100, recPrice: 60_000, weight: 1.2, termYears: 5 };
    const r = runInvestment({ revenue: left, cost: lumpCost(1_000_000_000, 0), q, inv: plain });
    expect(r.rows[4].price).toBeCloseTo(100 + 60 * 1.2, 9);
    expect(r.rows[5].price).toBeCloseTo(100, 9);
    expect(r.rows[5].revRec).toBe(0);
    const smp = runInvestment({ revenue: { ...left, saleMode: 'smp' }, cost: lumpCost(1_000_000_000, 0), q, inv: plain });
    expect(smp.rows[0].price).toBeCloseTo(100, 9);
  });

  it('판매단가 민감도는 계약시장에서 입찰가만 바꾼다', () => {
    const r = runInvestment({ revenue: bid, cost: lumpCost(1_000_000_000, 0), q, inv: long, adjust: { price: 1.1 } });
    expect(r.rows[0].price).toBeCloseTo(140 * 1.1 + 16, 9);
    expect(r.rows[20].price).toBeCloseTo(100 * 1.02 ** 20, 9);
    expect(sensitivity({ revenue: bid, cost: lumpCost(1_000_000_000, 0), q, inv: long }).rows.find((x) => x.key === 'price')!.label).toBe('입찰가');
  });

  it('최저 입찰가 — 그 입찰가의 프로젝트 IRR 이 목표에 닿고, 조금만 낮아도 못 닿는다', () => {
    const base = { revenue: bid, cost: lumpCost(1_500_000_000, 20_000_000), q, inv: plain };
    const p = minBidPrice(base, 0.07)!;
    expect(p).toBeGreaterThan(0);
    const at = (price: number) => runInvestment({ ...base, revenue: { ...bid, contractPrice: price } }).projectIrr!;
    expect(at(p)).toBeGreaterThanOrEqual(0.07);
    expect(at(p - 0.05)).toBeLessThan(0.07);
    // 계약시장이 아니면 없다 · 1,000원으로도 못 닿으면 없다
    expect(minBidPrice({ ...base, revenue: { ...bid, saleMode: 'smp' } }, 0.07)).toBeNull();
    expect(minBidPrice({ ...base, cost: lumpCost(1e13, 0) }, 0.07)).toBeNull();
  });
});
