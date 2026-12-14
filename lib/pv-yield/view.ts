/**
 * 태양광 발전시간 — 화면이 쓰는 이름 · 글 · 도형 짓기. [순수 — 화면 부품이 부른다(브라우저 묶음에 든다)]
 * 계산은 서버(/api/solar/yield)가 하고, 여기는 결과를 글로 옮기는 말과 입력칸 값을 PvInput 의 모양으로 바꾸는 일만 한다.
 */
import type { AcquisitionResult } from './acquisition';
import { PV_DESIGN } from './design';
import { shadeAngle } from './geometry';
import type { DesignCandidate } from './recommend';
import type { RuleLevel } from './rules';
import type { Band, CompanyRuleWarning, InstallFactor, InstallType, Mode, NoonIncidence, PvInput, PvWarning, RegionMatch, ReviewMode } from './types';

export const INSTALL_LABEL: Record<InstallType, string> = {
  roof_parallel: '평행형',
  roof_tilted: '인삼밭형',
  roof_leveled: '수평 가대형',
  ground: '지상형',
};
export const INSTALL_ORDER: readonly InstallType[] = ['roof_parallel', 'roof_tilted', 'roof_leveled', 'ground'];

/** 2자리로 — 3.6h 판정도 이 값으로 한다(4장 · recommend meetsTarget) */
export const round2 = (v: number): number => Math.round(v * 100) / 100;
export const fmtH = (h: number): string => round2(h).toFixed(2);
export const fmtInt = (v: number): string => Math.round(v).toLocaleString('ko-KR');
export const fmtPct = (v: number, digits = 1): string => `${(v * 100).toFixed(digits)}%`;
/** 설비용량(kW · kWp) — 모듈 장수 × 650Wp 라 0.05 단위로 떨어진다: 늘 소수 둘째 자리까지(같은 열 · 같은 줄의 자리가 맞게) */
export const fmtKw = (v: number): string => v.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** 출력 · 하루 발전량 어림(kW · kWh) — 늘 소수 첫째 자리까지(「51.0 / 56.4」 — 한쪽만 자리가 빠지지 않게) */
export const fmt1 = (v: number): string => v.toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** 각도 — 소수 첫째 자리 · 빼기는 진짜 빼기표(「−23.4°」) */
export const fmtDeg = (v: number): string => {
  const r = Math.round(v * 10) / 10 || 0;
  return `${r < 0 ? '−' : ''}${Math.abs(r)}°`;
};
/** 부호 붙은 백분율 — 「−0.9%」 · 「+2.6%」(빼기는 진짜 빼기표) */
export const signedPct = (v: number, digits = 1): string => {
  const s = (Math.abs(v) * 100).toFixed(digits);
  return Number(s) === 0 ? `${s}%` : `${v < 0 ? '−' : '+'}${s}%`;
};

/** 3.6h 에 모자라는 만큼(2자리 값으로 견준다) — 넘으면 0 */
export function shortfallOf(h: number): number {
  return Math.max(0, round2(PV_DESIGN.TARGET_H - round2(h)));
}

/** 반사율 이름 — 지붕 칼라강판 0.3 · [백색 도장] 0.6, 지상 잔디·흙 0.2 · [쇄석] 0.3 */
export function albedoLabel(t: InstallType, albedo: number): string {
  if (t === 'ground') return albedo >= PV_DESIGN.ALBEDO.groundGravel - 1e-9 ? '쇄석' : '잔디·흙';
  return albedo >= PV_DESIGN.ALBEDO.roofWhite - 1e-9 ? '백색 도장' : '칼라강판';
}

/** 방위 이름 — 정남 0 · 동 −90 · 서 +90 · 북 180 */
export function faceLabel(g: number): string {
  const a = ((Math.round(g) + 540) % 360) - 180;
  const named: Record<number, string> = { 0: '정남', [-45]: '남동', 45: '남서', [-90]: '동', 90: '서', 180: '북', [-180]: '북', [-135]: '북동', 135: '북서' };
  return named[a] ?? `${a < 0 ? '동' : '서'}쪽 ${Math.abs(a)}°`;
}

/** 방위를 −180 ~ 180 으로(정남 0 · 동 − · 서 +) */
const norm180 = (g: number): number => ((Math.round(g) + 540) % 360) - 180;

/**
 * 설계안의 각도 한 줄(5.9) — 「모듈 각도 15° · 모듈 방위각 0°(정남) · 음영각 22.1°」. 음영각은 줄이 바라보는 방위에서 동지 9~15시 앞줄 그림자가
 * 없는 태양 고도(수평 기준)라 평행형은 「—」(줄을 띄우지 않는다). 북향 지붕의 수평 가대형은 가대 기울기 p′ 도 같이(0° 도 적는다)
 */
export function angleLine(
  c: Pick<DesignCandidate, 'installType' | 'tiltDeg' | 'faceDeg' | 'platformSlopeDeg'>,
  latDeg: number,
  roofAzimuthDeg?: number,
): string {
  const g = norm180(c.faceDeg);
  const parts = [
    `모듈 각도 ${fmtDeg(c.tiltDeg)}`,
    `모듈 방위각 ${fmtDeg(g)}(${faceLabel(g)})`,
    `음영각 ${c.installType === 'roof_parallel' ? '—' : fmtDeg(shadeAngle(latDeg, g))}`,
  ];
  const north = roofAzimuthDeg != null && Math.abs(norm180(roofAzimuthDeg)) > 135;
  if (c.installType === 'roof_leveled' && (north || c.platformSlopeDeg > 0)) parts.push(`가대 기울기 ${fmtDeg(c.platformSlopeDeg)}`);
  return parts.join(' · ');
}

/** 설계안 한 줄 — 「인삼밭형 20° · 칼라강판 · 3.62h · 설치용량 84%」(4장 3번) */
export function candidateLine(c: Pick<DesignCandidate, 'installType' | 'tiltDeg' | 'faceDeg' | 'albedo' | 'hoursPerDay' | 'capacityRatio' | 'tiers' | 'platformSlopeDeg'>): string {
  const head = [INSTALL_LABEL[c.installType], `${c.tiltDeg}°`];
  if ((c.installType === 'roof_leveled' || c.installType === 'ground') && c.faceDeg !== 0) head.push(faceLabel(c.faceDeg));
  if (c.tiers > 1) head.push(`${c.tiers}단`);
  if (c.platformSlopeDeg > 0) head.push(`가대 ${c.platformSlopeDeg}°`);
  return `${head.join(' ')} · ${albedoLabel(c.installType, c.albedo)} · ${fmtH(c.hoursPerDay)}h · 설치용량 ${Math.round(c.capacityRatio * 100)}%`;
}

export type Judge = { tone: 'ok' | 'warn' | 'stop'; label: string };
/**
 * 시공 높이 판정(4장 2번) — 경사지붕 2.0m 이하 초록 / 넘으면 작업발판 필요 주황 / 5m 넘으면 빨강.
 * 평지붕(5° 미만)은 사다리 시공이라 5m 까지 초록. 지상형은 5m 넘으면 공작물 축조신고(막지 않는다 — 주황).
 */
export function heightJudge(t: InstallType, roofPitchDeg: number, topM: number): Judge {
  const over5 = topM > PV_DESIGN.MAX_EAVE_HEIGHT_M + 1e-9;
  if (t === 'ground') return over5 ? { tone: 'warn', label: '5m 초과 — 공작물 축조신고' } : { tone: 'ok', label: '5m 이하' };
  if (over5) return { tone: 'stop', label: '5m 초과' };
  if (roofPitchDeg >= PV_DESIGN.FLAT_RULE_MAX_PITCH && topM > PV_DESIGN.H_TOP_WORK_M + 1e-9) return { tone: 'warn', label: '작업발판 필요' };
  return { tone: 'ok', label: roofPitchDeg >= PV_DESIGN.FLAT_RULE_MAX_PITCH ? '2.0m 이하' : '5m 이하' };
}

export const SEASON_LABEL: Record<NoonIncidence['season'], string> = { equinox: '춘·추분', summer: '하지', winter: '동지' };

export const SOURCE_LABEL: Record<RegionMatch['source'], string> = {
  sigungu: '시군구',
  sido: '시도',
  subregion: '권역',
  'sido-avg': '시도(시군구 평균)',
  nearest: '가장 가까운 대표점',
};

/** 권역(5.4) — 시간대별 · 설치 보정 표를 지은 PVGIS 대표점. 위도는 그 대표점의 것이다(부지 위도가 아니다 — 「대표점」을 같이 적는다) */
export const BAND_LABEL: Record<Band, string> = { N: 'N · 대표점 37.85°N', C: 'C · 대표점 36.35°N', S: 'S · 대표점 35.16°N', J: 'J · 제주 대표점 33.4°N' };

/** 판정 지역 — 「경기북부 파주시」 · 「충남 천안시」 */
export const regionName = (r: RegionMatch): string => [r.subregion ?? r.sido, r.sigungu].filter(Boolean).join(' ');

export const RULE_LEVEL: Record<RuleLevel, Judge | { tone: 'mute'; label: string }> = {
  OK: { tone: 'ok', label: '적합' },
  WARN: { tone: 'warn', label: '주의' },
  CONFLICT: { tone: 'stop', label: '충돌' },
  UNVERIFIED: { tone: 'mute', label: '미확인' },
  INVALID: { tone: 'stop', label: '회사 기준 밖' },
};

/** 지자체 기준 행의 근거 등급(5.11 status) — 셋째 줄부터(2차 자료 · 개정 추진 · 언론 보도 · 2020 조사)는 「근거 확인 필요」 */
export const RULE_STATUS_LABEL: Record<string, string> = {
  law: '법령',
  verified: '조례 확인',
  partial: '일부 확인',
  secondary: '2차 자료',
  proposed: '개정 추진',
  news: '언론 보도',
  survey2020: '2020 조사',
};

/** 기준 행의 지역 — 「전국」 · 「서울 전체」 · 「충북 충주시」(행의 * = 전체) */
export function ruleWhere(r: { sido: string; sigungu: string }): string {
  if (r.sido === '*') return '전국';
  return r.sigungu === '*' ? `${r.sido} 전체` : `${r.sido} ${r.sigungu}`;
}

/** 설치 보정 S 의 분해 — 「줄 그늘 −0.9% · 양면 +2.6%」(계산 근거). S = (1 − 줄 그늘) × (1 + 양면 이득) × (경사 가대의 방위 비) */
export function sParts(f: Pick<InstallFactor, 'rowLoss' | 'bifacialGain' | 'postRatio'>): string {
  // 양면 이득은 이미 포스트 높이 보정 r_h 를 곱한 값이다(install.ts) — 따로 곱할 항처럼 보이지 않게 괄호로 적는다
  const post = Math.abs(f.postRatio - 1) > 1e-9 && f.bifacialGain !== 0 ? `(포스트 높이 보정 ×${f.postRatio.toFixed(2)} 반영)` : '';
  return `줄 그늘 ${signedPct(-f.rowLoss)} · 양면 ${signedPct(f.bifacialGain)}${post}`;
}

/** 매입 적용값의 근거 한 줄(5.16) — 「근거: 영주시 기존 발전소 5년 실적(PR 0.70)」 · 시군구 실적이 없으면 시도 · 전국 */
export function kpxBasis(a: Pick<AcquisitionResult, 'kpxRow' | 'prLocal'>): string {
  const r = a.kpxRow;
  const where = r.level === 'sigungu' ? r.sigungu : r.level === 'national' ? '전국' : r.sido;
  return `근거: ${where} 기존 발전소 5년 실적(PR ${a.prLocal.toFixed(2)})`;
}

export const isCompanyRule = (w: PvWarning): w is CompanyRuleWarning => typeof w !== 'string' && w.code === 'COMPANY_RULE';
/** 경고 글 — validate.ts warningText 와 같다(그 파일은 계산 모듈을 끌고 와 화면 묶음에 싣지 않는다) */
export const warnText = (w: PvWarning): string => (typeof w === 'string' ? w : w.message);

/** 평가 모드 머리 띠 — 「회사 설계기준 밖 설계를 평가 중: 최대 20° 초과(30°) · …」(4장 10번) · 없으면 null */
export function companyBanner(ws: PvWarning[]): string | null {
  const msgs = ws.filter(isCompanyRule).map((w) => w.message.replace(/^회사 설계기준 /, '').replace(/^회사 기준 /, ''));
  return msgs.length ? `회사 설계기준 밖 설계를 평가 중: ${msgs.join(' · ')}` : null;
}

/** 지붕 경사 · 방위로 고르는 설치형태(3장) — 평지붕 수평 가대 · 남향(|γ| ≤ 45) 평행형 · 동 · 서 · 북향 수평 가대 */
export function defaultInstallOf(roofPitchDeg: number, roofAzimuthDeg: number): InstallType {
  if (roofPitchDeg < PV_DESIGN.FLAT_RULE_MAX_PITCH) return 'roof_leveled';
  return Math.abs(roofAzimuthDeg) <= 45 ? 'roof_parallel' : 'roof_leveled';
}

type Pt = [number, number];
/** mm 로 자르고 −0 은 0 으로 */
const r3 = (v: number) => Math.round(v * 1000) / 1000 || 0;

/**
 * 직사각형 면 → 평면 도형(m · x 동 · y 북).
 * 지붕: 처마 길이 a(처마와 나란히) × 경사 길이 b(지붕면 따라 · 평면에서는 b·cos p) — 지붕면이 γ 쪽을 본다.
 * 지상: 동서 a × 남북 b.
 */
export function rectFace(site: 'roof' | 'ground', a: number, b: number, roofAzimuthDeg = 0, roofPitchDeg = 0): Pt[] {
  if (site === 'ground') return [[0, 0], [a, 0], [a, b], [0, b]];
  const g = (roofAzimuthDeg * Math.PI) / 180;
  const down: Pt = [-Math.sin(g), -Math.cos(g)]; // 지붕면이 보는 쪽(내림)
  const eave: Pt = [down[1], -down[0]];
  const depth = b * Math.cos((roofPitchDeg * Math.PI) / 180);
  const P: Pt[] = [
    [0, 0],
    [eave[0] * a, eave[1] * a],
    [eave[0] * a + down[0] * depth, eave[1] * a + down[1] * depth],
    [down[0] * depth, down[1] * depth],
  ];
  return P.map(([x, y]) => [r3(x), r3(y)]);
}

/** 꼭짓점 글 — 줄마다 「x, y」(m) · 셋 이상 · 마흔까지 */
export function parseVertices(text: string): { poly: Pt[] } | { error: string } {
  const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const poly: Pt[] = [];
  for (const [i, line] of lines.entries()) {
    const m = line.match(/^\(?\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*\)?$/);
    if (!m) return { error: `${i + 1}번째 줄이 「x, y」 가 아님` };
    poly.push([Number(m[1]), Number(m[2])]);
  }
  if (poly.length < 3) return { error: '꼭짓점 3개 이상' };
  if (poly.length > 40) return { error: '꼭짓점 40개까지' };
  return { poly };
}

/** 12 × 24 시간대별 kW 표 → CSV(엑셀에서 열리게 BOM 은 부르는 쪽이 붙인다) */
export function hourlyCsv(kwTable: number[][], dailyKwhByMonth: number[]): string {
  const head = ['월', ...Array.from({ length: 24 }, (_, h) => `${h}시`), '하루 kWh'];
  const rows = kwTable.map((row, m) => [`${m + 1}월`, ...row.map((v) => v.toFixed(2)), dailyKwhByMonth[m].toFixed(1)]);
  return [head, ...rows].map((r) => r.join(',')).join('\n');
}

// ---------------------------------------------------------------- 입력칸 → 계산 요청
export type FaceMode = 'none' | 'rect' | 'poly';
/** 입력칸의 값 — 숫자 칸은 적는 중의 글(「1.」 · 빈칸)을 그대로 두려고 글로 들고 있다가 requestOf 가 숫자로 바꾼다 */
export interface YieldForm {
  installType: InstallType;
  /** 지붕 경사 · 방위를 바꾸면 설치형태를 저절로 고른다 — 사람이 형태를 누르면 꺼진다 */
  autoType: boolean;
  roofPitchDeg: string;
  roofAzimuthDeg: string;
  tiltDeg: string;
  facing: 'auto' | 0 | -45 | 45;
  postHeightM: string;
  railHeightM: string;
  heavySnow: boolean;
  bifacial: boolean;
  /** 지붕 [백색 도장] · 지상 [쇄석] */
  checked: boolean;
  mode: Mode;
  reviewMode: ReviewMode;
  capacityKw: string;
  sellerHours: string;
  faceMode: FaceMode;
  /** 지붕: 처마 길이 · 경사 길이(지붕면 따라) / 지상: 동서 · 남북 */
  rectA: string;
  rectB: string;
  vertices: string;
  /** 동 · 서향 박공 두 면(5.14b) — 수평 가대형 · 처마 × 경사 */
  ewGable: boolean;
  ventHeightM: string;
  dcAcRatio: number;
  hTarget: string;
  /** 3.6h 설계안을 「이 안으로 계산」했을 때 칸에 없는 값(단수 · 수평 가대의 방위 · 가대 기울기) — 형태 · 각도를 손으로 바꾸면 풀린다(PIN_KEYS) */
  pin: DesignPin | null;
}

export interface DesignPin {
  tiers?: 1 | 2 | 3 | 4;
  leveledPlan?: { faceDeg: number; tiltDeg: number; platformSlopeDeg: number };
}

/** 이 칸을 손으로 바꾸면 적용한 설계안(pin)이 풀린다 — 설계안이 그 값들로 골라졌으니까 */
export const PIN_KEYS: readonly (keyof YieldForm)[] = ['installType', 'tiltDeg', 'facing', 'roofPitchDeg', 'roofAzimuthDeg', 'checked', 'postHeightM', 'heavySnow', 'bifacial'];

/** 적용한 설계안 한 줄 — 「2단」 · 「남동 · 가대 3°」 · 없으면 null */
export function pinText(p: DesignPin | null): string | null {
  if (!p) return null;
  const parts: string[] = [];
  if (p.tiers && p.tiers > 1) parts.push(`${p.tiers}단`);
  if (p.leveledPlan) {
    parts.push(faceLabel(p.leveledPlan.faceDeg));
    if (p.leveledPlan.platformSlopeDeg > 0) parts.push(`가대 ${p.leveledPlan.platformSlopeDeg}°`);
  }
  return parts.length ? parts.join(' · ') : null;
}

type FacingValue = YieldForm['facing'];
const FACINGS: readonly number[] = [0, -45, 45];

/**
 * 3.6h 설계안 → 칸의 값(「이 안으로 계산」). 형태 · 경사 · 방위 · 반사율 체크는 칸으로, 칸에 없는 단수 · 가대 기울기는 pin 으로 —
 * 그래야 다시 계산한 설계가 그 후보와 같다. 평행형 · 지상형의 포스트는 후보의 값, 삼각대는 서버가 권장값으로 정한다.
 */
export function applyCandidate(f: YieldForm, c: Pick<DesignCandidate, 'installType' | 'tiltDeg' | 'faceDeg' | 'albedo' | 'postHeightM' | 'tiers' | 'platformSlopeDeg'>): YieldForm {
  const t = c.installType;
  const facing: FacingValue = FACINGS.includes(c.faceDeg) ? (c.faceDeg as 0 | -45 | 45) : 'auto';
  const lab = albedoLabel(t, c.albedo);
  const pin: DesignPin = {};
  if (t === 'ground' || c.tiers > 1) pin.tiers = c.tiers as 1 | 2 | 3 | 4;
  if (t === 'roof_leveled' && (c.platformSlopeDeg > 0 || facing === 'auto')) pin.leveledPlan = { faceDeg: c.faceDeg, tiltDeg: c.tiltDeg, platformSlopeDeg: c.platformSlopeDeg };
  const triangle = t === 'roof_tilted' || t === 'roof_leveled';
  return {
    ...f,
    installType: t,
    autoType: false,
    tiltDeg: String(c.tiltDeg),
    facing: t === 'roof_leveled' || t === 'ground' ? facing : f.facing,
    checked: lab === '백색 도장' || lab === '쇄석',
    postHeightM: triangle ? f.postHeightM : String(c.postHeightM),
    pin: Object.keys(pin).length ? pin : null,
  };
}

/** 포스트 권장값 — recommend.ts recommendedPostHeight 와 같은 규칙(시험이 둘을 견준다 · 화면 묶음에 계산 모듈을 싣지 않으려고 따로 둔다) */
export function postDefaultOf(t: InstallType, heavySnow: boolean): number {
  if (heavySnow) return PV_DESIGN.HEAVY_SNOW_POST_M;
  return t === 'ground' ? PV_DESIGN.DEFAULT_POST_GROUND_M : PV_DESIGN.DEFAULT_POST_ROOF_M;
}

export const FORM_DEFAULT: YieldForm = {
  installType: 'roof_parallel',
  autoType: true,
  roofPitchDeg: String(PV_DESIGN.DEFAULT_ROOF_PITCH_DEG),
  roofAzimuthDeg: '0',
  tiltDeg: String(PV_DESIGN.DEFAULT_TILT_DEG),
  facing: 'auto',
  postHeightM: String(PV_DESIGN.DEFAULT_POST_ROOF_M),
  railHeightM: String(PV_DESIGN.RAIL_H_M),
  heavySnow: false,
  bifacial: true,
  checked: false,
  mode: 'design',
  reviewMode: 'design',
  capacityKw: '',
  sellerHours: '',
  faceMode: 'none',
  rectA: '',
  rectB: '',
  vertices: '',
  ewGable: false,
  ventHeightM: '',
  dcAcRatio: 1,
  hTarget: '',
  pin: null,
};

/** 칸 고치기 — PIN_KEYS 를 건드리면 적용한 설계안이 풀린다 */
export function patchForm(f: YieldForm, patch: Partial<YieldForm>): YieldForm {
  const unpin = !('pin' in patch) && PIN_KEYS.some((k) => k in patch && patch[k] !== f[k]);
  return { ...f, ...patch, ...(unpin ? { pin: null } : {}) };
}

export interface YieldSite {
  /** 지역 판정에 쓰는 주소(지번 · 도로명) */
  address: string;
  /** 보이는 이름 — 건물명 · 도로명 */
  label: string;
  lat: number;
  lon: number;
}

/** 칸의 글 → 숫자. 빈칸이면 null · 숫자가 아니면 NaN */
export function numOf(s: string): number | null {
  const t = s.trim().replace(/,/g, '');
  if (!t) return null;
  // 적는 중의 「1.」 · 「.5」 도 숫자로 받는다(소수점을 치는 순간 「숫자 아님」이 깜빡이지 않게)
  return /^-?(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : NaN;
}

/** 동 · 서향 지붕(45° < |γ| ≤ 135°) */
export const isEastWest = (roofAzimuthDeg: number): boolean => Math.abs(roofAzimuthDeg) > 45 && Math.abs(roofAzimuthDeg) <= 135;

/**
 * 입력칸 → /api/solar/yield 몸. 칸이 숫자가 아니거나 반드시 있어야 할 값이 비면 { error } — 범위(회사 기준 · 지자체)는 서버가 본다.
 * 형태마다 쓰는 칸만 싣는다: 평행형은 지붕 경사가 곧 모듈 경사 · 삼각대(인삼밭형 · 수평 가대형)는 포스트를 권장값으로(서버가 각도로 정한다).
 */
export function requestOf(site: YieldSite, f: YieldForm): { input: PvInput } | { error: string } {
  const t = f.installType;
  const roof = t !== 'ground';
  const need = (s: string, name: string): number => {
    const v = numOf(s);
    if (v == null) throw new Error(`${name} 미입력`);
    if (Number.isNaN(v)) throw new Error(`${name} 숫자 아님`);
    return v;
  };
  const opt = (s: string, name: string): number | undefined => {
    const v = numOf(s);
    if (v == null) return undefined;
    if (Number.isNaN(v)) throw new Error(`${name} 숫자 아님`);
    return v;
  };
  try {
    const pitch = roof ? need(f.roofPitchDeg, '지붕 경사') : 0;
    const roofAz = roof ? need(f.roofAzimuthDeg, '지붕면 방위') : 0;
    const tilt = t === 'roof_parallel' ? pitch : need(f.tiltDeg, '모듈 경사');
    const triangle = t === 'roof_tilted' || t === 'roof_leveled';
    const post = triangle ? postDefaultOf(t, f.heavySnow) : need(f.postHeightM, '포스트 높이');
    const input: PvInput = {
      lat: site.lat,
      lon: site.lon,
      address: site.address,
      installType: t,
      tiltDeg: tilt,
      azimuthDeg: roof ? roofAz : 0,
      postHeightM: post,
      bifacial: f.bifacial,
      mode: f.mode,
      reviewMode: f.reviewMode,
      heavySnow: f.heavySnow,
    };
    if (roof) {
      input.roofPitchDeg = pitch;
      input.roofAzimuthDeg = roofAz;
      input.whiteRoof = f.checked;
      input.railHeightM = need(f.railHeightM, '난간 높이');
    } else input.gravel = f.checked;
    if (t === 'roof_leveled' || t === 'ground') input.facing = f.facing;
    if (f.pin?.tiers) input.tiers = f.pin.tiers;
    if (t === 'roof_leveled' && f.pin?.leveledPlan) input.leveledPlan = f.pin.leveledPlan;
    const cap = opt(f.capacityKw, '설비용량');
    if (cap != null) input.capacityKw = cap;
    if (f.reviewMode === 'acquisition') {
      const sh = opt(f.sellerHours, '매도인 제시 발전시간');
      if (sh != null) input.sellerHours = sh;
    }
    if (f.faceMode === 'rect') {
      const a = need(f.rectA, roof ? '처마 길이' : '동서 길이');
      const b = need(f.rectB, roof ? '경사 길이' : '남북 길이');
      if (!(a > 0 && b > 0)) throw new Error('도형 길이 0m 초과');
      input.face = { polygon: rectFace(roof ? 'roof' : 'ground', a, b, roofAz, pitch) };
      if (t === 'roof_leveled' && f.ewGable && isEastWest(roofAz)) {
        const vent = opt(f.ventHeightM, '벤츄레이터 높이');
        input.ewPair = { ridgeLenM: a, slopeLenM: b, ...(vent != null ? { ventHeightM: vent } : {}) };
      }
    } else if (f.faceMode === 'poly') {
      const v = parseVertices(f.vertices);
      if ('error' in v) throw new Error(`꼭짓점 — ${v.error}`);
      input.face = { polygon: v.poly };
    }
    input.dcAcRatio = f.dcAcRatio;
    const ht = opt(f.hTarget, '기준 발전시간');
    if (ht != null) input.hTarget = ht;
    return { input };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
