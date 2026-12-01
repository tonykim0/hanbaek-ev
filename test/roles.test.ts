/**
 * 권한 — 눈(무엇을 보나)과 손(무엇을 바꾸나)이 따로다.
 *
 * ★여기가 틀리면 원가·마진이 협력사 브라우저로 나간다★ — 화면에서 가리는 것으로는 부족해서
 * 저장소가 이 판정으로 지운다(redactForViewer). 조합마다 못 박아 둔다.
 */
import { describe, expect, it } from 'vitest';
import {
  canAccessProject, canWrite, effectiveVisibility, isHanbaek, normalizeOrg, orgsPaidTo, payeeOf, payeeOrgOf,
  seesPay, visibilityOf,
} from '@/lib/roles';

const 현장 = { salesOrg: '에코일렉', gcOrg: '대광이브이' };

describe('isHanbaek — 전 현장·원가를 보는 눈', () => {
  it('관리자와 열람 전용만 한백의 눈이다', () => {
    expect(isHanbaek('admin')).toBe(true);
    expect(isHanbaek('viewer')).toBe(true);
    expect(isHanbaek('salesCons')).toBe(false);
    expect(isHanbaek('cons')).toBe(false);
    expect(isHanbaek('sales')).toBe(false);
  });
});

describe('canWrite — 손', () => {
  it('열람 전용만 못 쓴다', () => {
    expect(canWrite('viewer')).toBe(false);
    expect(canWrite('admin')).toBe(true);
    expect(canWrite('sales')).toBe(true);
  });
});

describe('visibilityOf — 구분이 보는 것', () => {
  it('원가·마진은 한백만 본다', () => {
    expect(visibilityOf('admin').cost).toBe(true);
    expect(visibilityOf('viewer').cost).toBe(true);
    expect(visibilityOf('salesCons').cost).toBe(false);
    expect(visibilityOf('cons').cost).toBe(false);
    expect(visibilityOf('sales').cost).toBe(false);
  });

  it('영업사는 영업비만, 시공사는 시공비만', () => {
    expect(visibilityOf('sales')).toMatchObject({ sales: true, cons: false });
    expect(visibilityOf('cons')).toMatchObject({ sales: false, cons: true });
    expect(visibilityOf('salesCons')).toMatchObject({ sales: true, cons: true });
  });
});

describe('effectiveVisibility — 구분 × 그 현장의 소속', () => {
  it('한백은 소속과 무관하게 전부 본다', () => {
    expect(effectiveVisibility('admin', null, 현장)).toMatchObject({ sales: true, cons: true, cost: true });
  });

  it('★남의 현장은 아무것도 안 보인다★ — 소속이 안 맞으면 둘 다 false', () => {
    expect(effectiveVisibility('salesCons', '차저스랩', 현장)).toMatchObject({ sales: false, cons: false });
  });

  it('영업사는 자기가 영업한 현장의 영업비만 본다', () => {
    expect(effectiveVisibility('sales', '에코일렉', 현장)).toMatchObject({ sales: true, cons: false });
  });

  it('시공사는 자기가 시공하는 현장의 시공비만 본다', () => {
    expect(effectiveVisibility('cons', '대광이브이', 현장)).toMatchObject({ sales: false, cons: true });
  });

  it('턴키업체가 한쪽만 맡았으면 그쪽만 보인다', () => {
    expect(effectiveVisibility('salesCons', '에코일렉', 현장)).toMatchObject({ sales: true, cons: false });
  });

  it('소속이 없으면(열람 전용이 아닌 협력사) 아무것도 안 보인다', () => {
    expect(effectiveVisibility('sales', null, 현장)).toMatchObject({ sales: false, cons: false });
  });
});

describe('canAccessProject — 이 현장이 내 현장인가', () => {
  it('영업사·시공사 어느 쪽으로든 걸리면 본다', () => {
    expect(canAccessProject('sales', '에코일렉', 현장)).toBe(true);
    expect(canAccessProject('cons', '대광이브이', 현장)).toBe(true);
  });

  it('★소속이 없으면 한 건도 못 본다★ (열람 전용은 예외 — 위에서 걸러진다)', () => {
    expect(canAccessProject('sales', null, 현장)).toBe(false);
  });

  it('열람 전용은 소속이 없어도 전부 본다', () => {
    expect(canAccessProject('viewer', null, 현장)).toBe(true);
  });
});

describe('normalizeOrg — 소속 문자열이 접근 키다', () => {
  it('앞뒤 공백을 지운다', () => {
    expect(normalizeOrg('  에코일렉 ')).toBe('에코일렉');
  });

  it('★눈에 안 보이는 문자를 걷는다★ — 메일·엑셀에서 붙여 넣으면 섞여 온다', () => {
    expect(normalizeOrg('에코일렉 ')).toBe('에코일렉');
    expect(normalizeOrg('에코​일렉')).toBe('에코일렉');
  });

  it('빈 값은 null 이다 — 빈 문자열이 소속으로 남으면 남의 현장에 걸린다', () => {
    expect(normalizeOrg('   ')).toBeNull();
    expect(normalizeOrg(null)).toBeNull();
  });
});

/*
 * 정산 안 보기(users.hide_pay, 2026-11-18) — 지급은 같은 소속의 턴키 계정이 맡고 이 계정은 현장 · 시공만 본다
 * (「이브이솔루션(시공)은 협력사 정산관리랑 지급관리만 안보이면돼. 그대신 모든 현장은 보여야해」)
 */
describe('정산 안 보기 — 현장은 보고 돈은 안 본다', () => {
  const site = { salesOrg: '갑', gcOrg: '갑' };

  it('켜면 제 현장이어도 어느 쪽 돈도 안 보인다', () => {
    expect(effectiveVisibility('cons', '갑', site, true)).toEqual({ sales: false, cons: false, cost: false });
    expect(effectiveVisibility('salesCons', '갑', site, true)).toEqual({ sales: false, cons: false, cost: false });
    expect(effectiveVisibility('cons', '갑', site)).toEqual({ sales: false, cons: true, cost: false });
  });

  it('현장은 그대로 본다 — 접근은 소속이 정한다', () => {
    expect(canAccessProject('cons', '갑', site)).toBe(true);
  });

  it('한백은 늘 본다 · 협력사는 켰을 때만 안 본다', () => {
    expect(effectiveVisibility('viewer', null, site, true)).toEqual({ sales: true, cons: true, cost: true });
    expect(seesPay({ role: 'admin', hidePay: true })).toBe(true);
    expect(seesPay({ role: 'cons', hidePay: true })).toBe(false);
    expect(seesPay({ role: 'cons' })).toBe(true);
  });
});

/*
 * 시공비 지급처(2026-12-01) — 현장의 시공사는 「이브이솔루션 (시공)」 그대로, 시공비는 「이브이솔루션 (영업)」이 받는다
 * (11-18 「(시공)에 지급할 건은 다 (영업)으로」 · 12-01 「(시공)은 정산관리랑 지급관리만 안보이면 되는건데」).
 * 11-18 에는 시공사 칸을 (영업)으로 바꿔 돈을 옮겼다가 (시공)이 맡은 현장이 하나도 없는 것처럼 보였다.
 */
describe('지급처 — 현장의 소속과 돈 받는 곳이 갈리는 회사', () => {
  const 시공 = '이브이솔루션 (시공)';
  const 영업 = '이브이솔루션 (영업)';
  const site = { salesOrg: 영업, gcOrg: 시공 };

  it('(시공)에 줄 돈은 (영업)이 받는다 · 다른 회사는 그 이름 그대로', () => {
    expect(payeeOf(시공)).toBe(영업);
    expect(payeeOf('이브이솔루션  (시공)')).toBe(영업); // 이름의 사소한 차이
    expect(payeeOf('대광이브이')).toBe('대광이브이');
    expect(payeeOf(null)).toBeNull();
    expect(payeeOrgOf('시공비', site)).toBe(영업);
    expect(payeeOrgOf('영업비', site)).toBe(영업);
    expect(payeeOrgOf('시공비', 현장)).toBe('대광이브이');
    expect(orgsPaidTo(영업)).toEqual([시공]);
    expect(orgsPaidTo('대광이브이')).toEqual([]);
  });

  it('(영업) 턴키 계정이 그 현장의 영업비 · 시공비를 다 본다', () => {
    expect(effectiveVisibility('salesCons', 영업, site)).toEqual({ sales: true, cons: true, cost: false });
    expect(canAccessProject('salesCons', 영업, site)).toBe(true);
    // 영업사가 다른 회사여도 시공비를 받으니 그 현장을 본다
    expect(canAccessProject('salesCons', 영업, { salesOrg: '푸름', gcOrg: 시공 })).toBe(true);
    expect(effectiveVisibility('salesCons', 영업, { salesOrg: '푸름', gcOrg: 시공 })).toMatchObject({ sales: false, cons: true });
  });

  it('(시공)이 접수한 현장(영업사도 (시공))도 영업비 · 시공비 모두 (영업)이 받는다', () => {
    const own = { salesOrg: 시공, gcOrg: 시공 };
    expect(payeeOrgOf('영업비', own)).toBe(영업);
    expect(payeeOrgOf('시공비', own)).toBe(영업);
    expect(effectiveVisibility('salesCons', 영업, own)).toEqual({ sales: true, cons: true, cost: false });
    expect(canAccessProject('salesCons', 영업, own)).toBe(true);
  });

  it('(시공) 계정은 제 현장을 보고 돈은 안 본다 — 시공사는 (시공)', () => {
    expect(canAccessProject('cons', 시공, site)).toBe(true);
    expect(effectiveVisibility('cons', 시공, site, true)).toEqual({ sales: false, cons: false, cost: false });
    // 정산 안 봄을 꺼도 시공비는 받는 쪽((영업))의 것이라 안 보인다
    expect(effectiveVisibility('cons', 시공, site)).toEqual({ sales: false, cons: false, cost: false });
  });
});
