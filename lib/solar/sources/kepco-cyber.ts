import { dongRiOf, jibunOf, type PnuParts } from '../pnu';
import type { GridRow } from '../types';
import { getJsonAnyEncoding, postFormJson, SourceError } from './http';
import { JEONNAM_GWANGJU, rowsOf, type Raw } from './kepco';

/**
 * 한전 사이버지점(cyber.kepco.co.kr)의 신재생 「계통접속정보」 — 키 없이 묻는 웹 화면의 자료(2026-12-11 사용자 「한전에서도 송전망
 * 여유용량 볼 수 있지않아? 이건 왜 안가져오고 있지」 → 「둘 다」). 두 가지를 받는다:
 *
 * ① 송전망 여유(「송전망 접속정보 → 송전망 여유 현황」 지도 COHEPP00105_1) — 발전소가 154kV 송전망에 연계할 때의 변전소별 여유 MW.
 *    한 번에 전국이다(약 85KB · 변전소 이름도 가리지 않는다) · 6월 · 12월 반기마다 갱신 · 그 코드(S528)가 배전 자료의 변전소 코드와 같아
 *    현장이 붙는 변전소의 값을 집는다. 개방포털 API 에는 없는 자료다.
 *    ★「송전망 여유용량」 목록(COHEPP00112)은 읽지 않는다★ — 신재생 접속정보 메뉴 밑에 있지만 값은 전력공급 여유(부하를 받을 여유)다:
 *    비고가 「전력공급 여유지도」(COTEPP00105_1)와 글자까지 같고 값도 그 지도와 같았다(2026-12-14 · 군산 · 포천 · 아산 22개 변전소 다).
 *    발전 연계와 방향이 반대라 엇갈린다 — 동군산 400MW ↔ 0 · 장재 265MW ↔ 0 · 신포천1 0 ↔ 2,650MW(발전 여유는 호남 · 충남 · 강원이
 *    다 0 이고 공급 여유는 수도권이 거의 0). 2026-12-11 부터 그 목록을 읽어 송전망 여유를 거꾸로 보인 적이 있다.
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
const GEN_URL = `${BASE}/E/COHEPP00105_1_json.jsp`;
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

/** 전국 송전망 여유 — 해(year)와 변전소 코드 → MW */
export type Transmission = { year: string; mw: Map<string, number> };

type GenRaw = { PSPWPMNGNO?: string; PSSMINOVPLSCPCT?: string | number | null };

/** 발전 연계 지도의 답 → 코드마다 MW. 같은 코드가 두 줄이면 작은 쪽 — 막는 쪽으로 본다. 값이 숫자가 아니면 뺀다 */
export function transmissionOf(body: unknown): Map<string, number> {
  const out = new Map<string, number>();
  const list = (body as { result?: GenRaw[] })?.result;
  if (!Array.isArray(list)) return out;
  for (const r of list) {
    const code = r.PSPWPMNGNO;
    const v = r.PSSMINOVPLSCPCT;
    const mw = v === null || v === undefined || v === '' ? NaN : Number(String(v).replace(/,/g, ''));
    if (!code || !Number.isFinite(mw)) continue;
    out.set(code, Math.min(out.get(code) ?? Infinity, mw));
  }
  return out;
}

/**
 * 묻는 해 — 지도의 「년도」는 2023 · 2024 · 2025 와 2029~2031(같은 변전소들의 몇 해 뒤 — 전망으로 보인다)이고 2026 은 빈 답이다
 * (2026-12-14). 올해부터 거꾸로 묻고 처음 줄이 오는 해를 쓴다 — 새 해가 생기면 저절로 그것이다(뒤의 전망 해에는 닿지 않는다).
 */
function yearsToAsk(now: Date): string[] {
  const y = now.getFullYear();
  return [y, y - 1, y - 2, y - 3].map(String);
}

/** 반나절 둔다 — 반기마다 바뀌는 자료이고 한 번에 전국이다 */
let genCache: { at: number; value: Promise<Transmission> } | null = null;
const TRANS_TTL_MS = 12 * 60 * 60 * 1000;

/** 어느 해에도 줄이 없으면 던진다 — 전국이 비었으면 「그 변전소가 없다」가 아니라 화면이 바뀐 것이다 */
async function askTransmission(now: Date): Promise<Transmission> {
  const years = yearsToAsk(now);
  for (const year of years) {
    const mw = transmissionOf(await getJsonAnyEncoding(SRC, `${GEN_URL}?addr=all&year=${year}`));
    if (mw.size) return { year, mw };
  }
  throw new SourceError(SRC, `송전망 여유 현황이 빈 답 (${years[years.length - 1]}~${years[0]}년)`);
}

/** 전국 송전망 여유(발전소의 154kV 연계 기준) — 반나절 둔다. 못 받으면 던진다 */
export function nationalTransmission(now: Date = new Date()): Promise<Transmission> {
  if (genCache && now.getTime() - genCache.at < TRANS_TTL_MS) return genCache.value;
  const entry = { at: now.getTime(), value: askTransmission(now) };
  genCache = entry;
  entry.value.catch(() => {
    if (genCache === entry) genCache = null;
  });
  return entry.value;
}

/**
 * 줄마다 그 변전소의 송전망 여유를 붙인다 — 전국 지도에서 변전소 코드로 찾는다. 지도에 없으면 null — 한전이 그 변전소의 발전 연계 여유를
 * 내지 않은 것이다(2026-12-14 군산의 E541 「내*****」 · 사용자가 본 「비***」 — 2023~2031 어느 해 지도에도 없다. 배전 자료에는 주변압기
 * 넷이 서 있어 새로 선 변전소로 보인다). 코드가 없는 줄은 묻지 않는다(undefined 그대로).
 */
export async function withTransmission(rows: GridRow[], now: Date = new Date()): Promise<GridRow[]> {
  if (!rows.some((r) => r.code)) return rows;
  const t = await nationalTransmission(now);
  return rows.map((r) => {
    if (!r.code) return r;
    const mw = t.mw.get(r.code);
    return { ...r, transmission: mw === undefined ? null : { mw, year: t.year } };
  });
}

/** 크론이 묻는 곳 — 천안 광덕면 광덕리 142-1(배전 한 줄 · D360, 2026-12-11 실측) · 송전망은 전국 지도 하나 */
export const CYBER_PROBE = {
  addr: { do: '충청남도', si: '천안시', gu: '동남구', lidong: '광덕면', li: '광덕리', jibun: '142-1' } satisfies CyberAddr,
} as const;

/** 크론이 매일 아침 — 배전 줄 수와 전국 송전망 지도의 변전소 수(둘 다 와야 된다). 몰린 순간 한 번의 실패로 알림이 오가지 않게 tries 번까지 */
export async function probeCyber(tries = 3, pauseMs = 2_000): Promise<{ rows: number } | { error: unknown }> {
  let last: { rows: number } | { error: unknown } = { rows: 0 };
  for (let i = 0; i < tries; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, pauseMs));
    try {
      const rows = await cyberGridRows(CYBER_PROBE.addr);
      const trans = await askTransmission(new Date());
      if (rows.length) return { rows: rows.length + trans.mw.size };
      last = { rows: 0 };
    } catch (error) {
      last = { error };
    }
  }
  return last;
}
