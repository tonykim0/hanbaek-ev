import type { RegisterBuilding } from '../building-register';
import { roofLabel } from '../building-register';
import type { PnuParts } from '../pnu';
import { getJson, qs, retryOnTimeout, SourceError } from './http';

/**
 * 공공데이터포털 국토교통부 건축HUB 건축물대장정보 — 표제부(동마다 한 줄).
 * 키는 data.go.kr 「일반 인증키」. 포털이 주는 두 모양(Encoding · Decoding) 중 어느 것을 넣어도 되게
 * %가 섞였으면 한 번 풀어서 쓴다(그대로 쓰면 두 번 인코딩돼 「등록되지 않은 키」가 된다).
 */
const BASE = 'https://apis.data.go.kr/1613000/BldRgstHubService';

function serviceKey(): string | null {
  const k = process.env.DATA_GO_KR_KEY?.trim();
  if (!k) return null;
  return k.includes('%') ? decodeURIComponent(k) : k;
}

type Item = {
  dongNm?: string;
  mainAtchGbCdNm?: string;
  archArea?: string | number;
  strctCdNm?: string;
  etcStrct?: string;
  roofCdNm?: string;
  etcRoof?: string;
  heit?: string | number;
  mainPurpsCdNm?: string;
  etcPurps?: string;
  useAprDay?: string | number;
};

type Body<T> = {
  response?: {
    header?: { resultCode?: string; resultMsg?: string };
    body?: { items?: { item?: T | T[] } | string; totalCount?: number | string };
  };
};

const text = (v: unknown) => (v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim());
const number = (v: unknown) => {
  const t = text(v);
  if (t === null) return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const pad4 = (n: number) => String(n).padStart(4, '0');

export function buildingsOf(items: Item[]): RegisterBuilding[] {
  return items.map((it) => ({
    dong: text(it.dongNm),
    main: text(it.mainAtchGbCdNm) !== '부속건축물',
    archArea: number(it.archArea),
    structure: text(it.strctCdNm) ?? text(it.etcStrct),
    roof: roofLabel(text(it.roofCdNm), text(it.etcRoof)),
    height: number(it.heit),
    use: text(it.mainPurpsCdNm) ?? text(it.etcPurps),
    useApr: text(it.useAprDay),
  }));
}

/**
 * 공공데이터포털의 오류 봉투(OpenAPI_ServiceResponse) — 사유를 짧은 글로(사실 줄에 JSON 이 그대로 찍혔다).
 * 포털은 중계만 하고, 뒤의 건축HUB 서버가 5초 안에 답하지 않으면 포털이 끊고 503 SERVICETIMEOUT_ERROR(05 「서비스 연결실패 에러」)를
 * 준다 — 그것은 「답 없음」(timedOut)으로 바꿔 부르는 쪽이 다시 묻게 한다. 2026-12-07 이 Mac 에서 40번 중 12번 — 끊긴 것은 모두
 * 5.0~5.4초, 받은 것은 0.05~1.2초였다. 키 · 한도 문제(30 · 22번)는 다시 물어도 같아서 글만 짧게 바꾼다.
 */
export function portalErrorOf(err: unknown): unknown {
  if (!(err instanceof SourceError) || !err.message.includes('OpenAPI_ServiceResponse')) return err;
  const field = (k: string) => err.message.match(new RegExp(`"${k}"\\s*:\\s*"([^"]*)"`))?.[1] ?? null;
  if (field('errMsg') === 'SERVICETIMEOUT_ERROR')
    return new SourceError('건축물대장', '서버 응답 없음 — 공공데이터포털이 5초 만에 끊음', err.status, true);
  const why = field('returnAuthMsg') ?? field('errMsg');
  if (!why) return err;
  const code = field('returnReasonCode');
  return new SourceError('건축물대장', `공공데이터포털 오류${code ? ` ${code}` : ''} — ${why}`, err.status);
}

/**
 * 그 지번의 대장 한 갈래(표제부 · 총괄표제부)를 다 받는다 — 100줄씩 다섯 쪽까지. 키가 없으면 null.
 * 줄의 모양은 부르는 쪽이 고른다(받는 칸만 적는다).
 */
async function registerItems<T>(op: 'getBrTitleInfo' | 'getBrRecapTitleInfo', p: PnuParts): Promise<T[] | null> {
  const key = serviceKey();
  if (!key) return null;
  const items: T[] = [];
  for (let page = 1; page <= 5; page++) {
    const url = `${BASE}/${op}?${qs({
      serviceKey: key,
      sigunguCd: p.sigunguCd,
      bjdongCd: p.bjdongCd,
      platGbCd: p.mountain ? '1' : '0',
      bun: pad4(p.bun),
      ji: pad4(p.ji),
      numOfRows: 100,
      pageNo: page,
      _type: 'json',
    })}`;
    const body = await getJson<Body<T>>('건축물대장', url).catch((err: unknown) => {
      throw portalErrorOf(err);
    });
    const header = body.response?.header;
    if (header?.resultCode && header.resultCode !== '00')
      throw new SourceError('건축물대장', `${header.resultCode} ${header.resultMsg ?? ''}`.trim());
    const raw = body.response?.body?.items;
    const got = typeof raw === 'object' && raw?.item ? (Array.isArray(raw.item) ? raw.item : [raw.item]) : [];
    items.push(...got);
    const total = Number(body.response?.body?.totalCount ?? 0);
    if (got.length < 100 || items.length >= total) break;
  }
  return items;
}

/**
 * 그 지번을 대지위치로 등록된 건물 전부. 키가 없으면 null — 부르는 쪽이 VWorld 도형으로 돌아간다.
 * 여러 필지에 걸친 공장은 대표 지번 하나에 동이 다 걸린다(동성제약 아산공장: 관대리 36 에 14동).
 */
export async function registerTitles(p: PnuParts): Promise<RegisterBuilding[] | null> {
  const items = await registerItems<Item>('getBrTitleInfo', p);
  return items && buildingsOf(items);
}

/** 대장의 주차 칸 — 옥내 · 옥외의 자주식 · 기계식 대수와 총 주차 대수(lib/site-survey-parking 이 읽는다) */
export type ParkingItem = {
  indrAutoUtcnt?: string | number;
  oudrAutoUtcnt?: string | number;
  indrMechUtcnt?: string | number;
  oudrMechUtcnt?: string | number;
  totPkngCnt?: string | number;
};

/**
 * 그 지번의 주차 칸 — 총괄표제부(단지 전체 · 한 대장에 한 줄)와 표제부(동마다). 둘을 다 받아 고르는 것은 순수 쪽이다.
 * 포털이 끊으면(503 — 총괄표제부가 잘 끊긴다) 두 번 더 묻는다. 그래도 한 갈래가 끊기면 다른 갈래로 셀 수 있으니 그 갈래를 빈 값으로
 * 두고(failed 에 적는다), 둘 다 끊겨야 던진다.
 */
export async function registerParkingItems(
  p: PnuParts,
): Promise<{ recap: ParkingItem[]; titles: ParkingItem[]; failed: '총괄표제부' | '표제부' | null } | null> {
  if (!serviceKey()) return null;
  const [recap, titles] = await Promise.allSettled([
    retryOnTimeout(() => registerItems<ParkingItem>('getBrRecapTitleInfo', p), 2, 300),
    retryOnTimeout(() => registerItems<ParkingItem>('getBrTitleInfo', p), 2, 300),
  ]);
  if (recap.status === 'rejected' && titles.status === 'rejected') throw recap.reason;
  return {
    recap: recap.status === 'fulfilled' ? (recap.value ?? []) : [],
    titles: titles.status === 'fulfilled' ? (titles.value ?? []) : [],
    failed: recap.status === 'rejected' ? '총괄표제부' : titles.status === 'rejected' ? '표제부' : null,
  };
}
