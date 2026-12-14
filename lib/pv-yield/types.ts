/**
 * 태양광 발전시간 — 입력의 모양(기획서 v3.0 7장). 계산은 서버(/api/solar/yield)다 — 화면 부품은 타입만 부른다(import type ·
 * 결과의 모양 PvResult 는 calc.ts). data/pv 를 읽는 load.ts 는 서버 전용이다.
 * 부호: 방위 γ 정남 0 · 동 −90 · 서 +90 · 북 ±180(PVGIS aspect). 경사 β 수평 0.
 */
export type Mode = 'design' | 'conservative';
export type ReviewMode = 'design' | 'acquisition';
export type InstallType = 'roof_parallel' | 'roof_tilted' | 'roof_leveled' | 'ground';
export type Band = 'N' | 'C' | 'S' | 'J';
export type EdgeKind = 'edge' | 'cut';

export interface RoofFace {
  /** 평면 좌표 m(x 동 · y 북). 오목하면 나눈다(5.12b) */
  polygon: [number, number][];
  /** i 번 = 꼭짓점 i → i+1 변. 'edge' 이격 0.9m(기본) · 'cut' 나눈 선 이격 0 */
  edgeKinds?: EdgeKind[];
}

export interface PvInput {
  lat: number;
  lon: number;
  legalDongCode?: string;
  address?: string;
  installType: InstallType;
  roofPitchDeg?: number;
  tiltDeg: number;
  azimuthDeg: number;
  postHeightM: number;
  bifacial: boolean;
  bifaciality?: number;
  whiteRoof?: boolean;
  gravel?: boolean;
  parapetHidden?: boolean;
  mode: Mode;
  capacityKw?: number;
  roofAzimuthDeg?: number;
  roofDepthM?: number;
  face?: RoofFace;
  facing?: 'auto' | 0 | -45 | 45;
  leveledPlan?: 'auto' | { faceDeg: number; tiltDeg: number; platformSlopeDeg: number };
  heavySnow?: boolean;
  tiers?: 1 | 2 | 3 | 4;
  ewPair?: { ridgeLenM: number; slopeLenM: number; ventHeightM?: number };
  railHeightM?: number;
  reviewMode?: ReviewMode;
  skipLocalRules?: boolean;
  /** 경사지붕 모듈 상단 5.0m 까지 허용(작업발판 · 구조 검토) — 기본 PV_DESIGN.ALLOW_WORK_PLATFORM */
  allowWorkPlatform?: boolean;
  /** 매입 평가 — 매도인이 제시한 발전시간(h/일, 5.16) */
  sellerHours?: number;
  /** 시간대별 발전량(5.17) — DC/AC 비율(1.0~1.5, 기본 1.0) · 기준 발전시간(비우면 설계 h · 매입이면 hAcq) */
  dcAcRatio?: number;
  hTarget?: number;
}

/** 회사 설계기준 밖 — 매입 · 기존 설비 평가(5.16)에서 오류 대신 경고로 받는다 */
export interface CompanyRuleWarning {
  code: 'COMPANY_RULE';
  rule: 'MAX_TILT' | 'MIN_POST' | 'ROOF_FACING' | 'WORK_HEIGHT';
  value: number;
  limit: number;
  message: string;
}
export type PvWarning = string | CompanyRuleWarning;

export interface RegionMatch {
  sido: string;
  subregion?: '경기남부' | '경기북부';
  sigungu?: string;
  /** F 조회용 18곳 중 하나(경기는 남부 · 북부) */
  lutRegion: string;
  band: Band;
  /** 기준 발전시간 h_base 를 어디서 가져왔나 */
  source: 'sigungu' | 'sido' | 'subregion' | 'sido-avg' | 'nearest';
  warnings: string[];
}

export interface NoonIncidence {
  season: 'equinox' | 'summer' | 'winter';
  declinationDeg: number;
  sunAltitudeDeg: number;
  incidenceDeg: number | null;
  behindModule: boolean;
}

export interface InstallFactor {
  S: number;
  rowLoss: number;
  bifacialGain: number;
  gcr: number;
  /** 줄 간격 — 지붕형은 지붕면 따라 · 완경사 가대는 가대면 따라 */
  pitchM: number;
  /** 수평으로 잰 줄 간격 */
  pitchHM: number;
  /** 포스트 높이 보정 r_h(1.0m = 1) */
  postRatio: number;
  warnings: string[];
}
