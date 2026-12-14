/**
 * 계통 칸의 말(lib/solar/capacity-checks gridCheckOf) — 한전에 물었다가 못 받은 것과 한전에 기록이 없는 것은 다른 말이다.
 * 2026-11-24~25 한전 개방포털이 접속을 받지 않아 부지 검토마다 「한전 여유용량 자료 없음」이 떴다(기록이 없다는 말로 읽힌다).
 */
import { describe, expect, it } from 'vitest';
import { gridCheckOf, gridViewOf } from '@/lib/solar/capacity-checks';
import type { GridRow } from '@/lib/solar/types';

describe('gridCheckOf', () => {
  it('한전이 답하지 않았으면(시간 초과 · 연결 실패) 「한전 서버 응답 없음」 — 사유는 사실 줄에', () => {
    for (const error of ['[한전] 응답 없음 (10초)', '[한전] TypeError: fetch failed']) {
      const c = gridCheckOf(null, error, '44');
      expect(c.status).toBe('unknown');
      expect(c.summary).toBe('한전 서버 응답 없음 — 여유용량 못 받음');
      expect(c.facts).toEqual([{ label: '한전 자료', value: error }]);
    }
  });

  it('그 밖의 한전 실패(HTTP 500 · 키 없음)는 「한전 조회 실패」', () => {
    expect(gridCheckOf(null, '[한전] HTTP 500 오류', '44').summary).toBe('한전 조회 실패 — 여유용량 못 받음');
    expect(gridCheckOf(null, '[한전] KEPCO_KEY 없음', '44').summary).toBe('한전 조회 실패 — 여유용량 못 받음');
  });

  it('못 받았으면 지역 사정이 있어도 결론 줄은 「못 받음」 — 사정은 사실 줄 · 상태는 조건부 그대로', () => {
    const c = gridCheckOf(null, '[한전] 응답 없음 (10초)', '50');
    expect(c.status).toBe('conditional');
    expect(c.summary).toBe('한전 서버 응답 없음 — 여유용량 못 받음');
    expect(c.facts?.map((f) => f.label)).toEqual(['한전 자료', '지역 사정']);
  });

  it('한전이 답했는데 기록이 없으면 「한전 기록 없음」 그대로', () => {
    const view = gridViewOf({ rows: [], via: null }, 100, '44');
    expect(gridCheckOf(view, null, '44').summary).toBe('한전 기록 없음 — 이 번지·둘레 150m·같은 동 모두');
  });

  it('묻지도 않은 것(필지번호 없음)은 「한전 여유용량 자료 없음」 그대로', () => {
    const c = gridCheckOf(null, '필지번호 없음', '44');
    expect(c.summary).toBe('한전 여유용량 자료 없음');
  });
});

/* 한전 사이버지점(lib/solar/sources/kepco-cyber) — 개방포털이 안 될 때의 배전 여유 · 송전망 여유(2026-12-11) */
const row = (t?: GridRow['transmission']): GridRow => {
  const l = (v: number) => ({ spareKw: v, acceptedKw: 0, limitKw: v });
  return { substation: '가*', transformer: '1', feeder: '나다', spareKw: 500, layers: { substation: l(500), transformer: l(500), feeder: l(500) }, code: 'X001', ...(t === undefined ? {} : { transmission: t }) };
};

describe('gridCheckOf — 사이버지점 · 송전망', () => {
  it('개방포털이 안 돼 사이버지점에서 받았으면 그 말 뒤에 개방포털의 까닭(머리 「[한전] 」은 뗀다 · 괄호를 겹치지 않는다) · 출처도 사이버지점', () => {
    const view = gridViewOf({ rows: [row()], via: null, source: 'cyber', openError: '[한전] HTTP 503 Service Temporarily Unavailable' }, 100, '44');
    expect(view.source).toBe('cyber');
    const c = gridCheckOf(view, null, '44');
    expect(c.status).toBe('ok');
    expect(c.facts).toEqual([{ label: '한전 자료', value: '한전 사이버지점에서 받음 — 개방포털 HTTP 503 Service Temporarily Unavailable' }]);
    const timedOut = gridCheckOf(gridViewOf({ rows: [row()], via: null, source: 'cyber', openError: '[한전] 응답 없음 (10초)' }, 100, '44'), null, '44');
    expect(timedOut.facts).toEqual([{ label: '한전 자료', value: '한전 사이버지점에서 받음 — 개방포털 응답 없음 (10초)' }]);
    const bare = gridCheckOf(gridViewOf({ rows: [row()], via: null, source: 'cyber' }, 100, '44'), null, '44');
    expect(bare.facts).toEqual([{ label: '한전 자료', value: '한전 사이버지점에서 받음 — 개방포털 안 됨' }]);
    expect(c.source?.name).toMatch(/^한전 사이버지점/);
  });

  it('송전망 여유 — 판정에 쓴 줄의 변전소 값 · 0 이면 결론 줄이 조건부', () => {
    const c = gridCheckOf(gridViewOf({ rows: [row({ mw: 0, year: '2025' })], via: null }, 100, '44'), null, '44');
    expect(c.status).toBe('conditional');
    expect(c.summary).toBe('송전망 여유 0MW(154kV 연계 기준) — 22.9kV 연계 가능 여부는 한전 확인');
    expect(c.facts).toEqual([{ label: '송전망 여유', value: '가* 변전소 0MW (154kV 연계 기준 · 2025년 자료)' }]);
    expect(c.source?.name).toMatch(/개방포털.*사이버지점 · 송전망/);
  });

  it('같은 시도의 목록에 없으면 그렇다고 · 못 받았으면 그 까닭 — 판정은 배전으로만', () => {
    expect(gridCheckOf(gridViewOf({ rows: [row(null)], via: null }, 100, '44'), null, '44').facts).toEqual([
      { label: '송전망 여유', value: '가* 변전소 — 같은 시도의 한전 송전망 자료에 없음' },
    ]);
    const failed = gridCheckOf(gridViewOf({ rows: [row()], via: null, transmissionError: '[한전 사이버지점] 응답 없음 (10초)' }, 100, '44'), null, '44');
    expect(failed.status).toBe('ok');
    expect(failed.facts).toEqual([{ label: '송전망 여유', value: '못 받음 — 응답 없음 (10초)' }]);
  });
});
