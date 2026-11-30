/**
 * 서류가 이 현장의 것인가 — 서류에 적힌 이름 · 주소를 콘솔의 현장명 · 주소와 견준다. [순수]
 *
 * 현대엔지니어링 설치승인서 검증(lib/hec-approval, 2026-11-06)에서 떼었다 — 기설치 증빙 대조(lib/preinstall-check, 2026-11-30
 * 한백 「실제 설치이력 파일 내용과 증빙이 하나하나 다 일치하는지」)가 같은 물음을 한다: 그 계약서 · 점검확인서가 이 단지의 것인가.
 *
 * ★다른 현장이라고 하는 것은 길도 이름도 다르고 둘 다 도로명 주소일 때뿐이다★ — 서류는 현장명을 콘솔과 다르게 적는 일이 흔하고
 * (콘솔 「경기 용인 라미드에이치엠(스윙쉐프동백)」 ↔ 승인서 「라온705」), ★아파트 단지는 동마다 건물번호가 달라★ 번호로 가르면
 * 같은 현장을 막는다(운영 2026-11-06 「삼흥로88번길 10」 ↔ 「삼흥로 88번길 8」 · 「승학길 90」 ↔ 「승학길 88」 · 두 길에 걸친 단지
 * 「영천고2길 42」 ↔ 「문화새길 39」 — 이름은 둘 다 「문화아파트」). 그래서 같은 길(번호 빼고) · 같은 지번 · 이름 낱말 하나가 같으면
 * 이 현장이다. 한쪽이 지번이거나 비었으면 가리지 못한 것이다(unknown).
 */
import { roadKeyOf } from './parking-check';
import { regionPartsOf } from './region';

/** 빈칸 · 줄바꿈을 걷은 글자 — 「삼흥로 88번길 8」과 「삼흥로88번길 8」이 같아진다 */
export const squash = (s: string) => s.normalize('NFC').replace(/\s+/g, '');

/** 콘솔의 그 현장 */
export interface SiteRef {
  name: string;
  addr: string | null;
}

/** 서류에서 읽은 것 — 이름 · 주소(못 읽었으면 null), 그 쪽의 글자 전부(있으면 거기서도 찾는다) */
export interface SiteRead {
  name: string | null;
  addr: string | null;
  text?: string | null;
}

/** 글자 안에 도로명 열쇠가 있는가 — 「제중로 77」이 「제중로 771」에 걸리지 않게 번호 뒤를 본다 */
function hasRoadKey(hay: string, key: string): boolean {
  const h = squash(hay);
  const k = squash(key);
  for (let i = h.indexOf(k); i >= 0; i = h.indexOf(k, i + 1)) {
    if (!/[0-9-]/.test(h[i + k.length] ?? '')) return true;
  }
  return false;
}

/**
 * 지번 열쇠 — 「상모동 76-1」 · 「모현동1가 142-2」(마지막 동 · 리 · 가 + 번지). 도로명이 없는 주소끼리 같은 곳인지 볼 때만 쓴다 —
 * 맞으면 이 현장이고, 달라도 다르다고 하지 않는다(지번은 쓰는 꼴이 갈려 다르다고 단정하지 않는다).
 */
function jibunKeyOf(addr: string | null | undefined): string | null {
  if (!addr) return null;
  const all = [...squash(addr.replace(/\([^)]*\)/g, ' ')).matchAll(/([가-힣0-9]*[가-힣](?:동|리|가))(산?\d+(?:-\d+)?)/g)];
  const m = all.at(-1);
  return m ? `${m[1]}${m[2]}` : null;
}

/** 도로 이름 — 도로명 열쇠의 번호 앞(「삼흥로88번길 10」 → 「삼흥로88번길」) */
const roadOf = (addr: string | null | undefined): string | null => {
  const key = roadKeyOf(addr);
  return key ? squash(key.slice(0, key.lastIndexOf(' '))) : null;
};

/**
 * 같은 길인가 — 번호는 안 본다(단지는 동마다 건물번호가 다르다). 「삼흥로 88번길」을 띄어 쓰면 열쇠가 「88번길」만 잡혀
 * 끝이 같으면 같은 길로 본다(세 글자부터).
 */
function sameRoad(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short === long || (short.length >= 3 && long.endsWith(short));
}

/** 이름 낱말에서 걷는 말 — 어느 현장에나 붙어 이름을 가르지 못한다 */
const GENERIC = /아파트|입주자대표회의|입대의|관리사무소|관리단|자치운영회|주식회사|\(주\)|㈜|^상가$|^apt$/gi;

/**
 * 이름의 낱말 — 지역(콘솔이 이름 앞에 붙인 「경북 포항」 · lib/region regionPartsOf) · 괄호 · 흔한 말을 걷고 두 글자부터.
 * 「경북 영천 문화아파트」 → 「문화」 · 「주안 태평아파트」 → 「주안」 「태평」
 */
function nameWords(name: string, region: ReadonlySet<string>): string[] {
  return name.normalize('NFC').replace(/\([^)]*\)/g, ' ').split(/[\s,·]+/)
    .filter((t) => t && !region.has(t))
    .map((t) => t.replace(GENERIC, ''))
    .filter((t) => t.length >= 2);
}

/** 서류의 이름이 콘솔 현장명과 같은 곳을 가리키는가 — 낱말 하나가 같거나(두 글자부터), 한쪽이 다른 쪽을 품으면(세 글자부터) */
function sameName(site: SiteRef, other: string | null): boolean {
  if (!other) return false;
  const region = new Set(regionPartsOf(site.addr));
  const a = nameWords(other, region);
  const c = nameWords(site.name, region);
  return a.some((x) => c.some((y) => x === y || (Math.min(x.length, y.length) >= 3 && (x.includes(y) || y.includes(x)))));
}

/** 서류의 이름을 못 읽었을 때 — 콘솔 이름의 낱말(세 글자부터)이 그 쪽 글자에 있는가 */
function nameInText(site: SiteRef, text: string | null | undefined): boolean {
  if (!text) return false;
  const t = squash(text);
  return nameWords(site.name, new Set(regionPartsOf(site.addr))).some((w) => w.length >= 3 && t.includes(w));
}

/**
 * 이 현장의 서류인가 — same 이 현장 · other 다른 현장(길도 이름도 다르고 둘 다 도로명) · unknown 가리지 못함.
 */
export function siteMatchOf(site: SiteRef, read: SiteRead): 'same' | 'other' | 'unknown' {
  const siteKey = roadKeyOf(site.addr);
  const hay = [read.addr, read.text].filter(Boolean).join('\n');
  const jibun = jibunKeyOf(site.addr);
  const addrHit = (siteKey !== null && hasRoadKey(hay, siteKey))
    || sameRoad(roadOf(site.addr), roadOf(read.addr))
    || (jibun !== null && jibun === jibunKeyOf(read.addr));
  const nameHit = sameName(site, read.name) || (read.name === null && nameInText(site, read.text));
  if (addrHit || nameHit) return 'same';
  return siteKey !== null && roadKeyOf(read.addr) !== null ? 'other' : 'unknown';
}
