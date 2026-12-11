/**
 * 한전 사이버지점(lib/solar/sources/kepco-cyber) — 송전망 여유 · 개방포털이 안 될 때의 배전 여유(2026-12-11 사용자 「한전에서도 송전망
 * 여유용량 볼 수 있지않아?」 → 「둘 다」). 화면의 JSP 를 흉내 낸다 — 폼은 EUC-KR 로 와야 읽는다. 값 · 코드 · 동 이름은 지어낸 것이다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PolygonCoords } from '@/lib/solar/geo';
import { decodeEither, eucKrForm } from '@/lib/solar/sources/http';

/** 폼 본문(EUC-KR 퍼센트 인코딩) → 칸 */
function formOf(body: string): Record<string, string> {
  const dec = new TextDecoder('euc-kr');
  const one = (s: string) => {
    const bytes: number[] = [];
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '%') {
        bytes.push(parseInt(s.slice(i + 1, i + 3), 16));
        i += 2;
      } else bytes.push(s[i] === '+' ? 0x20 : s.charCodeAt(i));
    }
    return dec.decode(new Uint8Array(bytes));
  };
  return Object.fromEntries(body.split('&').map((kv) => kv.split('=').map(one) as [string, string]));
}

const eucKr = (text: string) => {
  // 답을 EUC-KR 로 — 쪽마다 갈려 오는 것을 흉내(시군구 목록이 그랬다)
  const out: number[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (code < 0x80) out.push(code);
    else {
      const enc = eucKrForm({ x: ch }).slice(2);
      for (const m of enc.matchAll(/%([0-9A-F]{2})/g)) out.push(parseInt(m[1], 16));
    }
  }
  return new Uint8Array(out);
};

type Server = {
  /** 「시도|시」 → 시 목록 · 「시도|시|구」 → 구 목록 */
  si?: Record<string, string[]>;
  gu?: Record<string, string[]>;
  /** 「읍면동|리」 → 기록 번지 */
  jibuns?: Record<string, string[]>;
  /** 번지 → 줄 */
  dist?: Record<string, Record<string, string>[]>;
  /** 「시도시군구/해」 → 송전망 줄 */
  trans?: Record<string, { pspwpmngno: string; pssminovplscpct: string | null }[]>;
  /** 시도 → 시군구 코드 */
  sigungus?: Record<string, string[]>;
  /** VWorld 둘레 필지 */
  parcels?: unknown[];
};

function serve(s: Server): { asked: string[]; forms: Record<string, string>[] } {
  const asked: string[] = [];
  const forms: Record<string, string>[] = [];
  vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
    const u = new URL(String(input));
    if (u.hostname === 'api.vworld.kr')
      return new Response(JSON.stringify({ response: { status: 'OK', result: { featureCollection: { features: s.parcels ?? [] } } } }));
    if (u.pathname.endsWith('selectChangeGuMapJson.jsp')) {
      const sido = u.searchParams.get('addr')!;
      asked.push(`gu:${sido}`);
      return new Response(eucKr(JSON.stringify({ result: (s.sigungus?.[sido] ?? []).map((c) => ({ NSDIP_ALL_ADDR_CD: c, ADDR_NM: '이름' })) })));
    }
    const f = formOf(String(init?.body ?? ''));
    forms.push(f);
    if (u.pathname.endsWith('selectChangeJson.jsp')) {
      const g = f.gbn;
      if (g === '0') return Response.json({ result: (s.si?.[f.addr_do] ?? []).map((v) => ({ addr_si: v })) });
      if (g === '1') return Response.json({ result: (s.gu?.[`${f.addr_do}|${f.addr_si}`] ?? []).map((v) => ({ addr_gu: v })) });
      return Response.json({ result: (s.jibuns?.[`${f.addr_lidong}|${f.addr_li}`] ?? []).map((v) => ({ addr_jibun: v })) });
    }
    if (u.pathname.endsWith('COHAPP001_json.jsp')) {
      asked.push(`dist:${f.addr_jibun}`);
      return Response.json({ resultList: s.dist?.[f.addr_jibun] ?? [] });
    }
    if (u.pathname.endsWith('COHEPP00112_json.jsp')) {
      const key = `${f.sido_code}${f.sigg_code}/${f.year}`;
      asked.push(`trans:${key}`);
      return Response.json({ resultList: s.trans?.[key] ?? [] });
    }
    return new Response('not found', { status: 404 });
  });
  return { asked, forms };
}

const distRow = (code: string, feederSpare: string) => ({
  subst_cd: code,
  subst_nm: '가*',
  mtr_no: '1',
  dl_nm: '나다',
  subst_pwr: '9000',
  vol_1: '1000',
  mtr_pwr: '4000',
  vol_2: '800',
  dl_pwr: '6000',
  vol_3: feederSpare,
});

/** 모듈의 목록 · 송전망 캐시를 시험마다 비운다 */
async function load() {
  vi.resetModules();
  const cyber = await import('@/lib/solar/sources/kepco-cyber');
  const grid = await import('@/lib/solar/grid');
  return { ...cyber, gridNearCyber: grid.gridNearCyber };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('EUC-KR 폼 · 답', () => {
  it('한글은 EUC-KR 바이트로, 영문 · 숫자 · 「-_.*」는 그대로, 빈칸은 +', () => {
    expect(eucKrForm({ a: '가', b: 'a b&c', c: '-기타지역' })).toBe('a=%B0%A1&b=a+b%26c&c=-%B1%E2%C5%B8%C1%F6%BF%AA');
  });
  it('답은 UTF-8 로 읽히면 그것, 아니면 EUC-KR', () => {
    expect(decodeEither(new TextEncoder().encode('가*'))).toBe('가*');
    expect(decodeEither(new Uint8Array([0xb0, 0xa1]))).toBe('가');
  });
});

describe('주소 → 화면의 칸', () => {
  it('시도 이름 — 전남광주는 옛 광주 · 전남으로, 전북 · 강원은 새 이름', async () => {
    const { doNameOf } = await load();
    expect(doNameOf({ sido: '12', sigungu: '170' })).toBe('전라남도');
    expect(doNameOf({ sido: '12', sigungu: '330' })).toBe('광주광역시');
    expect(doNameOf({ sido: '52', sigungu: '111' })).toBe('전북특별자치도');
    expect(doNameOf({ sido: '51', sigungu: '110' })).toBe('강원특별자치도');
    expect(doNameOf({ sido: '99', sigungu: '000' })).toBeNull();
  });

  it('시 · 구는 목록에 있는 낱말, 없으면 「-기타지역」 · 폼은 EUC-KR 로 간다', async () => {
    const { cyberAddrOf } = await load();
    const { forms } = serve({
      si: { 충청남도: ['-기타지역', '천안시'], 대구광역시: ['-기타지역'] },
      gu: { '충청남도|천안시': ['동남구', '서북구'], '대구광역시|-기타지역': ['군위군', '중구'] },
    });
    const parts = { sido: '44', sigungu: '131', sigunguCd: '44131', bjdongCd: '00000', mountain: false, bun: 12, ji: 3 };
    expect(await cyberAddrOf(parts, '충청남도 천안시 동남구 가나면 다라리 12-3')).toEqual({
      do: '충청남도', si: '천안시', gu: '동남구', lidong: '가나면', li: '다라리', jibun: '12-3',
    });
    expect(forms[0]).toMatchObject({ gbn: '0', addr_do: '충청남도' });
    const metro = { ...parts, sido: '27', sigungu: '720', bun: 5, ji: 0 };
    expect(await cyberAddrOf(metro, '대구광역시 군위군 가나읍 다라리 5')).toMatchObject({ si: '-기타지역', gu: '군위군', jibun: '5' });
  });

  it('맞출 시 · 구가 없으면 null — 기록 없음과 같이 본다', async () => {
    const { cyberAddrOf } = await load();
    serve({ si: { 충청남도: ['아산시'] } });
    const parts = { sido: '44', sigungu: '131', sigunguCd: '44131', bjdongCd: '00000', mountain: false, bun: 1, ji: 0 };
    expect(await cyberAddrOf(parts, '충청남도 천안시 동남구 가나면 다라리 1')).toBeNull();
  });
});

describe('배전 여유 줄', () => {
  it('화면의 칸 이름을 개방포털 줄로 — 변전소 코드를 남긴다', async () => {
    const { cyberRowsOf } = await load();
    const [r] = cyberRowsOf({ resultList: [distRow('X001', '300')] });
    expect(r).toMatchObject({ substation: '가*', transformer: '1', feeder: '나다', code: 'X001', spareKw: 300 });
    expect(r.layers.substation).toEqual({ spareKw: 1000, acceptedKw: 9000, limitKw: 10000 });
    expect(cyberRowsOf({})).toEqual([]);
  });
});

describe('송전망 여유', () => {
  it('같은 코드가 두 줄이면 작은 쪽 · 숫자가 아니면 뺀다', async () => {
    const { transmissionOf } = await load();
    const m = transmissionOf({
      resultList: [
        { pspwpmngno: 'X001', pssminovplscpct: '230' },
        { pspwpmngno: 'X001', pssminovplscpct: '0' },
        { pspwpmngno: 'X002', pssminovplscpct: null },
        { pspwpmngno: 'X003', pssminovplscpct: '1,200' },
      ],
    });
    expect([...m]).toEqual([['X001', 0], ['X003', 1200]]);
  });

  it('지금 코드로 묻고, 필지번호가 옛 코드면 그 뒤에 생긴 구를 차례로', async () => {
    const { transmissionCodes } = await load();
    const codes = (sido: string, sgg: string) => transmissionCodes(sido, sgg).map((c) => c.sido + c.sigungu);
    expect(codes('44', '131')).toEqual(['44131']);
    expect(codes('41', '590')).toEqual(['41590', '41591', '41593', '41595', '41597']);
  });

  it('올해부터 거꾸로 — 처음 줄이 오는 해를 쓴다', async () => {
    const { transmissionIn } = await load();
    const { asked } = serve({ trans: { '44131/2025': [{ pspwpmngno: 'X001', pssminovplscpct: '0' }] } });
    const t = await transmissionIn('44', '131', new Date('2026-12-11T00:00:00+09:00'));
    expect(t?.year).toBe('2025');
    expect(asked).toEqual(['trans:44131/2026', 'trans:44131/2025']);
  });

  it('그 시군구에 없는 변전소는 같은 시도의 다른 시군구에서 — 다 찾으면 멈춘다 · 끝내 없으면 null · 코드 없는 줄은 그대로', async () => {
    const { withTransmission } = await load();
    const now = new Date('2026-12-11T00:00:00+09:00');
    const { asked } = serve({
      trans: {
        '44131/2026': [{ pspwpmngno: 'X001', pssminovplscpct: '0' }],
        '44200/2026': [{ pspwpmngno: 'X002', pssminovplscpct: '265' }],
      },
      sigungus: { '44': ['131', '133', '150', '200', '230', '250', '270'] },
    });
    const base = { substation: '가*', transformer: '1', feeder: '나다', spareKw: 1, layers: { substation: { spareKw: 1, acceptedKw: 0, limitKw: 1 }, transformer: { spareKw: 1, acceptedKw: 0, limitKw: 1 }, feeder: { spareKw: 1, acceptedKw: 0, limitKw: 1 } } };
    const rows = await withTransmission([{ ...base, code: 'X001' }, { ...base, code: 'X002' }, base], '44', '131', now);
    expect(rows.map((r) => r.transmission)).toEqual([{ mw: 0, year: '2026' }, { mw: 265, year: '2026' }, undefined]);
    // 133 · 150 · 200 · 230 (네 곳씩) 에서 다 찾아 250 · 270 은 묻지 않는다
    expect(asked.filter((a) => a.startsWith('trans:') && a.endsWith('/2026'))).toEqual([
      'trans:44131/2026', 'trans:44133/2026', 'trans:44150/2026', 'trans:44200/2026', 'trans:44230/2026',
    ]);
    const missing = await withTransmission([{ ...base, code: 'X009' }], '44', '131', now);
    expect(missing[0].transmission).toBeNull();
  });

  it('크론 — 배전 줄과 송전망 목록이 둘 다 와야 된다 · 안 되면 마지막 까닭', async () => {
    const { probeCyber, CYBER_PROBE } = await load();
    serve({
      dist: { [CYBER_PROBE.addr.jibun]: [distRow('X001', '0')] },
      trans: { [`${CYBER_PROBE.trans.sido}${CYBER_PROBE.trans.sigungu}/${new Date().getFullYear()}`]: [{ pspwpmngno: 'X001', pssminovplscpct: '0' }] },
    });
    expect(await probeCyber(1, 0)).toEqual({ rows: 2 });
    vi.stubGlobal('fetch', async () => new Response('<html><title>503 Service Unavailable</title></html>', { status: 503 }));
    const r = await probeCyber(2, 0);
    expect('error' in r && String(r.error)).toMatch(/HTTP 503/);
  });
});

/* 개방포털이 안 될 때의 차례 — 그 번지 → 둘레 필지(기록 번지만) → 같은 동의 본번이 가까운 기록 번지 */
const sq = (x: number, y: number, s = 0.0003): PolygonCoords => [[[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]]];
const parcel = (pnu: string, addr: string, x: number) => ({ properties: { pnu, addr }, geometry: { type: 'Polygon', coordinates: sq(x, 36.77) } });
const ADDR = '충청남도 천안시 동남구 가나면 다라리 50';
const OWN = '4413131000100500000';
const LISTS: Server = {
  si: { 충청남도: ['-기타지역', '천안시'] },
  gu: { '충청남도|천안시': ['동남구'] },
};

describe('gridNearCyber', () => {
  beforeEach(() => vi.stubEnv('VWORLD_KEY', 'v'));
  const own = [sq(127.14, 36.77)];

  it('그 번지 기록이 있으면 그것', async () => {
    const { gridNearCyber } = await load();
    const { asked } = serve({ ...LISTS, dist: { '50': [distRow('X001', '700')] } });
    const r = await gridNearCyber(OWN, ADDR, own);
    expect(r).toMatchObject({ via: null, rows: [{ code: 'X001', spareKw: 700 }] });
    expect(asked).toEqual(['dist:50']);
  });

  it('없으면 둘레 필지 — 그 동의 기록 번지 목록에 있는 것만 묻는다', async () => {
    const { gridNearCyber } = await load();
    const { asked } = serve({
      ...LISTS,
      jibuns: { '가나면|다라리': ['52', '90'] },
      parcels: [
        parcel('4413131000100510000', '충청남도 천안시 동남구 가나면 다라리 51', 127.1403), // 가장 가깝지만 기록 없음
        parcel('4413131000100520000', '충청남도 천안시 동남구 가나면 다라리 52', 127.1406),
      ],
      dist: { '52': [distRow('X001', '400')] },
    });
    const r = await gridNearCyber(OWN, ADDR, own);
    expect(r.via).toMatchObject({ kind: 'neighbor', address: '충청남도 천안시 동남구 가나면 다라리 52' });
    expect(asked).toEqual(['dist:50', 'dist:52']);
  });

  it('둘레에도 없으면 같은 동에서 본번이 가까운 기록 번지 몇 곳의 선로를 모은다(같은 선로는 한 번)', async () => {
    const { gridNearCyber } = await load();
    const { CYBER_DONG_TRIES } = await import('@/lib/solar/grid');
    const { asked } = serve({
      ...LISTS,
      jibuns: { '가나면|다라리': ['900', '48', '55-1', '60', '45', '1', '300', '산 7'] },
      dist: { '48': [distRow('X001', '400')], '55-1': [distRow('X001', '400')], '60': [distRow('X002', '0')] },
    });
    const r = await gridNearCyber(OWN, ADDR, own);
    expect(r.via).toEqual({ kind: 'dong', dong: '가나면 다라리' });
    expect(r.rows.map((x) => x.code)).toEqual(['X001', 'X002']);
    expect(asked.filter((a) => a.startsWith('dist:')).slice(1)).toHaveLength(CYBER_DONG_TRIES);
    expect(asked.slice(1, 3)).toEqual(['dist:48', 'dist:55-1']);
  });

  it('대표가 아닌 필지는 제 번지만', async () => {
    const { gridNearCyber } = await load();
    const { asked } = serve({ ...LISTS, jibuns: { '가나면|다라리': ['48'] }, dist: { '48': [distRow('X001', '400')] } });
    expect(await gridNearCyber(OWN, ADDR, own, true)).toEqual({ rows: [], via: null });
    expect(asked).toEqual(['dist:50']);
  });
});
