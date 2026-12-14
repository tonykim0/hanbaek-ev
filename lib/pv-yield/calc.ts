/**
 * 태양광 발전시간 — 계산 한 번(기획서 v3.0 7장 `calcPvYield`).
 * 입력 검사(8장) → 지역 · h_base(5.1 · 5.2) → 계산한 설계의 F · S · k → h(5.3~5.6) · 월별(5.7) · 정오 입사각(5.8),
 * 3.6h 설계안(5.10) · 배치(5.12 · 5.13 · 5.14 · 5.14b) · 지자체 검사(5.11), 매입 평가(5.16) · 시간대별 발전량(5.17)을 한 결과로 묶는다.
 * 데이터(PvData)는 부르는 쪽이 준다 — 서버 라우트가 load.ts 로 읽는다. 이 파일은 파일을 읽지 않는다.
 *
 * 「계산한 설계」는 사람이 고른 형태 · 경사 · 모듈 방위다. 모듈 방위 [자동]은 도형이 있으면 배치안 비교(5.13 · 5.14)의 고른 방위,
 * 없으면 기본(지상형 정남 · 수평 가대형은 북향 지붕이면 지붕 반대, 아니면 정남)이다. 3.6h 설계안은 그와 따로 고른다(5.10).
 */
import { acquisitionHours, type AcquisitionResult } from './acquisition';
import type { PvData } from './data';
import { annualEnergy, LUT_MISSING, monthlyHours, optimalOrientation } from './factor';
import { leveledDepthLimit, leveledHeightLimit, topHeight } from './geometry';
import { hourlyGeneration, type HourlyResult } from './hourly';
import { albedoOf } from './install';
import type { LayoutOut } from './layout';
import {
  chooseFacing,
  chooseLeveledPlan,
  designContext,
  evaluate,
  ewRidgePlan,
  groundTiers,
  leveledFaceOf,
  meetsTarget,
  modeFactor,
  moduleLengthOf,
  recommendDesign,
  type DesignCandidate,
  type DesignSpec,
  type EwRidgeChoice,
  type FacingChoice,
  type LeveledPlanChoice,
  type Recommendation,
} from './recommend';
import { getBaseHours, resolveRegion } from './region';
import { noonIncidence, rad } from './sun';
import type { NoonIncidence, PvInput, PvWarning, RegionMatch } from './types';
import { validateInput, warningText, type CheckedInput } from './validate';

export interface PvHourly extends HourlyResult {
  dcKwp: number;
  acKw: number;
  /** 연간 합계를 맞춘 하루 발전시간 — 신규 설계는 h, 매입 평가는 hAcq(사람이 바꿀 수 있다) */
  hTarget: number;
}

export interface PvResult {
  region: RegionMatch;
  hBase: number;
  /** F(β, γ) — 정남 15° 대비 */
  factor: number;
  /** 계산한 설계 — 형태 · β · γ_m · 반사율 · 포스트 · 단수와 S(그늘 · 양면 분해) · 배치 · 지자체 검사 */
  design: DesignCandidate;
  modeFactor: number;
  hoursPerDay: number;
  meetsTarget: boolean;
  annualKwhPerKw: number;
  /** capacityKw 로 센 연간 발전량 */
  annualKwh?: number;
  /** 연간 발전량을 센 설비용량 — 입력값, 없으면 배치의 kW */
  capacityKw?: number;
  capacityFrom?: 'input' | 'layout';
  monthlyHours: number[];
  capacityRatio: number;
  topHeightM: number;
  /** 삼각대(인삼밭형 · 수평 가대형)의 뒤 포스트 — 앞 포스트 + 각도가 정한 높이(5.15) */
  postBackM?: number;
  pitchM: number;
  vsSouth15: number;
  vsOptimal: number;
  optimal: { tiltDeg: number; azimuthDeg: number };
  noon: NoonIncidence[];
  /** 3.6h 설계안(5.10) — 신규 설계만. 매입 평가는 매입 발전시간(acquisition)이 그 자리다 */
  recommendation?: Recommendation;
  layout?: LayoutOut;
  facing?: FacingChoice;
  leveledPlan?: LeveledPlanChoice;
  ewPlan?: EwRidgeChoice;
  acquisition?: AcquisitionResult;
  hourly?: PvHourly;
  /** F 를 읽은 PVGIS 대표점 */
  lut: { region: string; lat: number; lon: number };
  warnings: PvWarning[];
  notes: string[];
  /** 정규화한 입력(방위 · 평행형 β · 삼각대 포스트 · 난간) */
  input: CheckedInput['input'];
}

export type PvYieldOutcome =
  | { ok: true; result: PvResult }
  | { ok: false; errors: string[]; warnings: PvWarning[]; notes: string[] };

const dedupe = (ws: PvWarning[]): PvWarning[] => {
  const seen = new Set<string>();
  return ws.filter((w) => {
    const k = warningText(w);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

export function calcPvYield(d: PvData, raw: PvInput): PvYieldOutcome {
  const v = validateInput(raw);
  if (v.errors.length) return { ok: false, errors: v.errors, warnings: v.warnings, notes: v.notes };
  if (!d.lut) return { ok: false, errors: [LUT_MISSING], warnings: v.warnings, notes: v.notes };
  const input = v.input;
  const warnings: PvWarning[] = [...v.warnings];
  const notes = [...v.notes];

  const region = resolveRegion(d, { lat: input.lat, lon: input.lon, address: input.address, legalDongCode: input.legalDongCode });
  warnings.push(...region.warnings);
  const ctx = designContext(d, region, input);
  const t = input.installType;
  const ground = t === 'ground';
  const acq = ctx.reviewMode === 'acquisition';
  const p = ctx.roofPitchDeg;
  const albedo = albedoOf(ground, ctx.checked);
  const auto = input.facing == null || input.facing === 'auto';

  // 배치안 비교(5.13 · 5.14) — 신규 설계이고 도형이 있을 때. [자동] 방위는 그 고른 방위를 쓴다
  let facing: FacingChoice | undefined;
  let leveledPlan: LeveledPlanChoice | undefined;
  if (!acq && ctx.face && ground && auto) facing = chooseFacing(ctx, albedo);
  if (!acq && ctx.face && t === 'roof_leveled') leveledPlan = chooseLeveledPlan(ctx, albedo);

  let faceDeg = input.azimuthDeg;
  let tiltDeg = input.tiltDeg;
  let platformSlopeDeg = 0;
  if (ground) faceDeg = auto ? (facing?.pick ?? 0) : (input.facing as number);
  else if (t === 'roof_leveled') {
    const manual = input.leveledPlan && input.leveledPlan !== 'auto' ? input.leveledPlan : null;
    if (manual) {
      faceDeg = manual.faceDeg;
      tiltDeg = manual.tiltDeg;
      platformSlopeDeg = manual.platformSlopeDeg;
    } else faceDeg = auto ? (leveledPlan?.pick.faceDeg ?? leveledFaceOf(p, ctx.roofAzimuthDeg)) : (input.facing as number);
  }
  const base: Omit<DesignSpec, 'tiers'> = { installType: t, tiltDeg, faceDeg, albedo, postHeightM: input.postHeightM, platformSlopeDeg };
  const tiers = input.tiers ?? (ground ? groundTiers(ctx, base).tiers : 1);
  const design = evaluate(ctx, { ...base, tiers }, 'base');
  warnings.push(...design.warnings);

  const h = design.hoursPerDay;
  const lutRegion = region.lutRegion;
  const opt = optimalOrientation(d, lutRegion);
  const e = annualEnergy(d, lutRegion, tiltDeg, faceDeg);
  const L = moduleLengthOf(ctx.reviewMode, t, tiers);

  const layout = design.layout;
  if (layout && layout.modules === 0) warnings.push('처마 이격·높이 제한 뒤 배치 가능 면적 없음');
  // 수평 가대형 · 도형 없음 — 용마루~처마 깊이가 한도(5.9)를 넘으면 한도 밖은 깔지 못한다
  if (t === 'roof_leveled' && !ctx.face && input.roofDepthM != null && p >= 0.5) {
    const lim = leveledDepthLimit(p, tiltDeg, input.postHeightM, L, leveledHeightLimit(p, ctx.cfg.ALLOW_WORK_PLATFORM));
    if (input.roofDepthM > lim + 1e-9) warnings.push(`용마루~처마 ${input.roofDepthM}m > 깊이 한도 ${Math.max(0, lim).toFixed(2)}m — 한도 밖은 배치 못 함`);
  }

  // 동 · 서향 박공 두 면 한 쌍(5.14b) — 수평 가대형만
  let ewPlan: EwRidgeChoice | undefined;
  if (!acq && t === 'roof_leveled' && input.ewPair) {
    ewPlan = ewRidgePlan(ctx, input.ewPair, albedo);
    if (ewPlan.needVent) notes.push('벤츄레이터 높이 실측 필요 — 용마루 넘김 안은 세지 않음');
  }

  const capacityFrom = input.capacityKw ? 'input' : layout && layout.kw > 0 ? 'layout' : undefined;
  const capacityKw = input.capacityKw ?? (capacityFrom === 'layout' ? layout!.kw : undefined);

  let acquisition: AcquisitionResult | undefined;
  if (acq) {
    acquisition = acquisitionHours(d, region, {
      lat: input.lat,
      lon: input.lon,
      installType: t,
      tiltDeg,
      azimuthDeg: faceDeg,
      albedo,
      postHeightM: input.postHeightM,
      bifacial: input.bifacial,
      bifaciality: input.bifaciality,
      roofPitchDeg: ground ? undefined : p,
      platformSlopeDeg,
      sellerHours: input.sellerHours,
    });
    if (acquisition.kpxFallback) notes.push(acquisition.kpxFallback);
    // 문구는 기획서 5.16 그대로 — 최근 해 실적이 5년 평균보다 KPX_DROP_WARN_PCT(8%) 넘게 낮을 때
    if (acquisition.dropWarn) warnings.push('최근 실적 급감 — 신규 설비 편입·출력제어·자료 확인 필요');
  }

  let hourly: PvHourly | undefined;
  if (capacityKw) {
    const ratio = input.dcAcRatio ?? 1;
    const hTarget = input.hTarget ?? (acquisition ? acquisition.hAcq : h);
    const acKw = capacityKw / ratio;
    hourly = {
      ...hourlyGeneration(d, { band: region.band, lat: input.lat, lon: input.lon, tiltDeg, azimuthDeg: faceDeg, albedo, hTarget, dcKwp: capacityKw, acKw }),
      dcKwp: capacityKw,
      acKw,
      hTarget,
    };
  }

  const pt = d.lut.regions[lutRegion];
  const postBackM =
    t === 'roof_tilted'
      ? topHeight('roof_tilted', tiltDeg, input.postHeightM, L, p)
      : t === 'roof_leveled'
        ? input.postHeightM + L * Math.sin(rad(tiltDeg))
        : undefined;

  return {
    ok: true,
    result: {
      region,
      hBase: getBaseHours(d, region),
      factor: design.F,
      design,
      modeFactor: modeFactor(input.mode),
      hoursPerDay: h,
      meetsTarget: meetsTarget(h),
      annualKwhPerKw: h * 365,
      ...(capacityKw ? { annualKwh: h * 365 * capacityKw, capacityKw, capacityFrom } : {}),
      monthlyHours: monthlyHours(d, lutRegion, tiltDeg, faceDeg, h),
      capacityRatio: design.capacityRatio,
      topHeightM: design.rule.topHeightM,
      ...(postBackM != null ? { postBackM } : {}),
      pitchM: design.pitchM,
      vsSouth15: design.F,
      vsOptimal: e / opt.energy,
      optimal: { tiltDeg: opt.tiltDeg, azimuthDeg: opt.azimuthDeg },
      noon: noonIncidence(input.lat, tiltDeg, faceDeg),
      ...(acq ? {} : { recommendation: recommendDesign(d, region, input) }),
      ...(layout ? { layout } : {}),
      ...(facing ? { facing } : {}),
      ...(leveledPlan ? { leveledPlan } : {}),
      ...(ewPlan ? { ewPlan } : {}),
      ...(acquisition ? { acquisition } : {}),
      ...(hourly ? { hourly } : {}),
      lut: { region: lutRegion, lat: pt.lat, lon: pt.lon },
      warnings: dedupe(warnings),
      notes: [...new Set(notes)],
      input,
    },
  };
}

/**
 * 화면으로 보낼 모양 — 비교 후보(3.6h 설계안 · 배치안 비교)는 줄마다의 배치 · 지자체 행이 무거워(도형이 있으면 후보가 100개 남짓)
 * 숫자만 남긴다. 계산한 설계의 배치(layout)와 지자체 검사는 그대로다.
 */
export function wireResult(r: PvResult): PvResult {
  const slim = (c: DesignCandidate): DesignCandidate => ({
    ...c,
    ...(c.layout ? { layout: { ...c.layout, rows: [], setbacksM: [], railShadowM: [], draw: undefined } } : {}),
    rule: { ...c.rule, appliedRows: [] },
  });
  const rec = r.recommendation;
  return {
    ...r,
    // 평면도는 r.layout 하나에만 — design.layout 과 같은 것이라 두 번 실린다
    ...(r.design.layout?.draw ? { design: { ...r.design, layout: { ...r.design.layout, draw: undefined } } } : {}),
    ...(rec
      ? {
          recommendation: {
            ...rec,
            base: slim(rec.base),
            pick: slim(rec.pick),
            candidates: rec.candidates.map(slim),
            ...(rec.leveledPlan ? { leveledPlan: { ...rec.leveledPlan, pick: slim(rec.leveledPlan.pick), candidates: rec.leveledPlan.candidates.map(slim) } } : {}),
            ...(rec.checkedHint ? { checkedHint: { ...rec.checkedHint, pick: slim(rec.checkedHint.pick) } } : {}),
          },
        }
      : {}),
    ...(r.leveledPlan ? { leveledPlan: { ...r.leveledPlan, pick: slim(r.leveledPlan.pick), candidates: r.leveledPlan.candidates.map(slim) } } : {}),
  };
}
