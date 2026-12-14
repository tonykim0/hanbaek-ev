/**
 * 태양광 잠재물량 — 파이프라인(실사관리 · 계약관리 · 시공관리)에서 아직 진행 중인 현장의 용량 합 (사용자 2026-12-14 「지금 파이프라인에
 * 있는 총 잠재물량 (kW) 도 표시해줘」).
 *
 * 현장 하나의 용량은 가장 뒤에 정해진 것 하나다 — 계약 → 실사 → 예상(siteKwOf · 보드 카드의 capacityOf 가 같은 차례를 거친다).
 * 진행 중 = 끝 칸 셋(설치 불가 · 계약 실패 · 상업운전)을 뺀 현장이다 — 멈춘 현장은 물량이 아니고, 상업운전은 이미 지어져 「잠재」가 아니다.
 * 용량을 아무도 안 적은 현장은 0 으로 더하지 않고 「용량 미정」으로 따로 센다 — 빠뜨린 것이 합에 묻히지 않게(화면 규칙 10).
 * 순수 모듈이다 — 보드 머리의 잠재물량 · 칸 머리의 용량 · 표의 합계 줄이 같은 셈을 본다.
 */
import { END_STAGES, stageOf, type ProgressSite, type Stage } from './progress';

/** 용량이 어디서 왔나 — 계약서 · 실사 결과 · 상담 때 적은 예상(부지 검토에서 넣었으면 그때의 설치 가능 용량) */
export type KwBasis = '계약' | '실사' | '예상';

type Kws = { contractKw: number | null; surveyKw: number | null; expectedKw: number | null };

/** 지금 볼 용량 — 가장 뒤에 정해진 것 하나. 셋 다 비었으면 null */
export function siteKwOf(s: Kws): { kw: number; basis: KwBasis } | null {
  if (s.contractKw !== null) return { kw: s.contractKw, basis: '계약' };
  if (s.surveyKw !== null) return { kw: s.surveyKw, basis: '실사' };
  if (s.expectedKw !== null) return { kw: s.expectedKw, basis: '예상' };
  return null;
}

/** 용량 합 — count 는 현장 수, unknown 은 그중 용량이 없는 현장 수(합에 안 든다) */
export type KwSum = { kw: number; count: number; unknown: number };

/** 용량들의 합 — null(용량 없음)은 따로 센다. 0.1kW 로 반올림한다(소수를 더한 꼬리 0.30000000000000004 를 자른다) */
export function sumKw(kws: readonly (number | null)[]): KwSum {
  let kw = 0;
  let unknown = 0;
  for (const k of kws) {
    if (k === null) unknown++;
    else kw += k;
  }
  return { kw: Math.round(kw * 10) / 10, count: kws.length, unknown };
}

/** 현장들의 용량 합 — 현장마다 지금 볼 용량(siteKwOf)으로 */
export const kwSumOf = (sites: readonly Kws[]): KwSum => sumKw(sites.map((s) => siteKwOf(s)?.kw ?? null));

/** 멈춘 칸 — 그 칸의 용량은 물량이 아니라 칸 머리에도 합을 적지 않는다(상업운전은 지어진 용량이라 적는다) */
export const STOPPED_STAGES: readonly Stage[] = ['설치 불가', '계약 실패'];

/** 진행 중인가 — 끝 칸 셋(설치 불가 · 계약 실패 · 상업운전)이 아니다 */
export const inPipeline = (s: ProgressSite): boolean => !END_STAGES.includes(stageOf(s));

/** 파이프라인의 잠재물량 — 진행 중인 현장만 더한다 */
export function pipelineOf(sites: readonly (ProgressSite & Kws)[]): KwSum {
  return kwSumOf(sites.filter(inPipeline));
}
