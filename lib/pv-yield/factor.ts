/**
 * 태양광 발전시간 — 경사 · 방위 보정 F(5.3) · 월별 발전시간(5.7).
 * F(β,γ) = E_y(지역, β, γ) / E_y(지역, 15, 0) — PVGIS 표(data/pv/pvgis_lut.json, scripts/build-pvgis-lut.ts)를 β 선형 × γ 선형(둥글게)으로 읽는다.
 */
import type { LutRegion, PvData } from './data';
import { normalizeAzimuth } from './region';

export const LUT_MISSING = 'LUT 미생성 — scripts/build-pvgis-lut 실행 필요';

function lutOf(d: PvData, region: string): { betas: number[]; gammas: number[]; r: LutRegion } {
  if (!d.lut) throw new Error(LUT_MISSING);
  const r = d.lut.regions[region];
  if (!r) throw new Error(`PVGIS 표에 ${region} 없음`);
  return { betas: d.lut.betas, gammas: d.lut.gammas, r };
}

/** 격자 위 두 점과 비율 — β 는 끝에서 멈추고 γ 는 −180 과 이어진다 */
function betaAt(betas: number[], beta: number): [number, number, number] {
  const b = Math.min(Math.max(beta, betas[0]), betas[betas.length - 1]);
  let i = 0;
  while (i < betas.length - 2 && b > betas[i + 1]) i++;
  const t = (b - betas[i]) / (betas[i + 1] - betas[i]);
  return [i, i + 1, t];
}
function gammaAt(gammas: number[], gamma: number): [number, number, number] {
  const step = gammas[1] - gammas[0];
  const g = normalizeAzimuth(gamma);
  const pos = (g - gammas[0]) / step;
  const j = Math.floor(pos);
  return [((j % gammas.length) + gammas.length) % gammas.length, (j + 1) % gammas.length, pos - j];
}
function bilinear(betas: number[], gammas: number[], beta: number, gamma: number, at: (i: number, j: number) => number): number {
  const [i0, i1, tb] = betaAt(betas, beta);
  const [j0, j1, tg] = gammaAt(gammas, gamma);
  const lo = at(i0, j0) * (1 - tg) + at(i0, j1) * tg;
  const hi = at(i1, j0) * (1 - tg) + at(i1, j1) * tg;
  return lo * (1 - tb) + hi * tb;
}

/** 연간 발전량 kWh/kWp(PVGIS 손실 14% 기준) */
export function annualEnergy(d: PvData, region: string, tilt: number, azimuth: number): number {
  const { betas, gammas, r } = lutOf(d, region);
  return bilinear(betas, gammas, tilt, azimuth, (i, j) => r.ey[i][j]);
}

/** 경사 · 방위 보정 F — 정남 15° 대비 */
export function tiltAzimuthFactor(d: PvData, region: string, tilt: number, azimuth: number): number {
  return annualEnergy(d, region, tilt, azimuth) / annualEnergy(d, region, 15, 0);
}

export const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** 월별 발전시간 h_m = h × [E_m/d_m] / [E_y/365] — 설치 보정 S 는 연간값을 달마다 같이 곱한다(5.7) */
export function monthlyHours(d: PvData, region: string, tilt: number, azimuth: number, hoursPerDay: number): number[] {
  const { betas, gammas, r } = lutOf(d, region);
  const ey = annualEnergy(d, region, tilt, azimuth);
  return MONTH_DAYS.map((days, m) => {
    const em = bilinear(betas, gammas, tilt, azimuth, (i, j) => r.em[i][j][m]);
    return (hoursPerDay * (em / days)) / (ey / 365);
  });
}

/** 연중 가장 많이 나는 경사 · 방위(β 0~45 · 1° · γ −90~90 · 5°) — 「최적 대비」 */
export function optimalOrientation(d: PvData, region: string): { tiltDeg: number; azimuthDeg: number; energy: number } {
  let best = { tiltDeg: 0, azimuthDeg: 0, energy: -Infinity };
  for (let b = 0; b <= 45; b++) {
    for (let g = -90; g <= 90; g += 5) {
      const e = annualEnergy(d, region, b, g);
      if (e > best.energy) best = { tiltDeg: b, azimuthDeg: g, energy: e };
    }
  }
  return best;
}
