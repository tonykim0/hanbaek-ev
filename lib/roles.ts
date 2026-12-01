/**
 * 역할·권한 — SYSTEM_ARCHITECTURE §5.
 *
 * 권한은 화면을 따로 만드는 방식이 아니라, 같은 화면에서 열이 사라지는 방식으로 건다.
 * 원가·마진·기성은 모든 협력사에게 숨긴다. 한백만 본다.
 *
 * ★축이 둘이다 — 「무엇을 보는가」와 「바꿀 수 있는가」.★
 * 예전에는 축이 하나였다: admin 이면 다 보고 다 바꿨고, 아니면 협력사였다. 그래서
 * `role === 'admin'` 한 줄이 두 가지 뜻으로 쓰였다 — 어떤 자리에서는 「전 현장·원가를
 * 보는 눈」이고, 어떤 자리에서는 「이 값을 쓸 수 있는 손」이었다. 열람 전용이 생기면서
 * 둘이 갈린다. 그 자리가 눈인지 손인지에 따라 아래 둘 중 하나를 쓴다:
 *
 *   isHanbaek(role)  눈  — 전 현장·원가·마진·기성을 본다 (관리자 · 열람 전용)
 *   canWrite(role)   손  — 무엇이든 바꾼다 (열람 전용만 못 한다)
 *
 * 「admin 인가」를 그대로 묻는 자리는 남는다 — 한백만 하는 쓰기(검수·계약 확인·지급 확정)다.
 * 그건 눈이 아니라 손이라서 열람 전용에게 열리면 안 된다.
 */
export type Role = 'admin' | 'viewer' | 'salesCons' | 'cons' | 'sales';

export const ROLE_LABEL: Record<Role, string> = {
  admin: '한백 관리자',
  /*
   * 한백의 눈이지만 손이 없다 — 전부 보되 아무것도 바꾸지 못한다.
   * 재무팀이 이 구분을 쓴다(한백 지시 2026-08-25) — 관리자와 같은 것을 보고, 계정설정만
   * 못 들어간다. 지급 전에 보는 협력사 정보(사업자등록증·통장사본·정산 계좌)는 열려 있다.
   */
  viewer: '열람 전용',
  // 한백이 부르는 이름이 「턴키업체」다 — 화면 용어를 실무 용어에 맞춘다
  salesCons: '턴키업체',
  cons: '시공사',
  sales: '영업사',
};

/**
 * 한백의 눈인가 — 전 현장을 보고 원가·마진·기성까지 본다.
 *
 * 소속(org)으로 현장을 가르지 않는 쪽이다. 열람 전용은 소속이 없다(null) — 소속이 없는
 * 협력사 계정은 볼 현장이 하나도 없지만, 열람 전용은 반대로 전부 본다. 그래서 소속을
 * 보기 전에 이것부터 묻는 순서를 지킨다.
 */
export function isHanbaek(role: Role): boolean {
  return role === 'admin' || role === 'viewer';
}

/**
 * 바꿀 수 있는가 — 열람 전용만 못 한다.
 *
 * 판정의 정본은 서버다(lib/api/write-route 가 모든 쓰기 앞에서 막는다). 화면은 이걸로
 * 「눌리지 않게」만 한다 — 못 하는 일이 눌리는 채로 있으면 눌러 보고 실패로 배운다.
 */
export function canWrite(role: Role): boolean {
  return role !== 'viewer';
}

export interface Visibility {
  /** 영업비 */
  sales: boolean;
  /** 시공비 */
  cons: boolean;
  /** 원가·마진·턴키·기성 — 한백 전용 */
  cost: boolean;
}

export function visibilityOf(role: Role): Visibility {
  switch (role) {
    case 'admin':
    // 열람 전용은 관리자와 같은 것을 본다 — 다른 것은 쓰기뿐이다
    case 'viewer':
      return { sales: true, cons: true, cost: true };
    case 'salesCons':
      return { sales: true, cons: true, cost: false };
    case 'cons':
      return { sales: false, cons: true, cost: false };
    case 'sales':
      return { sales: true, cons: false, cost: false };
  }
}

/**
 * 실제 화면에 적용되는 가시성.
 *
 * 계정 역할만으로 정하지 않는다. 겸업사라도 그 현장에서 시공만 맡았으면 영업비는 안 보인다.
 * 즉 「계정이 가진 권한」과 「그 현장에서의 실제 참여」의 교집합이다.
 */
export function effectiveVisibility(
  role: Role,
  org: string | null,
  project: { salesOrg: string | null; gcOrg: string | null },
  /** 계정의 「정산 안 보기」(users.hide_pay) — 켜져 있으면 어느 쪽 돈도 안 보인다(seesPay) */
  hidePay = false
): Visibility {
  const base = visibilityOf(role);
  if (isHanbaek(role)) return base;
  if (hidePay) return { sales: false, cons: false, cost: false };
  return {
    // 돈은 받는 쪽이 본다 — 영업사 · 시공사가 아니라 지급처(payeeOf)
    sales: base.sales && org !== null && org === payeeOf(project.salesOrg),
    cons: base.cons && org !== null && org === payeeOf(project.gcOrg),
    cost: false,
  };
}

/**
 * 지급을 대신 받는 회사 — 협력사 이름 → 그 회사에 줄 돈(영업비 · 시공비)을 받는 회사.
 *
 * ★현장의 영업사 · 시공사는 그대로 두고 돈만 다른 이름으로 받는다★ (한백 2026-11-18 「이브이솔루션(영업)이 턴키업체역할을 해서
 * 지급관리의 모든걸 담당해. 수금부터 세금계산서 발행까지. 그래서 이브이솔루션(시공)에 지급할 건은 다 이브이솔루션은 (영업) 으로
 * 넘어가게돼」 · 2026-12-01 「이브이솔루션 (시공)은 정산관리랑 지급관리만 안보이면 되는건데」). 11-18 에는 현장의 시공사 칸을
 * (영업)으로 바꿔(migrations/0136) 돈을 옮겼는데, 그러자 (시공)이 맡은 현장이 하나도 없는 것처럼 보였다 — 12-01 0144 가 되돌렸다.
 * 영업사 · 시공사는 현장을 보는 열쇠 · 시공을 적는 손 · 차례(할 일)이고, 지급처는 배치 · 거래명세서 · 세금계산서 · 그 금액을 보는 눈 ·
 * 턴키 상계(두 쪽 지급처가 같은가)다. 이름은 normalizeOrg 를 거친 것.
 */
const PAID_TO: ReadonlyMap<string, string> = new Map([
  ['이브이솔루션 (시공)', '이브이솔루션 (영업)'],
]);

/** 이 협력사에 줄 돈을 받는 회사 — 대신 받는 회사가 없으면 그 이름 그대로(적힌 글자 그대로 돌려준다) */
export function payeeOf(org: string | null | undefined): string | null {
  const n = normalizeOrg(org);
  return (n !== null ? PAID_TO.get(n) : undefined) ?? org ?? null;
}

/** 이 회사가 대신 받는 협력사들 — 지급처가 그 현장을 보는 열쇠(accessWhere) */
export function orgsPaidTo(org: string): string[] {
  return [...PAID_TO].filter(([, payee]) => payee === org).map(([from]) => from);
}

/** 그 구분의 지급처 — 영업비는 영업사의, 시공비는 시공사의 payeeOf. 배치 · 거래명세서 · 세금계산서가 이 이름으로 선다 */
export function payeeOrgOf(
  kind: '영업비' | '시공비',
  project: { salesOrg: string | null; gcOrg: string | null }
): string | null {
  return payeeOf(kind === '영업비' ? project.salesOrg : project.gcOrg);
}

/**
 * 정산을 보는 계정인가 — 금액 · 협력사 정산관리 탭 · 지급관리 · 거래명세서 · 정산 현황.
 *
 * ★「정산 안 보기」(users.hide_pay, 2026-11-18)를 켠 협력사 계정만 false 다★. 한 회사가 영업 · 시공 계정을 따로 쓰는데 지급은
 * 턴키 계정이 다 맡을 때 시공 계정이 그 상태다(이브이솔루션 — 「이브이솔루션(시공)은 협력사 정산관리랑 지급관리만 안보이면돼.
 * 그대신 모든 현장은 보여야해」). 그 계정은 제 소속(시공사)의 현장을 보고 시공을 적는다 — 돈만 이것이 가린다(그 계정에 줄
 * 돈은 payeeOf 가 턴키 계정 쪽으로 보낸다).
 * 금액은 저장소가 지우고(effectiveVisibility 의 hidePay), 화면 · 메뉴 · 할 일은 이것으로 닫는다. 한백은 늘 본다.
 */
export function seesPay(s: { role: Role; hidePay?: boolean }): boolean {
  return isHanbaek(s.role) || s.hidePay !== true;
}

/** 이 현장이 이 협력사의 현장인가 */
export function canAccessProject(
  role: Role,
  org: string | null,
  project: { salesOrg: string | null; gcOrg: string | null }
): boolean {
  if (isHanbaek(role)) return true;
  if (!org) return false;
  // 지급을 대신 받는 회사도 그 현장을 본다 — 제 지급 · 거래명세서의 현장이다
  return org === project.salesOrg || org === project.gcOrg
    || org === payeeOf(project.salesOrg) || org === payeeOf(project.gcOrg);
}

/**
 * 소속 이름 다듬기.
 *
 * 이 문자열은 접근 키다 — 협력사가 자기 현장을 보는 판정이 문자열 일치다(canAccessProject).
 * 메일이나 엑셀에서 복사해 붙이면 눈에 안 보이는 문자가 섞여 들어온다:
 *   NBSP(U+00A0) · 전각 공백(U+3000) · 제로폭 문자 · 조합형/완성형 차이(NFC)
 * 그대로 저장하면 화면에는 「에코일렉」으로 똑같이 보이는데 그 계정에는 안 보인다.
 *
 * 안쪽 공백은 지우지 않고 하나로만 줄인다 — 「한백 이엔지」처럼 진짜 띄어쓰기가 있다.
 */
export function normalizeOrg(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const cleaned = v
    .normalize('NFC')
    .replace(/[​-‍﻿]/g, '')      // 제로폭
    .replace(/[ 　\s]+/g, ' ')          // NBSP·전각공백·연속공백 → 한 칸
    .trim();
  return cleaned === '' ? null : cleaned;
}
