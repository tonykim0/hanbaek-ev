/**
 * 태양광 발전시간 — 회사 설계기준(한 곳에서만 적는다).
 * 근거: 「태양광 부지검토 — 발전시간·입사각·3.6h 설계 기준」 v3.0(한백 신재생사업처, 2026-12-14) 7장 `PV_DESIGN`.
 * 값을 바꾸면 이 파일 하나다 — 계산 모듈(lib/pv-yield/*)은 여기서만 읽는다.
 */
export const PV_DESIGN = {
  TARGET_H: 3.6,
  MAX_TILT_DEG: 20,
  MIN_POST_M: 0.7, // 회사 최소 포스트 높이(부착형 금지)
  DEFAULT_POST_ROOF_M: 0.7,
  DEFAULT_POST_GROUND_M: 1.0,
  HEAVY_SNOW_POST_M: 1.0,
  H_TOP_WORK_M: 2.0, // 경사지붕: 지붕에 선 채로 시공하는 모듈 상단 권장 높이(평지붕은 적용 안 함)
  ALLOW_WORK_PLATFORM: false, // true 면 H_top 5.0m 까지 허용(작업발판 · 구조 검토)
  PLATFORM_SLOPE_STEP_DEG: 2,
  LEVELED_TILT_CANDIDATES: [15, 20, 10],
  BIFACIALITY: 0.8,
  ROOF_MODULE_L_M: 2.382, // LUT 는 2.28 로 지었다 — 결과는 같다(5.4)
  GROUND_MODULE_L_M: 4.774,
  // 설치 보정 LUT 를 지은 모듈 길이 — 매입 평가는 기존 설비의 모듈 길이를 몰라 이 길이로 높이를 잰다(5.9 식 · 9장 K)
  LUT_ROOF_L_M: 2.28,
  LUT_GROUND_L_M: 4.56,
  DEFAULT_ROOF_PITCH_DEG: 12,
  GROUND_MIN_TILT_DEG: 12,
  DEFAULT_TILT_DEG: 15, // 실무 기본 모듈 경사
  MAX_EAVE_HEIGHT_M: 5, // 처마 끝(지붕면) ~ 모듈 상단 한도. 평지붕 기본, 경사지붕은 작업발판 허용 시
  // 모듈 배치(5.12)
  MODULE_MODEL: 'JinkoSolar Tiger Neo 66 bifacial 650W',
  MODULE_L_M: 2.382, // 세로(경사 방향) 길이
  MODULE_W_M: 1.134,
  MODULE_GAP_M: 0.01,
  MODULE_WP: 650,
  EDGE_SETBACK_M: 0.9, // 지붕 끝 → 모듈 최소 이격, 사방 같음(지붕면 따라)
  RAIL_H_M: 1.0, // 안전난간 높이(법정 0.9~1.2) · 파라펫 ≥ 0.9m 면 그 실측값, 없으면 0
  FLAT_RULE_MAX_PITCH: 5, // 이 경사 미만은 평지붕 규칙(수평 가대 · 모든 변 난간)
  ROOF_PITCH_PRESETS: [3, 5, 12, 18],
  LEVELED_TIERS: [1, 2, 3],
  GROUND_TIERS: [2, 3, 4],
  VENT_CLEAR_M: 0.2, // 용마루 넘김: 벤츄레이터 위 여유(가대 레일 포함)
  FILL_LANDSCAPE: true, // 맨 뒤 가로 1줄 채움
  PHASE_STEP_M: 0.05,
  // 방위 선택(5.13)
  FACING_TIE_PCT: 1.0,
  // 매입 · 기존 설비 평가(5.16)
  EVAL_MAX_TILT_DEG: 40,
  KPX_DROP_WARN_PCT: 8,
  FLEET_TILT_DEG: 30,
  ACQ_BIFACIAL_CREDIT: 0.5,
  ACQ_PR_NEW: 0.83,
  ACQ_DEG_AVG: 0.963,
  // 시간대별 발전량 · 사용량 대조(5.17 · 5.18)
  NOCT_C: 45,
  TEMP_COEFF_P: -0.0035,
  KEPCO_INTERVAL_MIN: { HV: 15, LV: 60 },
  PF_BASE_LAG: 92,
  PF_CREDIT_MAX: 97,
  PF_FLOOR: 60,
  PF_BASE_LEAD: 95,
  PF_RATE_PER_PCT: 0.002, // 약관 제43조(2025-02-01)
  PF_LAG_HOURS: [8, 22],
  // 역률 보상 효과(5.19)
  PFC_TARGET_PF: 0.97,
  PFC_LOSS_PCT: 1.0,
  PFC_SURCHARGE: 1.1,
  PF_LV_MIN_CONTRACT_KW: 20,
  PF_WARN_PCT: 1.0,
  BASIC_SAVING_MIN_DAYS: 365,
  ESS_EFFICIENCY: 0.9,
  // 보수 모드 계수 k(5.5) — 1/1.125
  CONSERVATIVE_K: 1 / 1.125,
  // 반사율 프리셋(5.4) — 지붕 [백색 도장] 0.6 · 아니면 0.3 / 지상 [쇄석] 0.3 · 아니면 0.2
  ALBEDO: { roof: 0.3, roofWhite: 0.6, ground: 0.2, groundGravel: 0.3 },
} as const;

export type PvDesign = typeof PV_DESIGN;
