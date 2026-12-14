/**
 * 태양광 발전시간 — 회사 설계기준 · 지자체 설치기준 검사(5.11 · 5.16).
 * 지자체 기준은 data/pv/local_install_rules.csv(시군구 행 → 시도 `*` 행 → 전국 `*,*` 행). 걸린 행이 여럿이면 더 엄격한 값을 쓴다.
 * 판정 차례: INVALID > CONFLICT > WARN > UNVERIFIED > OK.
 */
import type { LocalRuleRow, PvData } from './data';
import { PV_DESIGN } from './design';
import { leveledHeightLimit, maxTiltForHeight, topHeight, type HeightCase } from './geometry';
import type { InstallType, RegionMatch, ReviewMode } from './types';

export type RuleLevel = 'OK' | 'WARN' | 'CONFLICT' | 'UNVERIFIED' | 'INVALID';
const RANK: Record<RuleLevel, number> = { OK: 0, UNVERIFIED: 1, WARN: 2, CONFLICT: 3, INVALID: 4 };
export const worse = (a: RuleLevel, b: RuleLevel): RuleLevel => (RANK[a] >= RANK[b] ? a : b);

export interface LocalRuleCheck {
  level: RuleLevel;
  reasons: string[];
  appliedRows: { sido: string; sigungu: string; status: string; source: string; checked: string }[];
  /** 검사에 쓴 구조물 최상단 높이(지붕면 · 지면에서 연직) */
  topHeightM: number;
  maxTiltByHeightDeg?: number;
  /** 평행 설치 의무 지역 — 조례대로 밀착 평행 설치(β = p · 양면 이득 0)했을 때 */
  compliantAlternative?: { tiltDeg: number; hoursPerDay: number };
  /** 근거가 2차 출처 · 입법예고 · 기사 · 2020 조사 — 배지 옆 「근거 확인 필요」 */
  sourceCheck: boolean;
  /**
   * 주거지 이격거리 — 정보 표시용, 계산하지 않는다(5.11 7번). from 'law' 는 전국 행의 법 상한(2026.9.18 시행 재생에너지법 시행령 —
   * 주거지 5호 이상 최대 200m, 조례가 그보다 멀게 못 정한다), 'local' 은 시도 · 시군구 조례 행의 값이고 법 상한을 넘으면 overLawM 에
   * 그 상한(조례 정비 대상 — 충주 300m). 같은 200m 라도 상한과 조례는 뜻이 달라 화면이 가른다
   */
  residentialSetback: { m: number; from: 'law' | 'local'; overLawM?: number } | null;
}

function setbackOf(rows: LocalRuleRow[]): LocalRuleCheck['residentialSetback'] {
  const row = rows.find((r) => r.residentialSetbackM != null);
  if (!row || row.residentialSetbackM == null) return null;
  if (row.sido === '*') return { m: row.residentialSetbackM, from: 'law' };
  const law = rows.find((r) => r.sido === '*' && r.residentialSetbackM != null)?.residentialSetbackM;
  return { m: row.residentialSetbackM, from: 'local', ...(law != null && row.residentialSetbackM > law ? { overLawM: law } : {}) };
}

/** 검사할 설계 하나 */
export interface RuleQuery {
  installType: InstallType;
  /** 지붕 경사 p(지상형은 0) */
  roofPitchDeg: number;
  tiltDeg: number;
  postHeightM: number;
  moduleLengthM: number;
  parapetHidden?: boolean;
  reviewMode?: ReviewMode;
  /** 배치(5.12)로 잰 최상단 — 수평 가대형은 줄마다 다르다 */
  topHeightM?: number;
  /** 수평 가대형 · 도형 없음 — 용마루~처마 수평 거리(5.9) */
  roofDepthM?: number;
  allowWorkPlatform?: boolean;
}

const WEAK = new Set(['survey2020', 'news', 'proposed', 'secondary']);
const minOf = (vs: (number | null)[]): number | null => {
  const xs = vs.filter((v): v is number => v != null);
  return xs.length ? Math.min(...xs) : null;
};

/** 걸린 행 — 시군구 · 시도 · 전국 */
export function rulesFor(d: PvData, region: Pick<RegionMatch, 'sido' | 'sigungu'>): { rows: LocalRuleRow[]; registered: boolean } {
  const sg = d.rules.filter((r) => r.sido === region.sido && region.sigungu && r.sigungu === region.sigungu);
  const sd = d.rules.filter((r) => r.sido === region.sido && r.sigungu === '*');
  const nat = d.rules.filter((r) => r.sido === '*' && r.sigungu === '*');
  return { rows: [...sg, ...sd, ...nat], registered: sg.length + sd.length > 0 };
}

/** 지붕 경사가 이보다 작으면 평지붕 규칙(평지붕 높이 · 경사 상한) */
export const isFlatRoof = (installType: InstallType, p: number) => installType !== 'ground' && p < PV_DESIGN.FLAT_RULE_MAX_PITCH;

/** 검사에 쓰는 최상단 높이(5.9) */
export function ruleTopHeight(q: RuleQuery): number {
  if (q.topHeightM != null) return q.topHeightM;
  const { installType: t, tiltDeg: b, postHeightM: H, moduleLengthM: L, roofPitchDeg: p } = q;
  if (t === 'ground') return topHeight('ground', b, H, L);
  if (t === 'roof_parallel') return topHeight('roof_parallel', b, H, L, p);
  if (t === 'roof_tilted') return topHeight('roof_tilted', b, H, L, p);
  const flat = topHeight('flat_roof', b, H, L);
  if (p < 0.5) return flat;
  // 기운 지붕 위 수평 가대 — 내려갈수록 지붕에서 멀어진다. 줄은 높이 한도 H_lim 까지만 깐다(5.9 · 5.12)
  const hlim = leveledHeightLimit(p, q.allowWorkPlatform ?? PV_DESIGN.ALLOW_WORK_PLATFORM);
  if (q.roofDepthM != null) return Math.min(Math.max(flat, hlim), flat + q.roofDepthM * Math.tan((p * Math.PI) / 180));
  // 깊이를 모르면 — 경사지붕은 한도(2.0m)까지 찬다고 본다. 평지붕 규칙(p < 5°)은 첫 줄 높이(깊이 따라 오른다 — 도형을 넣으면 줄마다 잰다)
  return p < PV_DESIGN.FLAT_RULE_MAX_PITCH ? flat : Math.max(flat, hlim);
}

/**
 * 지자체 설치기준 검사(5.11). 회사 기준(포스트 0.7m · 20°)도 1번 규칙으로 같이 본다 — 매입 평가는 경고로(5.16).
 * compliantHours: 평행 설치 의무 지역에서 「조례대로 밀착 평행」 발전시간을 낼 함수(부르는 쪽이 준다)
 */
export function checkLocalRules(
  d: PvData,
  region: Pick<RegionMatch, 'sido' | 'sigungu'>,
  q: RuleQuery,
  compliantHours?: (tiltDeg: number) => number,
): LocalRuleCheck {
  const reasons: string[] = [];
  let level: RuleLevel = 'OK';
  const raise = (l: RuleLevel, why: string) => {
    level = worse(level, l);
    reasons.push(why);
  };
  const acq = q.reviewMode === 'acquisition';
  const { rows, registered } = rulesFor(d, region);
  const top = ruleTopHeight(q);
  const out: LocalRuleCheck = {
    level: 'OK',
    reasons,
    appliedRows: rows.map((r) => ({ sido: r.sido, sigungu: r.sigungu, status: r.status, source: r.source, checked: r.checked })),
    topHeightM: Math.round(top * 1000) / 1000,
    sourceCheck: rows.some((r) => WEAK.has(r.status)),
    residentialSetback: setbackOf(rows),
  };

  // 1. 회사 기준
  if (q.postHeightM < PV_DESIGN.MIN_POST_M - 1e-9) {
    if (acq) raise('WARN', `회사 기준 포스트 ${PV_DESIGN.MIN_POST_M}m 미만`);
    else raise('INVALID', `부착형 금지 — 포스트 ${PV_DESIGN.MIN_POST_M}m 이상`);
  }
  if (q.tiltDeg > PV_DESIGN.EVAL_MAX_TILT_DEG + 1e-9) raise('INVALID', `모듈 경사 ${PV_DESIGN.EVAL_MAX_TILT_DEG}° 초과 — 설치 보정 표 범위 밖`);
  else if (q.tiltDeg > PV_DESIGN.MAX_TILT_DEG + 1e-9) {
    if (acq) raise('WARN', `회사 기준 최대 ${PV_DESIGN.MAX_TILT_DEG}° 초과`);
    else raise('INVALID', `회사 설계기준 최대 ${PV_DESIGN.MAX_TILT_DEG}° 초과`);
  }

  const ground = q.installType === 'ground';
  const flat = isFlatRoof(q.installType, q.roofPitchDeg);
  const sloped = !ground && !flat;

  // 2. 경사지붕 평행 설치 의무
  const parallelRows = rows.filter((r) => r.parallelRequired);
  if (sloped && parallelRows.length) {
    const tol = minOf(parallelRows.map((r) => r.parallelTolDeg)) ?? 0;
    const gap = minOf(parallelRows.map((r) => r.maxGapM));
    const notParallel =
      q.installType === 'roof_leveled' || (q.installType === 'roof_tilted' && Math.abs(q.tiltDeg - q.roofPitchDeg) > tol + 1e-9);
    const tooHigh = gap != null && q.postHeightM > gap + 1e-9;
    if (notParallel || tooHigh) {
      const exempt = parallelRows.every((r) => r.exemptIfHidden);
      const what = [
        notParallel ? (q.installType === 'roof_leveled' ? '수평 가대는 지붕면과 평행이 아님' : `지붕면과 ${Math.abs(q.tiltDeg - q.roofPitchDeg).toFixed(0)}° 차이(허용 ${tol}°)`) : null,
        tooHigh ? `모듈 하단 ${q.postHeightM}m > ${gap}m` : null,
      ].filter(Boolean).join(' · ');
      if (exempt && q.parapetHidden === true) raise('WARN', `평행 설치 의무 지역(${what}) — 난간 등으로 보이지 않으면 미적용, 현장 확인`);
      else raise('CONFLICT', `평행 설치 의무 지역(${what}) — 인삼밭형 · 수평 가대형 · 포스트 ${PV_DESIGN.MIN_POST_M}m 불가(회사 기준과 충돌). 지자체 완화 심의 대상`);
      if (compliantHours) out.compliantAlternative = { tiltDeg: q.roofPitchDeg, hoursPerDay: compliantHours(q.roofPitchDeg) };
    }
  }

  // 3 · 4. 높이 · 평지붕 경사 상한
  const maxH = ground ? minOf(rows.map((r) => r.groundMaxHeightM)) : flat ? minOf(rows.map((r) => r.flatMaxHeightM)) : minOf(rows.map((r) => r.roofMaxHeightM));
  if (maxH != null && top > maxH + 1e-9) {
    const kind: HeightCase = ground ? 'ground' : flat || q.installType === 'roof_leveled' ? 'flat_roof' : q.installType === 'roof_tilted' ? 'roof_tilted' : 'roof_parallel';
    const mt = q.installType === 'roof_leveled' && !flat ? undefined : maxTiltForHeight(kind, q.postHeightM, q.moduleLengthM, maxH, q.roofPitchDeg);
    if (mt != null) out.maxTiltByHeightDeg = mt;
    raise('CONFLICT', `구조물 최상단 ${top.toFixed(2)}m > 지자체 상한 ${maxH}m${mt != null ? ` — 최대 ${mt.toFixed(1)}°` : ''}`);
  }
  if (flat) {
    const maxT = minOf(rows.map((r) => r.flatMaxTiltDeg));
    if (maxT != null && q.tiltDeg > maxT + 1e-9) raise('CONFLICT', `평지붕 모듈 경사 ${q.tiltDeg}° > 지자체 상한 ${maxT}°`);
  }

  // 5. 조례 미등록
  if (!registered) raise('UNVERIFIED', '조례 미등록 — 자치법규정보시스템에서 도시·군계획조례 확인 필요');

  out.level = level;
  return out;
}
