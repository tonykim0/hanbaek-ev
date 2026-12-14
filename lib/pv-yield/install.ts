/**
 * 태양광 발전시간 — 설치 보정 S(5.4) · 포스트 높이 보정 r_h · 지붕 기본안(3장).
 * S = (1 − row_loss) × (1 + gain″) · gain″ = gain × (φ_bi / 0.8) × r_h — 표는 포스트 1.0m 기준이다.
 */
import { PV_DESIGN } from './design';
import type { InstallKind, InstallRow, LeveledSlopedRow, PvData } from './data';
import { normalizeAzimuth } from './region';
import type { Band, InstallFactor, InstallType } from './types';

export type HeightClass = 'roof' | 'leveled_flat' | 'leveled_sloped' | 'ground';

/** 지붕 기본안(3장): 평지붕(p < 5) · 동 · 서 · 북향은 수평 가대형, 남향(|γ_roof| ≤ 45)은 평행형 */
export function defaultInstallType(roofPitchDeg: number, roofAzimuthDeg: number): InstallType {
  if (roofPitchDeg < PV_DESIGN.FLAT_RULE_MAX_PITCH) return 'roof_leveled';
  return Math.abs(normalizeAzimuth(roofAzimuthDeg)) <= 45 ? 'roof_parallel' : 'roof_leveled';
}

/** 반사율 — 지붕 [백색 도장] 0.6 · 아니면 0.3, 지상 [쇄석] 0.3 · 아니면 0.2. 저절로 올리지 않는다 */
export const albedoOf = (ground: boolean, checked: boolean | undefined): number =>
  ground ? (checked ? PV_DESIGN.ALBEDO.groundGravel : PV_DESIGN.ALBEDO.ground) : (checked ? PV_DESIGN.ALBEDO.roofWhite : PV_DESIGN.ALBEDO.roof);

/** 직선 보간(격자 밖은 끝값) — xs 는 오름차순 */
export function lerpOn(xs: number[], ys: number[], x: number): number {
  if (xs.length === 1) return ys[0];
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  let i = 0;
  while (x > xs[i + 1]) i++;
  const t = (x - xs[i]) / (xs[i + 1] - xs[i]);
  return ys[i] * (1 - t) + ys[i + 1] * t;
}
const uniq = (v: number[]) => [...new Set(v)].sort((a, b) => a - b);

type Parts = { rl: number; gain: number; gcr: number; pitch: number; pitchH: number };
/** (가로축 a · 세로축 b) 두 축 직선 보간 — 줄마다 손실 · 이득 · 간격을 따로 보간한다 */
function interp2<T>(rows: T[], aOf: (r: T) => number, bOf: (r: T) => number, a: number, b: number, partsOf: (r: T) => Parts): Parts {
  const as = uniq(rows.map(aOf));
  const atA = (av: number): Parts => {
    const line = rows.filter((r) => aOf(r) === av).sort((x, y) => bOf(x) - bOf(y));
    const bs = line.map(bOf);
    const pick = (k: keyof Parts) => lerpOn(bs, line.map((r) => partsOf(r)[k]), b);
    return { rl: pick('rl'), gain: pick('gain'), gcr: pick('gcr'), pitch: pick('pitch'), pitchH: pick('pitchH') };
  };
  const per = as.map(atA);
  const pick = (k: keyof Parts) => lerpOn(as, per.map((p) => p[k]), a);
  return { rl: pick('rl'), gain: pick('gain'), gcr: pick('gcr'), pitch: pick('pitch'), pitchH: pick('pitchH') };
}

/** 포스트 높이 보정 r_h(class, β, H) — r_h(1.0) = 1 · β · H 선형 · 격자 밖 끝값(β 10 은 15 값) */
export function postHeightRatio(d: PvData, cls: HeightClass, tiltDeg: number, postHeightM: number): number {
  const rows = d.postHeight.filter((r) => r.cls === cls);
  if (!rows.length) return 1;
  const tilts = uniq(rows.map((r) => r.tilt));
  const at = tilts.map((t) => {
    const line = rows.filter((r) => r.tilt === t).sort((x, y) => x.postH - y.postH);
    return lerpOn(line.map((r) => r.postH), line.map((r) => r.gainRatio), postHeightM);
  });
  return lerpOn(tilts, at, tiltDeg);
}

export interface InstallQuery {
  band: Band;
  install: InstallKind;
  tiltDeg: number;
  azimuthDeg: number;
  albedo: number;
  bifacial: boolean;
  bifaciality?: number;
  /** 넣지 않으면 표의 1.0m 그대로(r_h = 1) */
  postHeightM?: number;
  heightClass?: HeightClass;
  /** 완경사 가대 p′(수평 가대형만) */
  platformSlopeDeg?: number;
  /** 지붕 경사 — install 'roof' 의 표를 고른다(12° · 5° · 18° 프리셋) */
  roofPitchDeg?: number;
}

const partsOfRow = (r: InstallRow): Parts => ({ rl: r.rowLossPct / 100, gain: r.gainPct / 100, gcr: r.gcr, pitch: r.pitchM, pitchH: r.pitchM });
const partsOfSloped = (r: LeveledSlopedRow): Parts => ({ rl: r.rowLossPct / 100, gain: r.gainPct / 100, gcr: r.gcr, pitch: r.pitchM, pitchH: r.pitchHM });

/** 반사율은 프리셋만 — 표에 없는 값이면 가장 가까운 것 */
function albedoIn(values: number[], albedo: number): number {
  return values.reduce((a, b) => (Math.abs(b - albedo) < Math.abs(a - albedo) ? b : a));
}

/** 지붕 경사 프리셋(5.4) — 12° 는 post1m 표, 5° · 18° 는 roof_pitch 표. 그 밖은 가까운 프리셋 + 경고 */
export function roofPreset(roofPitchDeg: number): { preset: number; warning?: string } {
  const presets = PV_DESIGN.ROOF_PITCH_PRESETS.filter((p) => p >= PV_DESIGN.FLAT_RULE_MAX_PITCH);
  const preset = presets.reduce((a, b) => (Math.abs(b - roofPitchDeg) < Math.abs(a - roofPitchDeg) ? b : a));
  return Math.abs(preset - roofPitchDeg) < 0.05 ? { preset } : { preset, warning: `지붕 경사 실측 ${round1(roofPitchDeg)}°, ${preset}° 기준 보정` };
}
const round1 = (v: number) => Math.round(v * 10) / 10;

/** 설치 보정 S(5.4) */
export function installFactor(d: PvData, q: InstallQuery): InstallFactor {
  const warnings: string[] = [];
  const phi = q.bifaciality ?? PV_DESIGN.BIFACIALITY;
  let gamma = normalizeAzimuth(q.azimuthDeg);
  const maxAz = q.install === 'leveled' ? 45 : 90;
  if (Math.abs(gamma) > maxAz) {
    if (q.install !== 'leveled') warnings.push('북쪽을 향한 면은 발전량이 크게 줄어듭니다 — 설치 보정은 ±90° 값');
    gamma = Math.sign(gamma) * maxAz;
  }
  let rows: InstallRow[];
  if (q.install === 'roof' && q.roofPitchDeg != null) {
    const { preset, warning } = roofPreset(q.roofPitchDeg);
    if (warning) warnings.push(warning);
    rows = preset === 12 ? d.install.filter((r) => r.install === 'roof') : d.roofPitch.filter((r) => r.roofPitch === preset);
  } else {
    rows = d.install.filter((r) => r.install === q.install);
  }
  rows = rows.filter((r) => r.band === q.band);
  if (!rows.length) throw new Error(`설치 보정 표에 ${q.band} · ${q.install} 없음`);
  const albedo = albedoIn(uniq(rows.map((r) => r.albedo)), q.albedo);
  rows = rows.filter((r) => r.albedo === albedo);
  const rowAz = uniq(rows.map((r) => r.azimuth));
  if (gamma < rowAz[0] || gamma > rowAz[rowAz.length - 1]) gamma = Math.min(Math.max(gamma, rowAz[0]), rowAz[rowAz.length - 1]);

  let parts = interp2(rows, (r) => r.azimuth, (r) => r.tilt, gamma, q.tiltDeg, partsOfRow);
  const slope = q.platformSlopeDeg ?? 0;
  let azRatio = 1;
  if (q.install === 'leveled' && slope > 0) {
    const sloped = d.leveledSloped.filter((r) => r.band === q.band && r.albedo === albedoIn(uniq(d.leveledSloped.map((x) => x.albedo)), q.albedo));
    const flat = interp2(rows, (r) => r.azimuth, (r) => r.tilt, 0, q.tiltDeg, partsOfRow);
    const toS = (p: Parts) => (1 - p.rl) * (1 + p.gain);
    azRatio = toS(parts) / toS(flat); // 방위 ±45 는 수평 가대 표의 (±45 ÷ 0) 비율로 근사
    parts = interp2(sloped, (r) => r.platformSlope, (r) => r.tilt, slope, q.tiltDeg, partsOfSloped);
  }
  const postRatio = q.postHeightM != null && q.heightClass ? postHeightRatio(d, q.heightClass, q.tiltDeg, q.postHeightM) : 1;
  const gain = q.bifacial ? parts.gain * (phi / 0.8) * postRatio : 0;
  const S = (1 - parts.rl) * (1 + gain) * azRatio;
  return { S, rowLoss: parts.rl, bifacialGain: gain, gcr: parts.gcr, pitchM: parts.pitch, pitchHM: parts.pitchH, postRatio, warnings };
}

/** 설치형태 → 표 · 높이 구분 */
export function installKindOf(type: InstallType): InstallKind {
  return type === 'ground' ? 'ground' : type === 'roof_leveled' ? 'leveled' : 'roof';
}
export function heightClassOf(type: InstallType, roofPitchDeg: number): HeightClass {
  if (type === 'ground') return 'ground';
  if (type === 'roof_leveled') return roofPitchDeg < PV_DESIGN.FLAT_RULE_MAX_PITCH ? 'leveled_flat' : 'leveled_sloped';
  return 'roof';
}
