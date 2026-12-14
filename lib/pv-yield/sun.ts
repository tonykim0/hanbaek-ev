/**
 * 태양광 발전시간 — 해의 자리 · 계절별 정오 입사각(5.8, Duffie & Beckman 식 1.6.2).
 */
import type { NoonIncidence } from './types';

export const rad = (deg: number) => (deg * Math.PI) / 180;
export const deg = (r: number) => (r * 180) / Math.PI;

/** 춘 · 추분 0 · 하지 +23.44 · 동지 −23.44 */
export const DECLINATION = { equinox: 0, summer: 23.44, winter: -23.44 } as const;

/** 정오(ω = 0) 입사각 — 부지의 실제 위도 φ · 모듈 경사 β · 방위 γ. θ ≥ 90 이면 해가 모듈 뒤 */
export function noonIncidence(latDeg: number, tiltDeg: number, azimuthDeg: number): NoonIncidence[] {
  const phi = rad(latDeg);
  const beta = rad(tiltDeg);
  const gamma = rad(azimuthDeg);
  return (['equinox', 'summer', 'winter'] as const).map((season) => {
    const delta = rad(DECLINATION[season]);
    const cos =
      Math.sin(delta) * Math.sin(phi) * Math.cos(beta) -
      Math.sin(delta) * Math.cos(phi) * Math.sin(beta) * Math.cos(gamma) +
      Math.cos(delta) * Math.cos(phi) * Math.cos(beta) +
      Math.cos(delta) * Math.sin(phi) * Math.sin(beta) * Math.cos(gamma);
    const theta = deg(Math.acos(Math.min(1, Math.max(-1, cos))));
    const behind = theta >= 90;
    return {
      season,
      declinationDeg: DECLINATION[season],
      sunAltitudeDeg: 90 - Math.abs(latDeg - DECLINATION[season]),
      incidenceDeg: behind ? null : theta,
      behindModule: behind,
    };
  });
}

/**
 * 해의 고도 · 방위(정남 0 · 서 +) — 위도 φ · 적위 δ · 시간각 ω(정오 0 · 오후 +, 시간당 15°).
 * 줄 간격(5.9)이 동지 9~15시를 훑을 때 쓴다.
 */
export function sunPosition(latDeg: number, declDeg: number, hourAngleDeg: number): { altitudeDeg: number; azimuthDeg: number } {
  const phi = rad(latDeg);
  const delta = rad(declDeg);
  const omega = rad(hourAngleDeg);
  const sinAlt = Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(omega);
  const alt = Math.asin(Math.min(1, Math.max(-1, sinAlt)));
  // 정남 기준 방위: sin A = cos δ sin ω / cos α
  const cosAlt = Math.cos(alt);
  const sinAz = (Math.cos(delta) * Math.sin(omega)) / cosAlt;
  const cosAz = (Math.sin(alt) * Math.sin(phi) - Math.sin(delta)) / (cosAlt * Math.cos(phi));
  return { altitudeDeg: deg(alt), azimuthDeg: deg(Math.atan2(sinAz, cosAz)) };
}
