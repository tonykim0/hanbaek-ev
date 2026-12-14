/**
 * 태양광 발전시간 — 매입 · 기존 설비 평가(5.16) `acquisitionHours`.
 * 매입 가격에 쓰는 값이라 보수적으로 — 일사량을 발전량으로 바꾸는 비율을 이론값이 아니라 그 시군구 기존 발전소 5년 실적(전력거래소 이용률)에서 가져온다.
 * 이론 상한(일사량 × 신규 설비 PR)은 참고로만.
 */
import type { KpxRow, PvData } from './data';
import { PV_DESIGN } from './design';
import { tiltAzimuthFactor } from './factor';
import { heightClassOf, installFactor, installKindOf } from './install';
import type { InstallType, RegionMatch } from './types';

export interface AcquisitionQuery {
  lat: number;
  lon: number;
  installType: InstallType;
  tiltDeg: number;
  azimuthDeg: number;
  albedo: number;
  postHeightM: number;
  bifacial: boolean;
  bifaciality?: number;
  roofPitchDeg?: number;
  platformSlopeDeg?: number;
  /** 매도자가 제시한 발전시간(h/일) — 넣으면 매입 적용값 대비 차이 */
  sellerHours?: number;
}

export interface AcquisitionResult {
  hAcq: number;
  hExpect: number;
  hLow: number;
  hPotential: number;
  kwhPerKwYearAcq: number;
  hKpx5y: number;
  hKpxLast: number;
  lastYear: number;
  hSidoMedian: number;
  dropWarn: boolean;
  ghiSite: number;
  /** 가장 가까운 일사 격자(1°) */
  ghiCell: { lat: number; lon: number };
  /** 경사면/수평면 일사 비 T(β, γ) */
  transposition: number;
  poa: number;
  prLocal: number;
  R: number;
  /** 양면 이득 계산값(단면이어도 적는다 — 인정은 양면일 때 절반) */
  gBif: number;
  bifacialCredit: number;
  /** 실적을 어느 행에서 가져왔나 */
  kpxRow: { level: string; sido: string; sigungu: string };
  kpxFallback?: string;
  sellerHours?: number;
  sellerGapPct?: number;
}

const YEARS = [2021, 2022, 2023, 2024, 2025] as const;
const yearsOf = (r: KpxRow) => YEARS.map((y) => r.util[y]).filter((v): v is number => v != null);
const h5yOf = (r: KpxRow) => {
  const u = yearsOf(r);
  return u.length ? (u.reduce((a, b) => a + b, 0) / u.length) * 0.24 : NaN;
};
const median = (xs: number[]) => {
  const s = xs.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** 실적 행 — 시군구(note 없을 때) → 시도 */
export function kpxRowFor(d: PvData, region: Pick<RegionMatch, 'sido' | 'sigungu'>): { row: KpxRow; fallback?: string } {
  const sg = region.sigungu ? d.kpx.find((r) => r.level === 'sigungu' && r.sido === region.sido && r.sigungu === region.sigungu) : undefined;
  const sd = d.kpx.find((r) => r.level === 'sido' && r.sido === region.sido) ?? d.kpx.find((r) => r.level === 'national');
  if (!sd) throw new Error('전력거래소 이용률 표에 시도 · 전국 행이 없습니다');
  if (sg && !sg.note) return { row: sg };
  const why = sg ? `${region.sigungu} 실적이 튀는 값(${sg.note})` : region.sigungu ? `${region.sigungu} 실적 없음` : '시군구 미상';
  return { row: sd, fallback: `${why} — ${sd.sido} 실적 기준` };
}

/** 가장 가까운 일사 격자 — 1° 격자라 위경도 차로 고른다 */
export function nearestGhi(d: PvData, lat: number, lon: number) {
  return d.ghi.reduce((a, b) => (Math.hypot(b.lat - lat, b.lon - lon) < Math.hypot(a.lat - lat, a.lon - lon) ? b : a));
}

export function acquisitionHours(d: PvData, region: RegionMatch, q: AcquisitionQuery): AcquisitionResult {
  const { row, fallback } = kpxRowFor(d, region);
  const hKpx5y = h5yOf(row);
  const lastYear = [...YEARS].reverse().find((y) => row.util[y] != null) ?? 2025;
  const hKpxLast = (row.util[lastYear] ?? NaN) * 0.24;
  const sidoRows = d.kpx.filter((r) => r.level === 'sigungu' && r.sido === region.sido && !r.note);
  const hSidoMedian = sidoRows.length ? median(sidoRows.map(h5yOf).filter((v) => Number.isFinite(v))) : hKpx5y;

  // 각도 · 방위 — 기존 발전소 평균을 정남 30° 단면으로 본다
  const lut = region.lutRegion;
  const F = tiltAzimuthFactor(d, lut, q.tiltDeg, q.azimuthDeg);
  const Ffleet = tiltAzimuthFactor(d, lut, PV_DESIGN.FLEET_TILT_DEG, 0);
  const R = F / Ffleet;

  // 양면 이득은 절반만 인정 — 같은 형태 · 각도 · 반사율 · 포스트의 양면 S ÷ 단면 S. 포스트 0.5m 미만은 0
  const p = q.roofPitchDeg ?? 0;
  const base = {
    band: region.band,
    install: installKindOf(q.installType),
    tiltDeg: q.installType === 'roof_parallel' ? p : q.tiltDeg,
    azimuthDeg: q.azimuthDeg,
    albedo: q.albedo,
    postHeightM: q.postHeightM,
    heightClass: heightClassOf(q.installType, p),
    platformSlopeDeg: q.installType === 'roof_leveled' ? q.platformSlopeDeg : undefined,
    roofPitchDeg: q.installType === 'roof_parallel' || q.installType === 'roof_tilted' ? p : undefined,
  };
  const sBi = installFactor(d, { ...base, bifacial: true, bifaciality: q.bifaciality }).S;
  const sMono = installFactor(d, { ...base, bifacial: false }).S;
  const gBif = q.postHeightM < 0.5 ? 0 : sBi / sMono - 1;
  const B = 1 + PV_DESIGN.ACQ_BIFACIAL_CREDIT * (q.bifacial ? gBif : 0);

  const hAcq = hKpx5y * R * B;
  const hExpect = Math.max(hKpx5y, hSidoMedian) * R * B;
  const hLow = hKpxLast * R;

  // 일사량 기준(참고)
  const cell = nearestGhi(d, q.lat, q.lon);
  const tr = d.transposition.find((t) => t.region === lut);
  if (!tr) throw new Error(`경사면 일사 비 표에 ${lut} 없음`);
  const T = tr.t15 * F;
  const poa = cell.ann * T;
  const prLocal = hKpx5y / (cell.ann * tr.t15 * Ffleet);
  const hPotential = poa * PV_DESIGN.ACQ_PR_NEW * PV_DESIGN.ACQ_DEG_AVG;

  const out: AcquisitionResult = {
    hAcq,
    hExpect,
    hLow,
    hPotential,
    kwhPerKwYearAcq: hAcq * 365,
    hKpx5y,
    hKpxLast,
    lastYear,
    hSidoMedian,
    dropWarn: hKpxLast < hKpx5y * (1 - PV_DESIGN.KPX_DROP_WARN_PCT / 100),
    ghiSite: cell.ann,
    ghiCell: { lat: cell.lat, lon: cell.lon },
    transposition: T,
    poa,
    prLocal,
    R,
    gBif,
    bifacialCredit: B,
    kpxRow: { level: row.level, sido: row.sido, sigungu: row.sigungu },
    ...(fallback ? { kpxFallback: fallback } : {}),
  };
  if (q.sellerHours != null && q.sellerHours > 0) {
    out.sellerHours = q.sellerHours;
    out.sellerGapPct = (q.sellerHours / hAcq - 1) * 100;
  }
  return out;
}
