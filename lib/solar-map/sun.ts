// 태양 위치 + 간이 청천 일사 모델
// 태양 위치 계산식은 SunCalc(BSD, Vladimir Agafonkin) 알고리즘을 그대로 옮김
const RAD = Math.PI / 180;
const DAY_MS = 86400000,
  J1970 = 2440588,
  J2000 = 2451545,
  OBLIQ = RAD * 23.4397;
const toDays = (d: Date) => d.valueOf() / DAY_MS - 0.5 + J1970 - J2000;
const meanAnomaly = (d: number) => RAD * (357.5291 + 0.98560028 * d);
const eclipticLongitude = (M: number) =>
  M + RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + RAD * 102.9372 + Math.PI;
function sunCoords(d: number) {
  const L = eclipticLongitude(meanAnomaly(d));
  return {
    dec: Math.asin(Math.sin(OBLIQ) * Math.sin(L)),
    ra: Math.atan2(Math.sin(L) * Math.cos(OBLIQ), Math.cos(L)),
  };
}
const SunCalc = {
  getPosition(date: Date, lat: number, lng: number) {
    const lw = RAD * -lng,
      phi = RAD * lat,
      d = toDays(date);
    const c = sunCoords(d);
    const H = RAD * (280.16 + 360.9856235 * d) - lw - c.ra;
    return {
      azimuth: Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(c.dec) * Math.cos(phi)),
      altitude: Math.asin(Math.sin(phi) * Math.sin(c.dec) + Math.cos(phi) * Math.cos(c.dec) * Math.cos(H)),
    };
  },
  getTimes(date: Date, _lat: number, lng: number) {
    const lw = RAD * -lng,
      J0 = 0.0009;
    const n = Math.round(toDays(date) - J0 - lw / (2 * Math.PI));
    const ds = J0 + lw / (2 * Math.PI) + n;
    const M = meanAnomaly(ds),
      L = eclipticLongitude(M);
    const jNoon = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
    return { solarNoon: new Date((jNoon + 0.5 - J1970) * DAY_MS) };
  },
};

export interface SunPos {
  /** 고도각(°), 지평선 아래면 음수 */
  altitude: number;
  /** 방위각(°), 북=0 시계방향 (정남=180) */
  azimuth: number;
}

export function sunPosition(date: Date, lat: number, lon: number): SunPos {
  const p = SunCalc.getPosition(date, lat, lon);
  // suncalc azimuth: 남=0, 서쪽 + (rad) → 북 기준 시계방향
  let az = (p.azimuth / RAD + 180) % 360;
  if (az < 0) az += 360;
  return { altitude: p.altitude / RAD, azimuth: az };
}

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export const SEASONS: { key: Season; label: string; month: number; day: number }[] = [
  { key: 'spring', label: '춘분', month: 3, day: 20 },
  { key: 'summer', label: '하지', month: 6, day: 21 },
  { key: 'autumn', label: '추분', month: 9, day: 23 },
  { key: 'winter', label: '동지', month: 12, day: 22 },
];

/** KST(UTC+9) 기준 날짜·시각 → Date (브라우저 시간대와 무관) */
export function kstDate(year: number, month: number, day: number, minutesOfDay: number): Date {
  return new Date(Date.UTC(year, month - 1, day, 0, 0) - 9 * 3600_000 + minutesOfDay * 60_000);
}

export function seasonDate(season: Season, minutesOfDay: number, year = new Date().getFullYear()): Date {
  const s = SEASONS.find((x) => x.key === season)!;
  return kstDate(year, s.month, s.day, minutesOfDay);
}

/** 남중시각(진태양시 정오)의 KST 분 */
export function solarNoonMinutes(year: number, month: number, day: number, lat: number, lon: number): number {
  const t = SunCalc.getTimes(kstDate(year, month, day, 12 * 60), lat, lon).solarNoon;
  return (t.getTime() - kstDate(year, month, day, 0).getTime()) / 60_000;
}

/** 패널 면 입사각 cos (경사 tilt°, 패널이 바라보는 방위 az°) */
export function cosIncidence(sun: SunPos, tilt: number, panelAz: number): number {
  const a = sun.altitude * RAD;
  const b = tilt * RAD;
  return Math.sin(a) * Math.cos(b) + Math.cos(a) * Math.sin(b) * Math.cos((sun.azimuth - panelAz) * RAD);
}

export interface Irradiance {
  /** 경사면 직달(W/㎡) */
  beam: number;
  /** 경사면 산란+반사(W/㎡) — 주변 장애물 음영과 무관하다고 가정 */
  diffuse: number;
}

/**
 * 간이 청천 모델 (Meinel 직달 + 산란비율 고정)
 *  - 한국 연평균 산란일사 비율 ≈ 45% 가정
 *  - 지면 반사율 0.2
 *  절대값보다 '경사·방위·음영 간 비율' 계산용
 */
export const DIFFUSE_SHARE = 0.45;
export function planeIrradiance(sun: SunPos, tilt: number, panelAz: number): Irradiance {
  if (sun.altitude <= 0) return { beam: 0, diffuse: 0 };
  const sinA = Math.sin(sun.altitude * RAD);
  const am = 1 / (sinA + 0.50572 * Math.pow(sun.altitude + 6.07995, -1.6364));
  const dni = 1353 * Math.pow(0.7, Math.pow(am, 0.678));
  const bh = dni * sinA;
  const dh = (bh * DIFFUSE_SHARE) / (1 - DIFFUSE_SHARE);
  const ghi = bh + dh;
  const b = tilt * RAD;
  const beam = dni * Math.max(0, cosIncidence(sun, tilt, panelAz));
  const diffuse = (dh * (1 + Math.cos(b))) / 2 + (0.2 * ghi * (1 - Math.cos(b))) / 2;
  return { beam, diffuse };
}

/** 연간 분석용 시간 샘플: 매월 15일, 30분 간격, 고도 3° 이상 */
export function annualSamples(lat: number, lon: number, year = 2026): { date: Date; sun: SunPos }[] {
  const out: { date: Date; sun: SunPos }[] = [];
  for (let m = 1; m <= 12; m++) {
    for (let min = 4 * 60; min <= 21 * 60; min += 30) {
      const date = kstDate(year, m, 15, min);
      const sun = sunPosition(date, lat, lon);
      if (sun.altitude >= 3) out.push({ date, sun });
    }
  }
  return out;
}

/** 경사·방위에 따른 연간 일사량 비율 (기준: 경사 30°, 정남) */
export function orientationFactor(lat: number, lon: number, tilt: number, panelAz: number): number {
  let ref = 0,
    cur = 0;
  for (const { sun } of annualSamples(lat, lon)) {
    const r = planeIrradiance(sun, 30, 180);
    const c = planeIrradiance(sun, tilt, panelAz);
    ref += r.beam + r.diffuse;
    cur += c.beam + c.diffuse;
  }
  return ref > 0 ? cur / ref : 1;
}
