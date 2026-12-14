/**
 * 태양광 발전시간 — 화면의 말 · 입력칸 → 계산 요청(lib/pv-yield/view). 계산은 서버라 여기는 글과 몸의 모양만 본다.
 * requestOf 의 몸은 서버의 parsePvInput · calcPvYield 를 그대로 지나가는지까지 본다(화면과 서버가 같은 말을 하는지).
 */
import { describe, expect, it } from 'vitest';
import { calcPvYield } from '@/lib/pv-yield/calc';
import { loadPvData } from '@/lib/pv-yield/load';
import { parsePvInput } from '@/lib/pv-yield/parse';
import { recommendedPostHeight } from '@/lib/pv-yield/recommend';
import type { InstallType } from '@/lib/pv-yield/types';
import {
  angleLine,
  applyCandidate,
  candidateLine,
  defaultInstallOf,
  faceLabel,
  fmt1,
  fmtDeg,
  fmtKw,
  FORM_DEFAULT,
  heightJudge,
  hourlyCsv,
  kpxBasis,
  numOf,
  parseVertices,
  patchForm,
  pinText,
  postDefaultOf,
  rectFace,
  requestOf,
  ruleWhere,
  shortfallOf,
  signedPct,
  sParts,
  type YieldForm,
  type YieldSite,
} from '@/lib/pv-yield/view';

// 지어낸 현장 — 대전 어딘가
const site: YieldSite = { address: '대전 1', label: '대전 1', lat: 36.35, lon: 127.38 };
const form = (o: Partial<YieldForm> = {}): YieldForm => ({ ...FORM_DEFAULT, ...o });
const inputOf = (f: YieldForm) => {
  const r = requestOf(site, f);
  if ('error' in r) throw new Error(r.error);
  return r.input;
};
const errOf = (f: YieldForm) => {
  const r = requestOf(site, f);
  return 'error' in r ? r.error : null;
};

describe('글', () => {
  it('숫자 자리 — 설비용량은 둘째 자리 · 출력 어림은 첫째 자리 · 각도의 빼기는 진짜 빼기표', () => {
    expect(fmtKw(62.4)).toBe('62.40');
    expect(fmtKw(51.35)).toBe('51.35');
    expect(fmtKw(1234.5)).toBe('1,234.50');
    expect(fmt1(51)).toBe('51.0');
    expect(fmt1(56.44)).toBe('56.4');
    expect(fmtDeg(-23.44)).toBe('−23.4°');
    expect(fmtDeg(23.44)).toBe('23.4°');
    expect(fmtDeg(-0.04)).toBe('0°');
  });
  it('설계안 각도 한 줄(5.9) — 평행형은 음영각 —, 북향 지붕의 수평 가대형은 가대 기울기까지', () => {
    // 표 5.9: 36.35°N 정남 22.1° · ±45° 16.7°
    expect(angleLine({ installType: 'ground', tiltDeg: 20, faceDeg: 0, platformSlopeDeg: 0 }, 36.35)).toBe('모듈 각도 20° · 모듈 방위각 0°(정남) · 음영각 22.1°');
    expect(angleLine({ installType: 'roof_leveled', tiltDeg: 15, faceDeg: -45, platformSlopeDeg: 0 }, 36.35, -90)).toBe(
      '모듈 각도 15° · 모듈 방위각 −45°(남동) · 음영각 16.7°',
    );
    expect(angleLine({ installType: 'roof_parallel', tiltDeg: 12, faceDeg: 10, platformSlopeDeg: 0 }, 36.35, 10)).toBe(
      '모듈 각도 12° · 모듈 방위각 10°(서쪽 10°) · 음영각 —',
    );
    expect(angleLine({ installType: 'roof_leveled', tiltDeg: 10, faceDeg: 0, platformSlopeDeg: 0 }, 36.35, 180)).toBe(
      '모듈 각도 10° · 모듈 방위각 0°(정남) · 음영각 22.1° · 가대 기울기 0°',
    );
    expect(angleLine({ installType: 'roof_leveled', tiltDeg: 10, faceDeg: 0, platformSlopeDeg: 6 }, 36.35, 170)).toContain('가대 기울기 6°');
  });
  it('부호 붙은 백분율은 진짜 빼기표 · 0 은 부호 없이', () => {
    expect(signedPct(-0.009)).toBe('−0.9%');
    expect(signedPct(0.026)).toBe('+2.6%');
    expect(signedPct(0)).toBe('0.0%');
    expect(signedPct(-0.0001)).toBe('0.0%');
  });

  it('S 한 줄 — 「S = 1.017(그늘 −0.9%, 양면 +2.6%)」(4장 2번)', () => {
    expect(sParts({ rowLoss: 0.009, bifacialGain: 0.026, postRatio: 1 })).toBe('줄 그늘 −0.9% · 양면 +2.6%');
    // 양면 이득은 이미 포스트 보정을 곱한 값 — 곱할 항이 아니라 괄호로
    expect(sParts({ rowLoss: 0.009, bifacialGain: 0.023, postRatio: 0.88 })).toBe('줄 그늘 −0.9% · 양면 +2.3%(포스트 높이 보정 ×0.88 반영)');
    // 단면이면 포스트 보정을 적지 않는다
    expect(sParts({ rowLoss: 0.02, bifacialGain: 0, postRatio: 0.88 })).toBe('줄 그늘 −2.0% · 양면 0.0%');
  });

  it('3.6h 부족분은 2자리 값으로 견준다', () => {
    expect(shortfallOf(3.6)).toBe(0);
    expect(shortfallOf(3.596)).toBe(0); // 3.60 으로 반올림 — 충족
    expect(shortfallOf(3.52)).toBeCloseTo(0.08, 9);
  });

  it('방위 이름', () => {
    expect(faceLabel(0)).toBe('정남');
    expect(faceLabel(-45)).toBe('남동');
    expect(faceLabel(90)).toBe('서');
    expect(faceLabel(-180)).toBe('북');
    expect(faceLabel(-30)).toBe('동쪽 30°');
  });

  it('설계안 한 줄 — 「인삼밭형 20° · 칼라강판 · 3.62h · 설치용량 84%」(4장 3번)', () => {
    const c = { installType: 'roof_tilted' as const, tiltDeg: 20, faceDeg: 0, albedo: 0.3, hoursPerDay: 3.618, capacityRatio: 0.84, tiers: 1, platformSlopeDeg: 0 };
    expect(candidateLine(c)).toBe('인삼밭형 20° · 칼라강판 · 3.62h · 설치용량 84%');
    expect(candidateLine({ ...c, installType: 'ground', faceDeg: -45, albedo: 0.3, tiers: 2 })).toBe('지상형 20° 남동 2단 · 쇄석 · 3.62h · 설치용량 84%');
  });

  it('시공 높이 판정 — 경사지붕 2.0m 넘으면 작업발판 · 5m 넘으면 빨강 · 평지붕은 5m 까지', () => {
    expect(heightJudge('roof_tilted', 12, 1.9)).toEqual({ tone: 'ok', label: '2.0m 이하' });
    expect(heightJudge('roof_tilted', 12, 2.3).tone).toBe('warn');
    expect(heightJudge('roof_leveled', 12, 5.2).tone).toBe('stop');
    expect(heightJudge('roof_leveled', 3, 3.0)).toEqual({ tone: 'ok', label: '5m 이하' });
    expect(heightJudge('ground', 0, 5.5).tone).toBe('warn');
  });

  it('지자체 기준 행의 지역 — * 는 전체', () => {
    expect(ruleWhere({ sido: '*', sigungu: '*' })).toBe('전국');
    expect(ruleWhere({ sido: '서울', sigungu: '*' })).toBe('서울 전체');
    expect(ruleWhere({ sido: '충북', sigungu: '충주시' })).toBe('충북 충주시');
  });

  it('매입 적용값의 근거 — 시군구 실적이 없으면 시도(5.16)', () => {
    expect(kpxBasis({ kpxRow: { level: 'sigungu', sido: '충남', sigungu: '천안시' }, prLocal: 0.6984 })).toBe('근거: 천안시 기존 발전소 5년 실적(PR 0.70)');
    expect(kpxBasis({ kpxRow: { level: 'sido', sido: '충남', sigungu: '천안시' }, prLocal: 0.71 })).toBe('근거: 충남 기존 발전소 5년 실적(PR 0.71)');
  });

  it('시간대별 표 CSV — 머리 · 12줄 · 하루 kWh', () => {
    const kw = Array.from({ length: 12 }, () => Array.from({ length: 24 }, (_, h) => (h >= 6 && h < 19 ? 10 : 0)));
    const csv = hourlyCsv(kw, Array.from({ length: 12 }, () => 130)).split('\n');
    expect(csv).toHaveLength(13);
    expect(csv[0].split(',')).toHaveLength(26);
    expect(csv[0].startsWith('월,0시,1시')).toBe(true);
    expect(csv[1].startsWith('1월,0.00')).toBe(true);
    expect(csv[1].endsWith(',130.0')).toBe(true);
  });
});

describe('입력칸', () => {
  it('숫자 칸 — 빈칸 null · 글자 NaN · 적는 중의 「1.」 · 「.5」는 숫자', () => {
    expect(numOf('')).toBeNull();
    expect(numOf('  ')).toBeNull();
    expect(numOf('12')).toBe(12);
    expect(numOf('1,234.5')).toBe(1234.5);
    expect(numOf('1.')).toBe(1);
    expect(numOf('.5')).toBe(0.5);
    expect(numOf('-90')).toBe(-90);
    expect(Number.isNaN(numOf('1a'))).toBe(true);
  });

  it('지붕 경사 · 방위로 고르는 설치형태(3장)', () => {
    expect(defaultInstallOf(12, 0)).toBe('roof_parallel');
    expect(defaultInstallOf(12, -45)).toBe('roof_parallel');
    expect(defaultInstallOf(12, 90)).toBe('roof_leveled');
    expect(defaultInstallOf(12, 180)).toBe('roof_leveled');
    expect(defaultInstallOf(3, 0)).toBe('roof_leveled');
  });

  it('포스트 권장값은 서버(recommendedPostHeight)와 같다', () => {
    for (const t of ['roof_parallel', 'roof_tilted', 'roof_leveled', 'ground'] as InstallType[]) {
      for (const heavySnow of [false, true]) expect(postDefaultOf(t, heavySnow)).toBe(recommendedPostHeight({ installType: t, heavySnow }));
    }
  });

  it('직사각형 면 — 정남 지붕은 처마가 동서로 · 평면 깊이는 b·cos p', () => {
    const P = rectFace('roof', 20, 10, 0, 0);
    expect(P).toEqual([[0, 0], [-20, 0], [-20, -10], [0, -10]]);
    const Q = rectFace('roof', 20, 10, 0, 60); // 경사 60° — 평면 깊이 5m
    expect(Math.abs(Q[2][1])).toBeCloseTo(5, 3);
    // 동향 지붕(γ −90): 처마가 남북으로, 내림이 동쪽(+x)
    const E = rectFace('roof', 20, 10, -90, 0);
    expect(E[1][0]).toBeCloseTo(0, 3);
    expect(Math.abs(E[1][1])).toBeCloseTo(20, 3);
    expect(E[3][0]).toBeCloseTo(10, 3);
    expect(rectFace('ground', 30, 12)).toEqual([[0, 0], [30, 0], [30, 12], [0, 12]]);
  });

  it('꼭짓점 글 — 줄마다 「x, y」 · 셋 이상 · 마흔까지', () => {
    expect(parseVertices('0, 0\n10 0\n(10, 5)\n0,5')).toEqual({ poly: [[0, 0], [10, 0], [10, 5], [0, 5]] });
    expect(parseVertices('0,0\n1,1')).toEqual({ error: '꼭짓점 3개 이상' });
    expect(parseVertices('0,0\n1;1\n2,2')).toEqual({ error: '2번째 줄이 「x, y」 가 아님' });
    expect(parseVertices(Array.from({ length: 41 }, (_, i) => `${i},${i % 3}`).join('\n'))).toEqual({ error: '꼭짓점 40개까지' });
  });

  it('평행형 — 모듈 경사는 지붕 경사 · 지붕 칸 · [백색 도장]', () => {
    const i = inputOf(form({ installType: 'roof_parallel', roofPitchDeg: '18', tiltDeg: '15', checked: true }));
    expect(i.tiltDeg).toBe(18);
    expect(i.roofPitchDeg).toBe(18);
    expect(i.azimuthDeg).toBe(0);
    expect(i.whiteRoof).toBe(true);
    expect(i.gravel).toBeUndefined();
    expect(i.railHeightM).toBe(1);
    expect(i.facing).toBeUndefined();
  });

  it('삼각대(인삼밭형 · 수평 가대형) — 포스트는 칸이 아니라 권장값', () => {
    const i = inputOf(form({ installType: 'roof_tilted', tiltDeg: '20', postHeightM: '1.5' }));
    expect(i.postHeightM).toBe(postDefaultOf('roof_tilted', false));
    const s = inputOf(form({ installType: 'roof_leveled', heavySnow: true, postHeightM: '0.7' }));
    expect(s.postHeightM).toBe(postDefaultOf('roof_leveled', true));
    expect(s.facing).toBe('auto');
  });

  it('지상형 — 방위 0 · 지붕 칸 없음 · [쇄석] · 모듈 방위', () => {
    const i = inputOf(form({ installType: 'ground', roofAzimuthDeg: '90', postHeightM: '1', checked: true, facing: -45 }));
    expect(i.azimuthDeg).toBe(0);
    expect(i.roofPitchDeg).toBeUndefined();
    expect(i.railHeightM).toBeUndefined();
    expect(i.gravel).toBe(true);
    expect(i.whiteRoof).toBeUndefined();
    expect(i.facing).toBe(-45);
  });

  it('빈칸 · 글자는 칸 이름으로 멈춘다', () => {
    expect(errOf(form({ roofPitchDeg: '' }))).toBe('지붕 경사 미입력');
    expect(errOf(form({ installType: 'roof_tilted', tiltDeg: 'x' }))).toBe('모듈 경사 숫자 아님');
    expect(errOf(form({ installType: 'ground', postHeightM: '' }))).toBe('포스트 높이 미입력');
    expect(errOf(form({ capacityKw: '백' }))).toBe('설비용량 숫자 아님');
    expect(errOf(form({ faceMode: 'rect', rectA: '20', rectB: '' }))).toBe('경사 길이 미입력');
    expect(errOf(form({ faceMode: 'rect', rectA: '20', rectB: '0' }))).toBe('도형 길이 0m 초과');
    expect(errOf(form({ faceMode: 'poly', vertices: '0,0' }))).toBe('꼭짓점 — 꼭짓점 3개 이상');
  });

  it('처마 × 경사 → 도형 · 동 · 서 박공은 수평 가대형 + 동 · 서향일 때만', () => {
    const r = inputOf(form({ faceMode: 'rect', rectA: '20', rectB: '10' }));
    expect(r.face?.polygon).toHaveLength(4);
    expect(r.ewPair).toBeUndefined();
    const ew = inputOf(form({ installType: 'roof_leveled', roofAzimuthDeg: '90', faceMode: 'rect', rectA: '40', rectB: '12', ewGable: true, ventHeightM: '0.4' }));
    expect(ew.ewPair).toEqual({ ridgeLenM: 40, slopeLenM: 12, ventHeightM: 0.4 });
    const south = inputOf(form({ installType: 'roof_leveled', roofAzimuthDeg: '0', faceMode: 'rect', rectA: '40', rectB: '12', ewGable: true }));
    expect(south.ewPair).toBeUndefined();
  });

  it('매도인 제시 발전시간은 매입 평가에서만 싣는다', () => {
    expect(inputOf(form({ sellerHours: '3.9' })).sellerHours).toBeUndefined();
    expect(inputOf(form({ reviewMode: 'acquisition', sellerHours: '3.9' })).sellerHours).toBe(3.9);
  });

  it('requestOf 의 몸은 서버의 parsePvInput 을 그대로 지나가고 계산된다', () => {
    const forms: YieldForm[] = [
      form(),
      form({ installType: 'roof_tilted', tiltDeg: '20', faceMode: 'rect', rectA: '30', rectB: '12', capacityKw: '100', dcAcRatio: 1.2 }),
      form({ installType: 'roof_leveled', roofPitchDeg: '3', faceMode: 'poly', vertices: '0,0\n30,0\n30,20\n0,20' }),
      form({ installType: 'ground', postHeightM: '1', facing: 'auto', faceMode: 'rect', rectA: '60', rectB: '30', checked: true }),
      form({ reviewMode: 'acquisition', sellerHours: '3.9', capacityKw: '99.5' }),
    ];
    const d = loadPvData();
    for (const f of forms) {
      const wire = JSON.parse(JSON.stringify(inputOf(f)));
      const parsed = parsePvInput(wire);
      expect('input' in parsed, 'error' in parsed ? parsed.error : '').toBe(true);
      if (!('input' in parsed)) continue;
      const out = calcPvYield(d, parsed.input);
      expect(out.ok, out.ok ? '' : out.errors.join(' · ')).toBe(true);
    }
  });
});

describe('설계안 적용(pin)', () => {
  it('칸에 없는 단수 · 가대 기울기는 pin 으로 — 다시 계산한 설계가 그 후보와 같다', () => {
    const c = { installType: 'roof_leveled' as const, tiltDeg: 15, faceDeg: -45, albedo: 0.6, postHeightM: 0.7, tiers: 1, platformSlopeDeg: 3 };
    const f = applyCandidate(form({ roofAzimuthDeg: '180' }), c);
    expect(f.installType).toBe('roof_leveled');
    expect(f.autoType).toBe(false);
    expect(f.tiltDeg).toBe('15');
    expect(f.facing).toBe(-45);
    expect(f.checked).toBe(true); // 0.6 = 백색 도장
    expect(f.pin).toEqual({ leveledPlan: { faceDeg: -45, tiltDeg: 15, platformSlopeDeg: 3 } });
    expect(pinText(f.pin)).toBe('남동 · 가대 3°');
    const i = inputOf(f);
    expect(i.leveledPlan).toEqual({ faceDeg: -45, tiltDeg: 15, platformSlopeDeg: 3 });
  });

  it('지상형은 단수를 늘 pin 한다 · 포스트는 후보의 값', () => {
    const f = applyCandidate(form(), { installType: 'ground', tiltDeg: 20, faceDeg: 0, albedo: 0.2, postHeightM: 1, tiers: 2, platformSlopeDeg: 0 });
    expect(f.pin).toEqual({ tiers: 2 });
    expect(f.postHeightM).toBe('1');
    expect(f.checked).toBe(false);
    expect(inputOf(f).tiers).toBe(2);
  });

  it('평행형 1단은 pin 없음', () => {
    const f = applyCandidate(form(), { installType: 'roof_parallel', tiltDeg: 12, faceDeg: 0, albedo: 0.3, postHeightM: 0.7, tiers: 1, platformSlopeDeg: 0 });
    expect(f.pin).toBeNull();
    expect(pinText(f.pin)).toBeNull();
  });

  it('형태 · 각도 · 반사율을 손으로 바꾸면 풀리고, 용량 · 비율은 그대로', () => {
    const pinned = form({ installType: 'ground', pin: { tiers: 2 } });
    expect(patchForm(pinned, { capacityKw: '100' }).pin).toEqual({ tiers: 2 });
    expect(patchForm(pinned, { dcAcRatio: 1.2 }).pin).toEqual({ tiers: 2 });
    expect(patchForm(pinned, { tiltDeg: '20' }).pin).toBeNull();
    expect(patchForm(pinned, { checked: true }).pin).toBeNull();
    // 같은 값을 다시 넣는 것은 바꾼 것이 아니다
    expect(patchForm(pinned, { installType: 'ground' }).pin).toEqual({ tiers: 2 });
    expect(patchForm(pinned, { pin: null }).pin).toBeNull();
  });
});
