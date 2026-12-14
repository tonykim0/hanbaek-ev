import { describe, expect, it } from 'vitest';
import { PROPOSAL_PRODUCTS } from '@/lib/solar/progress';
import { isFullReview, lightReview } from '@/lib/solar/site-review';
import { NOTE_MAX } from '@/types/project';
import {
  canRegisterSite, cleanReview, cleanSiteInput, draftOf, expectedKwOf, intakeMemoOf, platformOf, siteIdOf, siteNoteAuthorOf, SITE_LIMITS,
} from '@/lib/solar/sites';

const ok = { name: '  에코텍이엔지 동충주공장 ', address: '충북 충주시 산척면 동충주산단4길 17', kind: 'roof' };

describe('상담 접수 — 받은 값 다듬기 (화면 · 저장소가 같은 규칙)', () => {
  it('앞뒤 빈칸을 걷고, 비운 칸은 null 이다 — 메모는 현장 칸이 아니다(진행현황의 첫 글 · 2026-12-11)', () => {
    expect(cleanSiteInput({ ...ok, customer: ' ', phone: '', memo: '현장 칸에 안 든다' })).toEqual({
      name: '에코텍이엔지 동충주공장',
      address: '충북 충주시 산척면 동충주산단4길 17',
      kind: 'roof',
      customer: null,
      phone: null,
      partner: null,
      product: null,
      expectedKw: null,
    });
  });

  it('현장명 · 주소 · 설치 형태가 있어야 접수다 — 빠진 칸의 말로 막는다', () => {
    expect(() => cleanSiteInput({ ...ok, name: '   ' })).toThrow('현장명');
    expect(() => cleanSiteInput({ ...ok, address: '' })).toThrow('주소');
    expect(() => cleanSiteInput({ ...ok, kind: 'roofs' })).toThrow('설치 형태');
    expect(() => cleanSiteInput(null)).toThrow('현장명');
  });

  it('길이 한도를 넘으면 막는다', () => {
    expect(() => cleanSiteInput({ ...ok, name: 'ㄱ'.repeat(SITE_LIMITS.name + 1) })).toThrow('현장명');
  });

  it('상담 접수의 메모 — 진행현황 글과 같은 한도, 비우면 첫 글이 없다', () => {
    expect(intakeMemoOf('  관리인 통화 — 실사 원함 ')).toBe('관리인 통화 — 실사 원함');
    expect(intakeMemoOf('   ')).toBeNull();
    expect(intakeMemoOf(undefined)).toBeNull();
    expect(intakeMemoOf('ㄱ'.repeat(NOTE_MAX))).toHaveLength(NOTE_MAX);
    expect(() => intakeMemoOf('ㄱ'.repeat(NOTE_MAX + 1))).toThrow('메모');
  });

  it('글의 쓴 쪽 — 한백 관리자는 「한백」, 협력사는 소속', () => {
    expect(siteNoteAuthorOf({ role: 'admin', org: null })).toBe('한백');
    expect(siteNoteAuthorOf({ role: 'cons', org: '에코일렉' })).toBe('에코일렉');
    expect(siteNoteAuthorOf({ role: 'sales', org: null })).toBe('협력사');
  });

  it('연락처는 숫자 모양을 강제하지 않는다 — 내선 · 말이 붙는다', () => {
    expect(cleanSiteInput({ ...ok, phone: '043-123-4567 (내선 2)' }).phone).toBe('043-123-4567 (내선 2)');
  });

  it('글자 값이 아니면 빈 것으로 본다', () => {
    expect(cleanSiteInput({ ...ok, customer: 12 }).customer).toBeNull();
  });
});

describe('진행 플랫폼 · 예상 용량 — 상담 때 적는다(비워도 된다 · 2026-12-07)', () => {
  const [P] = PROPOSAL_PRODUCTS;

  it('플랫폼은 사업자 · 상품 한 쌍 — 둘 다 비면 미정, 하나만 · 목록에 없는 상품은 막는다', () => {
    expect(platformOf(undefined, '')).toEqual({ partner: null, product: null });
    expect(platformOf(` ${P.company} `, P.label)).toEqual({ partner: P.company, product: P.label });
    expect(() => platformOf(P.company, null)).toThrow('진행 플랫폼');
    expect(() => platformOf(null, P.label)).toThrow('진행 플랫폼');
    expect(() => platformOf(P.company, '솔라쉐어 2.0')).toThrow('진행 플랫폼');
    // 받을 것을 기다리는 상품(구독형 리스)도 고른다 — 계약은 먼저 올 수 있다
    expect(platformOf('루모라', '구독형 리스')).toEqual({ partner: '루모라', product: '구독형 리스' });
    expect(cleanSiteInput({ ...ok, partner: P.company, product: P.label })).toMatchObject({ partner: P.company, product: P.label });
  });

  it('예상 용량 — 비우면 null, 적으면 0 보다 큰 수(소수 한 자리 · 쉼표 글자도)', () => {
    expect(expectedKwOf('')).toBeNull();
    expect(expectedKwOf('  ')).toBeNull();
    expect(expectedKwOf(null)).toBeNull();
    expect(expectedKwOf('1,234.56')).toBe(1234.6);
    expect(expectedKwOf(99.5)).toBe(99.5);
    expect(() => expectedKwOf('0')).toThrow('예상 용량');
    expect(() => expectedKwOf('백 kW')).toThrow('예상 용량');
    expect(cleanSiteInput({ ...ok, expectedKw: '120.4' }).expectedKw).toBe(120.4);
  });

  it('폼의 값 — 현장에서 오면 그 플랫폼 · 용량(용량은 칸의 글로)', () => {
    expect(draftOf()).toMatchObject({ partner: null, product: null, expectedKw: '' });
    expect(draftOf({ partner: P.company, product: P.label, expectedKw: 88.8 })).toMatchObject({ partner: P.company, product: P.label, expectedKw: '88.8' });
  });
});

describe('현장 번호', () => {
  it('SL-연도-세 자리 순번 · 넘치면 그대로 늘어난다', () => {
    expect(siteIdOf(2026, 7)).toBe('SL-2026-007');
    expect(siteIdOf(2026, 1234)).toBe('SL-2026-1234');
  });
});

describe('누가 상담 접수를 하나 (2026-11-04 「한백도 접수하게해줘」)', () => {
  it('한백 관리자와 태양광 참여 협력사 — 열람 전용 · 참여하지 않는 협력사는 아니다', () => {
    expect(canRegisterSite({ role: 'admin' })).toBe(true);
    expect(canRegisterSite({ role: 'salesCons', solar: true })).toBe(true);
    expect(canRegisterSite({ role: 'sales', solar: true })).toBe(true);
    expect(canRegisterSite({ role: 'cons', solar: false })).toBe(false);
    expect(canRegisterSite({ role: 'cons' })).toBe(false);
    // 열람 전용은 태양광을 늘 보지만 쓰기가 없다
    expect(canRegisterSite({ role: 'viewer', solar: true })).toBe(false);
  });

  it('폼의 담당 협력사 — 고르기 전에는 null, 현장에서 오면 그 소속', () => {
    expect(draftOf().org).toBeNull();
    expect(draftOf({ org: '에코일렉' }).org).toBe('에코일렉');
  });
});

describe('부지 검토의 모습 — 검토 화면에 선 것을 다 (2026-12-11 항목 → 12-14 「부지검토에 나온 내용을 다」)', () => {
  const base = { verdict: '조건부', because: ['계통'], capacityKw: 98.4, basis: 'AI 배치', areaM2: 812, grid: '여유 1.2MW', checkedAt: '2026-12-11T01:00:00.000Z' };

  it('그전 모습(항목 없음 · v 없음)도 받는다 — 빈 목록, 새 칸은 싣지 않는다', () => {
    expect(cleanReview(base)).toEqual({ ...base, checks: [] });
    // v 가 없으면 새 칸을 보내도 버린다 — 「요약만 저장됨」인 모습은 그 모습대로
    expect(cleanReview({ ...base, parcels: '가나동 12', assumptions: [{ label: '용량', value: 'x' }] })).toEqual({ ...base, checks: [] });
    expect(isFullReview(cleanReview(base)!)).toBe(false);
  });

  it('검토 항목은 검토 화면 그대로 — 근거 법령 · 해당없음 항목까지 싣고, 모르는 상태 · 모양이 틀린 줄은 뺀다', () => {
    const r = cleanReview({
      ...base,
      checks: [
        { key: 'grid', title: '계통 여유', status: 'conditional', summary: '선로 여유 부족', law: '전기사업법', facts: [{ label: '변전소', value: '가나' }, { label: '', value: 'x' }] },
        { key: 'setback', title: '이격거리', status: 'skip', summary: '지붕형은 적용 제외' },
        { key: 'odd', title: '이상한 상태', status: 'maybe', summary: '' },
        { key: 'slope', title: '경사', status: 'ok', law: '   ' },
        'not-an-object',
      ],
    });
    expect(r?.checks).toEqual([
      { key: 'grid', title: '계통 여유', status: 'conditional', summary: '선로 여유 부족', law: '전기사업법', facts: [{ label: '변전소', value: '가나' }] },
      { key: 'setback', title: '이격거리', status: 'skip', summary: '지붕형은 적용 제외', facts: [] },
      { key: 'slope', title: '경사', status: 'ok', summary: '', facts: [] },
    ]);
  });

  it('검토 항목 · 사실은 상한까지만 — 화면이 보낸 값으로 줄이 끝없이 커지지 않게', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({
      key: `k${i}`, title: `항목 ${i}`, status: 'ok', summary: '통과'.repeat(400),
      facts: Array.from({ length: 50 }, (__, j) => ({ label: `칸 ${j}`, value: '값' })),
    }));
    const r = cleanReview({ ...base, checks: many })!;
    expect(r.checks).toHaveLength(30);
    expect(r.checks[0].facts).toHaveLength(30);
    expect(r.checks[0].summary).toHaveLength(600);
  });

  /** 검토 화면이 보내는 v 2 — 계통 표 · 대장 기준 용량 · 계산 가정 · 필지까지(지어낸 값) */
  const layer = (spareKw: number | null, acceptedKw: number | null, limitKw: number | null) => ({ spareKw, acceptedKw, limitKw });
  const row = (substation: string, feeder: string, spare: number | null, extra: Record<string, unknown> = {}) => ({
    substation, transformer: '1', feeder, spareKw: spare,
    layers: { substation: layer(80_000, 120_000, 200_000), transformer: layer(20_000, 30_000, 50_000), feeder: layer(spare, 9_000, 12_000) },
    ...extra,
  });
  const full = {
    ...base,
    v: 2,
    parcels: '가나동 12, 12-3',
    register: { label: '건축물대장 면적 기준', capacityKw: 120, areaM2: 1_114, note: '건축면적 9㎡당 1kW' },
    assumptions: [{ label: '용량', value: '지도 배치 — 모듈 300장' }],
    gridView: {
      source: 'cyber', openError: '[한전] 응답 없음 (10초)',
      rows: [row('가*', '나다', 3_000, { code: 'D001', transmission: { mw: 0, year: '2025' } }), row('라*', '마바', -50, { transmission: null })],
      best: 0, basis: { kind: 'dong', dong: '가나동' }, capacityKw: 98.4, region: null,
    },
  };

  it('v 2 — 계통 표 · 대장 기준 용량 · 계산 가정 · 필지를 그대로 싣는다(송전망은 물었는데 없음 null · 묻지 않음은 칸 없음)', () => {
    const r = cleanReview(full)!;
    expect(isFullReview(r)).toBe(true);
    expect(r.parcels).toBe('가나동 12, 12-3');
    expect(r.register).toEqual({ label: '건축물대장 면적 기준', capacityKw: 120, areaM2: 1_114, note: '건축면적 9㎡당 1kW' });
    expect(r.assumptions).toEqual([{ label: '용량', value: '지도 배치 — 모듈 300장' }]);
    expect(r.gridView).toEqual({
      source: 'cyber', openError: '[한전] 응답 없음 (10초)',
      rows: [
        { ...row('가*', '나다', 3_000), code: 'D001', transmission: { mw: 0, year: '2025' } },
        { ...row('라*', '마바', -50), transmission: null },
      ],
      best: 0, basis: { kind: 'dong', dong: '가나동' }, capacityKw: 98.4, region: null,
    });
    // 보드에는 판정 · 용량만 — 검토 항목 · 표는 덜어 낸다
    expect(lightReview(r)).toEqual({ ...base, checks: [] });
  });

  it('계통 표 — 이름 없는 줄은 버리고, 판정에 쓴 줄의 차례를 맞춘다(그 줄을 버렸으면 없음) · 모르는 기준은 「없음」', () => {
    const odd = (best: unknown, basis: unknown) =>
      cleanReview({ ...full, gridView: { ...full.gridView, rows: [{ feeder: '이름 없음' }, row('가*', '나다', 3_000), 'x'], best, basis } })!.gridView!;
    expect(odd(1, { kind: 'own' })).toMatchObject({ best: 0, basis: { kind: 'own' } });
    expect(odd(0, { kind: 'neighbor', address: '가나동 13', distanceM: 0.4 })).toMatchObject({ best: null, basis: { kind: 'neighbor', address: '가나동 13', distanceM: 0.4 } });
    expect(odd(5, { kind: 'neighbor' }).basis).toEqual({ kind: 'none' });
    expect(odd(1.5, 'x')).toMatchObject({ rows: [expect.objectContaining({ substation: '가*' })], best: null, basis: { kind: 'none' } });
    // 사이버지점이 아니면 개방포털의 까닭은 싣지 않는다(gridViewOf 와 같은 모양)
    expect(cleanReview({ ...full, gridView: { ...full.gridView, source: 'portal' } })!.gridView).not.toHaveProperty('openError');
  });

  it('v 2 의 빈 칸 — 대장 기준 용량은 이름 · 용량이 있어야, 한전 자료를 못 받았으면 표는 null', () => {
    const r = cleanReview({ ...full, register: { label: '건축물대장 면적 기준' }, gridView: null, parcels: '  ', assumptions: 'x' })!;
    expect(r).toMatchObject({ v: 2, register: null, gridView: null, parcels: null, assumptions: [] });
  });
});
