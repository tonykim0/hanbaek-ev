// 발전량 · 판매단가 — 매출의 입력. 연도별 손익 · 현금흐름은 invest.ts 가 센다.
import type { SiteType } from './layout';

export type SaleMode = 'fixed' | 'spot';

export interface FinanceConfig {
  saleMode: SaleMode;
  /** 고정가격계약 단가 (SMP+1REC, 원/kWh) */
  fixedPrice: number;
  /** SMP (원/kWh) */
  smp: number;
  /** REC 현물 (원/REC = 원/MWh) */
  recPrice: number;
  /** REC 가중치 직접 입력 (null 이면 자동) */
  recWeightOverride: number | null;
  /** 일평균 발전시간 (h, 경사30°·정남 기준, 시스템손실 포함) */
  baseHours: number;
}

// 가정값 — 2026년 하반기 공개자료 수준. 회사 기준값으로 바꿔 쓴다.
//  · 고정가격: 2026년 상반기 태양광 고정가격계약 낙찰 평균 146,920원/MWh
//  · SMP: 2026년 10월 육지 평균 약 110원/kWh, REC: 약 71,000원/REC
//  · 발전시간 3.6h(발전시간 검토의 설계 기준과 같다)
export function defaultFinance(): FinanceConfig {
  return {
    saleMode: 'fixed',
    fixedPrice: 146.92,
    smp: 110,
    recPrice: 71_000,
    recWeightOverride: null,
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

/** kWh 당 판매단가 */
export function unitPrice(cfg: FinanceConfig, weight: number): number {
  // 고정가격 = SMP + 1REC → REC 부분에만 가중치 적용
  if (cfg.saleMode === 'fixed') return cfg.smp + fixedRecPart(cfg.fixedPrice, cfg.smp) * weight;
  return cfg.smp + (cfg.recPrice / 1000) * weight;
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
