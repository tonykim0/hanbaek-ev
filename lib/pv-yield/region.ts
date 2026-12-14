/**
 * 태양광 발전시간 — 지역 판정(5.1) · 기준 발전시간 h_base(5.2) · 방위 정규화.
 * 주소의 시도 · 시군구 이름으로 가르고(카카오 주소는 「경기 수원시 장안구 …」처럼 짧은 시도 이름), 법정동코드가 있으면 시도를 맞춰 본다.
 */
import type { PvData } from './data';
import type { Band, RegionMatch } from './types';

/** γ 를 −180 ≤ γ < 180 으로(화면은 −180 을 180 으로 적는다) */
export const normalizeAzimuth = (deg: number): number => (((deg + 180) % 360) + 360) % 360 - 180;
/** 나침반(북 0 · 동 90 · 남 180 · 서 270) → γ */
export const compassToAzimuth = (compassDeg: number): number => normalizeAzimuth(compassDeg - 180);

/** 시도 이름을 짧게(5.1) */
const SIDO_NAMES: Record<string, string> = {
  서울특별시: '서울', 서울시: '서울', 서울: '서울',
  부산광역시: '부산', 부산: '부산', 대구광역시: '대구', 대구: '대구', 인천광역시: '인천', 인천: '인천',
  광주광역시: '광주', 광주: '광주', 대전광역시: '대전', 대전: '대전', 울산광역시: '울산', 울산: '울산',
  세종특별자치시: '세종', 세종시: '세종', 세종: '세종',
  경기도: '경기', 경기: '경기', 강원특별자치도: '강원', 강원도: '강원', 강원: '강원',
  충청북도: '충북', 충북: '충북', 충청남도: '충남', 충남: '충남',
  전북특별자치도: '전북', 전라북도: '전북', 전북: '전북', 전라남도: '전남', 전남: '전남',
  경상북도: '경북', 경북: '경북', 경상남도: '경남', 경남: '경남',
  제주특별자치도: '제주', 제주도: '제주', 제주: '제주',
};
/** 법정동코드 앞 두 자리(강원 42 → 51 · 전북 45 → 52 는 옛 · 새 코드 둘 다) */
const SIDO_CODES: Record<string, string> = {
  '11': '서울', '26': '부산', '27': '대구', '28': '인천', '29': '광주', '30': '대전', '31': '울산', '36': '세종',
  '41': '경기', '42': '강원', '51': '강원', '43': '충북', '44': '충남', '45': '전북', '52': '전북',
  '46': '전남', '47': '경북', '48': '경남', '50': '제주',
};
/** 경기북부(5.1) — 나머지 경기는 남부 */
export const GG_NORTH = ['고양시', '남양주시', '파주시', '의정부시', '양주시', '구리시', '포천시', '동두천시', '가평군', '연천군'];

/** 권역(5.4) — 제주 J, 그 밖은 부지 위도와 가장 가까운 N · C · S */
export const BAND_LAT: Record<Band, number> = { N: 37.85, C: 36.35, S: 35.16, J: 33.4 };
export function bandOf(sido: string, lat: number): Band {
  if (sido === '제주') return 'J';
  const cand: Band[] = ['N', 'C', 'S'];
  return cand.reduce((a, b) => (Math.abs(BAND_LAT[b] - lat) < Math.abs(BAND_LAT[a] - lat) ? b : a));
}

export interface RegionInput { lat: number; lon: number; address?: string; legalDongCode?: string }

/** 국내 좌표인가(제주 · 울릉 · 독도 포함 대략의 상자) */
export const inKorea = (lat: number, lon: number) => lat >= 32.8 && lat <= 38.9 && lon >= 124.0 && lon <= 132.0;

/** 주소 글 → 시도 · 시군구(일반구가 있는 시는 시만 · 세종은 읍면동) */
export function namesOf(address: string): { sido?: string; sigungu?: string } {
  const t = address.replace(/\(.*?\)/g, ' ').trim().split(/\s+/).filter(Boolean);
  const sido = t[0] ? SIDO_NAMES[t[0]] : undefined;
  if (!sido) return {};
  const second = t[1];
  if (!second) return { sido };
  if (sido === '세종') return /[읍면동]$/.test(second) ? { sido, sigungu: second } : { sido };
  if (sido === '대구' && second === '군위군') return { sido: '경북', sigungu: '군위군' };
  if (/[시군구]$/.test(second)) return { sido, sigungu: second };
  return { sido };
}

const dist2 = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  (a.lat - b.lat) ** 2 + ((a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180)) ** 2;

/** 지역 판정(5.1) + h_base 의 출처(5.2) */
export function resolveRegion(d: PvData, input: RegionInput): RegionMatch {
  if (!inKorea(input.lat, input.lon)) throw new Error('국내 좌표만 지원');
  const warnings: string[] = [];
  let { sido, sigungu } = input.address ? namesOf(input.address) : ({} as { sido?: string; sigungu?: string });
  const code = input.legalDongCode?.replace(/\D/g, '');
  if (code && code.length >= 2) {
    const bySido = SIDO_CODES[code.slice(0, 2)];
    if (bySido && sido && bySido !== sido && !(sido === '경북' && sigungu === '군위군')) {
      warnings.push(`주소의 시도(${sido})와 법정동코드의 시도(${bySido})가 다릅니다 — 법정동코드 기준`);
      sido = bySido;
      sigungu = undefined;
    } else if (bySido && !sido) sido = bySido;
  }
  let source: RegionMatch['source'] = 'sido';
  if (!sido) {
    const nearest = Object.entries(d.points)
      .filter(([name]) => name !== '경기')
      .reduce((a, b) => (dist2(b[1], input) < dist2(a[1], input) ? b : a));
    const name = nearest[0];
    sido = name.startsWith('경기') ? '경기' : name;
    warnings.push(`지역 판정 실패 — 가장 가까운 대표점(${name}) 기준`);
    source = 'nearest';
    sigungu = undefined;
    const subregion = name === '경기북부' ? '경기북부' : name.startsWith('경기') ? '경기남부' : undefined;
    return withHours(d, { sido, subregion, lutRegion: subregion ?? sido, band: bandOf(sido, input.lat), source, warnings });
  }
  let subregion: RegionMatch['subregion'];
  if (sido === '경기') {
    if (sigungu) subregion = GG_NORTH.includes(sigungu) ? '경기북부' : '경기남부';
    else {
      subregion = dist2(d.points['경기북부'], input) < dist2(d.points['경기남부'], input) ? '경기북부' : '경기남부';
      warnings.push(`경기 시군 미상 — 좌표로 ${subregion}`);
    }
  }
  return withHours(d, { sido, subregion, sigungu, lutRegion: subregion ?? sido, band: bandOf(sido, input.lat), source, warnings });
}

/** h_base 를 어디서 가져올지 정하고 경고를 단다(5.2) */
function withHours(d: PvData, r: RegionMatch): RegionMatch {
  const sidoRow = d.hours.find((h) => h.level === 'sido' && h.sido === r.sido);
  if (!sidoRow) throw new Error(`시도 ${r.sido} 의 기준 발전시간이 없습니다`);
  const fallback: RegionMatch['source'] = r.source === 'nearest' ? 'nearest' : r.subregion ? 'subregion' : sidoRow.note === 'SIDO_AGG_MISMATCH' ? 'sido-avg' : 'sido';
  if (!r.sigungu || r.source === 'nearest') return { ...r, source: fallback };
  const row = d.hours.find((h) => h.level === 'sigungu' && h.sido === r.sido && h.sigungu === r.sigungu);
  if (!row) return { ...r, source: fallback };
  if (row.note) {
    return { ...r, source: fallback, warnings: [...r.warnings, `${r.sigungu} 이용률이 튀는 값(${row.note}) — ${fallback === 'subregion' ? r.subregion : fallback === 'sido-avg' ? `${r.sido} 시군구 평균` : r.sido} 기준`] };
  }
  return { ...r, source: 'sigungu' };
}

/** 기준 발전시간 h_base(정남 15° · 설계값, 5.2) */
export function getBaseHours(d: PvData, r: RegionMatch): number {
  const hours = d.hours;
  if (r.source === 'sigungu') {
    const row = hours.find((h) => h.level === 'sigungu' && h.sido === r.sido && h.sigungu === r.sigungu);
    if (row) return row.h15;
  }
  if (r.subregion) {
    const row = hours.find((h) => h.level === 'subregion' && h.sigungu === r.subregion);
    if (row) return row.h15;
  }
  const sidoRow = hours.find((h) => h.level === 'sido' && h.sido === r.sido);
  if (!sidoRow) throw new Error(`시도 ${r.sido} 의 기준 발전시간이 없습니다`);
  if (sidoRow.note === 'SIDO_AGG_MISMATCH') {
    const rows = hours.filter((h) => h.level === 'sigungu' && h.sido === r.sido && !h.note);
    if (rows.length) return rows.reduce((s, h) => s + h.h15, 0) / rows.length;
  }
  return sidoRow.h15;
}
