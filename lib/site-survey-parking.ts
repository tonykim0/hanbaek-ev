import type { ParkingItem } from '@/lib/solar/sources/bldg';

/**
 * 실사 요청의 주차면 수 — 건축물대장에서 ★자주식만★ 센다(한백 2026-12-07 「기계식은 주차면으로 인정하지않아」 ·
 * 「잘못된 숫자일수있으니 수정가능하게」). 주소를 고르면 폼이 이 값으로 주차면 칸을 채우고, 칸은 그대로 고친다.
 *
 * 대장의 칸: 옥내 · 옥외 × 자주식 · 기계식 대수와 총 주차 대수(totPkngCnt). 총 주차 대수는 기계식을 담고, 넷의 합보다 큰
 * 단지도 있어(설명 없는 차이) 칸에 넣지 않는다 — 자주식 · 기계식이 다 비었을 때 「구분 없음」으로 짚는 데만 쓴다.
 *
 * 어느 대장을 보나: 총괄표제부(단지 전체 · 대장마다 한 줄)가 먼저, 비었으면(옛 단지는 0 — 은마) 표제부(동마다).
 * ★표제부는 단지 전체 값을 동마다 되풀이하는 일이 있다★(2026-12-07 실측 — 잠실엘스 23줄 · 파크리오 21줄이 같은 값) — 그래서
 * 값이 든 줄이 다 같으면 한 번만 센다. 줄마다 값이 다르면 동마다 적은 것이라 다 더한다(같은 값의 두 동이 그때는 둘 다 든다).
 *
 * 건축물대장 대조(lib/parking-check — 계약 서류의 주차면 견줌)는 「기계식 포함」 그대로다(한백 2026-10-16) — 이 값과 다르다.
 */
export interface RegisterParking {
  /** 자주식(옥내 + 옥외) — 주차면 칸에 넣는 값 */
  self: number;
  /** 기계식(옥내 + 옥외) — 빼고 적는다 */
  mech: number;
  /** 대장의 총 주차 대수 */
  total: number;
  from: '총괄표제부' | '표제부';
}

const count = (v: unknown): number => {
  const x = Number(String(v ?? '').trim());
  return Number.isFinite(x) && x > 0 ? Math.round(x) : 0;
};

type Row = [indrAuto: number, oudrAuto: number, indrMech: number, oudrMech: number, total: number];

function parkingOfRows(items: readonly ParkingItem[], from: RegisterParking['from']): RegisterParking | null {
  const rows: Row[] = items
    .map((it): Row => [count(it.indrAutoUtcnt), count(it.oudrAutoUtcnt), count(it.indrMechUtcnt), count(it.oudrMechUtcnt), count(it.totPkngCnt)])
    .filter((r) => r.some((x) => x > 0));
  if (!rows.length) return null;
  // 값이 든 줄이 다 같으면 되풀이된 단지 전체 값이다 — 한 번만
  const once = new Set(rows.map((r) => r.join('/'))).size === 1 ? rows.slice(0, 1) : rows;
  const sum = (i: number) => once.reduce((t, r) => t + r[i], 0);
  return { self: sum(0) + sum(1), mech: sum(2) + sum(3), total: sum(4), from };
}

/** 총괄표제부가 먼저 · 비었으면 표제부. 둘 다 주차 칸이 비었으면 null */
export function registerParkingOf(got: { recap: readonly ParkingItem[]; titles: readonly ParkingItem[] }): RegisterParking | null {
  return parkingOfRows(got.recap, '총괄표제부') ?? parkingOfRows(got.titles, '표제부');
}

/** 주차면 칸에 넣을 값 — 자주식이 있을 때만(기계식뿐이거나 자주식 · 기계식을 가를 수 없으면 비워 두고 짚는다) */
export const parkingFillOf = (r: RegisterParking | null): number | null => (r && r.self > 0 ? r.self : null);

const fmt = (n: number) => n.toLocaleString('ko-KR');

/** 주차면 칸 밑 한 줄 — 「건축물대장(총괄표제부) 자주식 1,234면 · 기계식 56면 뺌」 */
export function parkingNoteOf(r: RegisterParking): string {
  const head = `건축물대장(${r.from})`;
  if (r.self > 0) return `${head} 자주식 ${fmt(r.self)}면${r.mech > 0 ? ` · 기계식 ${fmt(r.mech)}면 뺌` : ''}`;
  if (r.mech > 0) return `${head} 기계식 ${fmt(r.mech)}면뿐 — 자주식 0`;
  return `${head} 총 ${fmt(r.total)}대 — 자주식 · 기계식 구분 없음`;
}

/** 조회 라우트의 답 — 찾았으면 found, 못 찾았으면 miss(까닭), 끊겼으면 error */
export type ParkingLookup =
  | { found: RegisterParking; jibun: string; fill: number | null; note: string }
  | { miss: string; jibun: string | null };
