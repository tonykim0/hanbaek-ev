/**
 * 태양광 발전시간 — 줄 간격 · 음영각 · 구조물 높이(5.9) · 높이 검사(5.15).
 * 줄 간격은 동지(δ −23.44°) 진태양시 9~15시(0.25h 간격) 앞줄 그림자가 없게 잡는다. 지붕형은 해를 지붕면 좌표로 돌려 잰다.
 * 참조 구현 scripts/layout_ref.py(winter_pitch · to_roof · shade_angle · rail_plan)를 옮겼다 — 방위는 그 안에서만 나침반(북 0 시계방향)이다.
 */
import { PV_DESIGN } from './design';
import { deg, rad } from './sun';

const WINTER = rad(-23.44);
/** 동지 9~15시 25칸 — 고도(라디안) · 방위(나침반 도) */
function winterSun(latDeg: number): { el: number; az: number; w: number }[] {
  const p = rad(latDeg);
  const out: { el: number; az: number; w: number }[] = [];
  for (let k = 0; k <= 24; k++) {
    const w = rad((9 + k * 0.25 - 12) * 15);
    const sa = Math.sin(p) * Math.sin(WINTER) + Math.cos(p) * Math.cos(WINTER) * Math.cos(w);
    const el = Math.asin(sa);
    const cosaz = (Math.sin(WINTER) - sa * Math.sin(p)) / (Math.cos(el) * Math.cos(p));
    let az = deg(Math.acos(Math.max(-1, Math.min(1, cosaz))));
    if (w > 0) az = 360 - az;
    out.push({ el, az, w });
  }
  return out;
}

type V3 = [number, number, number];
const vec = (zenDeg: number, azDeg: number): V3 => {
  const z = rad(zenDeg);
  const a = rad(azDeg);
  return [Math.sin(z) * Math.sin(a), Math.sin(z) * Math.cos(a), Math.cos(z)];
};
/** 해 벡터를 지붕면이 수평이 되는 좌표로(roofAz: 지붕 법선의 수평 방위, 나침반) — 로드리게스 회전 */
export function toRoof(zenDeg: number, azDeg: number, roofAzCompass: number, tiltDeg: number): { zen: number; az: number } {
  const s = vec(zenDeg, azDeg);
  const n = vec(tiltDeg, roofAzCompass);
  let k: V3 = [n[1] * 1 - n[2] * 0, n[2] * 0 - n[0] * 1, n[0] * 0 - n[1] * 0]; // n × (0,0,1)
  const kn = Math.hypot(...k);
  if (kn < 1e-9) return { zen: zenDeg, az: azDeg };
  k = [k[0] / kn, k[1] / kn, k[2] / kn];
  const th = rad(tiltDeg);
  // R s = s cos θ + (k × s) sin θ + k (k · s)(1 − cos θ)
  const kxs: V3 = [k[1] * s[2] - k[2] * s[1], k[2] * s[0] - k[0] * s[2], k[0] * s[1] - k[1] * s[0]];
  const kds = k[0] * s[0] + k[1] * s[1] + k[2] * s[2];
  const sp: V3 = [0, 1, 2].map((i) => s[i] * Math.cos(th) + kxs[i] * Math.sin(th) + k[i] * kds * (1 - Math.cos(th))) as V3;
  return { zen: deg(Math.acos(Math.max(-1, Math.min(1, sp[2])))), az: ((deg(Math.atan2(sp[0], sp[1])) % 360) + 360) % 360 };
}

/** 동지 9~15시 앞줄 그림자 없는 줄 간격(tiltRel = β − p · 모듈이 보는 방향 faceAz 나침반) */
export function winterPitch(latDeg: number, L: number, tiltRel: number, faceAzCompass: number, roofAzCompass?: number, roofTilt = 0): number {
  if (tiltRel <= 0) return L;
  let need = L;
  for (const s of winterSun(latDeg)) {
    let zen = 90 - deg(s.el);
    let az = s.az;
    if (roofAzCompass != null && roofTilt > 0) ({ zen, az } = toRoof(zen, az, roofAzCompass, roofTilt));
    const el2 = 90 - zen;
    const c = Math.cos(rad(az - faceAzCompass));
    if (el2 <= 0 || c <= 0) continue;
    const tanAp = Math.tan(rad(el2)) / c;
    need = Math.max(need, L * Math.cos(rad(tiltRel)) + (L * Math.sin(rad(tiltRel))) / tanAp);
  }
  return need;
}

/** 줄 간격(5.9) — γ 는 모듈 방위(정남 0). 지붕형(roofPitch > 0)은 지붕면 따라 잰 값, 아니면 수평 */
export function rowPitch(latDeg: number, tiltDeg: number, azimuthDeg: number, moduleLengthM: number, roofPitchDeg = 0, roofAzimuthDeg = azimuthDeg): number {
  if (roofPitchDeg > 0) return winterPitch(latDeg, moduleLengthM, tiltDeg - roofPitchDeg, azimuthDeg + 180, roofAzimuthDeg + 180, roofPitchDeg);
  return winterPitch(latDeg, moduleLengthM, tiltDeg, azimuthDeg + 180);
}

/** 동지 9~15시 줄 방향 프로파일각의 최솟값의 tan — γ 정남 0 */
export function profileMinTan(latDeg: number, faceG: number): number {
  let best = 1e9;
  for (const s of winterSun(latDeg)) {
    const c = Math.cos(rad(s.az - (180 + faceG)));
    if (s.el > 0 && c > 0) best = Math.min(best, Math.tan(s.el) / c);
  }
  return best;
}
/** 음영각 ψ(5.9) — 수평 기준 도 */
export const shadeAngle = (latDeg: number, faceG: number): number => deg(Math.atan(profileMinTan(latDeg, faceG)));

export type HeightCase = 'roof_parallel' | 'roof_tilted' | 'flat_roof' | 'ground';
/** 구조물 최상단 높이(연직 · 5.9) — 지붕형은 지붕면에서 잰다 */
export function topHeight(kind: HeightCase, tiltDeg: number, postHeightM: number, moduleLengthM: number, roofPitchDeg = 0): number {
  const b = rad(tiltDeg);
  if (kind === 'roof_parallel') return postHeightM;
  if (kind === 'roof_tilted') return postHeightM + moduleLengthM * (Math.sin(b) - Math.cos(b) * Math.tan(rad(roofPitchDeg)));
  return postHeightM + moduleLengthM * Math.sin(b);
}
/** 높이 상한 안의 최대 β(0.1° 단위) */
export function maxTiltForHeight(kind: HeightCase, postHeightM: number, moduleLengthM: number, maxHeightM: number, roofPitchDeg = 0): number {
  let best = 0;
  for (let t = 0; t <= 900; t++) {
    const b = t / 10;
    if (topHeight(kind, b, postHeightM, moduleLengthM, roofPitchDeg) <= maxHeightM + 1e-9) best = b;
  }
  return best;
}

/** 수평 가대형 높이 한도 H_lim(5.9) — 경사지붕 2.0m(작업발판이면 5.0m) · 평지붕 5.0m */
export const leveledHeightLimit = (roofPitchDeg: number, allowWorkPlatform: boolean = PV_DESIGN.ALLOW_WORK_PLATFORM): number =>
  allowWorkPlatform || roofPitchDeg < PV_DESIGN.FLAT_RULE_MAX_PITCH ? PV_DESIGN.MAX_EAVE_HEIGHT_M : PV_DESIGN.H_TOP_WORK_M;

/** 수평 가대(p′ = 0) 깊이 한도 D_lim — 용마루에서 지붕 내림 방향 수평 거리. 평지붕(p < 0.5)은 한도 없음 */
export function leveledDepthLimit(roofPitchDeg: number, tiltDeg: number, postHeightM: number, moduleLengthM: number, heightLimitM: number): number {
  if (roofPitchDeg < 0.5) return Infinity;
  return (heightLimitM - postHeightM - moduleLengthM * Math.sin(rad(tiltDeg))) / Math.tan(rad(roofPitchDeg));
}
/** 완경사 가대(p′ > 0) 줄 앞쪽 끝 위치 한도 */
export function slopedRowLimit(roofPitchDeg: number, platformSlopeDeg: number, tiltDeg: number, postHeightM: number, moduleLengthM: number, heightLimitM: number): number {
  const b = rad(tiltDeg);
  const dt = Math.tan(rad(roofPitchDeg)) - Math.tan(rad(platformSlopeDeg));
  if (dt <= 1e-9) return Infinity;
  return (heightLimitM - postHeightM - moduleLengthM * Math.sin(b) - moduleLengthM * Math.cos(b) * Math.tan(rad(roofPitchDeg))) / dt;
}
/** 수평 · 완경사 가대 줄의 모듈 상단 · 앞 포스트(dk = 그 줄 앞쪽 끝의 용마루에서 수평 거리) */
export function leveledRowHeights(dk: number, roofPitchDeg: number, platformSlopeDeg: number, tiltDeg: number, postHeightM: number, moduleLengthM: number) {
  const b = rad(tiltDeg);
  const tp = Math.tan(rad(roofPitchDeg));
  const tq = Math.tan(rad(platformSlopeDeg));
  return {
    topM: postHeightM + (dk + moduleLengthM * Math.cos(b)) * tp - dk * tq + moduleLengthM * Math.sin(b),
    frontPostM: postHeightM + dk * (tp - tq),
  };
}

/** 시공 높이 검사(5.15, 지붕만) — 2.0m 이하 OK · 5.0m 이하는 작업발판 허용이면 WARN · 넘으면 INVALID */
export function topHeightCheck(maxTopM: number, sloped: boolean, allowWorkPlatform: boolean = PV_DESIGN.ALLOW_WORK_PLATFORM): 'OK' | 'WARN' | 'INVALID' {
  if (maxTopM > PV_DESIGN.MAX_EAVE_HEIGHT_M + 1e-9) return 'INVALID';
  if (!sloped || maxTopM <= PV_DESIGN.H_TOP_WORK_M + 1e-9) return 'OK';
  return allowWorkPlatform ? 'WARN' : 'INVALID';
}

/**
 * 변 난간의 그림자가 동지 9~15시에 변 안쪽으로 드리우는 평면 거리(5.12 3번 · layout_ref.py rail_plan).
 * no: 변 바깥 법선(평면) · dslope: 지붕 내림 방향(평면) · pRack: 모듈 하단 면 기울기 · dh: 난간 꼭대기 − 모듈 하단(연직)
 */
export function railPlan(latDeg: number, no: [number, number], dslope: [number, number], pRack: number, dh: number): number {
  if (dh <= 0) return 0;
  const n: [number, number, number] = [Math.sin(rad(pRack)) * dslope[0], Math.sin(rad(pRack)) * dslope[1], Math.cos(rad(pRack))];
  let best = 0;
  for (const s of winterSun(latDeg)) {
    const az = rad(s.az);
    const sv: [number, number, number] = [Math.cos(s.el) * Math.sin(az), Math.cos(s.el) * Math.cos(az), Math.sin(s.el)];
    const ns = n[0] * sv[0] + n[1] * sv[1] + n[2] * sv[2];
    if (s.el <= 0 || ns <= 1e-6) continue;
    const t = (dh * n[2]) / ns;
    best = Math.max(best, t * (sv[0] * no[0] + sv[1] * no[1]));
  }
  return best;
}
