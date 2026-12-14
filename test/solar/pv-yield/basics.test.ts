/**
 * 태양광 발전시간 — 기획서 v3.0 9장 시험 A(정오 입사각) · B(발전시간) · C(성질) · D(설치 보정) · E(기하) · S(음영각).
 * 기대값은 expected-cases.json(기획서 tests/expected_cases.json — 매입 평가 현장의 지번 · 자세한 좌표만 걷었다).
 */
import { describe, expect, it } from 'vitest';
import cases from './expected-cases.json';
import { loadPvData } from '@/lib/pv-yield/load';
import { noonIncidence } from '@/lib/pv-yield/sun';
import { compassToAzimuth, getBaseHours, normalizeAzimuth, resolveRegion } from '@/lib/pv-yield/region';
import { monthlyHours, MONTH_DAYS, tiltAzimuthFactor } from '@/lib/pv-yield/factor';
import { defaultInstallType, installFactor, type HeightClass } from '@/lib/pv-yield/install';
import {
  leveledDepthLimit, maxTiltForHeight, rowPitch, shadeAngle, topHeight, topHeightCheck,
} from '@/lib/pv-yield/geometry';
import { PV_DESIGN } from '@/lib/pv-yield/design';
import type { Band } from '@/lib/pv-yield/types';

const d = loadPvData();
const SIDO_POINT: Record<string, { lat: number; lon: number }> = d.points;

describe('A 정오 입사각', () => {
  for (const c of cases.noon_incidence) {
    it(`위도 ${c.lat} · β${c.tilt} · γ${c.azimuth}`, () => {
      const [eq, su, wi] = noonIncidence(c.lat, c.tilt, c.azimuth);
      expect(Math.abs((eq.incidenceDeg ?? 0) - c.equinox_incidence)).toBeLessThanOrEqual(0.1);
      expect(Math.abs((su.incidenceDeg ?? 0) - c.summer_incidence)).toBeLessThanOrEqual(0.1);
      expect(Math.abs((wi.incidenceDeg ?? 0) - c.winter_incidence)).toBeLessThanOrEqual(0.1);
      expect(Math.abs(eq.sunAltitudeDeg - c.equinox_sun_altitude)).toBeLessThanOrEqual(0.1);
      expect(Math.abs(su.sunAltitudeDeg - c.summer_sun_altitude)).toBeLessThanOrEqual(0.1);
      expect(Math.abs(wi.sunAltitudeDeg - c.winter_sun_altitude)).toBeLessThanOrEqual(0.1);
    });
  }
});

describe('지역 판정 · 기준 발전시간', () => {
  const at = (address: string, sido = '서울') => resolveRegion(d, { ...SIDO_POINT[sido], address });
  it('일반구가 있는 시는 시만 · 경기는 남부 · 북부', () => {
    const r = at('경기 수원시 장안구 정자동 1', '경기남부');
    expect(r).toMatchObject({ sido: '경기', sigungu: '수원시', subregion: '경기남부', lutRegion: '경기남부', source: 'sigungu' });
    expect(at('경기도 파주시 문산읍 1', '경기북부')).toMatchObject({ subregion: '경기북부', lutRegion: '경기북부' });
  });
  it('긴 시도 이름 · 대구 군위군은 경북 · 세종은 읍면동', () => {
    expect(at('전북특별자치도 군산시 소룡동 1', '전북')).toMatchObject({ sido: '전북', sigungu: '군산시' });
    expect(at('대구 군위군 군위읍 1', '대구')).toMatchObject({ sido: '경북', sigungu: '군위군' });
    expect(at('세종특별자치시 한솔동 1', '세종')).toMatchObject({ sido: '세종', sigungu: '한솔동', source: 'sigungu' });
  });
  it('대전은 시군구 평균 3.459 · 튀는 시군구는 시도값 + 경고', () => {
    const dj = at('대전 중구 대흥동 1', '대전');
    expect(dj.source).toBe('sido-avg');
    expect(getBaseHours(d, dj)).toBeCloseTo(3.459, 3);
    const cs = at('경북 청송군 청송읍 1', '경북');
    expect(cs.source).toBe('sido');
    expect(cs.warnings.join()).toMatch(/OUTLIER/);
    expect(getBaseHours(d, cs)).toBeCloseTo(3.604, 3);
  });
  it('경기남부 3.439 · 경기북부 3.257 · 신안군 3.893', () => {
    expect(getBaseHours(d, at('경기 성남시 분당구 1', '경기남부'))).toBeCloseTo(3.439, 3);
    expect(getBaseHours(d, at('경기 구리시 1', '경기북부'))).toBeCloseTo(3.257, 3);
    expect(at('경기 구리시 1', '경기북부').source).toBe('subregion');
    expect(getBaseHours(d, at('경기 평택시 1', '경기남부'))).toBeCloseTo(3.352, 3);
    expect(getBaseHours(d, at('전남 신안군 1', '전남'))).toBeCloseTo(3.893, 3);
  });
  it('이름을 못 가르면 가장 가까운 대표점 + 경고 · 국외 좌표는 거절', () => {
    const r = resolveRegion(d, { lat: 36.36, lon: 127.39 });
    expect(r).toMatchObject({ sido: '대전', source: 'nearest' });
    expect(r.warnings.length).toBe(1);
    expect(() => resolveRegion(d, { lat: 40, lon: 127 })).toThrow('국내 좌표만 지원');
  });
  it('권역 — 제주 J · 그 밖은 가까운 위도', () => {
    expect(at('제주특별자치도 제주시 1', '제주').band).toBe('J');
    expect(resolveRegion(d, { lat: 37.6, lon: 127, address: '서울 강서구 1' }).band).toBe('N');
    expect(resolveRegion(d, { lat: 36.4, lon: 127.4, address: '대전 유성구 1' }).band).toBe('C');
    expect(resolveRegion(d, { lat: 35.1, lon: 126.9, address: '광주 남구 1' }).band).toBe('S');
  });
});

describe('B 발전시간 · C 성질', () => {
  for (const c of cases.generation) {
    it(`${c.sido}${c.sigungu ? ` ${c.sigungu}` : ''} β${c.tilt} γ${c.azimuth}`, () => {
      const r = resolveRegion(d, { ...SIDO_POINT[c.sido], address: `${c.sido} ${c.sigungu ?? ''} 1`.replace(/\s+/g, ' ') });
      const hBase = getBaseHours(d, r);
      expect(hBase).toBeCloseTo(c.h_base, 3);
      const F = tiltAzimuthFactor(d, r.lutRegion, c.tilt, c.azimuth);
      const h = hBase * F;
      expect(Math.abs(h - c.hours_per_day) / c.hours_per_day).toBeLessThanOrEqual(c.tolerance_pct / 100);
      expect(Math.abs(h * PV_DESIGN.CONSERVATIVE_K - c.conservative_hours_per_day) / c.conservative_hours_per_day).toBeLessThanOrEqual(c.tolerance_pct / 100);
    });
  }
  it('방위 정규화 · 나침반', () => {
    expect(normalizeAzimuth(200)).toBe(-160);
    expect(compassToAzimuth(135)).toBe(-45);
    expect(normalizeAzimuth(-180)).toBe(-180);
  });
  it('시도 설비가중 평균 h15 = 3.60', () => {
    let sum = 0;
    let w = 0;
    for (const [sido, kw] of Object.entries(d.weights)) {
      const row = d.hours.find((h) => h.level === 'sido' && h.sido === sido)!;
      sum += row.h15 * kw;
      w += kw;
    }
    expect(Math.abs(sum / w - cases.properties.national_weighted_h15_south_design)).toBeLessThanOrEqual(0.01);
  });
  it('F(15,0) = 1 · β 0 은 방위와 무관 · ±γ 대칭 5% · 월별 일수 가중 평균 = 연간', () => {
    for (const region of Object.keys(d.lut!.regions)) {
      expect(tiltAzimuthFactor(d, region, 15, 0)).toBeCloseTo(1, 9);
      const flat = tiltAzimuthFactor(d, region, 0, 0);
      for (const g of [-150, -90, -30, 45, 120, 179]) expect(tiltAzimuthFactor(d, region, 0, g)).toBeCloseTo(flat, 9);
      for (const g of [30, 60, 90, 135]) {
        const a = tiltAzimuthFactor(d, region, 20, g);
        const b = tiltAzimuthFactor(d, region, 20, -g);
        expect(Math.abs(a - b) / a).toBeLessThan(cases.properties.symmetry_max_diff_pct / 100);
      }
      const hm = monthlyHours(d, region, 17, -20, 3.6);
      // PVGIS 월값은 소수 둘째 자리라 ΣE_m 과 E_y 가 1e-5 쯤 어긋난다 — 식(5.7)은 E_y 그대로
      expect(hm.reduce((s, v, m) => s + v * MONTH_DAYS[m], 0) / 365).toBeCloseTo(3.6, 4);
    }
  });
  it('보수 = 설계 × 0.889', () => {
    expect(PV_DESIGN.CONSERVATIVE_K).toBeCloseTo(cases.properties.conservative_factor, 4);
  });
  it('지붕 기본안', () => {
    for (const [p, g, want] of cases.properties.default_install_type) {
      expect(defaultInstallType(p as number, g as number)).toBe(want);
    }
  });
});

describe('D 설치 보정 S', () => {
  for (const c of cases.install_factor) {
    const post = 'post_h' in c ? ` · 포스트 ${c.post_h} ${c.height_class}` : '';
    it(`${c.band} ${c.install} γ${c.azimuth} β${c.tilt} ρ${c.albedo}${c.bifacial ? '' : ' 단면'}${post}`, () => {
      const s = installFactor(d, {
        band: c.band as Band, install: c.install as 'roof' | 'leveled' | 'ground', tiltDeg: c.tilt, azimuthDeg: c.azimuth,
        albedo: c.albedo, bifacial: c.bifacial,
        postHeightM: 'post_h' in c ? (c.post_h as number) : undefined,
        heightClass: 'height_class' in c ? (c.height_class as HeightClass) : undefined,
        platformSlopeDeg: 'platform_slope' in c ? (c.platform_slope as number) : undefined,
      });
      expect(Math.abs(s.S - c.expected)).toBeLessThanOrEqual(c.tol);
      if ('expected_pitch_m' in c) expect(s.pitchM).toBeCloseTo(c.expected_pitch_m as number, 2);
      if ('expected_gcr' in c) expect(s.gcr).toBeCloseTo(c.expected_gcr as number, 3);
    });
  }
  it('단면 평행형은 1.000 · 단면은 S = 1 − row_loss', () => {
    const s = installFactor(d, { band: 'C', install: 'ground', tiltDeg: 20, azimuthDeg: 0, albedo: 0.2, bifacial: false });
    expect(s.S).toBeCloseTo(1 - s.rowLoss, 9);
  });
  it('지붕 경사 프리셋 검산 — 5° 평행 1.0011 · 인삼밭 15° 1.0329 · 20° 1.0403 / 18° 평행 1.0011 · 20° 1.0051', () => {
    const q = (p: number, t: number) => installFactor(d, { band: 'C', install: 'roof', tiltDeg: t, azimuthDeg: 0, albedo: 0.3, bifacial: true, roofPitchDeg: p }).S;
    for (const [p, t, want] of [[5, 5, 1.0011], [5, 15, 1.0329], [5, 20, 1.0403], [18, 18, 1.0011], [18, 20, 1.0051]]) {
      expect(Math.abs(q(p, t) - want)).toBeLessThanOrEqual(0.0005);
    }
    expect(installFactor(d, { band: 'C', install: 'roof', tiltDeg: 20, azimuthDeg: 0, albedo: 0.3, bifacial: true, roofPitchDeg: 14 }).warnings.join()).toMatch(/실측 14°, 12° 기준/);
  });
});

describe('E 기하 · S 음영각', () => {
  for (const c of cases.geometry) {
    it(`${c.case}`, () => {
      const L = c.module_length;
      if (c.case === 'roof_tilted') expect(topHeight('roof_tilted', c.tilt!, c.post!, L, c.roof_pitch)).toBeCloseTo(c.expected_top_height!, 2);
      if (c.case === 'flat_roof') expect(topHeight('flat_roof', c.tilt!, c.post!, L)).toBeCloseTo(c.expected_top_height!, 2);
      if (c.case === 'ground') expect(topHeight('ground', c.tilt!, c.post!, L)).toBeCloseTo(c.expected_top_height!, 2);
      if (c.case === 'max_tilt_roof_tilted') {
        expect(Math.abs(maxTiltForHeight('roof_tilted', c.post!, L, c.max_height!, c.roof_pitch) - c.expected_max_tilt!)).toBeLessThanOrEqual(c.tol);
      }
      if (c.case === 'row_pitch_roof') expect(Math.abs(rowPitch(c.lat!, c.tilt!, 0, L, c.roof_pitch) - c.expected_pitch_on_roof!)).toBeLessThanOrEqual(c.tol);
      if (c.case === 'leveled_dwork' || c.case === 'leveled_dmax') {
        expect(Math.abs(leveledDepthLimit(c.roof_pitch!, c.tilt!, c.post!, L, c.height_limit!) - c.expected_depth!)).toBeLessThanOrEqual(c.tol);
      }
    });
  }
  for (const c of cases.shade_angle.cases) {
    it(`${c.id} 위도 ${c.lat} · γ ±${c.module_azimuth}`, () => {
      expect(Math.abs(shadeAngle(c.lat, c.module_azimuth) - c.expected_shade_angle_deg)).toBeLessThanOrEqual(0.06);
      expect(Math.abs(shadeAngle(c.lat, -c.module_azimuth) - c.expected_shade_angle_deg)).toBeLessThanOrEqual(0.06);
    });
  }
  it('S17 · S18 줄 간격', () => {
    expect(rowPitch(36.35, 20, 0, PV_DESIGN.MODULE_L_M)).toBeCloseTo(4.24, 1);
    expect(Math.abs(rowPitch(36.35, 20, 0, PV_DESIGN.MODULE_L_M) - 4.24)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(rowPitch(36.35, 20, 0, PV_DESIGN.MODULE_L_M, 12) - 2.85)).toBeLessThanOrEqual(0.02);
  });
  it('시공 높이 검사 — 1.98 OK · 4.08 작업발판이면 WARN · 5.2 INVALID', () => {
    expect(topHeightCheck(1.98, true)).toBe('OK');
    expect(topHeightCheck(4.08, true, true)).toBe('WARN');
    expect(topHeightCheck(5.2, true, true)).toBe('INVALID');
  });
});
