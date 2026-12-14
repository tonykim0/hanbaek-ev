/**
 * 태양광 발전시간 — 3.6시간 목표 설계안(5.10) · 지상형 방위 선택(5.13) · 수평 가대형 배치안(5.14).
 * 후보 하나의 발전시간 h = h_base × F(β, γ_m) × S × k. 3.6h 판정은 소수 둘째 자리 반올림값으로 한다(5.6).
 * 2·3단 수평 가대(·인삼밭형)의 S 는 지상형 표(세로 2단)로 근사한다(5.14).
 */
import type { PvData } from './data';
import { PV_DESIGN } from './design';
import { tiltAzimuthFactor } from './factor';
import { topHeightCheck } from './geometry';
import { albedoOf, defaultInstallType, heightClassOf, installFactor, installKindOf } from './install';
import { area, bestSplit, ewPlan, isConcave, layout, type EwPlanOut, type LayoutCfg, type LayoutOut, type Pt } from './layout';
import { getBaseHours, normalizeAzimuth } from './region';
import { checkLocalRules, type LocalRuleCheck } from './rules';
import { deg } from './sun';
import type { InstallFactor, InstallType, PvInput, RegionMatch, ReviewMode, RoofFace } from './types';

/** 설치형태 이름(2장) */
export const INSTALL_LABEL: Record<InstallType, string> = {
  roof_parallel: '평행형',
  roof_tilted: '인삼밭형',
  roof_leveled: '수평 가대형',
  ground: '지상형',
};

export const round2 = (h: number): number => Number(h.toFixed(2));
export const meetsTarget = (h: number): boolean => round2(h) >= PV_DESIGN.TARGET_H - 1e-9;
export const modeFactor = (mode: PvInput['mode']): number => (mode === 'conservative' ? PV_DESIGN.CONSERVATIVE_K : 1);
/** 모듈 경사 방향 길이 — 단수만큼 잇는다(지상형은 세로 2단이 기본) */
export const rowLength = (tiers: number): number => tiers * PV_DESIGN.MODULE_L_M + (tiers - 1) * PV_DESIGN.MODULE_GAP_M;

/** 높이 · 줄 간격을 잴 모듈 길이 — 매입 평가는 기존 설비의 길이를 몰라 LUT 를 지은 길이(지붕 2.28 · 지상 4.56 — 9장 K), 신규 설계는 단수만큼 */
export const moduleLengthOf = (reviewMode: ReviewMode, t: InstallType, tiers: number): number =>
  reviewMode === 'acquisition'
    ? (t === 'ground' ? PV_DESIGN.LUT_GROUND_L_M : PV_DESIGN.LUT_ROOF_L_M)
    : t === 'ground' ? rowLength(Math.max(2, tiers)) : rowLength(tiers);

/** 포스트 권장값(5.15) — 지붕 0.7m · 지상 1.0m · 눈 많은 지역 1.0m */
export function recommendedPostHeight(input: Pick<PvInput, 'installType' | 'heavySnow'>): number {
  if (input.heavySnow) return PV_DESIGN.HEAVY_SNOW_POST_M;
  return input.installType === 'ground' ? PV_DESIGN.DEFAULT_POST_GROUND_M : PV_DESIGN.DEFAULT_POST_ROOF_M;
}

/** 수평 가대형의 모듈 방위(3장) — 북향은 지붕 반대(|γ_m| ≤ 45) · 동서향 · 평지붕(도형 없음)은 정남 */
export function leveledFaceOf(roofPitchDeg: number, roofAzimuthDeg: number): number {
  const g = normalizeAzimuth(roofAzimuthDeg);
  if (roofPitchDeg >= PV_DESIGN.FLAT_RULE_MAX_PITCH && Math.abs(g) > 135) return normalizeAzimuth(g - 180);
  return 0;
}

/** 바깥 법선 방위가 |γ| ≤ 45 이고 정남 · 남동 · 남서와 5° 이상 다른 변 중 가장 긴 변의 방위(5.13 · 건물 모서리 정렬) */
export function edgeFace(poly: Pt[]): number | null {
  const P = area(poly) < 0 ? poly.slice().reverse() : poly;
  let best: { g: number; len: number } | null = null;
  for (let i = 0; i < P.length; i++) {
    const A = P[i];
    const B = P[(i + 1) % P.length];
    const dx = B[0] - A[0];
    const dy = B[1] - A[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) continue;
    const g = Math.round(deg(Math.atan2(-dy / len, dx / len)) * 10) / 10; // 바깥 법선 (dy, −dx) 의 방위
    if (Math.abs(g) > 45 + 1e-9) continue;
    if (Math.min(Math.abs(g), Math.abs(g + 45), Math.abs(g - 45)) < 5) continue;
    if (!best || len > best.len) best = { g: normalizeAzimuth(g), len };
  }
  return best ? best.g : null;
}

export interface DesignSpec {
  installType: InstallType;
  tiltDeg: number;
  /** 모듈 방위 γ_m — 평행형 · 인삼밭형은 지붕면 방위 */
  faceDeg: number;
  albedo: number;
  postHeightM: number;
  platformSlopeDeg: number;
  tiers: number;
}
export interface DesignCandidate extends DesignSpec {
  role: 'base' | 'supplement';
  /** 설치 보정의 분해(그늘 · 양면 · 줄 간격) */
  install: InstallFactor;
  S: number;
  F: number;
  hoursPerDay: number;
  capacityRatio: number;
  pitchM: number;
  layout?: LayoutOut;
  annualKwh?: number;
  rule: LocalRuleCheck;
  /** 3.6h 설계안에서 뺀 까닭(지자체 CONFLICT · 회사 기준 INVALID) */
  excluded?: string;
  warnings: string[];
}

export interface DesignContext {
  d: PvData;
  region: RegionMatch;
  hBase: number;
  k: number;
  lat: number;
  site: 'roof' | 'ground';
  roofPitchDeg: number;
  roofAzimuthDeg: number;
  bifacial: boolean;
  bifaciality?: number;
  parapetHidden?: boolean;
  reviewMode: ReviewMode;
  skipLocalRules: boolean;
  face?: RoofFace;
  cfg: Partial<LayoutCfg>;
  roofDepthM?: number;
  post: number;
  /** 지상형 모듈 방위를 사람이 정했으면 */
  facing?: number;
  checked: boolean;
}

export function designContext(d: PvData, region: RegionMatch, input: PvInput): DesignContext {
  const site = input.installType === 'ground' ? 'ground' : 'roof';
  const cfg: Partial<LayoutCfg> = {};
  if (input.railHeightM != null) cfg.RAIL_H_M = input.railHeightM;
  if (input.allowWorkPlatform != null) cfg.ALLOW_WORK_PLATFORM = input.allowWorkPlatform;
  return {
    d,
    region,
    hBase: getBaseHours(d, region),
    k: modeFactor(input.mode),
    lat: input.lat,
    site,
    roofPitchDeg: site === 'ground' ? 0 : (input.roofPitchDeg ?? PV_DESIGN.DEFAULT_ROOF_PITCH_DEG),
    roofAzimuthDeg: normalizeAzimuth(site === 'ground' ? input.azimuthDeg : (input.roofAzimuthDeg ?? input.azimuthDeg)),
    bifacial: input.bifacial,
    bifaciality: input.bifaciality,
    parapetHidden: input.parapetHidden,
    reviewMode: input.reviewMode ?? 'design',
    skipLocalRules: !!input.skipLocalRules,
    face: input.face && input.face.polygon.length >= 3 ? input.face : undefined,
    cfg,
    roofDepthM: input.roofDepthM,
    post: recommendedPostHeight(input),
    facing: typeof input.facing === 'number' ? input.facing : undefined,
    checked: site === 'ground' ? !!input.gravel : !!input.whiteRoof,
  };
}

/** 도형 위 배치 수량 — 오목하면 나눠서(5.12b) */
export function layoutOf(ctx: DesignContext, s: DesignSpec): LayoutOut | undefined {
  if (!ctx.face) return undefined;
  const poly = ctx.face.polygon as Pt[];
  const opts = {
    beta: s.tiltDeg,
    face: s.faceDeg,
    lat: ctx.lat,
    cfg: ctx.cfg,
    edgeKinds: ctx.face.edgeKinds,
    platform: s.platformSlopeDeg,
    postH: s.postHeightM,
    tiers: s.tiers,
  };
  if (isConcave(poly)) {
    const sp = bestSplit(poly, ctx.roofAzimuthDeg, ctx.roofPitchDeg, s.installType, opts);
    const parts = sp.pick.layouts;
    const first = parts.find((x) => x.modules > 0) ?? parts[0];
    const heights = parts.map((x) => x.maxHeightM).filter((v): v is number => v != null);
    return {
      ...first,
      modules: sp.pick.modules,
      portrait: parts.reduce((t, x) => t + x.portrait, 0),
      landscape: parts.reduce((t, x) => t + x.landscape, 0),
      kw: sp.pick.kw,
      rows: parts.flatMap((x) => x.rows),
      draw: parts.flatMap((x) => x.draw ?? []),
      maxHeightM: heights.length ? Math.max(...heights) : undefined,
      warnings: [...new Set(parts.flatMap((x) => x.warnings))],
    };
  }
  return layout(poly, ctx.roofAzimuthDeg, ctx.roofPitchDeg, s.installType, opts);
}

/** 후보 하나 — S · F · h · 설치용량 비율 · 줄 간격 · (도형이면) 배치 · 지자체 검사 */
export function evaluate(ctx: DesignContext, s: DesignSpec, role: DesignCandidate['role'], lay?: LayoutOut | null): DesignCandidate {
  const { d, region } = ctx;
  const p = ctx.roofPitchDeg;
  const t = s.installType;
  const multi = t !== 'ground' && s.tiers >= 2; // 2 · 3단 지붕 가대는 지상형 표로 근사
  const kind = multi ? 'ground' : installKindOf(t);
  const cls = multi ? 'ground' : heightClassOf(t, p);
  const f = installFactor(d, {
    band: region.band,
    install: kind,
    tiltDeg: s.tiltDeg,
    azimuthDeg: s.faceDeg,
    albedo: multi ? PV_DESIGN.ALBEDO.roof : s.albedo, // 2 · 3단은 지상형 표 ρ 0.3 으로 근사(5.14)
    bifacial: ctx.bifacial,
    bifaciality: ctx.bifaciality,
    postHeightM: s.postHeightM,
    heightClass: cls,
    platformSlopeDeg: t === 'roof_leveled' && !multi ? s.platformSlopeDeg : undefined,
    roofPitchDeg: kind === 'roof' ? p : undefined,
  });
  const F = tiltAzimuthFactor(d, region.lutRegion, s.tiltDeg, s.faceDeg);
  const h = ctx.hBase * F * f.S * ctx.k;
  const L = moduleLengthOf(ctx.reviewMode, t, s.tiers);
  const gcrH = f.pitchHM > 0 ? (f.gcr * f.pitchM) / f.pitchHM : f.gcr; // 완경사 가대 표의 gcr 은 가대면 따라 — 수평으로
  const capacityRatio = t === 'roof_parallel' ? 1 : t === 'roof_leveled' ? gcrH * Math.cos((p * Math.PI) / 180) : f.gcr;
  const L0 = lay === undefined ? layoutOf(ctx, s) : (lay ?? undefined);
  const warnings = [...f.warnings];
  if (L0) {
    warnings.push(...L0.warnings);
    if (L0.maxHeightM != null && t !== 'ground') {
      const chk = topHeightCheck(L0.maxHeightM, p >= PV_DESIGN.FLAT_RULE_MAX_PITCH, ctx.cfg.ALLOW_WORK_PLATFORM ?? PV_DESIGN.ALLOW_WORK_PLATFORM);
      if (chk === 'WARN') warnings.push('작업발판·구조 검토 필요');
    }
  }
  const rule = checkLocalRules(
    d,
    region,
    {
      installType: t,
      roofPitchDeg: p,
      tiltDeg: s.tiltDeg,
      postHeightM: s.postHeightM,
      moduleLengthM: L,
      parapetHidden: ctx.parapetHidden,
      reviewMode: ctx.reviewMode,
      topHeightM: t === 'roof_leveled' ? L0?.maxHeightM : undefined,
      roofDepthM: ctx.roofDepthM,
      allowWorkPlatform: ctx.cfg.ALLOW_WORK_PLATFORM,
    },
    () => compliantHours(ctx),
  );
  let excluded: string | undefined;
  if (rule.level === 'INVALID') excluded = rule.reasons.join(' · ');
  else if (rule.level === 'CONFLICT' && !ctx.skipLocalRules) excluded = `지자체 기준과 충돌 — ${rule.reasons.join(' · ')}`;
  return {
    ...s,
    role,
    install: f,
    S: f.S,
    F,
    hoursPerDay: h,
    capacityRatio,
    pitchM: L / f.gcr,
    ...(L0 ? { layout: L0, annualKwh: L0.kw * h * 365 } : {}),
    rule,
    excluded,
    warnings: [...new Set(warnings)],
  };
}

/** 조례대로 지붕에 밀착 평행 설치(β = p · 양면 이득 0, 5.11) */
function compliantHours(ctx: DesignContext): number {
  const f = installFactor(ctx.d, {
    band: ctx.region.band,
    install: 'roof',
    tiltDeg: ctx.roofPitchDeg,
    azimuthDeg: ctx.roofAzimuthDeg,
    albedo: PV_DESIGN.ALBEDO.roof,
    bifacial: false,
    roofPitchDeg: ctx.roofPitchDeg,
  });
  return ctx.hBase * tiltAzimuthFactor(ctx.d, ctx.region.lutRegion, ctx.roofPitchDeg, ctx.roofAzimuthDeg) * f.S * ctx.k;
}

const energy = (c: DesignCandidate) => c.annualKwh ?? 0;
const sideRank = (g: number) => (g < 0 ? 0 : g > 0 ? 1 : 0);
const TILT_ORDER = PV_DESIGN.LEVELED_TILT_CANDIDATES as readonly number[];

// ---------------------------------------------------------------- 5.13 지상형 방위
export interface FacingChoice {
  pick: number;
  candidates: { faceDeg: number; modules: number; kw: number; hoursPerDay: number; annualKwh: number; deltaPct: number }[];
  reason: string;
}
const faceName = (g: number) => (g === 0 ? '정남' : g === -45 ? '남동' : g === 45 ? '남서' : `${g > 0 ? '서' : '동'}쪽 ${Math.abs(g)}°`);

/** 지상형 — 단수(2 · 3 · 4) 중 매수 최대, 같으면 낮은 단수 */
export function groundTiers(ctx: DesignContext, s: Omit<DesignSpec, 'tiers'>): { tiers: number; lay?: LayoutOut } {
  if (!ctx.face) return { tiers: 2 };
  let best: { tiers: number; lay: LayoutOut } | null = null;
  for (const tiers of PV_DESIGN.GROUND_TIERS) {
    const lay = layoutOf(ctx, { ...s, tiers })!;
    if (!best || lay.modules > best.lay.modules) best = { tiers, lay };
  }
  return best!;
}

export function chooseFacing(ctx: DesignContext, albedo: number): FacingChoice {
  if (!ctx.face) return { pick: 0, candidates: [], reason: '도형 없음 — 정남' };
  const faces = [0, -45, 45];
  const e = edgeFace(ctx.face.polygon as Pt[]);
  if (e != null) faces.push(e);
  const rows = faces.map((g) => {
    const base = { installType: 'ground' as const, tiltDeg: PV_DESIGN.DEFAULT_TILT_DEG, faceDeg: g, albedo, postHeightM: ctx.post, platformSlopeDeg: 0 };
    const { tiers, lay } = groundTiers(ctx, base);
    const c = evaluate(ctx, { ...base, tiers }, 'supplement', lay ?? null);
    return { faceDeg: g, modules: c.layout?.modules ?? 0, kw: c.layout?.kw ?? 0, hoursPerDay: c.hoursPerDay, annualKwh: energy(c) };
  });
  const eMax = Math.max(...rows.map((r) => r.annualKwh));
  const tie = rows.filter((r) => r.annualKwh >= eMax * (1 - PV_DESIGN.FACING_TIE_PCT / 100) - 1e-9);
  tie.sort((a, b) => Math.abs(a.faceDeg) - Math.abs(b.faceDeg) || sideRank(a.faceDeg) - sideRank(b.faceDeg));
  const pick = tie[0].faceDeg;
  const top = rows.reduce((a, b) => (b.annualKwh > a.annualKwh ? b : a));
  const reason =
    top.faceDeg === pick
      ? `${faceName(pick)} 연간 발전량 최대`
      : `${faceName(top.faceDeg)}가 ${(((top.annualKwh - rows.find((r) => r.faceDeg === pick)!.annualKwh) / eMax) * 100).toFixed(1)}% 많지만 ${PV_DESIGN.FACING_TIE_PCT}% 이내 → ${faceName(pick)} 우선`;
  return {
    pick,
    candidates: rows.map((r) => ({ ...r, deltaPct: eMax > 0 ? Math.round((r.annualKwh / eMax - 1) * 1000) / 10 : 0 })),
    reason,
  };
}

// ---------------------------------------------------------------- 5.14 수평 가대형 배치안
export interface LeveledPlanChoice { pick: DesignCandidate; candidates: DesignCandidate[]; reason: string }

/** 5.14 3번 — h ≥ 3.6 인 안 중(없으면 전체) 연간 발전량 최대, 99% 안이면 |γ| 작은 · 남동 · β 15 → 20 → 10 · p′ 작은 · 단수 낮은 */
export function pickPlan(cands: DesignCandidate[]): DesignCandidate {
  const valid = cands.filter((c) => !c.excluded);
  const base = valid.length ? valid : cands;
  const ok = base.filter((c) => meetsTarget(c.hoursPerDay));
  const pool = ok.length ? ok : base;
  const eMax = Math.max(...pool.map(energy));
  const tie = pool.filter((c) => energy(c) >= eMax * (1 - PV_DESIGN.FACING_TIE_PCT / 100) - 1e-9);
  const tIdx = (b: number) => {
    const i = TILT_ORDER.indexOf(b);
    return i < 0 ? TILT_ORDER.length : i;
  };
  tie.sort(
    (a, b) =>
      Math.abs(a.faceDeg) - Math.abs(b.faceDeg) ||
      sideRank(a.faceDeg) - sideRank(b.faceDeg) ||
      tIdx(a.tiltDeg) - tIdx(b.tiltDeg) ||
      a.platformSlopeDeg - b.platformSlopeDeg ||
      a.tiers - b.tiers,
  );
  return tie[0];
}

/** tiers — 비교할 단수(기본 PV_DESIGN.LEVELED_TIERS · 9장 I 는 1 · 2단만) */
export function chooseLeveledPlan(ctx: DesignContext, albedo: number, opts: { tiers?: readonly number[] } = {}): LeveledPlanChoice {
  const tierSet = opts.tiers ?? PV_DESIGN.LEVELED_TIERS;
  const p = ctx.roofPitchDeg;
  const faces = [0, -45, 45];
  const own = leveledFaceOf(p, ctx.roofAzimuthDeg);
  const back = normalizeAzimuth(ctx.roofAzimuthDeg - 180); // 지붕 내림 방향의 정반대 — 완경사 가대를 쓸 수 있는 방위
  if (!faces.includes(own)) faces.push(own);
  if (ctx.face) {
    const e = edgeFace(ctx.face.polygon as Pt[]);
    if (e != null && !faces.includes(e)) faces.push(e);
  }
  const cands: DesignCandidate[] = [];
  for (const g of faces) {
    const slopes = [0];
    if (p >= 0.5 && Math.abs(g) <= 45 && Math.abs(normalizeAzimuth(g - back)) < 1e-6) {
      for (let s = PV_DESIGN.PLATFORM_SLOPE_STEP_DEG; s <= Math.min(p, 20) + 1e-9; s += PV_DESIGN.PLATFORM_SLOPE_STEP_DEG) slopes.push(s);
    }
    for (const beta of TILT_ORDER) {
      for (const ps of slopes) {
        for (const tiers of ps > 0 ? [1] : tierSet) {
          cands.push(
            evaluate(ctx, { installType: 'roof_leveled', tiltDeg: beta, faceDeg: g, albedo, postHeightM: ctx.post, platformSlopeDeg: ps, tiers }, 'supplement'),
          );
        }
      }
    }
  }
  const pick = { ...pickPlan(cands), role: 'base' as const };
  const ok = cands.some((c) => !c.excluded && meetsTarget(c.hoursPerDay));
  const reason = `${ok ? '3.6h 넘는 안' : '3.6h 넘는 안 없음 — 전체'} 중 연간 발전량 최대(1% 안이면 정남 · 남동 · 15° 우선): ${faceName(pick.faceDeg)} · ${pick.tiltDeg}°${pick.platformSlopeDeg ? ` · 가대 ${pick.platformSlopeDeg}°` : ''}${pick.tiers > 1 ? ` · ${pick.tiers}단` : ''}`;
  return { pick, candidates: cands, reason };
}

// ---------------------------------------------------------------- 5.14b 동 · 서향 박공지붕(용마루 남북)
export interface EwOption extends EwPlanOut {
  hoursPerDay: number;
  annualKwh: number;
  rule: LocalRuleCheck;
  excluded?: string;
}
export interface EwRidgeChoice {
  pick: EwOption;
  candidates: EwOption[];
  reason: string;
  /** 벤츄레이터 높이를 몰라 용마루 넘김 안을 세지 못함 */
  needVent: boolean;
}
export interface EwPair { ridgeLenM: number; slopeLenM: number; ventHeightM?: number }

/** 1 · 2단 × β 15 · 20 · 10 × 면마다 따로 · 용마루 넘김 — 고르기는 5.14 3번(3.6h 넘는 안 중 연간 발전량 최대, 1% 안이면 1단 · 따로 · 15°) */
export function ewRidgePlan(ctx: DesignContext, pair: EwPair, albedo: number): EwRidgeChoice {
  const needVent = pair.ventHeightM == null;
  const cands: EwOption[] = [];
  for (const tiers of [1, 2]) {
    for (const beta of TILT_ORDER) {
      for (const cross of [false, true]) {
        if (cross && needVent) continue;
        // 포스트 — 권장값(눈 많은 지역 1.0m). 넘김 안은 용마루 쪽 포스트가 벤츄레이터 위로 오른다(ewPlan 의 ridgePostM)
        const plan = ewPlan(pair.ridgeLenM, pair.slopeLenM, ctx.roofPitchDeg, ctx.lat, tiers, beta, cross, pair.ventHeightM ?? 0, { ...ctx.cfg, MIN_POST_M: ctx.post });
        const c = evaluate(
          ctx,
          { installType: 'roof_leveled', tiltDeg: beta, faceDeg: 0, albedo, postHeightM: plan.ridgePostM, platformSlopeDeg: 0, tiers },
          'supplement',
          null,
        );
        cands.push({ ...plan, hoursPerDay: c.hoursPerDay, annualKwh: plan.kw * c.hoursPerDay * 365, rule: c.rule, ...(c.excluded ? { excluded: c.excluded } : {}) });
      }
    }
  }
  const valid = cands.filter((c) => !c.excluded);
  const base = valid.length ? valid : cands;
  const ok = base.filter((c) => meetsTarget(c.hoursPerDay));
  const pool = ok.length ? ok : base;
  const eMax = Math.max(...pool.map((c) => c.annualKwh));
  const tIdx = (b: number) => TILT_ORDER.indexOf(b);
  const tie = pool
    .filter((c) => c.annualKwh >= eMax * (1 - PV_DESIGN.FACING_TIE_PCT / 100) - 1e-9)
    .sort((a, b) => a.tiers - b.tiers || Number(a.crossRidge) - Number(b.crossRidge) || tIdx(a.tiltDeg) - tIdx(b.tiltDeg));
  const pick = tie[0];
  const what = `${pick.tiers}단 · ${pick.tiltDeg}° · ${pick.crossRidge ? '용마루 넘김' : '면마다 따로'}`;
  const reason = eMax <= 0
    ? '처마 이격 · 높이 제한 뒤 배치 가능 면적 없음'
    : `${ok.length ? '3.6h 넘는 안' : '3.6h 넘는 안 없음 — 전체'} 중 연간 발전량 최대(1% 안이면 1단 · 면마다 따로 우선): ${what}`;
  return { pick, candidates: cands, reason, needVent };
}

// ---------------------------------------------------------------- 5.10 3.6h 설계안
export interface Recommendation {
  status: 'OK' | 'SHORT';
  base: DesignCandidate;
  pick: DesignCandidate;
  facing?: FacingChoice;
  leveledPlan?: LeveledPlanChoice;
  shortfallH?: number;
  candidates: DesignCandidate[];
  checkedHint?: { label: '백색 도장' | '쇄석'; status: 'OK' | 'SHORT'; pick: DesignCandidate };
  /** 후보가 모두 지자체 기준과 충돌해 3.6h 설계안을 고를 수 없음 */
  blocked?: boolean;
}

/** 인삼밭형 — 형태 · 각도를 정한 뒤 1 · 2 · 3단 중 매수 최대(같으면 1단, 3.6h 판정은 그대로 지킨다) */
function tiltedTiers(ctx: DesignContext, c: DesignCandidate): DesignCandidate {
  if (!ctx.face || c.installType !== 'roof_tilted' || !c.layout) return c;
  let best = c;
  for (const tiers of [2, 3]) {
    const v = evaluate(ctx, { ...c, tiers }, c.role);
    if ((v.layout?.modules ?? 0) > (best.layout?.modules ?? 0) && meetsTarget(v.hoursPerDay) === meetsTarget(c.hoursPerDay) && !v.excluded) best = v;
  }
  return best;
}

function recommendWith(ctx: DesignContext, albedo: number): Omit<Recommendation, 'checkedHint'> {
  const p = ctx.roofPitchDeg;
  let specs: DesignSpec[];
  let facing: FacingChoice | undefined;
  if (ctx.site === 'ground') {
    if (ctx.facing == null && ctx.face) facing = chooseFacing(ctx, albedo);
    const g = ctx.facing ?? facing?.pick ?? 0;
    specs = [PV_DESIGN.DEFAULT_TILT_DEG, 20].map((beta) => {
      const s = { installType: 'ground' as const, tiltDeg: beta, faceDeg: g, albedo, postHeightM: ctx.post, platformSlopeDeg: 0 };
      return { ...s, tiers: groundTiers(ctx, s).tiers };
    });
  } else {
    const type = defaultInstallType(p, ctx.roofAzimuthDeg);
    if (type === 'roof_leveled' && ctx.face) {
      const plan = chooseLeveledPlan(ctx, albedo);
      const status = meetsTarget(plan.pick.hoursPerDay) && !plan.pick.excluded ? 'OK' : 'SHORT';
      const blocked = plan.candidates.every((c) => c.excluded);
      return {
        status,
        base: plan.pick,
        pick: plan.pick,
        leveledPlan: plan,
        candidates: plan.candidates,
        ...(status === 'SHORT' ? { shortfallH: Math.max(0, round2(PV_DESIGN.TARGET_H - round2(plan.pick.hoursPerDay))) } : {}),
        ...(blocked ? { blocked } : {}),
      };
    }
    if (type === 'roof_parallel') {
      specs = [
        { installType: 'roof_parallel', tiltDeg: p, faceDeg: ctx.roofAzimuthDeg, albedo, postHeightM: ctx.post, platformSlopeDeg: 0, tiers: 1 },
        ...[PV_DESIGN.DEFAULT_TILT_DEG, 20]
          .filter((b) => b > p && b <= PV_DESIGN.MAX_TILT_DEG)
          .map((b) => ({ installType: 'roof_tilted' as const, tiltDeg: b, faceDeg: ctx.roofAzimuthDeg, albedo, postHeightM: ctx.post, platformSlopeDeg: 0, tiers: 1 })),
      ];
    } else {
      const g = leveledFaceOf(p, ctx.roofAzimuthDeg);
      specs = [PV_DESIGN.DEFAULT_TILT_DEG, 20].map((b) => ({
        installType: 'roof_leveled' as const, tiltDeg: b, faceDeg: g, albedo, postHeightM: ctx.post, platformSlopeDeg: 0, tiers: 1,
      }));
    }
  }
  const cands = specs.map((s, i) => evaluate(ctx, s, i === 0 ? 'base' : 'supplement'));
  const base = cands[0];
  const valid = cands.filter((c) => !c.excluded);
  const ok = valid.find((c) => meetsTarget(c.hoursPerDay));
  let pick: DesignCandidate;
  let status: Recommendation['status'];
  if (ok) {
    pick = ok;
    status = 'OK';
  } else {
    status = 'SHORT';
    pick = valid.length ? valid.reduce((a, b) => (b.hoursPerDay > a.hoursPerDay ? b : a)) : base;
  }
  pick = tiltedTiers(ctx, pick);
  const blocked = !valid.length;
  return {
    status,
    base,
    pick,
    ...(facing ? { facing } : {}),
    candidates: cands,
    ...(status === 'SHORT' ? { shortfallH: Math.max(0, round2(PV_DESIGN.TARGET_H - round2(pick.hoursPerDay))) } : {}),
    ...(blocked ? { blocked } : {}),
  };
}

/** 3.6시간 목표 설계안(5.10) — 기본안 → 보완안. [백색 도장] · [쇄석]을 안 했는데 모자라면 했을 때 결과도 참고로 */
export function recommendDesign(d: PvData, region: RegionMatch, input: PvInput): Recommendation {
  const ctx = designContext(d, region, input);
  const ground = ctx.site === 'ground';
  const rec: Recommendation = recommendWith(ctx, albedoOf(ground, ctx.checked));
  if (!ctx.checked && rec.status === 'SHORT') {
    const hint = recommendWith(ctx, albedoOf(ground, true));
    rec.checkedHint = { label: ground ? '쇄석' : '백색 도장', status: hint.status, pick: hint.pick };
  }
  return rec;
}
