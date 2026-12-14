/**
 * 태양광 발전시간 — 입력 검증 · 예외 처리(기획서 v3.0 8장).
 * errors 가 있으면 계산하지 않는다(화면은 그 까닭을 결과 자리에 적는다). warnings · notes 는 결과와 같이 보인다.
 * 매입 · 기존 설비 평가(5.16)는 회사 설계기준을 벗어난 입력을 오류 대신 COMPANY_RULE 경고로 받는다 — 40° · 포스트 0 까지 계산한다.
 * 지자체 기준(5.11)은 여기가 아니라 rules.ts 다 — 충돌해도 계산은 하고 배지로 보인다.
 */
import { PV_DESIGN } from './design';
import { moduleLengthOf, recommendedPostHeight } from './recommend';
import { inKorea, normalizeAzimuth } from './region';
import { ruleTopHeight } from './rules';
import type { CompanyRuleWarning, PvInput, PvWarning } from './types';

export interface CheckedInput {
  errors: string[];
  warnings: PvWarning[];
  /** 고쳐 계산한 것 · 기본값을 쓴 것의 안내 */
  notes: string[];
  /** 정규화한 입력 — 방위는 −180~180, 평행형 β = p, 삼각대(인삼밭형 · 수평 가대형)의 포스트는 권장값, 난간은 기본 1.0m */
  input: PvInput & { roofPitchDeg: number; roofAzimuthDeg: number; railHeightM: number };
}

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const m2 = (v: number) => `${v.toFixed(2)}m`;

export function validateInput(raw: PvInput): CheckedInput {
  const errors: string[] = [];
  const warnings: PvWarning[] = [];
  const notes: string[] = [];
  const acq = raw.reviewMode === 'acquisition';
  const company = (rule: CompanyRuleWarning['rule'], value: number, limit: number, message: string) =>
    warnings.push({ code: 'COMPANY_RULE', rule, value, limit, message });

  if (!fin(raw.lat) || !fin(raw.lon) || !inKorea(raw.lat, raw.lon)) errors.push('국내 좌표만 지원');

  const t = raw.installType;
  const roof = t !== 'ground';
  const p = roof ? (fin(raw.roofPitchDeg) ? raw.roofPitchDeg : PV_DESIGN.DEFAULT_ROOF_PITCH_DEG) : 0;
  if (roof && (p < 0 || p > 45)) errors.push('지붕 경사 0~45°');
  const azimuth = normalizeAzimuth(fin(raw.azimuthDeg) ? raw.azimuthDeg : 0);
  const roofAz = roof ? normalizeAzimuth(fin(raw.roofAzimuthDeg) ? raw.roofAzimuthDeg : azimuth) : azimuth;

  // 모듈 경사 — 평행형은 지붕 경사가 곧 모듈 경사
  const beta = t === 'roof_parallel' ? p : fin(raw.tiltDeg) ? raw.tiltDeg : PV_DESIGN.DEFAULT_TILT_DEG;
  if (beta < 0) errors.push('모듈 경사 0° 이상');
  if (beta > PV_DESIGN.EVAL_MAX_TILT_DEG + 1e-9) errors.push(`모듈 경사 ${PV_DESIGN.EVAL_MAX_TILT_DEG}° 초과 — 설치 보정 표 범위 밖`);
  else if (beta > PV_DESIGN.MAX_TILT_DEG + 1e-9) {
    if (acq) company('MAX_TILT', beta, PV_DESIGN.MAX_TILT_DEG, `회사 설계기준 최대 ${PV_DESIGN.MAX_TILT_DEG}° 초과(${beta}°)`);
    else errors.push(`회사 설계기준 최대 ${PV_DESIGN.MAX_TILT_DEG}° 초과`);
  }
  if (t === 'roof_tilted' && beta <= p + 1e-9) errors.push(`인삼밭형은 모듈 경사가 지붕 경사(${p}°)보다 커야 함 — 평행형으로`);
  if ((t === 'roof_parallel' || t === 'roof_tilted') && Math.abs(roofAz) > 45 + 1e-9) {
    if (acq) company('ROOF_FACING', Math.abs(roofAz), 45, '동·서·북향 지붕에 지붕 따라 설치 — 회사 기준은 수평 가대형');
    else errors.push('동·서·북향 지붕은 지붕 따라 설치하지 않음 — 수평 가대형');
  }
  if (t === 'ground' && beta < PV_DESIGN.GROUND_MIN_TILT_DEG - 1e-9) warnings.push(`배수·오염 고려 최소 ${PV_DESIGN.GROUND_MIN_TILT_DEG}°`);

  // 완경사 가대 p′ — 사람이 정했을 때만(자동은 5.14 가 지붕 내림 반대쪽에만 깐다)
  if (t === 'roof_leveled' && raw.leveledPlan && raw.leveledPlan !== 'auto') {
    const ps = raw.leveledPlan.platformSlopeDeg;
    if (ps > p + 1e-9) errors.push(`가대 기울기 ${ps}° > 지붕 경사 ${p}°`);
    else if (ps > 0 && Math.abs(normalizeAzimuth(raw.leveledPlan.faceDeg - (roofAz - 180))) > 1e-6) {
      errors.push('완경사 가대는 지붕 내림 방향의 반대를 보는 모듈에만');
    }
  }

  // 포스트 — 삼각대(인삼밭형 · 수평 가대형)는 각도가 높이를 정한다(5.15)
  const rec = recommendedPostHeight(raw);
  let post: number;
  if (t === 'roof_tilted' || t === 'roof_leveled') {
    post = rec;
    if (fin(raw.postHeightM) && Math.abs(raw.postHeightM - rec) > 1e-9) notes.push(`삼각대는 각도로 높이가 정해짐 — 앞 포스트 ${rec}m 로 계산`);
  } else {
    post = fin(raw.postHeightM) ? raw.postHeightM : rec;
    if (post < 0) errors.push('포스트 높이 0m 이상');
    else if (post < PV_DESIGN.MIN_POST_M - 1e-9) {
      if (acq) company('MIN_POST', post, PV_DESIGN.MIN_POST_M, `회사 기준 포스트 ${PV_DESIGN.MIN_POST_M}m 미만(${post}m)`);
      else errors.push(`부착형 금지 — 포스트 ${PV_DESIGN.MIN_POST_M}m 이상`);
    } else if (post < rec - 1e-9) warnings.push(`포스트 권장값 ${rec}m 미만${raw.heavySnow ? ' — 눈 많은 지역' : ''}`);
  }

  // 안전난간 · 파라펫(지붕만)
  let rail: number = PV_DESIGN.RAIL_H_M;
  if (roof) {
    if (!fin(raw.railHeightM)) notes.push(`난간 높이 미입력 — ${PV_DESIGN.RAIL_H_M.toFixed(1)}m(안전난간 표준)로 계산. 파라펫 0.9m 이상이면 실측값, 없으면 0`);
    else {
      rail = raw.railHeightM;
      if (rail < 0 || rail > 3) errors.push('난간 높이 0~3m');
      else if (rail > 0 && rail < 0.9 - 1e-9) warnings.push('법정 안전난간 0.9m 미만 — 난간 추가 설치 시 1.0m로');
    }
  }

  if (raw.capacityKw != null && !(fin(raw.capacityKw) && raw.capacityKw > 0)) errors.push('설비용량 0kW 초과');
  if (raw.face && raw.face.polygon.length > 0 && raw.face.polygon.length < 3) errors.push('도형 꼭짓점 3개 이상');
  if (raw.ewPair && !(raw.ewPair.ridgeLenM > 0 && raw.ewPair.slopeLenM > 0)) errors.push('용마루 길이 · 경사 길이 0m 초과');
  if (raw.dcAcRatio != null && !(raw.dcAcRatio >= 1 && raw.dcAcRatio <= 1.6)) errors.push('DC/AC 비율 1.0~1.6');
  if (raw.sellerHours != null && !(fin(raw.sellerHours) && raw.sellerHours > 0 && raw.sellerHours < 10)) errors.push('매도인 제시 발전시간 0~10h');

  // 시공 높이(5.15) — 경사지붕 2.0m(작업발판이면 5.0m) · 평지붕 · 지상 5.0m. 수평 가대형의 줄별 높이는 배치(5.12)가 다시 잰다
  if (!errors.length) {
    const L = moduleLengthOf(acq ? 'acquisition' : 'design', t, raw.tiers ?? (roof ? 1 : 2));
    const top = ruleTopHeight({ installType: t, roofPitchDeg: p, tiltDeg: beta, postHeightM: post, moduleLengthM: L, roofDepthM: raw.roofDepthM, allowWorkPlatform: raw.allowWorkPlatform });
    const sloped = roof && p >= PV_DESIGN.FLAT_RULE_MAX_PITCH;
    const platform = raw.allowWorkPlatform ?? PV_DESIGN.ALLOW_WORK_PLATFORM;
    if (!roof) {
      // 5.16 표 — 지상 구조물 5m 초과는 공작물 축조신고(건축법 시행령 제118조) 대상, 두 모드 모두 경고
      if (top > PV_DESIGN.MAX_EAVE_HEIGHT_M + 1e-9) warnings.push(`구조물 최상단 ${m2(top)} — 5m 넘으면 공작물 축조신고`);
    } else if (top > PV_DESIGN.MAX_EAVE_HEIGHT_M + 1e-9) {
      if (acq) warnings.push(`모듈 상단 ${m2(top)} > ${PV_DESIGN.MAX_EAVE_HEIGHT_M}m`);
      else errors.push(`모듈 상단 ${m2(top)} > ${PV_DESIGN.MAX_EAVE_HEIGHT_M}m`);
    } else if (sloped && top > PV_DESIGN.H_TOP_WORK_M + 1e-9) {
      if (acq) company('WORK_HEIGHT', top, PV_DESIGN.H_TOP_WORK_M, `모듈 상단 ${m2(top)} > ${PV_DESIGN.H_TOP_WORK_M}m — 작업발판 필요`);
      else if (platform) warnings.push('작업발판·구조 검토 필요');
      // 5.16 표 「배치에서 제외」 — 맨 앞 줄부터 한도를 넘으면 깔 수 있는 줄이 없다(뒤 줄은 배치 5.12 가 한도에서 자른다)
      else errors.push(`모듈 상단 ${m2(top)} > ${PV_DESIGN.H_TOP_WORK_M}m — 경사지붕 배치에서 제외(작업발판 허용 시 ${PV_DESIGN.MAX_EAVE_HEIGHT_M}m)`);
    }
  }

  return {
    errors,
    warnings,
    notes,
    input: {
      ...raw,
      roofPitchDeg: p,
      roofAzimuthDeg: roofAz,
      // 평행형 · 인삼밭형은 지붕면을 따른다 — 모듈 방위 = 지붕면 방위
      azimuthDeg: t === 'roof_parallel' || t === 'roof_tilted' ? roofAz : azimuth,
      tiltDeg: beta,
      postHeightM: post,
      railHeightM: rail,
    },
  };
}

/** 경고 하나의 글 */
export const warningText = (w: PvWarning): string => (typeof w === 'string' ? w : w.message);
