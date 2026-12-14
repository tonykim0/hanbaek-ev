import { dongRiOf, jibunOf, type PnuParts } from '../pnu';
import type { GridRow } from '../types';
import { getJsonAnyEncoding, postFormJson } from './http';
import { JEONNAM_GWANGJU, NEW_DISTRICT, rowsOf, type Raw } from './kepco';

/**
 * 한전 사이버지점(cyber.kepco.co.kr)의 신재생 「계통접속정보」 — 키 없이 묻는 웹 화면의 자료(2026-12-11 사용자 「한전에서도 송전망
 * 여유용량 볼 수 있지않아? 이건 왜 안가져오고 있지」 → 「둘 다」). 두 가지를 받는다:
 *
 * ① 송전망 여유용량(「송전망 접속정보 → 송전망 여유용량」 COHEPP00112) — 시군구마다 변전소별 MW. 개방포털 API 에는 없는 자료다.
 *    154kV 연계 탭의 값이다(22.9kV 연계 탭은 「시스템 준비중」) · 6월 · 12월 반기마다 갱신 · 변전소 이름은 「풍*」로 가려 주고 코드(D360)를
 *    주는데, 그 코드가 배전 자료의 변전소 코드와 같아 현장이 붙는 변전소의 값을 집는다(천안 광덕리 142-1 → D360 풍* — 배전 쪽 변전소 여유
 *    104,792kW · 송전망 여유 0MW).
 * ② 배전 여유(「배전망 접속정보 → 설비별 여유용량」 COHAPP001) — 개방포털 「분산전원연계 정보」와 같은 변전소 · 주변압기 · 배전선로 값이다.
 *    개방포털이 2026-11-24 부터 503 이라 그것이 안 될 때 여기서 받는다(lib/solar/run gridOf). 번지 하나씩만 묻는다(동 전체는 없다 —
 *    대신 그 동의 기록 있는 번지 목록을 준다).
 *
 * ★API 가 아니라 화면이 부르는 JSP 다★ — 한전이 화면을 바꾸면 깨진다. 매일 아침 크론(app/api/cron/kepco)이 「kepco-cyber」 줄로 본다.
 * 주소는 코드가 아니라 화면의 목록 이름으로 묻는다(시 · 구가 없는 곳은 「-기타지역」) — 그 목록을 먼저 받아 맞춘다(cyberAddrOf).
 */

const SRC = '한전 사이버지점';
const BASE = 'https://cyber.kepco.co.kr/ckepco/front/jsp/CO/H';
const DIST_URL = `${BASE}/A/COHAPP001_json.jsp`;
const SELECT_URL = `${BASE}/E/selectChangeJson.jsp`;
const TRANS_URL = `${BASE}/E/COHEPP00112_json.jsp`;
/** 목록에서 「시 · 구 없음」 */
export const ETC = '-기타지역';

/**
 * 시도 → 사이버지점의 시도 이름. 목록은 옛 이름(전라북도)을 보이지만 전북 · 강원은 새 이름으로만 시군 목록이 나온다(2026-12-11 실측 —
 * 「전라북도」는 「-기타지역」 하나). 전남광주통합특별시(12)는 그 이름을 모른다 — 옛 광주 · 전남으로 가른다.
 */
const DO_NAME: Record<string, string> = {
  '11': '서울특별시',
  '26': '부산광역시',
  '27': '대구광역시',
  '28': '인천광역시',
  '29': '광주광역시',
  '30': '대전광역시',
  '31': '울산광역시',
  '36': '세종특별자치시',
  '41': '경기도',
  '42': '강원특별자치도',
  '51': '강원특별자치도',
  '43': '충청북도',
  '44': '충청남도',
  '45': '전북특별자치도',
  '52': '전북특별자치도',
  '46': '전라남도',
  '47': '경상북도',
  '48': '경상남도',
  '50': '제주특별자치도',
};

export function doNameOf(p: Pick<PnuParts, 'sido' | 'sigungu'>): string | null {
  if (p.sido === '12') {
    const old = JEONNAM_GWANGJU[p.sigungu];
    return old ? DO_NAME[old.slice(0, 2)] ?? null : null;
  }
  return DO_NAME[p.sido] ?? null;
}

/** 화면의 주소 칸 여섯 */
export type CyberAddr = { do: string; si: string; gu: string; lidong: string; li: string; jibun: string };

const form = (a: Partial<CyberAddr>) => ({
  addr_do: a.do ?? '',
  addr_si: a.si ?? '',
  addr_gu: a.gu ?? '',
  addr_lidong: a.lidong ?? '',
  addr_li: a.li ?? '',
  addr_jibun: a.jibun ?? '',
});

/**
 * 화면의 고르는 목록 — gbn 은 바뀐 칸의 차례다(0 시도 → 시 목록 · 1 시 → 구 · 3 읍면동 → 리(리가 없으면 번지) · 4 리 → 번지).
 * 시도 · 시 · 구 목록은 잘 안 바뀌어 함수가 사는 동안 둔다(실패는 두지 않는다).
 */
const lists = new Map<string, Promise<string[]>>();
function options(gbn: number, a: Partial<CyberAddr>, field: string): Promise<string[]> {
  const key = `${gbn}|${a.do}|${a.si}|${a.gu}|${a.lidong}|${a.li}`;
  const keep = gbn <= 1;
  const hit = keep ? lists.get(key) : undefined;
  if (hit) return hit;
  const p = postFormJson<{ result?: Record<string, string>[] }>(SRC, SELECT_URL, { gbn: String(gbn), ...form(a) }).then((body) =>
    (body.result ?? []).map((r) => r[field]).filter((v): v is string => typeof v === 'string' && v !== ''),
  );
  if (keep) {
    lists.set(key, p);
    p.catch(() => lists.delete(key));
  }
  return p;
}

/**
 * 지번 주소 → 화면의 주소 칸. 시 · 구는 그 목록에 있는 낱말을 고르고, 없으면 「-기타지역」(서울 · 군 · 구 없는 시 — 화성시처럼 새로 생긴
 * 구를 한전이 아직 모르면 그것도). 읍면동 · 리는 개방포털과 같은 dongRiOf, 번지는 jibunOf. 맞출 수 없으면 null(기록 없음과 같이 본다).
 */
export async function cyberAddrOf(parts: PnuParts, jibunAddress: string): Promise<CyberAddr | null> {
  const doName = doNameOf(parts);
  const { dong, ri } = dongRiOf(jibunAddress);
  if (!doName || !dong) return null;
  const words = jibunAddress.split(/\s+/);
  const sis = await options(0, { do: doName }, 'addr_si');
  const si = words.find((w) => w !== ETC && sis.includes(w)) ?? (sis.includes(ETC) ? ETC : null);
  if (!si) return null;
  const gus = await options(1, { do: doName, si }, 'addr_gu');
  const gu = words.find((w) => w !== ETC && gus.includes(w)) ?? (gus.includes(ETC) ? ETC : null);
  if (!gu) return null;
  return { do: doName, si, gu, lidong: dong, li: ri ?? '', jibun: jibunOf(parts) };
}

/** 그 읍면동(리)에서 한전 기록이 있는 번지들 — 둘레 필지를 물을지 가르고, 동 전체 대신 몇 곳을 고른다 */
export function cyberJibuns(a: CyberAddr): Promise<string[]> {
  return a.li ? options(4, a, 'addr_jibun') : options(3, a, 'addr_jibun');
}

/** 화면 응답의 한 줄(설비별 여유용량) — 개방포털과 같은 값이 다른 이름으로 온다 */
type CyberRaw = Record<'subst_cd' | 'subst_nm' | 'mtr_no' | 'dl_nm' | 'subst_pwr' | 'mtr_pwr' | 'dl_pwr' | 'vol_1' | 'vol_2' | 'vol_3', string | undefined>;

export function cyberRowsOf(body: unknown): GridRow[] {
  const list = (body as { resultList?: CyberRaw[] })?.resultList;
  if (!Array.isArray(list)) return [];
  const data: Raw[] = list.map((r) => ({
    substCd: r.subst_cd,
    substNm: r.subst_nm,
    mtrNo: r.mtr_no,
    dlNm: r.dl_nm,
    substPwr: r.subst_pwr,
    mtrPwr: r.mtr_pwr,
    dlPwr: r.dl_pwr,
    vol1: r.vol_1,
    vol2: r.vol_2,
    vol3: r.vol_3,
  }));
  return rowsOf({ data });
}

/** 그 번지의 배전 여유 — 기록이 없으면 빈 목록(고장이면 던진다) */
export async function cyberGridRows(a: CyberAddr): Promise<GridRow[]> {
  return cyberRowsOf(await postFormJson(SRC, DIST_URL, { searchCondition: 'address', ...form(a) }));
}

/* ------------------------------------------------------------- 송전망 */

/** 그 시군구의 송전망 여유 — 해(year)와 변전소 코드 → MW */
export type Transmission = { year: string; mw: Map<string, number> };

/**
 * 물어볼 시군구 코드 차례 — 송전망 목록은 지금 코드로만 나온다(2026-12-11 실측: 전북 52111 · 전남광주 12170 · 화성 만세구 41591 ·
 * 인천 제물포구 28125 · 천안 동남구 44131 은 목록이 오고, 옛 코드 45111 · 46170 · 41590 · 28110 과 시 코드 44130 은 빈 목록 — 개방포털과
 * 반대다). 필지번호가 아직 옛 코드면(화성시 41590) 그 뒤에 생긴 구를 차례로 본다.
 */
export function transmissionCodes(sido: string, sigungu: string): { sido: string; sigungu: string }[] {
  const now = sido + sigungu;
  const newer = Object.entries(NEW_DISTRICT).flatMap(([code, olds]) => (olds.includes(now) ? [code] : []));
  return [now, ...newer].map((c) => ({ sido: c.slice(0, 2), sigungu: c.slice(2) }));
}

type TransRaw = { pspwpmngno?: string; pspwpnm?: string; pssminovplscpct?: string | number | null };

/**
 * 한 시군구의 목록 → 코드마다 MW. 같은 코드가 두 줄이면(2024 처럼 반기마다 한 줄씩 오는 해) 작은 쪽 — 막는 쪽으로 본다.
 * 값이 숫자가 아니면 뺀다.
 */
export function transmissionOf(body: unknown): Map<string, number> {
  const out = new Map<string, number>();
  const list = (body as { resultList?: TransRaw[] })?.resultList;
  if (!Array.isArray(list)) return out;
  for (const r of list) {
    const code = r.pspwpmngno;
    const mw = r.pssminovplscpct === null || r.pssminovplscpct === undefined || r.pssminovplscpct === '' ? NaN : Number(String(r.pssminovplscpct).replace(/,/g, ''));
    if (!code || !Number.isFinite(mw)) continue;
    out.set(code, Math.min(out.get(code) ?? Infinity, mw));
  }
  return out;
}

/**
 * 묻는 해 — 화면의 「년도」는 2023 · 2024 · 2025 와 2029~2031(아직 빈 목록)이고 2026 은 없다(2026-12-11). 올해부터 거꾸로 묻고 처음
 * 줄이 오는 해를 쓴다 — 새 해가 생기면 저절로 그것이다.
 */
function yearsToAsk(now: Date): string[] {
  const y = now.getFullYear();
  return [y, y - 1, y - 2, y - 3].map(String);
}

/** 시군구마다 반나절 둔다 — 반기마다 바뀌는 자료다 */
const transCache = new Map<string, { at: number; value: Promise<Transmission | null> }>();
const TRANS_TTL_MS = 12 * 60 * 60 * 1000;

async function askTransmission(sido: string, sigungu: string, now: Date): Promise<Transmission | null> {
  for (const year of yearsToAsk(now)) {
    const mw = transmissionOf(await postFormJson(SRC, TRANS_URL, { sido_code: sido, sigg_code: sigungu, emd_code: '', year }));
    if (mw.size) return { year, mw };
  }
  return null;
}

/** 그 시군구의 송전망 여유 — 목록이 없으면 null(고장이면 던진다) */
export function transmissionIn(sido: string, sigungu: string, now: Date = new Date()): Promise<Transmission | null> {
  const key = sido + sigungu;
  const hit = transCache.get(key);
  if (hit && now.getTime() - hit.at < TRANS_TTL_MS) return hit.value;
  const value = askTransmission(sido, sigungu, now);
  transCache.set(key, { at: now.getTime(), value });
  value.catch(() => transCache.delete(key));
  return value;
}

const GU_URL = 'https://cyber.kepco.co.kr/ckepco/front/jsp/CO/T/E/selectChangeGuMapJson.jsp';
const sidoLists = new Map<string, Promise<string[]>>();

/** 그 시도의 시군구 코드(지금 코드 — 충남 16 · 경기 49) — 화면의 「시군구」 목록. 잘 안 바뀌어 함수가 사는 동안 둔다 */
export function sigungusIn(sido: string): Promise<string[]> {
  const hit = sidoLists.get(sido);
  if (hit) return hit;
  const p = getJsonAnyEncoding<{ result?: { NSDIP_ALL_ADDR_CD?: string }[] }>(SRC, `${GU_URL}?addr=${encodeURIComponent(sido)}`).then((b) =>
    (b.result ?? []).flatMap((r) => (r.NSDIP_ALL_ADDR_CD ? [r.NSDIP_ALL_ADDR_CD] : [])),
  );
  sidoLists.set(sido, p);
  p.catch(() => sidoLists.delete(sido));
  return p;
}

/** 시도의 나머지 시군구를 한꺼번에 몇 곳씩 묻나 — 한전에 몰아 묻지 않게 */
const SCAN_BATCH = 4;

/**
 * 줄마다 그 변전소의 송전망 여유를 붙인다 — 그 시군구 목록(transmissionCodes)에서 찾고, 없으면 같은 시도의 다른 시군구를 SCAN_BATCH 곳씩
 * 찾는다(목록은 변전소가 선 시군구에 나온다 — 천안 동남구 풍세면 남관리의 S528 은 동남구 목록에 없었다, 2026-12-11). 다 찾으면 멈춘다.
 * 끝내 없으면 null — 이웃 시도의 변전소이거나 한전 목록에 아예 없는 변전소다(2026-12-14 전국 258개 시군구의 2025년 목록을 다 찾아도
 * 없는 변전소가 배전 자료에 나왔다 — 군산의 E541 「내*****」 · 사용자가 본 「비***」). 이웃 시도까지는 찾지 않는다 — 목록에 없는 변전소면
 * 수십 번을 더 묻고도 없다. 코드가 없는 줄은 묻지 않는다(undefined 그대로).
 */
export async function withTransmission(rows: GridRow[], sido: string, sigungu: string, now: Date = new Date()): Promise<GridRow[]> {
  const want = new Set(rows.flatMap((r) => (r.code ? [r.code] : [])));
  if (!want.size) return rows;
  const found = new Map<string, { mw: number; year: string }>();
  const take = (t: Transmission | null) => {
    if (t) for (const code of want) if (!found.has(code) && t.mw.has(code)) found.set(code, { mw: t.mw.get(code)!, year: t.year });
  };
  const done = () => [...want].every((code) => found.has(code));
  const first = transmissionCodes(sido, sigungu);
  for (const c of first) {
    take(await transmissionIn(c.sido, c.sigungu, now));
    if (done()) break;
  }
  if (!done()) {
    const asked = new Set(first.map((c) => c.sido + c.sigungu));
    const rest = (await sigungusIn(sido)).filter((g) => !asked.has(sido + g));
    for (let i = 0; i < rest.length && !done(); i += SCAN_BATCH)
      (await Promise.all(rest.slice(i, i + SCAN_BATCH).map((g) => transmissionIn(sido, g, now)))).forEach(take);
  }
  return rows.map((r) => (r.code ? { ...r, transmission: found.get(r.code) ?? null } : r));
}

/** 크론이 묻는 곳 — 천안 광덕면 광덕리 142-1(배전 한 줄 · D360) · 동남구 송전망 목록(2026-12-11 실측) */
export const CYBER_PROBE = {
  addr: { do: '충청남도', si: '천안시', gu: '동남구', lidong: '광덕면', li: '광덕리', jibun: '142-1' } satisfies CyberAddr,
  trans: { sido: '44', sigungu: '131' },
} as const;

/** 크론이 매일 아침 — 배전 줄 수와 송전망 목록 수(둘 다 와야 된다). 몰린 순간 한 번의 실패로 알림이 오가지 않게 tries 번까지 */
export async function probeCyber(tries = 3, pauseMs = 2_000): Promise<{ rows: number } | { error: unknown }> {
  let last: { rows: number } | { error: unknown } = { rows: 0 };
  for (let i = 0; i < tries; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, pauseMs));
    try {
      const rows = await cyberGridRows(CYBER_PROBE.addr);
      const trans = await askTransmission(CYBER_PROBE.trans.sido, CYBER_PROBE.trans.sigungu, new Date());
      if (rows.length && trans?.mw.size) return { rows: rows.length + trans.mw.size };
      last = { rows: 0 };
    } catch (error) {
      last = { error };
    }
  }
  return last;
}
