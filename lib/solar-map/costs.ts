// 사업성 검토 「4 비용」 — 설계 물량 × 단가로 CAPEX/OPEX 산출
// 단가 기본값은 '가정치'다. 한백 실제 시공·구매 단가로 바꿔 이 브라우저에 저장해 쓴다(restoreCosts 가 저장본을 되살린다).
import type { SiteType } from './layout';

export type QtyBasis = 'kwp' | 'kwac' | 'modules' | 'siteArea' | 'perimeter' | 'steepArea' | 'lump';

export const BASIS: Record<QtyBasis, { label: string; unit: string; rateUnit: string }> = {
  kwp: { label: '설비용량(DC)', unit: 'kWp', rateUnit: '원/kWp' },
  kwac: { label: '인버터(AC)', unit: 'kW', rateUnit: '원/kW' },
  modules: { label: '모듈 수', unit: '장', rateUnit: '원/장' },
  siteArea: { label: '설치 구역 면적', unit: '㎡', rateUnit: '원/㎡' },
  perimeter: { label: '설치 구역 둘레', unit: 'm', rateUnit: '원/m' },
  steepArea: { label: '정지 면적', unit: '㎡', rateUnit: '원/㎡' },
  lump: { label: '일식', unit: '식', rateUnit: '원/식' },
};

export type CapexCategory = 'equipment' | 'structure' | 'civil' | 'design' | 'other';
export const CAPEX_CATEGORIES: { key: CapexCategory; label: string }[] = [
  { key: 'equipment', label: '설비' },
  { key: 'structure', label: '구조물·기초' },
  { key: 'civil', label: '토목·부지조성' },
  { key: 'design', label: '설계·인허가·감리' },
  { key: 'other', label: '기타' },
];

export interface CapexItem {
  id: string;
  category: CapexCategory;
  label: string;
  basis: QtyBasis;
  rate: number;
  /** 감가상각 연수 */
  life: number;
  custom?: boolean;
}
export interface OpexItem {
  id: string;
  label: string;
  basis: QtyBasis;
  rate: number;
  custom?: boolean;
}

export type LandMode = 'none' | 'buy' | 'lease';
export type LeaseBasis = 'perM2' | 'perKw' | 'revenuePct';

export interface CostConfig {
  /** DC/AC 비 — 인버터 용량 = DC ÷ 이 값 */
  dcAcRatio: number;
  capex: CapexItem[];
  /** 일반관리비 (직접비 대비 %) */
  overheadPct: number;
  /** 이윤 (직접비+일반관리비 대비 %) — EPC 마진 */
  marginPct: number;
  grid: {
    mode: 'estimate' | 'manual';
    distanceKm: number;
    perKm: number;
    base: number;
    manual: number;
    /** 시설부담금 상각(무형자산) 연수 */
    life: number;
  };
  land: {
    mode: LandMode;
    /** 매입 단가 원/㎡ */
    buyPricePerM2: number;
    /** 취득세 등 % */
    acquisitionTaxPct: number;
    /** 사업 종료 시 토지가치 회수 */
    residual: boolean;
    /** 지가 상승률 %/년 */
    landGrowthPct: number;
    leaseBasis: LeaseBasis;
    leaseRate: number;
    /** 임대료 인상률 %/년 */
    leaseEscalationPct: number;
  };
  opex: OpexItem[];
  /** 운영비 물가상승률 %/년 */
  opexEscalationPct: number;
  inverterReplace: { enabled: boolean; year: number; pctOfInverter: number };
}

export interface Quantities {
  kwp: number;
  kwac: number;
  modules: number;
  /** 설치 구역 면적 — 부지 정리 · 울타리(perimeter)가 센다(lib/solar-map/install-area · 옥상은 지붕 면적) */
  siteArea: number;
  perimeter: number;
  steepArea: number;
  /** 땅 매입 · ㎡당 임대가 세는 면적 — 지상은 부지(필지) 전체(일부만 쓰더라도 필지째 사고 빌린다) · 옥상은 지붕 면적 */
  landArea: number;
}

let seq = 0;
export const newId = (p = 'c') => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

const C = (id: string, category: CapexCategory, label: string, basis: QtyBasis, rate: number, life: number): CapexItem => ({ id, category, label, basis, rate, life });
const O = (id: string, label: string, basis: QtyBasis, rate: number): OpexItem => ({ id, label, basis, rate });

/** 유형별 기본 단가(가정) */
export function defaultCosts(t: SiteType): CostConfig {
  const ground = t === 'ground' || t === 'agri';
  const structure: Record<SiteType, number> = { ground: 170_000, agri: 400_000, parking: 450_000, rooftop: 120_000, floating: 350_000 };
  const foundation: Record<SiteType, number> = { ground: 60_000, agri: 80_000, parking: 80_000, rooftop: 25_000, floating: 50_000 };
  const foundationLabel: Record<SiteType, string> = { ground: '기초(파일·스크류)', agri: '기초(파일)', parking: '기초(카포트)', rooftop: '기초(밸러스트·앵커)', floating: '계류·앵커' };
  const structureLabel: Record<SiteType, string> = { ground: '구조물(가대)', agri: '구조물(영농형 고가)', parking: '구조물(카포트)', rooftop: '구조물(옥상 가대)', floating: '부유체·가대' };
  const capex: CapexItem[] = [
    C('module', 'equipment', '태양광 모듈', 'kwp', 330_000, 16),
    C('inverter', 'equipment', '인버터', 'kwac', 100_000, 16),
    C('electric', 'equipment', '전기공사(접속반·케이블·수배전)', 'kwp', 130_000, 16),
    C('monitoring', 'equipment', '감시제어(모니터링)', 'lump', 15_000_000, 16),
    C('structure', 'structure', structureLabel[t], 'kwp', structure[t], 16),
    C('foundation', 'structure', foundationLabel[t], 'kwp', foundation[t], 16),
  ];
  if (ground) {
    capex.push(C('site', 'civil', '부지 정리', 'siteArea', 5_000, 20));
    capex.push(C('grading', 'civil', '정지(절·성토)', 'steepArea', 15_000, 20));
    capex.push(C('fence', 'civil', '울타리', 'perimeter', 40_000, 20));
    capex.push(C('cctv', 'civil', 'CCTV·진입로', 'lump', 10_000_000, 20));
  }
  if (t === 'rooftop' || t === 'parking') capex.push(C('structural', 'design', '구조 안전성 검토', 'kwp', 15_000, 16));
  if (t === 'rooftop') capex.push(C('lifting', 'civil', '자재 인양(크레인)', 'lump', 15_000_000, 16));
  capex.push(C('design', 'design', '설계·인허가', 'kwp', 25_000, 16));
  capex.push(C('insurance', 'design', '감리·공사보험', 'kwp', 20_000, 16));

  const opex: OpexItem[] = [
    O('om', '유지보수·수선', 'kwp', 7_000),
    O('clean', '패널 세정', 'kwp', t === 'rooftop' ? 1_500 : 1_000),
    ...(ground ? [O('weed', '제초·부지관리', 'kwp', 2_000)] : []),
    O('safety', '전기안전관리(대행/선임)', 'lump', 3_600_000),
    O('insure', '보험료', 'kwp', 3_500),
    O('tax', '제세공과금', 'kwp', 2_000),
    O('monitor', '모니터링·통신', 'lump', 600_000),
  ];

  const lease: Record<SiteType, { basis: LeaseBasis; rate: number }> = {
    ground: { basis: 'perM2', rate: 1_500 },
    agri: { basis: 'perM2', rate: 1_000 },
    parking: { basis: 'perKw', rate: 20_000 },
    rooftop: { basis: 'perKw', rate: 20_000 },
    floating: { basis: 'perKw', rate: 15_000 },
  };

  return {
    dcAcRatio: 1.2,
    capex,
    overheadPct: 5,
    marginPct: 8,
    grid: { mode: 'estimate', distanceKm: 0.5, perKm: 90_000_000, base: 20_000_000, manual: 0, life: 10 },
    land: {
      mode: 'lease',
      buyPricePerM2: 0,
      acquisitionTaxPct: 4.6,
      residual: true,
      landGrowthPct: 0,
      leaseBasis: lease[t].basis,
      leaseRate: lease[t].rate,
      leaseEscalationPct: 0,
    },
    opex,
    opexEscalationPct: 1.5,
    inverterReplace: { enabled: true, year: 12, pctOfInverter: 70 },
  };
}

/**
 * 저장해 둔 단가(이 브라우저 · 받은 JSON)를 되살린다 — 손으로 고친 파일 · 옛 판의 저장본이 화면을 멈추지 않게 칸마다 본다.
 * 목록(capex · opex)이 없으면 단가 파일이 아니다(null). 나머지 칸은 맞지 않으면 그 유형의 처음 값으로, 맞지 않는 항목 줄은 뺀다.
 */
export function restoreCosts(raw: unknown, t: SiteType): CostConfig | null {
  const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
  const top = obj(raw);
  const c = top ? (obj(top.cost) ?? top) : null;
  if (!c || !Array.isArray(c.capex) || !Array.isArray(c.opex)) return null;
  const d = defaultCosts(t);
  const num = (v: unknown, dflt: number, min = -Infinity, max = Infinity) =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : dflt;
  const pick = <T extends string>(v: unknown, keys: readonly T[], dflt: T): T => (keys.includes(v as T) ? (v as T) : dflt);
  const label = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : null);
  const bases = Object.keys(BASIS) as QtyBasis[];
  const cats = CAPEX_CATEGORIES.map((k) => k.key);
  const capex: CapexItem[] = [];
  for (const x of c.capex) {
    const i = obj(x);
    const name = i && label(i.label);
    if (!i || !name || typeof i.id !== 'string' || !cats.includes(i.category as CapexCategory) || !bases.includes(i.basis as QtyBasis)) continue;
    const rate = num(i.rate, NaN, 0);
    if (Number.isNaN(rate)) continue;
    capex.push({ id: i.id, category: i.category as CapexCategory, label: name, basis: i.basis as QtyBasis, rate, life: Math.round(num(i.life, 16, 1, 50)), ...(i.custom === true ? { custom: true } : {}) });
  }
  const opex: OpexItem[] = [];
  for (const x of c.opex) {
    const i = obj(x);
    const name = i && label(i.label);
    if (!i || !name || typeof i.id !== 'string' || !bases.includes(i.basis as QtyBasis)) continue;
    const rate = num(i.rate, NaN, 0);
    if (Number.isNaN(rate)) continue;
    opex.push({ id: i.id, label: name, basis: i.basis as QtyBasis, rate, ...(i.custom === true ? { custom: true } : {}) });
  }
  const g = obj(c.grid) ?? {};
  const l = obj(c.land) ?? {};
  const r = obj(c.inverterReplace) ?? {};
  return {
    dcAcRatio: num(c.dcAcRatio, d.dcAcRatio, 0.5, 2),
    capex,
    overheadPct: num(c.overheadPct, d.overheadPct, 0, 100),
    marginPct: num(c.marginPct, d.marginPct, 0, 100),
    grid: {
      mode: pick(g.mode, ['estimate', 'manual'] as const, d.grid.mode),
      distanceKm: num(g.distanceKm, d.grid.distanceKm, 0),
      perKm: num(g.perKm, d.grid.perKm, 0),
      base: num(g.base, d.grid.base, 0),
      manual: num(g.manual, d.grid.manual, 0),
      life: Math.round(num(g.life, d.grid.life, 1, 50)),
    },
    land: {
      mode: pick(l.mode, ['none', 'buy', 'lease'] as const, d.land.mode),
      buyPricePerM2: num(l.buyPricePerM2, d.land.buyPricePerM2, 0),
      acquisitionTaxPct: num(l.acquisitionTaxPct, d.land.acquisitionTaxPct, 0, 100),
      residual: typeof l.residual === 'boolean' ? l.residual : d.land.residual,
      landGrowthPct: num(l.landGrowthPct, d.land.landGrowthPct, -50, 50),
      leaseBasis: pick(l.leaseBasis, ['perM2', 'perKw', 'revenuePct'] as const, d.land.leaseBasis),
      leaseRate: num(l.leaseRate, d.land.leaseRate, 0),
      leaseEscalationPct: num(l.leaseEscalationPct, d.land.leaseEscalationPct, -50, 50),
    },
    opex,
    opexEscalationPct: num(c.opexEscalationPct, d.opexEscalationPct, -50, 50),
    inverterReplace: {
      enabled: typeof r.enabled === 'boolean' ? r.enabled : d.inverterReplace.enabled,
      year: Math.round(num(r.year, d.inverterReplace.year, 1, 50)),
      pctOfInverter: num(r.pctOfInverter, d.inverterReplace.pctOfInverter, 0, 500),
    },
  };
}

/** 전기안전관리 연 비용의 수준 — 1MW 이상은 안전관리자 선임 대상. 단가를 바꾸지는 않고, 운영비 칸이 이보다 낮으면 「4 비용」이 짚는다 */
export function safetyCost(kwp: number): number {
  return kwp >= 1000 ? 12_000_000 : 3_600_000;
}

export interface CostLine<T> {
  item: T;
  qty: number;
  amount: number;
}

export interface CostResult {
  capexLines: CostLine<CapexItem>[];
  direct: number;
  overhead: number;
  margin: number;
  /** EPC 공사비 = 직접비 + 일반관리비 + 이윤 */
  epc: number;
  grid: number;
  landPurchase: number;
  landTax: number;
  totalCapex: number;
  byCategory: Record<CapexCategory, number>;
  opexLines: CostLine<OpexItem>[];
  /** 임대료 제외 1년차 운영비 */
  opexY1: number;
  /** 1년차 임대료 (매출 비율 방식이면 매출 주어질 때만) */
  leaseY1: number;
  inverterCost: number;
  /** 감가상각 묶음 */
  depreciation: { amount: number; life: number; label: string }[];
}

export function qtyOf(b: QtyBasis, q: Quantities): number {
  switch (b) {
    case 'kwp':
      return q.kwp;
    case 'kwac':
      return q.kwac;
    case 'modules':
      return q.modules;
    case 'siteArea':
      return q.siteArea;
    case 'perimeter':
      return q.perimeter;
    case 'steepArea':
      return q.steepArea;
    default:
      return 1;
  }
}

export function leaseAmountY1(cfg: CostConfig, q: Quantities, revenueY1: number): number {
  const l = cfg.land;
  if (l.mode !== 'lease') return 0;
  if (l.leaseBasis === 'perM2') return q.landArea * l.leaseRate;
  if (l.leaseBasis === 'perKw') return q.kwp * l.leaseRate;
  return (revenueY1 * l.leaseRate) / 100;
}

export function computeCosts(cfg: CostConfig, q: Quantities, revenueY1 = 0): CostResult {
  const byCategory: Record<CapexCategory, number> = { equipment: 0, structure: 0, civil: 0, design: 0, other: 0 };
  const capexLines = cfg.capex.map((item) => {
    const qty = qtyOf(item.basis, q);
    const amount = qty * item.rate;
    byCategory[item.category] += amount;
    return { item, qty, amount };
  });
  const direct = capexLines.reduce((s, l) => s + l.amount, 0);
  const overhead = (direct * cfg.overheadPct) / 100;
  const margin = ((direct + overhead) * cfg.marginPct) / 100;
  const epc = direct + overhead + margin;
  const grid = cfg.grid.mode === 'manual' ? cfg.grid.manual : q.kwp > 0 ? cfg.grid.base + cfg.grid.distanceKm * cfg.grid.perKm : 0;
  const landPurchase = cfg.land.mode === 'buy' ? q.landArea * cfg.land.buyPricePerM2 : 0;
  const landTax = (landPurchase * cfg.land.acquisitionTaxPct) / 100;
  const opexLines = cfg.opex.map((item) => {
    const qty = qtyOf(item.basis, q);
    return { item, qty, amount: qty * item.rate };
  });
  const opexY1 = opexLines.reduce((s, l) => s + l.amount, 0);
  const inverterCost = capexLines.filter((l) => l.item.id === 'inverter').reduce((s, l) => s + l.amount, 0);

  // 감가상각: 항목별 연수, 일반관리비·이윤은 직접비 비례로 배분
  const k = direct > 0 ? epc / direct : 1;
  const byLife = new Map<number, number>();
  for (const l of capexLines) byLife.set(l.item.life, (byLife.get(l.item.life) ?? 0) + l.amount * k);
  const depreciation = [...byLife.entries()].filter(([, a]) => a > 0).map(([life, amount]) => ({ amount, life, label: `설비 등 ${life}년` }));
  if (grid > 0) depreciation.push({ amount: grid, life: cfg.grid.life, label: `계통연계(시설부담금) ${cfg.grid.life}년` });

  return {
    capexLines,
    direct,
    overhead,
    margin,
    epc,
    grid,
    landPurchase,
    landTax,
    totalCapex: epc + grid + landPurchase + landTax,
    byCategory,
    opexLines,
    opexY1,
    leaseY1: leaseAmountY1(cfg, q, revenueY1),
    inverterCost,
    depreciation,
  };
}
