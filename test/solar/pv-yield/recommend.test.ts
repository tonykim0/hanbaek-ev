/**
 * 태양광 발전시간 — 기획서 v3.0 9장 시험: 3.6h 설계안(5.10) · 지자체 설치기준(5.11) · 수평 가대형 배치안 I(평지붕) · J(경사지붕)(5.14).
 */
import { describe, expect, it } from 'vitest';
import cases from './expected-cases.json';
import { loadPvData } from '@/lib/pv-yield/load';
import { getBaseHours, resolveRegion } from '@/lib/pv-yield/region';
import { checkLocalRules } from '@/lib/pv-yield/rules';
import { chooseLeveledPlan, designContext, ewRidgePlan, INSTALL_LABEL, meetsTarget, recommendDesign, round2, type DesignCandidate } from '@/lib/pv-yield/recommend';
import { PV_DESIGN } from '@/lib/pv-yield/design';
import type { InstallType, PvInput } from '@/lib/pv-yield/types';

const d = loadPvData();
const sidoOf = (name: string) => (name.startsWith('경기') ? '경기' : name);
const regionOf = (name: string, lat: number) => resolveRegion(d, { lat, lon: d.points[name].lon, address: `${sidoOf(name)} 1` });
const near = (got: number, exp: number, tol: number) => expect(Math.abs(got - exp), `${got} vs ${exp}`).toBeLessThanOrEqual(tol + 1e-9);

type RecCase = (typeof cases.recommend_design)[number] & { white_roof?: boolean; gravel?: boolean };

describe('5.10 3.6시간 목표 설계안', () => {
  for (const c of cases.recommend_design as RecCase[]) {
    it(`${c.region} · ${c.site === 'ground' ? '지상' : `지붕 ${c.roof_pitch}° γ${c.azimuth}`} → ${c.expected_status} ${c.expected_type} ${c.expected_tilt}°`, () => {
      const region = regionOf(c.region, c.lat);
      expect(region.source).toBe(c.region_level);
      expect(region.band).toBe(c.band);
      near(getBaseHours(d, region), c.h_base, 0.0005);
      const input: PvInput = {
        lat: c.lat,
        lon: d.points[c.region].lon,
        installType: c.site === 'ground' ? 'ground' : 'roof_parallel',
        roofPitchDeg: c.roof_pitch ?? undefined,
        roofAzimuthDeg: c.azimuth,
        azimuthDeg: c.azimuth,
        tiltDeg: 15,
        postHeightM: c.post_height_m,
        bifacial: true,
        mode: 'design',
        whiteRoof: c.white_roof,
        gravel: c.gravel,
        skipLocalRules: c.skip_local_rules,
      };
      const r = recommendDesign(d, region, input);
      const tol = c.tolerance_hours;
      expect(INSTALL_LABEL[r.base.installType]).toBe(c.expected_base_type);
      near(round2(r.base.hoursPerDay), c.expected_base_hours, tol);
      expect(r.status).toBe(c.expected_status);
      expect(r.pick.installType).toBe(c.expected_install);
      expect(INSTALL_LABEL[r.pick.installType]).toBe(c.expected_type);
      expect(r.pick.tiltDeg).toBe(c.expected_tilt);
      expect(r.pick.albedo).toBe(c.expected_albedo);
      expect(r.pick.postHeightM).toBe(c.expected_post_h);
      expect(r.pick.faceDeg).toBe(c.expected_face);
      near(round2(r.pick.hoursPerDay), c.expected_hours, tol);
      near(r.pick.capacityRatio, c.expected_capacity_ratio, 0.005);
      if (r.status === 'SHORT') near(r.shortfallH ?? 0, round2(PV_DESIGN.TARGET_H - round2(r.pick.hoursPerDay)), 1e-9);

      // [백색 도장] · [쇄석]을 했다면
      const e = c.expected_checked;
      const checked = recommendDesign(d, region, { ...input, whiteRoof: e.input.white_roof ?? input.whiteRoof, gravel: e.input.gravel ?? input.gravel });
      expect(checked.status).toBe(e.status);
      expect(checked.pick.installType).toBe(e.install);
      expect(checked.pick.tiltDeg).toBe(e.tilt);
      expect(checked.pick.albedo).toBe(e.albedo);
      near(round2(checked.pick.hoursPerDay), e.hours, tol);
      near(checked.pick.capacityRatio, e.capacity_ratio, 0.005);
      // 모자란데 체크하지 않았으면 「했다면」을 같이 준다 — 고른 안은 그대로
      if (r.status === 'SHORT') {
        expect(r.checkedHint?.status).toBe(e.status);
        near(round2(r.checkedHint!.pick.hoursPerDay), e.hours, tol);
      } else expect(r.checkedHint).toBeUndefined();
    });
  }

  it('서울 경사지붕은 평행 설치 의무 — 회사 기준 포스트 0.7m 평행형부터 충돌, 고를 안이 없다', () => {
    const region = regionOf('서울', 37.57);
    const r = recommendDesign(d, region, {
      lat: 37.57, lon: d.points['서울'].lon, installType: 'roof_parallel', roofPitchDeg: 12, roofAzimuthDeg: 0, azimuthDeg: 0,
      tiltDeg: 15, postHeightM: 0.7, bifacial: true, mode: 'design',
    });
    expect(r.blocked).toBe(true);
    expect(r.candidates.every((x) => x.rule.level === 'CONFLICT')).toBe(true);
    expect(r.base.rule.compliantAlternative?.tiltDeg).toBe(12);
  });
});

describe('5.11 지자체 설치기준', () => {
  for (const c of cases.local_rules as ((typeof cases.local_rules)[number] & { parapet_hidden?: boolean; roof_pitch?: number })[]) {
    it(`${c.sido} ${c.sigungu} · ${c.install} ${c.tilt}° → ${c.expected}`, () => {
      const installType: InstallType = c.install === 'flat_roof' ? 'roof_leveled' : (c.install as InstallType);
      const r = checkLocalRules(d, { sido: c.sido, sigungu: c.sigungu }, {
        installType,
        roofPitchDeg: c.roof_pitch ?? 0,
        tiltDeg: c.tilt,
        postHeightM: c.post,
        moduleLengthM: installType === 'ground' ? PV_DESIGN.GROUND_MODULE_L_M : PV_DESIGN.ROOF_MODULE_L_M,
        parapetHidden: c.parapet_hidden,
      });
      expect(r.level, r.reasons.join(' / ')).toBe(c.expected);
    });
  }
  it('걸린 행이 여럿이면 더 엄격한 값 · 근거가 약하면 확인 필요 · 평행 의무 지역은 조례대로 설치한 값', () => {
    const r = checkLocalRules(d, { sido: '충북', sigungu: '충주시' }, {
      installType: 'roof_tilted', roofPitchDeg: 12, tiltDeg: 20, postHeightM: 0.7, moduleLengthM: PV_DESIGN.ROOF_MODULE_L_M,
    }, () => 3.3);
    expect(r.level).toBe('CONFLICT'); // 난간에 가려지는지 모르면 면제하지 않는다
    expect(r.sourceCheck).toBe(true); // 충주는 2차 출처
    expect(r.compliantAlternative).toEqual({ tiltDeg: 12, hoursPerDay: 3.3 });
    const flat = checkLocalRules(d, { sido: '충북', sigungu: '진천군' }, {
      installType: 'roof_leveled', roofPitchDeg: 0, tiltDeg: 20, postHeightM: 0.7, moduleLengthM: PV_DESIGN.ROOF_MODULE_L_M * 2 + PV_DESIGN.MODULE_GAP_M,
    });
    expect(flat.level).toBe('OK'); // 2단 20° 2.33m ≤ 2.5m
    const three = checkLocalRules(d, { sido: '충북', sigungu: '진천군' }, {
      installType: 'roof_leveled', roofPitchDeg: 0, tiltDeg: 20, postHeightM: 0.7, moduleLengthM: PV_DESIGN.ROOF_MODULE_L_M * 3 + PV_DESIGN.MODULE_GAP_M * 2,
    });
    expect(three.level).toBe('CONFLICT'); // 3단 20° 3.15m > 2.5m
    expect(three.maxTiltByHeightDeg).toBeGreaterThan(0);
  });
  it('주거지 이격 — 전국 행은 법 상한, 조례 행은 그 값, 법 상한을 넘는 조례는 짚는다(정보 표시만)', () => {
    const q = { installType: 'ground' as const, roofPitchDeg: 0, tiltDeg: 20, postHeightM: 1, moduleLengthM: PV_DESIGN.GROUND_MODULE_L_M };
    expect(checkLocalRules(d, { sido: '충남', sigungu: '천안시' }, q).residentialSetback).toEqual({ m: 200, from: 'law' });
    expect(checkLocalRules(d, { sido: '서울', sigungu: '강남구' }, q).residentialSetback).toEqual({ m: 200, from: 'law' }); // 서울 행에 이격 값이 없다
    expect(checkLocalRules(d, { sido: '충북', sigungu: '제천시' }, q).residentialSetback).toEqual({ m: 200, from: 'local' });
    expect(checkLocalRules(d, { sido: '충북', sigungu: '충주시' }, q).residentialSetback).toEqual({ m: 300, from: 'local', overLawM: 200 });
  });
  it('회사 기준 — 포스트 0.7m 미만 · 20° 초과는 설계 INVALID, 매입 평가는 경고', () => {
    const q = { installType: 'ground' as const, roofPitchDeg: 0, tiltDeg: 30, postHeightM: 0.5, moduleLengthM: PV_DESIGN.GROUND_MODULE_L_M };
    expect(checkLocalRules(d, { sido: '전남', sigungu: '신안군' }, q).level).toBe('INVALID');
    expect(checkLocalRules(d, { sido: '전남', sigungu: '신안군' }, { ...q, reviewMode: 'acquisition' }).level).toBe('WARN');
  });
});

type PlanExp = { face: number; beta: number; platform: number; tiers: number; modules: number; kw: number; hours: number; annual_kwh: number };
type PlanCase = {
  id: string; polygon: number[][]; roof_azimuth: number; roof_pitch: number; region: string; lat: number;
  config?: { ALLOW_WORK_PLATFORM?: boolean };
  expected_pick?: PlanExp;
  expected?: PlanExp & { max_top_height_m: number; front_posts: number[] | null };
  same_beta_by_face?: Record<string, { modules: number; kw: number; hours: number; annual_kwh: number }>;
};

describe('5.14 수평 가대형 배치안 — I 평지붕 · J 경사지붕', () => {
  for (const c of [...cases.leveled_plan_flat, ...cases.leveled_plan_sloped] as PlanCase[]) {
    const exp = (c.expected_pick ?? c.expected)!;
    it(`${c.id} ${c.region} · 지붕 ${c.roof_pitch}° γ${c.roof_azimuth} → γ${exp.face} · ${exp.beta}° · p′${exp.platform} · ${exp.tiers}단 · ${exp.modules}장`, () => {
      const region = regionOf(c.region, c.lat);
      const input: PvInput & { allowWorkPlatform?: boolean } = {
        lat: c.lat, lon: d.points[c.region].lon, installType: 'roof_leveled', roofPitchDeg: c.roof_pitch, roofAzimuthDeg: c.roof_azimuth,
        azimuthDeg: c.roof_azimuth, tiltDeg: 15, postHeightM: 0.7, bifacial: true, mode: 'design', skipLocalRules: true,
        face: { polygon: c.polygon as [number, number][] }, allowWorkPlatform: c.config?.ALLOW_WORK_PLATFORM,
      };
      const ctx = designContext(d, region, input);
      const plan = chooseLeveledPlan(ctx, PV_DESIGN.ALBEDO.roof, c.id.startsWith('I') ? { tiers: [1, 2] } : {}); // I 는 「1단·2단 비교」
      const p = plan.pick;
      const tolH = exp.beta === 10 ? 0.04 : 0.02;
      expect([p.faceDeg, p.tiltDeg, p.platformSlopeDeg, p.tiers], plan.reason).toEqual([exp.face, exp.beta, exp.platform, exp.tiers]);
      near(p.layout!.modules, exp.modules, 1);
      near(round2(p.hoursPerDay), exp.hours, tolH);
      near(p.annualKwh!, exp.annual_kwh, exp.annual_kwh * 0.012);
      if (c.expected) {
        near(p.layout!.maxHeightM!, c.expected.max_top_height_m, 0.02);
        const posts = p.layout!.rows.map((r) => r.frontPostM).filter((v): v is number => v != null);
        if (c.expected.front_posts) {
          expect(posts.length).toBe(c.expected.front_posts.length);
          c.expected.front_posts.forEach((v, i) => near(posts[i], v, 0.02));
        }
      }
      // 같은 β · 단에서 방위마다
      for (const [face, e] of Object.entries(c.same_beta_by_face ?? {})) {
        const x = plan.candidates.find(
          (k: DesignCandidate) => k.faceDeg === Number(face) && k.tiltDeg === exp.beta && k.tiers === exp.tiers && k.platformSlopeDeg === exp.platform,
        )!;
        near(x.layout!.modules, e.modules, 1);
        near(round2(x.hoursPerDay), e.hours, 0.02);
      }
    });
  }
});

describe('5.14b 동·서향 박공 — 발전시간을 붙여 고르기(9장 O)', () => {
  const base = (c: (typeof cases.ew_roof)[number]): PvInput => ({
    lat: c.lat, lon: 127.38, installType: 'roof_leveled', roofPitchDeg: c.roof_pitch, roofAzimuthDeg: -90, azimuthDeg: -90,
    tiltDeg: 15, postHeightM: 0.7, bifacial: true, mode: 'design',
  });
  for (const c of cases.ew_roof) {
    it(`${c.id} — 후보 12개 · 3.6h 넘는 안 중 연간 발전량 최대`, () => {
      const region = resolveRegion(d, { lat: c.lat, lon: 127.38, address: '대전 1' });
      const ctx = designContext(d, region, base(c));
      const r = ewRidgePlan(ctx, { ridgeLenM: c.ridge_len_m, slopeLenM: c.slope_len_m, ventHeightM: c.vent_h_m }, PV_DESIGN.ALBEDO.roof);
      expect(r.needVent).toBe(false);
      expect(r.candidates).toHaveLength(12);
      for (const [k, want] of Object.entries(c.by_option_15deg)) {
        const got = r.candidates.find((x) => x.tiltDeg === 15 && x.tiers === (k.startsWith('2') ? 2 : 1) && x.crossRidge === k.endsWith('넘김'))!;
        expect(got.modules, `${c.id} ${k}`).toBe(want.modules);
      }
      for (const x of r.candidates) near(x.annualKwh, x.kw * x.hoursPerDay * 365, 1e-6);
      const pool = r.candidates.some((x) => meetsTarget(x.hoursPerDay)) ? r.candidates.filter((x) => meetsTarget(x.hoursPerDay)) : r.candidates;
      const eMax = Math.max(...pool.map((x) => x.annualKwh));
      expect(pool).toContain(r.pick);
      expect(r.pick.annualKwh).toBeGreaterThanOrEqual(eMax * 0.99 - 1e-9);
      // 1% 안이면 1단 · 따로가 먼저
      const tie = pool.filter((x) => x.annualKwh >= eMax * 0.99 - 1e-9);
      expect(r.pick.tiers).toBe(Math.min(...tie.map((x) => x.tiers)));
    });
  }
  it('벤츄레이터 높이를 모르면 넘김 안을 세지 않는다', () => {
    const c = cases.ew_roof[0];
    const region = resolveRegion(d, { lat: c.lat, lon: 127.38, address: '대전 1' });
    const r = ewRidgePlan(designContext(d, region, base(c)), { ridgeLenM: c.ridge_len_m, slopeLenM: c.slope_len_m }, PV_DESIGN.ALBEDO.roof);
    expect(r.needVent).toBe(true);
    expect(r.candidates.every((x) => !x.crossRidge)).toBe(true);
    expect(r.candidates).toHaveLength(6);
  });
  it('2단은 지상형 표(ρ 0.3)로 S 를 근사한다 — 1단과 S 가 다르다', () => {
    const c = cases.ew_roof[2];
    const region = resolveRegion(d, { lat: c.lat, lon: 127.38, address: '대전 1' });
    const r = ewRidgePlan(designContext(d, region, base(c)), { ridgeLenM: c.ridge_len_m, slopeLenM: c.slope_len_m, ventHeightM: c.vent_h_m }, PV_DESIGN.ALBEDO.roof);
    const one = r.candidates.find((x) => x.tiers === 1 && x.tiltDeg === 15 && !x.crossRidge)!;
    const two = r.candidates.find((x) => x.tiers === 2 && x.tiltDeg === 15 && !x.crossRidge)!;
    expect(one.hoursPerDay).not.toBe(two.hoursPerDay);
  });
});
