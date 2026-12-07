import { AREA_PER_KW } from './assumptions';
import type { Estimate, Mode, RoofAreaSource } from './types';

/** 1평 = 3.3058㎡ — 넓이는 평으로도 적는다(영업 현장은 「300평 지붕」으로 말한다) */
const M2_PER_PYEONG = 3.3058;

/** 넓이 글 — 「3,522㎡ (1,065평)」. 검토 항목(건물 · 부지)과 결과 판의 지붕 면적이 같이 쓴다 */
export const areaLabel = (m2: number): string =>
  `${Math.round(m2).toLocaleString()}㎡ (${Math.round(m2 / M2_PER_PYEONG).toLocaleString()}평)`;

/** 면적 → 용량(kW). 10kW 아래는 버린다(소수점 용량은 견적에 의미가 없다). */
export function capacityOf(area: number, mode: Mode): number {
  return Math.floor(area / AREA_PER_KW[mode] / 10) * 10;
}

export function estimate(input: {
  area: number;
  mode: Mode;
}): Estimate | null {
  return estimateCapacity({
    capacityKw: capacityOf(input.area, input.mode),
    capacityNote: `${input.mode === 'roof' ? '건축면적' : '땅 면적'} ${AREA_PER_KW[input.mode]}㎡ 당 1kW`,
    usableArea: input.area,
  });
}

/** 용량이 정해진 뒤의 셈 — 지도에서 지붕을 골라 패널 장수로 용량을 정할 때도 이것을 부른다 */
export function estimateCapacity(input: {
  capacityKw: number;
  /** 계산 가정의 「용량」 줄 — 무엇으로 용량을 정했나 */
  capacityNote: string;
  usableArea: number;
}): Estimate | null {
  const capacityKw = Math.round(input.capacityKw * 10) / 10;
  if (capacityKw <= 0) return null;

  return {
    usableArea: Math.round(input.usableArea),
    capacityKw,
    assumptions: [{ label: '용량', value: input.capacityNote }],
  };
}

/** 지붕형 면적 용량의 근거 — 이름(대장 · 윤곽)과 대장으로 못 잰 까닭. 화면의 근거 줄 · 견줘 보는 칸 이름 · 실사관리에 적어 두는 검토 모습이 같이 쓴다 */
const ROOF_BASIS: Record<RoofAreaSource, { name: string; why: string | null }> = {
  register: { name: '건축물대장 면적 기준', why: null },
  failed: { name: '건물 윤곽 기준', why: '건축물대장 못 받음' },
  empty: { name: '건물 윤곽 기준', why: '대장에 없음' },
  nokey: { name: '건물 윤곽 기준', why: null },
};

/** 「건축물대장 면적 기준」 · 「건축물대장 못 받음 — 건물 윤곽 기준」 — 출처를 모르면(옛 결과) 대장으로 본다 */
export function roofBasisOf(source: RoofAreaSource | undefined): string {
  const b = ROOF_BASIS[source ?? 'register'];
  return b.why ? `${b.why} — ${b.name}` : b.name;
}

/** 견줘 보는 칸의 이름(「건물 윤곽 기준」)과 그 밑 한 줄에 붙일 까닭(「건축물대장 못 받음」) */
export function roofBasisParts(source: RoofAreaSource | undefined): { name: string; why: string | null } {
  return ROOF_BASIS[source ?? 'register'];
}
