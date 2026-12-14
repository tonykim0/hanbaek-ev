/**
 * 태양광 발전시간 — 라우트 몸(JSON) → PvInput. 아는 칸만 받고 모양이 틀리면 그 칸 이름으로 거절한다.
 * 값의 범위(20° · 포스트 0.7m · 난간 0~3m …)는 여기서 보지 않는다 — 그것은 규칙이라 validate.ts(8장)가 말로 돌려준다.
 */
import type { EdgeKind, InstallType, Mode, PvInput, ReviewMode } from './types';

const INSTALL: readonly InstallType[] = ['roof_parallel', 'roof_tilted', 'roof_leveled', 'ground'];
const MODES: readonly Mode[] = ['design', 'conservative'];
const REVIEW: readonly ReviewMode[] = ['design', 'acquisition'];
const FACING = ['auto', 0, -45, 45] as const;
/** 도형 꼭짓점 상한 — 지붕 하나에 이보다 많은 꼭짓점은 손으로 넣지 않는다(배치 계산이 꼭짓점마다 돈다) */
const MAX_VERTICES = 40;

class Bad extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function num(o: Record<string, unknown>, key: string, name: string): number;
function num(o: Record<string, unknown>, key: string, name: string, optional: true): number | undefined;
function num(o: Record<string, unknown>, key: string, name: string, optional = false): number | undefined {
  const v = o[key];
  if (v == null) {
    if (optional) return undefined;
    throw new Bad(`${name} 미입력`);
  }
  if (!isNum(v)) throw new Bad(`${name} 숫자 아님`);
  return v;
}
function bool(o: Record<string, unknown>, key: string): boolean | undefined {
  const v = o[key];
  if (v == null) return undefined;
  if (typeof v !== 'boolean') throw new Bad(`${key} 참 · 거짓 아님`);
  return v;
}
function oneOf<T>(v: unknown, list: readonly T[], name: string): T {
  if (!list.includes(v as T)) throw new Bad(`${name} 값 아님`);
  return v as T;
}

export function parsePvInput(body: unknown): { input: PvInput } | { error: string } {
  try {
    if (!isObj(body)) throw new Bad('몸이 JSON 객체가 아님');
    const o = body;
    const input: PvInput = {
      lat: num(o, 'lat', '위도'),
      lon: num(o, 'lon', '경도'),
      installType: oneOf(o.installType, INSTALL, '설치형태'),
      tiltDeg: num(o, 'tiltDeg', '모듈 경사'),
      azimuthDeg: num(o, 'azimuthDeg', '모듈 방위'),
      postHeightM: num(o, 'postHeightM', '포스트 높이'),
      bifacial: bool(o, 'bifacial') ?? true,
      mode: o.mode == null ? 'design' : oneOf(o.mode, MODES, '산정 기준'),
    };
    if (o.address != null) {
      if (typeof o.address !== 'string' || o.address.length > 300) throw new Bad('주소 글 아님');
      input.address = o.address;
    }
    if (o.legalDongCode != null) {
      if (typeof o.legalDongCode !== 'string' || !/^\d{2,10}$/.test(o.legalDongCode)) throw new Bad('법정동코드 숫자 2~10자리 아님');
      input.legalDongCode = o.legalDongCode;
    }
    if (o.reviewMode != null) input.reviewMode = oneOf(o.reviewMode, REVIEW, '검토 구분');
    if (o.facing != null) input.facing = oneOf(o.facing, FACING, '모듈 방위');
    if (o.tiers != null) input.tiers = oneOf(o.tiers, [1, 2, 3, 4] as const, '단수');
    for (const [key, name] of [
      ['roofPitchDeg', '지붕 경사'],
      ['roofAzimuthDeg', '지붕면 방위'],
      ['roofDepthM', '용마루~처마 깊이'],
      ['railHeightM', '난간 높이'],
      ['capacityKw', '설비용량'],
      ['bifaciality', '양면 계수'],
      ['dcAcRatio', 'DC/AC 비율'],
      ['hTarget', '기준 발전시간'],
      ['sellerHours', '매도인 제시 발전시간'],
    ] as const) {
      const v = num(o, key, name, true);
      if (v !== undefined) input[key] = v;
    }
    for (const key of ['whiteRoof', 'gravel', 'parapetHidden', 'heavySnow', 'skipLocalRules', 'allowWorkPlatform'] as const) {
      const v = bool(o, key);
      if (v !== undefined) input[key] = v;
    }
    if (o.face != null) {
      if (!isObj(o.face) || !Array.isArray(o.face.polygon)) throw new Bad('지붕면 도형 아님');
      const poly = o.face.polygon;
      if (poly.length > MAX_VERTICES) throw new Bad(`도형 꼭짓점 ${MAX_VERTICES}개 초과`);
      if (!poly.every((p) => Array.isArray(p) && p.length === 2 && isNum(p[0]) && isNum(p[1]) && Math.abs(p[0]) < 1e4 && Math.abs(p[1]) < 1e4)) {
        throw new Bad('도형 꼭짓점이 [x, y] m 가 아님');
      }
      const kinds = o.face.edgeKinds;
      if (kinds != null && (!Array.isArray(kinds) || kinds.length !== poly.length || !kinds.every((k) => k === 'edge' || k === 'cut'))) {
        throw new Bad('변 종류가 꼭짓점 수와 다름');
      }
      input.face = { polygon: poly as [number, number][], ...(kinds ? { edgeKinds: kinds as EdgeKind[] } : {}) };
    }
    if (o.leveledPlan != null) {
      if (o.leveledPlan === 'auto') input.leveledPlan = 'auto';
      else if (isObj(o.leveledPlan)) {
        input.leveledPlan = {
          faceDeg: num(o.leveledPlan, 'faceDeg', '가대 모듈 방위'),
          tiltDeg: num(o.leveledPlan, 'tiltDeg', '가대 모듈 경사'),
          platformSlopeDeg: num(o.leveledPlan, 'platformSlopeDeg', '가대 기울기'),
        };
      } else throw new Bad('배치안 아님');
    }
    if (o.ewPair != null) {
      if (!isObj(o.ewPair)) throw new Bad('동·서향 박공 아님');
      input.ewPair = {
        ridgeLenM: num(o.ewPair, 'ridgeLenM', '용마루 길이'),
        slopeLenM: num(o.ewPair, 'slopeLenM', '경사 길이'),
        ...(o.ewPair.ventHeightM != null ? { ventHeightM: num(o.ewPair, 'ventHeightM', '벤츄레이터 높이') } : {}),
      };
    }
    return { input };
  } catch (err) {
    if (err instanceof Bad) return { error: err.message };
    throw err;
  }
}
