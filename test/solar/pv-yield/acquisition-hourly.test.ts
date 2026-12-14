/**
 * 태양광 발전시간 — 기획서 v3.0 9장 K(매입 · 기존 설비 평가 5.16) · L(시간대별 발전량 5.17).
 */
import { describe, expect, it } from 'vitest';
import cases from './expected-cases.json';
import { loadPvData } from '@/lib/pv-yield/load';
import { getBaseHours, resolveRegion } from '@/lib/pv-yield/region';
import { acquisitionHours } from '@/lib/pv-yield/acquisition';
import { hourlyGeneration } from '@/lib/pv-yield/hourly';
import { installFactor } from '@/lib/pv-yield/install';
import { topHeight } from '@/lib/pv-yield/geometry';
import type { Band } from '@/lib/pv-yield/types';

const d = loadPvData();
const near = (got: number, exp: number, tol: number, what = '') => expect(Math.abs(got - exp), `${what} ${got} vs ${exp}`).toBeLessThanOrEqual(tol + 1e-9);

describe('5.16 매입 · 기존 설비 평가', () => {
  for (const c of cases.acquisition_eval) {
    it(`${c.id} 지상 ${c.tilt}° · ${c.bifacial ? '양면' : '단면'} → 매입 ${c.expected_hAcq}h · 하한 ${c.expected_hLow}h`, () => {
      const region = resolveRegion(d, { lat: c.lat, lon: c.lon, address: `${c.sido} ${c.sigungu} 1` });
      expect([region.sido, region.sigungu, region.band]).toEqual([c.sido, c.sigungu, c.band]);
      near(getBaseHours(d, region), c.expected_h_base, 0.0005, 'h_base');
      const a = acquisitionHours(d, region, {
        lat: c.lat, lon: c.lon, installType: 'ground', tiltDeg: c.tilt, azimuthDeg: c.azimuth, albedo: c.albedo,
        postHeightM: c.post_h, bifacial: c.bifacial,
      });
      const tol = c.tolerance_hours;
      near(a.hKpx5y, c.expected_hKpx5y, 0.0005, 'h_kpx5y');
      near(a.hKpxLast, c.expected_hKpxLast, 0.0005, 'h_kpxLast');
      near(a.hSidoMedian, c.expected_hSidoMedian, 0.0005, 'h_sidoMed');
      near(a.ghiSite, c.expected_ghi_site, 0.0005, 'GHI');
      near(a.prLocal, c.expected_prLocal, 0.001, 'PR');
      near(a.R, c.expected_R, 0.0005, 'R');
      near(a.gBif, c.expected_G_bif, 0.0005, 'G_bif');
      expect(a.dropWarn).toBe(c.expected_dropWarn);
      near(a.hAcq, c.expected_hAcq, tol, 'hAcq');
      near(a.hExpect, c.expected_hExpect, tol, 'hExpect');
      near(a.hLow, c.expected_hLow, tol, 'hLow');
      near(a.hPotential, c.expected_hPotential, tol, 'hPotential');
      near(a.kwhPerKwYearAcq, c.expected_kwh_per_kw_year_acq, tol * 365, 'kWh/kW');
      // 줄 간격은 설치 보정 표 · 최상단은 표를 지은 지상 모듈 길이 4.56m(5.9)
      const f = installFactor(d, { band: region.band, install: 'ground', tiltDeg: c.tilt, azimuthDeg: 0, albedo: c.albedo, bifacial: c.bifacial });
      near(f.pitchM, c.expected_pitch_m, 0.01, 'pitch');
      near(topHeight('ground', c.tilt, c.post_h, 4.56), c.expected_top_height_m, 0.005, 'top');
    });
  }
  it('매도자 제시 발전시간을 넣으면 매입 적용값 대비 차이(%)', () => {
    const c = cases.acquisition_eval[0];
    const region = resolveRegion(d, { lat: c.lat, lon: c.lon, address: `${c.sido} ${c.sigungu} 1` });
    const a = acquisitionHours(d, region, {
      lat: c.lat, lon: c.lon, installType: 'ground', tiltDeg: 20, azimuthDeg: 0, albedo: 0.2, postHeightM: 1, bifacial: false, sellerHours: 3.6,
    });
    near(a.sellerGapPct!, (3.6 / a.hAcq - 1) * 100, 1e-9);
    expect(a.sellerGapPct!).toBeGreaterThan(10);
  });
  it('시군구 실적이 없거나 튀는 값이면 시도 실적', () => {
    const r = resolveRegion(d, { lat: 37.6, lon: 127.14, address: '경기 구리시 1' });
    const a = acquisitionHours(d, r, { lat: 37.6, lon: 127.14, installType: 'ground', tiltDeg: 15, azimuthDeg: 0, albedo: 0.2, postHeightM: 1, bifacial: false });
    expect(a.kpxRow.level).toBe('sido');
    expect(a.kpxFallback).toMatch(/구리시/);
  });
});

describe('5.17 시간대별 발전량', () => {
  for (const c of cases.hourly_generation.cases) {
    it(`${c.id} ${c.band} · ${c.tilt}° γ${c.azimuth} · ${c.dc_kwp}/${c.ac_kw}kW → 연 ${c.expected_annual_kwh.toLocaleString()}kWh`, () => {
      const r = hourlyGeneration(d, {
        band: c.band as Band, lat: c.lat, lon: c.lon, tiltDeg: c.tilt, azimuthDeg: c.azimuth, albedo: c.albedo,
        hTarget: c.h_target, dcKwp: c.dc_kwp, acKw: c.ac_kw,
      });
      near(r.annualKwh, c.expected_annual_kwh, c.expected_annual_kwh * 0.005, '연간');
      near(r.clipPct, c.expected_clip_pct, 0.02, '잘림');
      c.expected_daily_kwh_by_month.forEach((v, m) => near(r.dailyKwhByMonth[m], v, v * 0.03, `${m + 1}월`));
      near(r.kwTable[0][12], c.expected_jan12_kw, c.expected_jan12_kw * 0.03, '1월 12시');
      near(r.kwTable[6][12], c.expected_jul12_kw, c.expected_jul12_kw * 0.03, '7월 12시');
      near(r.peakKwP99, c.expected_peak_kw_p99, c.expected_peak_kw_p99 * 0.005, 'P99');
      near(r.peakKwMax, c.expected_peak_kw_max, c.expected_peak_kw_max * 0.005, '최대');
      // 인버터 한도를 넘는 칸은 없다
      expect(Math.max(...r.kwTable.flat())).toBeLessThanOrEqual(c.ac_kw + 1e-9);
    });
  }
});
