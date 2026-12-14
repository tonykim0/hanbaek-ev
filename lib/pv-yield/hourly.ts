/**
 * 태양광 발전시간 — 시간대별 발전량(5.17) `hourlyGeneration`. 참조 구현 scripts/hourly_profile.py 그대로.
 * 하루 안의 모양은 권역(N/C/S/J) 시간별 일사, 월별 크기는 현장 격자의 월 일사량, 연간 합계는 이 프로그램의 하루 발전시간에서 가져온다.
 * 월평균 하루라 맑은 날 출력은 표보다 높다 — 계통 · 인버터 검토에는 peakKwP99 · peakKwMax 를 쓴다.
 */
import type { PvData } from './data';
import { PV_DESIGN } from './design';
import { nearestGhi } from './acquisition';
import type { Band } from './types';

/** 월 대표일(17 · 47 · …일) */
export const MID_DOY = [17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344] as const;
/** 참조 구현과 같이 2월은 28.25일(합 365.25) */
const DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
const rad = (v: number) => (v * Math.PI) / 180;

export interface HourlyQuery {
  band: Band;
  lat: number;
  lon: number;
  tiltDeg: number;
  /** 정남 0 · 동 − · 서 + */
  azimuthDeg: number;
  albedo: number;
  /** 하루 발전시간 — 신규 설계는 5.6 의 h, 매입 평가는 hAcq */
  hTarget: number;
  dcKwp: number;
  /** 인버터 정격 합계와 계통연계 용량 중 작은 값 — 없으면 dcKwp */
  acKw?: number;
}

export interface HourlyResult {
  k: number;
  dcAcRatio: number;
  clipPct: number;
  annualKwh: number;
  clipKwh: number;
  /** 월평균 하루의 발전량(kWh) — 1~12월 */
  dailyKwhByMonth: number[];
  peakKwP99: number;
  peakKwMax: number;
  /** [월 0~11][시 0~23] kW — 인버터 한도에서 자른 값 */
  kwTable: number[][];
  /** [월][시] kW/kWp — 자르기 전 */
  kwPerKwp: number[][];
}

/** 태양 천정각 · 방위(정남 0, 서 +) — Spencer 식. KST(135°E) + 균시차 */
export function sunAt(doy: number, hourKstCenter: number, lat: number, lon: number): { zenith: number; azimuth: number } {
  const g = ((2 * Math.PI) / 365) * (doy - 1);
  const decl =
    0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eot = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const solarTime = hourKstCenter + (4 * (lon - 135) + eot) / 60;
  const w = rad(15 * (solarTime - 12));
  const phi = rad(lat);
  const cz = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(w);
  const zenith = Math.acos(Math.max(-1, Math.min(1, cz)));
  const azimuth = Math.atan2(Math.sin(w), Math.cos(w) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi));
  return { zenith, azimuth };
}

/** 경사면 일사(Hay-Davies) — 산란광 중 태양 주변 성분(비율 A)은 직달처럼 옮긴다 */
export function poaHayDavies(gb: number, gd: number, ghi: number, zenith: number, sunAz: number, tiltDeg: number, azDeg: number, albedo: number, doy: number): number {
  const b = rad(tiltDeg);
  const g = rad(azDeg);
  const cosInc = Math.cos(zenith) * Math.cos(b) + Math.sin(zenith) * Math.sin(b) * Math.cos(sunAz - g);
  const cz = Math.max(Math.cos(zenith), 0.087);
  const rb = Math.min(Math.max(0, cosInc) / cz, 5);
  const g0 = 1367 * (1 + 0.033 * Math.cos((2 * Math.PI * doy) / 365)) * cz;
  const a = g0 > 0 ? Math.min(Math.max(gb / g0, 0), 1) : 0;
  return gb * rb + gd * (a * rb + ((1 - a) * (1 + Math.cos(b))) / 2) + (ghi * albedo * (1 - Math.cos(b))) / 2;
}

/** 손실 전 kW/kWp 모양 [월][시] — 권역 하루 모양에 현장 격자의 월 일사량 크기를 입힌다 */
export function hourlyShape(d: PvData, q: Pick<HourlyQuery, 'band' | 'lat' | 'lon' | 'tiltDeg' | 'azimuthDeg' | 'albedo'>): number[][] {
  const rows = d.hourlyBand.filter((r) => r.band === q.band);
  if (!rows.length) throw new Error(`시간별 일사 표에 ${q.band} 권역 없음`);
  const site = nearestGhi(d, q.lat, q.lon).months;
  const s = Array.from({ length: 12 }, () => new Array<number>(24).fill(0));
  for (let m = 1; m <= 12; m++) {
    const month = rows.filter((r) => r.month === m);
    const day = month.reduce((t, r) => t + r.ghi, 0) / 1000;
    const f = day ? site[m - 1] / day : 1;
    for (const r of month) {
      const doy = MID_DOY[m - 1];
      const { zenith, azimuth } = sunAt(doy, r.hour + 0.5, q.lat, q.lon);
      if (Math.cos(zenith) <= 0) continue;
      const gi = poaHayDavies(r.gb * f, r.gd * f, r.ghi * f, zenith, azimuth, q.tiltDeg, q.azimuthDeg, q.albedo, doy);
      const tc = r.t2m + (gi * (PV_DESIGN.NOCT_C - 20)) / 800;
      s[m - 1][r.hour] = (gi * (1 + PV_DESIGN.TEMP_COEFF_P * (tc - 25))) / 1000;
    }
  }
  return s;
}

/** 잘리는 발전량(%) — 권역 · β(15~30° 사이 직선, 밖은 끝값) · DC/AC 비율 보간 */
export function clipPctOf(d: PvData, band: Band, tiltDeg: number, ratio: number): number {
  const rows = d.clipping.filter((r) => r.band === band);
  const at = (t: number) => {
    const pts = rows.filter((r) => r.tilt === t).sort((a, b) => a.ratio - b.ratio);
    if (!pts.length) throw new Error(`잘림 표에 ${band} · ${t}° 없음`);
    if (ratio <= pts[0].ratio) return pts[0].clipPct;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      if (ratio <= b.ratio) return a.clipPct + ((b.clipPct - a.clipPct) * (ratio - a.ratio)) / (b.ratio - a.ratio);
    }
    return pts[pts.length - 1].clipPct;
  };
  const t = Math.min(Math.max(tiltDeg, 15), 30);
  return at(15) + ((at(30) - at(15)) * (t - 15)) / 15;
}

function peakPerKwp(d: PvData, band: Band, tiltDeg: number, key: 'p99' | 'pmax'): number {
  const v = (t: number) => {
    const r = d.clipping.find((x) => x.band === band && x.tilt === t && x.ratio === 1);
    if (!r) throw new Error(`잘림 표에 ${band} · ${t}° · 1.00 없음`);
    return r[key];
  };
  const t = Math.min(Math.max(tiltDeg, 15), 30);
  return v(15) + ((v(30) - v(15)) * (t - 15)) / 15;
}

export function hourlyGeneration(d: PvData, q: HourlyQuery): HourlyResult {
  if (!(q.dcKwp > 0)) throw new Error('설비용량(kW) 미입력');
  const ac = q.acKw && q.acKw > 0 ? q.acKw : q.dcKwp;
  const s = hourlyShape(d, q);
  const eShape = s.reduce((t, row, m) => t + row.reduce((a, b) => a + b, 0) * DAYS[m], 0);
  const k = (q.hTarget * 365) / eShape;
  const kwPerKwp = s.map((row) => row.map((v) => v * k));
  const kwTable = kwPerKwp.map((row) => row.map((v) => Math.min(v * q.dcKwp, ac)));
  const ratio = q.dcKwp / ac;
  const clipPct = clipPctOf(d, q.band, q.tiltDeg, ratio);
  const before = q.dcKwp * q.hTarget * 365;
  return {
    k,
    dcAcRatio: ratio,
    clipPct,
    annualKwh: before * (1 - clipPct / 100),
    clipKwh: (before * clipPct) / 100,
    dailyKwhByMonth: kwTable.map((row) => row.reduce((a, b) => a + b, 0)),
    peakKwP99: Math.min(ac, q.dcKwp * peakPerKwp(d, q.band, q.tiltDeg, 'p99')),
    peakKwMax: Math.min(ac, q.dcKwp * peakPerKwp(d, q.band, q.tiltDeg, 'pmax')),
    kwTable,
    kwPerKwp,
  };
}
