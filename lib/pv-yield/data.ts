/**
 * 태양광 발전시간 — data/pv 의 표를 읽은 모양. 읽기(파일)는 load.ts(서버) · 여기는 글 → 줄(순수).
 * 표의 뜻 · 출처는 data/pv/README.md.
 */
import { num, parseCsv } from './csv';
import type { Band } from './types';

export type HoursLevel = 'national' | 'sido' | 'subregion' | 'sigungu';
export interface RegionHoursRow { level: HoursLevel; sido: string; sigungu: string; h15: number; note: string }
export type InstallKind = 'roof' | 'leveled' | 'ground';
export interface InstallRow {
  band: Band; install: InstallKind; azimuth: number; tilt: number; albedo: number;
  gcr: number; pitchM: number; rowLossPct: number; gainPct: number; factor: number;
}
export interface RoofPitchRow extends InstallRow { roofPitch: number }
export interface LeveledSlopedRow {
  band: Band; platformSlope: number; tilt: number; albedo: number; pitchM: number; pitchHM: number;
  gcr: number; rowLossPct: number; gainPct: number; factor: number;
}
export interface PostHeightRow { cls: string; tilt: number; postH: number; gainRatio: number }
export interface LocalRuleRow {
  sido: string; sigungu: string;
  parallelRequired: boolean; parallelTolDeg: number | null; maxGapM: number | null; exemptIfHidden: boolean;
  roofMaxHeightM: number | null; flatMaxHeightM: number | null; flatMaxTiltDeg: number | null;
  groundMaxHeightM: number | null; residentialSetbackM: number | null;
  status: string; checked: string; source: string; memo: string;
}
export interface LutRegion { lat: number; lon: number; ey: number[][]; em: number[][][]; laoi: (number | null)[][] }
export interface PvgisLut { source: string; generated: string; betas: number[]; gammas: number[]; regions: Record<string, LutRegion> }
export interface KpxRow { level: HoursLevel; sido: string; sigungu: string; util: Record<number, number | null>; util3y: number | null; note: string }
export interface GhiRow { lat: number; lon: number; ann: number; months: number[] }
export interface HourlyBandRow { band: Band; month: number; hour: number; gb: number; gd: number; ghi: number; t2m: number; lat: number; lon: number }
export interface ClipRow { band: Band; tilt: number; ratio: number; clipPct: number; p99: number; pmax: number }
export interface TranspositionRow { region: string; h0: number; h15: number; h30: number; t15: number; t30: number }

export interface PvData {
  hours: RegionHoursRow[];
  points: Record<string, { lat: number; lon: number }>;
  weights: Record<string, number>;
  lut: PvgisLut | null;
  install: InstallRow[];
  roofPitch: RoofPitchRow[];
  leveledSloped: LeveledSlopedRow[];
  postHeight: PostHeightRow[];
  rules: LocalRuleRow[];
  kpx: KpxRow[];
  ghi: GhiRow[];
  hourlyBand: HourlyBandRow[];
  clipping: ClipRow[];
  transposition: TranspositionRow[];
}

/** 파일 이름 → 글 */
export type PvFiles = Record<string, string | undefined>;

const req = (v: number | null, what: string): number => {
  if (v == null) throw new Error(`data/pv 표에 빈 칸: ${what}`);
  return v;
};
const installOf = (r: Record<string, string>): InstallRow => ({
  band: r.band as Band, install: r.install as InstallKind, azimuth: req(num(r.azimuth_deg), 'azimuth_deg'),
  tilt: req(num(r.tilt_deg), 'tilt_deg'), albedo: req(num(r.albedo), 'albedo'), gcr: req(num(r.gcr), 'gcr'),
  pitchM: req(num(r.pitch_m), 'pitch_m'), rowLossPct: req(num(r.row_loss_pct), 'row_loss_pct'),
  gainPct: req(num(r.bifacial_gain_pct), 'bifacial_gain_pct'), factor: req(num(r.install_factor), 'install_factor'),
});
const flag = (s: string) => s === '1' || s.toLowerCase() === 'true';

export function parsePvData(f: PvFiles): PvData {
  const csv = (name: string) => {
    const t = f[name];
    if (t == null) throw new Error(`data/pv/${name} 없음`);
    return parseCsv(t);
  };
  const json = <T>(name: string): T => {
    const t = f[name];
    if (t == null) throw new Error(`data/pv/${name} 없음`);
    return JSON.parse(t) as T;
  };
  const years = [2021, 2022, 2023, 2024, 2025];
  return {
    hours: csv('region_hours_15deg.csv').map((r) => ({
      level: r.level as HoursLevel, sido: r.sido, sigungu: r.sigungu, h15: req(num(r.h15_design), 'h15_design'), note: r.note,
    })),
    points: json('sido_points.json'),
    weights: json<{ weights_kw: Record<string, number> }>('capacity_weights_2022.json').weights_kw,
    lut: f['pvgis_lut.json'] ? (JSON.parse(f['pvgis_lut.json']) as PvgisLut) : null,
    install: csv('install_factor_post1m.csv').map(installOf),
    roofPitch: csv('install_factor_roof_pitch.csv').map((r) => ({ ...installOf(r), roofPitch: req(num(r.roof_pitch_deg), 'roof_pitch_deg') })),
    leveledSloped: csv('install_factor_leveled_sloped.csv').map((r) => ({
      band: r.band as Band, platformSlope: req(num(r.platform_slope_deg), 'platform_slope_deg'), tilt: req(num(r.tilt_deg), 'tilt_deg'),
      albedo: req(num(r.albedo), 'albedo'), pitchM: req(num(r.pitch_m), 'pitch_m'), pitchHM: req(num(r.pitch_h_m), 'pitch_h_m'),
      gcr: req(num(r.gcr), 'gcr'), rowLossPct: req(num(r.row_loss_pct), 'row_loss_pct'),
      gainPct: req(num(r.bifacial_gain_pct), 'bifacial_gain_pct'), factor: req(num(r.install_factor), 'install_factor'),
    })),
    postHeight: csv('post_height_factor.csv').map((r) => ({
      cls: r.class, tilt: req(num(r.tilt_deg), 'tilt_deg'), postH: req(num(r.post_h_m), 'post_h_m'), gainRatio: req(num(r.gain_ratio), 'gain_ratio'),
    })),
    rules: csv('local_install_rules.csv').map((r) => ({
      sido: r.sido, sigungu: r.sigungu,
      parallelRequired: flag(r.roof_parallel_required), parallelTolDeg: num(r.roof_parallel_tol_deg), maxGapM: num(r.roof_max_gap_m),
      exemptIfHidden: flag(r.roof_parallel_exempt_if_hidden), roofMaxHeightM: num(r.roof_max_height_m),
      flatMaxHeightM: num(r.flat_roof_max_height_m), flatMaxTiltDeg: num(r.flat_roof_max_tilt_deg),
      groundMaxHeightM: num(r.ground_max_height_m), residentialSetbackM: num(r.residential_setback_m),
      status: r.status, checked: r.checked, source: r.source, memo: r.memo,
    })),
    kpx: csv('kpx_utilization_2021_2025.csv').map((r) => ({
      level: r.level as HoursLevel, sido: r.sido, sigungu: r.sigungu,
      util: Object.fromEntries(years.map((y) => [y, num(r[`util_${y}`])])), util3y: num(r.util_3y_avg), note: r.note,
    })),
    ghi: csv('ghi_nasa_power_grid.csv').map((r) => ({
      lat: req(num(r.lat), 'lat'), lon: req(num(r.lon), 'lon'), ann: req(num(r.ghi_ann), 'ghi_ann'),
      months: Array.from({ length: 12 }, (_, i) => req(num(r[`m${String(i + 1).padStart(2, '0')}`]), 'ghi month')),
    })),
    hourlyBand: csv('hourly_irradiance_band.csv').map((r) => ({
      band: r.band as Band, month: req(num(r.month), 'month'), hour: req(num(r.hour_kst), 'hour_kst'),
      gb: req(num(r.gb_h_wm2), 'gb'), gd: req(num(r.gd_h_wm2), 'gd'), ghi: req(num(r.ghi_wm2), 'ghi'), t2m: req(num(r.t2m_c), 't2m'),
      lat: req(num(r.lat), 'lat'), lon: req(num(r.lon), 'lon'),
    })),
    clipping: csv('clipping_band.csv').map((r) => ({
      band: r.band as Band, tilt: req(num(r.tilt_deg), 'tilt_deg'), ratio: req(num(r.dc_ac_ratio), 'dc_ac_ratio'),
      clipPct: req(num(r.clip_pct), 'clip_pct'), p99: req(num(r.p99_kw_per_kwp), 'p99'), pmax: req(num(r.max_kw_per_kwp), 'pmax'),
    })),
    transposition: csv('transposition_pvgis.csv').map((r) => ({
      region: r.lut_region, h0: req(num(r.h0_kwh_m2_y), 'h0'), h15: req(num(r.h15_kwh_m2_y), 'h15'), h30: req(num(r.h30_kwh_m2_y), 'h30'),
      t15: req(num(r.t15), 't15'), t30: req(num(r.t30), 't30'),
    })),
  };
}

export const PV_FILES = [
  'capacity_weights_2022.json', 'clipping_band.csv', 'ghi_nasa_power_grid.csv', 'hourly_irradiance_band.csv',
  'install_factor_leveled_sloped.csv', 'install_factor_post1m.csv', 'install_factor_roof_pitch.csv',
  'kpx_utilization_2021_2025.csv', 'local_install_rules.csv', 'post_height_factor.csv', 'region_hours_15deg.csv',
  'sido_points.json', 'transposition_pvgis.csv', 'pvgis_lut.json',
] as const;
