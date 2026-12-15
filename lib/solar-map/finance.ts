// 발전량 · 판매단가 — 매출의 입력. 연도별 손익 · 현금흐름은 invest.ts 가 센다.
import type { SiteType } from './layout';

/**
 * 판매 방식 — ★2027-01-01 RPS 가 폐지되고 계약시장으로 바뀐다★(개정 재생에너지법 · 2026-12-15 사용자 「계약시장 기준으로 판매 방식 바꿔줘」).
 *  · contract 계약시장 — 2027년부터의 신규 설비. 입찰로 낙찰받아 한전과 원칙 20년 고정가격 계약: SMP 가 계약 단가보다 낮으면 차액을 받고
 *    높아도 계약 단가까지만 받는다 → 판매 단가는 계약 단가 + 우대가격으로 고정. REC 를 발급하지 않아 가중치가 없다(가중치는 우대가격이 대신할 예정).
 *    계약이 끝난 해부터는 SMP 로 판다
 *  · smp SMP 만 — 한전에 SMP 로 판다(낙찰을 못 받았거나 소규모)
 *  · rps 기존 RPS 설비 — 이미 REC 를 받는 설비(매입 검토). 처음 REC 를 받은 날부터 최대 20년 그 가중치로 REC 를 받는다 — 고정가격계약(SMP + 1REC)
 *    이거나 현물(SMP + REC 시세). REC 현물시장은 2029년 말에 닫힌다
 */
export type SaleMode = 'contract' | 'smp' | 'rps';
export type RpsMode = 'fixed' | 'spot';

export interface FinanceConfig {
  saleMode: SaleMode;
  /** 계약시장 입찰가 = 계약 단가 (원/kWh, 우대가격 별도) */
  contractPrice: number;
  /** 계약시장 우대가격 (원/kWh) — 탄소검증 모듈 등. 계약 단가에 더한다 */
  bonusPrice: number;
  /** 계약 기간 · REC 남은 해 (년) — 끝나면 SMP 로 판다 */
  termYears: number;
  /** SMP (원/kWh) */
  smp: number;
  /** 기존 RPS 설비의 판매 */
  rpsMode: RpsMode;
  /** RPS 고정가격계약 단가 (SMP+1REC, 원/kWh) */
  fixedPrice: number;
  /** REC 현물 (원/REC = 원/MWh) */
  recPrice: number;
  /** REC 가중치 직접 입력 (null 이면 자동) — 기존 RPS 설비만 */
  recWeightOverride: number | null;
  /** 최저 입찰가를 셀 때의 목표 프로젝트 IRR (%) */
  targetIrr: number;
  /** 일평균 발전시간 (h, 경사30°·정남 기준, 시스템손실 포함) */
  baseHours: number;
}

// 가정값 — 2026년 하반기 공개자료 수준. 회사 기준값으로 바꿔 쓴다(한백 실제 단가를 여기 적지 않는다 — 공개 저장소).
//  · 입찰가: 2026년 2차 태양광 고정가격계약 경쟁입찰(RPS 마지막 입찰) 상한가 146.915원/kWh(SMP+1REC 기준) — 계약시장의 상한가는 고시 전
//  · RPS 고정가격: 2026년 상반기 낙찰 평균 146.92원 · SMP: 2026년 10월 육지 평균 약 110원/kWh · REC: 약 71,000원/REC
//  · 발전시간 3.6h(발전시간 검토의 설계 기준과 같다) · 목표 IRR 7%
export function defaultFinance(): FinanceConfig {
  return {
    saleMode: 'contract',
    contractPrice: 146.915,
    bonusPrice: 0,
    termYears: 20,
    smp: 110,
    rpsMode: 'fixed',
    fixedPrice: 146.92,
    recPrice: 71_000,
    recWeightOverride: null,
    targetIrr: 7,
    baseHours: 3.6,
  };
}

/**
 * REC 가중치(용량 구간별 혼합) — 2021년 개정 고시 기준 요약
 *  일반부지: ~100kW 1.2 / ~3MW 1.0 / 초과 0.8, 임야: 0.5
 *  건축물 등 기존시설: ~3MW 1.5 / 초과 1.0
 *  수상: ~100kW 1.6 / ~3MW 1.4 / 초과 1.2
 *  영농형은 별도 가중치가 확정되지 않아 일반부지 기준으로 계산
 */
export function autoRecWeight(siteType: SiteType, kw: number, jimok?: string | null): { weight: number; basis: string } {
  if (kw <= 0) return { weight: 1, basis: '-' };
  const blend = (tiers: [number, number][]) => {
    let prev = 0,
      acc = 0;
    for (const [upto, w] of tiers) {
      const part = Math.max(0, Math.min(kw, upto) - prev);
      acc += part * w;
      prev = upto;
      if (kw <= upto) break;
    }
    return acc / kw;
  };
  if ((siteType === 'ground' || siteType === 'agri') && jimok && /임/.test(jimok)) return { weight: 0.5, basis: '임야' };
  switch (siteType) {
    case 'rooftop':
    case 'parking':
      return { weight: blend([[3000, 1.5], [Infinity, 1.0]]), basis: '건축물 등 기존시설' };
    case 'floating':
      return { weight: blend([[100, 1.6], [3000, 1.4], [Infinity, 1.2]]), basis: '수상' };
    default:
      return { weight: blend([[100, 1.2], [3000, 1.0], [Infinity, 0.8]]), basis: siteType === 'agri' ? '일반부지(영농형 별도기준 미반영)' : '일반부지' };
  }
}

/**
 * 고정가격계약의 REC 몫(원/kWh, 가중치 1) = 계약 단가 − SMP. ★SMP 가 계약 단가를 넘으면 0 이다★ — REC 정산가격은 0원으로 고정되고
 * 발전사업자는 SMP 를 그대로 받는다(공급인증서 발급 및 거래시장 운영에 관한 규칙 · 개정 지침 제10조의3). 그전에는 음수 몫에 가중치를
 * 곱해 SMP 보다 낮은 단가가 나왔다(계약 146.92 · SMP 160 · 가중치 1.5 → 140.38원).
 */
export function fixedRecPart(fixedPrice: number, smp: number): number {
  return Math.max(0, fixedPrice - smp);
}

/** 판매 단가를 정하는 값 — 연도별 셈(invest)과 화면이 같이 쓴다 */
export type PriceInput = Pick<FinanceConfig, 'saleMode' | 'contractPrice' | 'bonusPrice' | 'termYears' | 'smp' | 'rpsMode' | 'fixedPrice' | 'recPrice'> & {
  /** REC 가중치 — 기존 RPS 설비만 쓴다 */
  weight: number;
};

/** 한 해의 판매 단가(원/kWh) — 계약시장 몫 · SMP 몫 · REC 몫 */
export interface YearPrice {
  contract: number;
  smp: number;
  rec: number;
}

/**
 * y 년차 판매 단가. 계약 기간(termYears) 안: 계약시장은 계약 단가 + 우대가격(SMP 와 상관없이), 기존 RPS 고정가격은 SMP + (계약 단가 − SMP, 0 밑이면 0)
 * × 가중치, 현물은 SMP + REC 시세 × 가중치. 기간이 끝난 해부터는 SMP 만. SMP · REC 상승률(%/년)은 1년차부터 붙는다
 */
export function priceInYear(p: PriceInput, y: number, esc: { smp: number; rec: number } = { smp: 0, rec: 0 }): YearPrice {
  const smp = p.smp * (1 + esc.smp / 100) ** (y - 1);
  const inTerm = y <= Math.max(0, Math.round(p.termYears));
  if (p.saleMode === 'smp' || !inTerm) return { contract: 0, smp, rec: 0 };
  if (p.saleMode === 'contract') return { contract: p.contractPrice + p.bonusPrice, smp: 0, rec: 0 };
  if (p.rpsMode === 'fixed') return { contract: 0, smp, rec: fixedRecPart(p.fixedPrice, smp) * p.weight };
  return { contract: 0, smp, rec: (p.recPrice / 1000) * p.weight * (1 + esc.rec / 100) ** (y - 1) };
}

/** 1년차 kWh 당 판매단가 */
export function unitPrice(cfg: PriceInput | FinanceConfig, weight: number): number {
  const p = priceInYear({ ...cfg, weight }, 1);
  return p.contract + p.smp + p.rec;
}

/** 판매 방식 한 줄 — 검토 보고서 */
export function saleSummary(cfg: FinanceConfig, weight: number, years: number): string {
  const term = Math.max(0, Math.round(cfg.termYears));
  const after = term < years ? ` · ${term + 1}년차부터 SMP ${cfg.smp}원` : '';
  if (cfg.saleMode === 'smp') return `SMP ${cfg.smp}원`;
  if (cfg.saleMode === 'contract') return `계약시장 — 입찰가 ${cfg.contractPrice}원 + 우대가격 ${cfg.bonusPrice}원 · ${term}년${after}`;
  const rec = cfg.rpsMode === 'fixed' ? `고정가격 ${cfg.fixedPrice}원(SMP + 1REC)` : `SMP ${cfg.smp}원 + REC ${Math.round(cfg.recPrice).toLocaleString('ko-KR')}원`;
  return `기존 RPS 설비 — ${rec} × 가중치 ${weight.toFixed(2)} · REC 남은 ${term}년${after}`;
}

export function won(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e8) return `${(v / 1e8).toFixed(a >= 1e10 ? 0 : 2)}억원`;
  if (a >= 1e4) return `${Math.round(v / 1e4).toLocaleString('ko-KR')}만원`;
  return `${Math.round(v).toLocaleString('ko-KR')}원`;
}

/** 지번 문자열에서 지목 추출 (예: 「123-4 대」 → 「대」, 「산12임」 → 「임」) */
export function parseJimok(jibun?: string | null): string | null {
  if (!jibun) return null;
  const m = jibun.trim().match(/([가-힣]+)\s*$/);
  return m ? m[1] : null;
}
