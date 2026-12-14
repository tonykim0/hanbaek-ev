/**
 * 태양광 발전시간 — 라우트 몸(JSON) → PvInput(lib/pv-yield/parse). 모양만 보고 칸 이름으로 거절한다 — 범위는 validate 가 본다.
 */
import { describe, expect, it } from 'vitest';
import { parsePvInput } from '@/lib/pv-yield/parse';

const body = (o: Record<string, unknown> = {}) => ({
  lat: 36.35,
  lon: 127.38,
  installType: 'roof_parallel',
  tiltDeg: 12,
  azimuthDeg: 0,
  postHeightM: 0.7,
  ...o,
});
const errOf = (b: unknown) => {
  const r = parsePvInput(b);
  return 'error' in r ? r.error : null;
};

describe('parsePvInput', () => {
  it('맞는 몸은 그대로 받고 빠진 칸은 기본값(양면 · 설계)', () => {
    const r = parsePvInput(body({ roofPitchDeg: 12, capacityKw: 100, face: { polygon: [[0, 0], [10, 0], [10, 5]] }, facing: 'auto', tiers: 2 }));
    expect('input' in r).toBe(true);
    if (!('input' in r)) return;
    expect(r.input.bifacial).toBe(true);
    expect(r.input.mode).toBe('design');
    expect(r.input.capacityKw).toBe(100);
    expect(r.input.face?.polygon).toHaveLength(3);
    expect(r.input.facing).toBe('auto');
    expect(r.input.tiers).toBe(2);
  });

  it('반드시 있어야 할 칸이 비면 그 이름으로 — 「위도 미입력」', () => {
    const b = body();
    delete (b as Record<string, unknown>).lat;
    expect(errOf(b)).toBe('위도 미입력');
  });

  it('숫자 칸에 글자가 오면 거절 — 「"12"」는 숫자가 아니다', () => {
    expect(errOf(body({ tiltDeg: '12' }))).toBe('모듈 경사 숫자 아님');
    expect(errOf(body({ capacityKw: '100' }))).toBe('설비용량 숫자 아님');
  });

  it('모르는 설치형태 · 산정 기준 · 방위는 거절', () => {
    expect(errOf(body({ installType: 'roof_flat' }))).toBe('설치형태 값 아님');
    expect(errOf(body({ mode: 'fast' }))).toBe('산정 기준 값 아님');
    expect(errOf(body({ facing: 30 }))).toBe('모듈 방위 값 아님');
    expect(errOf(body({ tiers: 5 }))).toBe('단수 값 아님');
  });

  it('몸이 객체가 아니면 거절', () => {
    expect(errOf(null)).toBe('몸이 JSON 객체가 아님');
    expect(errOf([1, 2])).toBe('몸이 JSON 객체가 아님');
  });

  it('도형 꼭짓점은 40개까지 · [x, y] 숫자 짝 · 변 종류는 꼭짓점 수와 같아야', () => {
    const many = Array.from({ length: 41 }, (_, i) => [i, i % 2]);
    expect(errOf(body({ face: { polygon: many } }))).toBe('도형 꼭짓점 40개 초과');
    expect(errOf(body({ face: { polygon: [[0, 0], [1, 'a'], [2, 2]] } }))).toBe('도형 꼭짓점이 [x, y] m 가 아님');
    expect(errOf(body({ face: { polygon: [[0, 0], [1, 0], [1, 1]], edgeKinds: ['edge', 'cut'] } }))).toBe('변 종류가 꼭짓점 수와 다름');
    expect(errOf(body({ face: { polygon: [[0, 0], [1, 0], [1, 1]], edgeKinds: ['edge', 'cut', 'edge'] } }))).toBeNull();
  });

  it('수평 가대 배치안은 「auto」 또는 방위 · 경사 · 가대 기울기 셋', () => {
    const auto = parsePvInput(body({ leveledPlan: 'auto' }));
    expect('input' in auto && auto.input.leveledPlan).toBe('auto');
    const manual = parsePvInput(body({ leveledPlan: { faceDeg: -45, tiltDeg: 15, platformSlopeDeg: 3 } }));
    expect('input' in manual && manual.input.leveledPlan).toEqual({ faceDeg: -45, tiltDeg: 15, platformSlopeDeg: 3 });
    expect(errOf(body({ leveledPlan: { faceDeg: 0, tiltDeg: 15 } }))).toBe('가대 기울기 미입력');
    expect(errOf(body({ leveledPlan: 3 }))).toBe('배치안 아님');
  });

  it('동 · 서향 박공 — 벤츄레이터 높이는 빼도 된다', () => {
    const r = parsePvInput(body({ installType: 'roof_leveled', ewPair: { ridgeLenM: 40, slopeLenM: 12 } }));
    expect('input' in r && r.input.ewPair).toEqual({ ridgeLenM: 40, slopeLenM: 12 });
    expect(errOf(body({ ewPair: { ridgeLenM: 40 } }))).toBe('경사 길이 미입력');
  });

  it('참 · 거짓 칸에 다른 값이 오면 거절 · 법정동코드는 숫자 2~10자리', () => {
    expect(errOf(body({ whiteRoof: 'yes' }))).toBe('whiteRoof 참 · 거짓 아님');
    expect(errOf(body({ legalDongCode: '11-110' }))).toBe('법정동코드 숫자 2~10자리 아님');
    expect(errOf(body({ legalDongCode: '1111010100' }))).toBeNull();
  });
});
