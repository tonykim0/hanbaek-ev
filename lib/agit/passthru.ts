/**
 * 플러그링크 패스스루 집행 글 — 매달 아지트 열린구매에 올리는 「[긴급] 플러그링크 YYYY년 M월 패스스루 집행」 긴급구매요청 글 하나를 한백이 넘긴
 * 한백사업내역리스트 엑셀로 짓는다. [순수 — 엑셀을 칸으로 읽는 것은 lib/agit/passthru-read]
 * (한백 2026-11-28 「[긴급] 플러그링크 2026년 10월 패스스루 집행 이것도 주기적으로 올리는데」 → 「차수와 지급품목은 … 한백사업내역리스트 …
 *  지급해야할 건수들은 매입내역에 있고 우리가 받아야할건 … 총 매출(원도급사기준) 노랑색 하이라이트되어있는 부분이야. 알림 시점은 매월 25일 필요.
 *  지금은 정기지급일만해」)
 *
 * 무엇인가: 플러그링크 Mother EPC 25년 환경부 사업에서 한백은 원도급사(플러그링크)에게 기성을 받아 하도급사에게 그대로 내려준다(패스스루).
 * 달마다 한 차(HB30차 = 26년 10월 · HB31차 = 26년 11월). 받는 돈은 EPC사업내역리스트의 그 차수 줄 「잔금 세금계산서」(Y — 3행 SUBTOTAL 이
 * 노랑) 합, 내려줄 돈은 매입내역의 그 차수 줄(HB31차 · HB31차_1 …)이다. ★매입내역의 거래처 「한백」 줄은 뺀다★ — 한백이 직접 시공한 현장의
 * 몫이라 나가는 돈이 아니다(10월 글: 매입내역 HB30차 줄 중 하도급사 두 곳의 줄만 「한백 → 하도급사 총」으로 섰다).
 * 숫자는 10월 글과 원 단위까지 맞췄다(30차의 받을 돈 · 지급 · 부가세 포함 셋 — 값은 저장소에 적지 않는다). EPC 의 그 차수 「금회기성」(AB) 합은
 * 매입내역의 그 차수 합(한백 줄 포함)과 같다 — 다르면 엑셀이 덜 맞춰진 것이라 짚는다(막지는 않는다).
 *
 * ★모양은 한백의 26년 10월 29일 글(HB30차) 그대로다★ — 그 글의 HTML 뼈대(h1 · 상자 · h2 · 굵게 · 그림 · cc 멘션)를 줄마다 견줬다:
 *   # [긴급] 플러그링크 2026년 10월 패스스루 집행 [#긴급구매요청](찾기 고리)
 *   > *지급 요청일: [긴급] 2026. 10. 30 (금요일)*
 *   # 1. 배경 · - 공사명 : 플러그링크 마더EPC HB30차 (패스스루) 집행
 *   # 2. 2026년 10월 패스스루 (부가세 전) · > *(플러그링크 → 한백)* · *- … 입금 예정* · *- 총 …원* · 빈 줄 · *(한백 → 하도급사)* · *- … 지급 필요* · *- 총 …원*
 *   ## 청구금액: · *부가세 전 …원* · *부가세 포함 …원* · 엑셀 캡처
 *   # *4. 긴급사유 기재* · > 플러그링크와 합의된 지급일에 지급하기 위함
 *   # *5. 미지급시 예상되는 피해 및 영향* · > 같은 줄
 *   cc @@team.finance
 * 번호에 3 이 없는 것도 그 글 그대로다. 첨부 zip 은 「HB30차 (패스스루)_26년 10월.zip」 — 구매요청간소화 엑셀(열린구매 글과 같은 틀)과 하도급사
 * 세금계산서. 그 글은 재무팀이 물어 공사하도급계약 · 기성산출물 PDF 를 나중에 따로 붙였다 — 여기서는 한백이 넘긴 증빙을 다 zip 에 넣는다.
 *
 * ★금액 · 계좌는 엑셀에서 콘솔이 읽는다 — 정산 담당이 옮겨 적지 않는다★(열린구매 · 위탁운영수수료 글과 같은 원칙). 지급일은 매입내역 「지급일」
 * (L) · ★입금 예정일은 「매출수금매입내역_총괄」 시트의 그 차 「수금일자」★(ledgerInDateOf — 11-28 시험에서 찾았다: HB30 의 수금일자가 10월
 * 글의 입금 예정일과 같았고, 파일을 만든 날(11/19)에 HB31 은 앞날(11/26)이 적혀 있었다). 한백이 다른 날을 말하면 그 날이 이긴다
 * (lib/agit/passthru-run) · 시트에도 없으면 「입금 예정일 미정」(지어내지 않는다).
 *
 * ★하도급사 세금계산서와 맞춰 본다 — 엑셀의 줄은 세금계산서를 따른다★(한백 2026-11-29 「세금계산서 내역과 엑셀이 일치해야해. 세금계산서에 잇는
 * 내역들은 엑셀에 있는 모든 항목들을 합친걸수도있어 … 엑셀에 올라가는 정보도 수정해줘야해」 — passthruInvoiceRowsOf). 11월(HB31차)에 한 하도급사가
 * 매입내역 두 줄(준공 · 하자보수비)을 세금계산서 한 장으로 끊었는데 엑셀이 두 줄로 나가, 한백이 원본 엑셀의 두 줄을 「준공+하자보수비」 한 줄로
 * 손으로 합쳤다. 이제 세금계산서마다 엑셀 한 줄이다: 공급가액 · 세액은 세금계산서 값, 내용 칸은 맡은 매입내역 줄의 구분을 이은 것
 * (「HB31차_준공+하자보수비」), 계좌는 그 줄의 것. 거래처마다 세금계산서 공급가액 합 = 매입내역 줄의 공급가 합이어야 하고, 하나라도 어긋나면
 * 짓지 않는다(세금계산서 없는 거래처 · 매입내역에 없는 공급자 · 공급받는자가 한백이 아님 · 합이 다름 · 세액이 10원 넘게 다름).
 * ★회수 줄은 이 글에 넣지 않는다★(한백 2026-12-23 「회수 되는건 앞으로 패스스루 정기 지급글에는 포함시키지 마」) — 매입내역의 공급가 · EPC 의
 * 잔금 세금계산서나 금회기성이 마이너스인 줄(사업취소 회수 등)은 지급 줄 · 받을 돈 · 금회기성 견줌에서 빼고 무엇을 뺐는지 짚는다. 소계는 엑셀이
 * 회수까지 더한 것이라 모든 줄로 견준다. 회수 글은 한백이 손으로 쓴다.
 *
 * ★실제 금액 · 계좌 · 거래처는 공개 저장소에 적지 않는다★ — 시험은 지어낸 값이다.
 */
import { won } from '@/lib/format';
import { businessDayOnOrBefore, dayLabel, WEEKDAYS, weekdayOf } from '@/lib/business-days';
import type { RemindPlan } from '@/lib/agents/open-purchase';
import { AGIT_CC, AGIT_IMAGE_ALT, AGIT_IMAGE_SLOT, AGIT_PASSTHRU_KIND, AGIT_URGENT_TAG, safeName, type AgitPostText } from './post';
import type { TaxInvoiceRead } from './fee';
import type { PurchaseSheet } from './purchase-xlsx';

/** 엑셀 칸 하나의 값 — 글자 또는 숫자(날짜는 엑셀의 날 수) */
export type Cell = string | number;
/** 시트의 한 행 — 열 글자 → 값 */
export interface SheetRow {
  r: number;
  c: Record<string, Cell>;
}
/** 한백사업내역리스트에서 쓰는 시트 */
export interface PassthruBook {
  /** 「매입내역」 — 차수별 지급 줄 */
  purchase: SheetRow[];
  /** 「EPC사업내역리스트」 — 현장별 기성 · 세금계산서 */
  epc: SheetRow[];
  /** 「매출수금매입내역_총괄」 — 차수별 매출 · 수금 · 매입. 입금 예정일(수금일자)만 읽는다 · 없어도 짓는다(입금 예정일 미정) */
  ledger?: SheetRow[];
}

/** 넘긴 파일 — 정산 담당 대화에 한백이 올린 것(우리 Blob 의 agent-files/…) */
export interface PassthruFile {
  url: string;
  name: string;
}

/** 한백 → 하도급사 한 줄 — 엑셀(하도급 지급요청)의 한 줄. 엑셀에서 읽을 때는 매입내역의 한 행, 세금계산서와 맞춘 뒤에는 세금계산서 한 장 */
export interface PassthruPayRow {
  /** 엑셀 내용 칸 — 「HB31차_준공」(차수 · 매입내역 「구분」) · 여러 줄을 합친 세금계산서면 「HB31차_준공+하자보수비」 */
  label: string;
  /** 거래처 */
  org: string;
  /** 구분 — 준공 · 하자보수비 · 추가공사비 … (합친 줄이면 「준공+하자보수비」) */
  what: string;
  supply: number;
  vat: number;
  bank: string | null;
  account: string | null;
  holder: string | null;
  /** 매입내역의 행 — 합친 줄이면 여럿(11-29 전에 지은 재료에는 없다) */
  lines?: number[];
}

/** 대조를 거친 하도급사 세금계산서 한 장 — 엑셀의 한 줄이 이 한 장이다(agit_posts.passthru.invoices) */
export interface PassthruInvoice {
  file: PassthruFile;
  /** 공급자 상호 — 세금계산서 그대로 */
  supplier: string;
  /** 작성일자 */
  issued: string | null;
  supply: number;
  vat: number;
  total: number;
  /** 맞춘 매입내역의 행 */
  lines: number[];
}

/** 세금계산서 한 장과 읽은 것(lib/agit/fee-read) */
export interface PassthruInvoiceRead {
  file: PassthruFile;
  read: TaxInvoiceRead;
}

/** 패스스루 글의 재료 — agit_posts.passthru(migrations/0141). 승인 때 이것으로 다시 지어 본 글과 견준다 */
export interface AgitPassthruInput {
  /** 차수 — HB31차면 31 */
  round: number;
  /** 그 차의 달 'YYYY-MM' — EPC 「해당년도」 · 「해당월」(글의 「2026년 11월 패스스루」) */
  month: string;
  /** 플러그링크 → 한백(부가세 전) — EPC 그 차수 줄의 「잔금 세금계산서」 합 */
  receive: number;
  /** 플러그링크 입금 예정일 YYYY-MM-DD — 한백이 말한 날, 아니면 엑셀 총괄 시트의 그 차 「수금일자」(둘 다 없으면 null — 「미정」) */
  inDate: string | null;
  /** 한백 → 하도급사 — 세금계산서마다 한 줄(passthruInvoiceRowsOf). 11-29 전에 지은 재료는 매입내역 그 차수 줄(한백 줄 빼고) 그대로다 */
  rows: PassthruPayRow[];
  /** 넘긴 한백사업내역리스트 — 재료의 출처(zip 에는 안 든다 — 차수 전부 · 한백 계좌까지 든 내부 장부다) */
  sheet: PassthruFile;
  /** 맞춰 본 하도급사 세금계산서 — rows 와 같은 차례 · zip 에 든다(11-29 전에 지은 재료에는 없다 — 세금계산서도 attach 에 있었다) */
  invoices?: PassthruInvoice[];
  /** 넘긴 그 밖의 증빙 — 공사하도급계약 · 기성산출물(zip 에 그대로 든다) */
  attach: PassthruFile[];
}

/** 엑셀에서 읽은 것 — 재료(파일 빼고)와 지급일 · 짚을 것 */
export interface PassthruRead {
  round: number;
  month: string;
  receive: number;
  rows: PassthruPayRow[];
  /** 매입내역 「지급일」 — 그 차수 줄에 적힌 하나(없으면 null — 한백이 말해야 한다) */
  payDate: string | null;
  /** 플러그링크 입금 예정일 — 총괄 시트의 그 차 「수금일자」(시트 · 줄 · 날이 없으면 null) */
  inDate: string | null;
  /** 뺀 한백 줄의 공급가 합 · 줄 수(참고 — 글에 안 든다) */
  own: { supply: number; rows: number };
  /** 막지 않고 짚을 것 — 계좌를 다른 줄에서 빌림 · 계좌 없음 · EPC 금회기성 합과 다름 */
  notes: string[];
}

const HANBAEK = '한백';
/** 긴급사유 · 미지급 영향 — 10월 글까지 같은 한 줄 */
export const PASSTHRU_URGENT_REASON = '플러그링크와 합의된 지급일에 지급하기 위함';
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** 매입내역의 열 — 머리 줄이 공급가 · 부가세 · 합계금액 셋뿐이라 자리로 읽고, 그 셋으로 모양이 그대로인지 본다 */
const P = { round: 'B', org: 'C', what: 'D', supply: 'E', vat: 'F', total: 'G', bank: 'H', account: 'I', holder: 'J', payDate: 'L' } as const;
/** EPC사업내역리스트에서 찾는 머리(빈칸을 걷고 견준다) — 「금회기성」은 둘(하도급 · 매입)이라 앞의 것 */
const EPC_HEAD = { year: '해당년도', month: '해당월', round: '차수', sub: '하도급사', receive: '잔금세금계산서', gross: '금회기성' } as const;
/** 없어도 읽는 머리 — 「구분」(준공 · 정산 · 하자보수비 …). 회수 줄을 가를 때 본다 */
const EPC_WHAT = '구분';
/** EPC 「구분」의 준공 — 이 줄은 잔금이 마이너스라도 회수가 아니다(아래 isBack) */
const EPC_DONE = '준공';

const pad = (n: number): string => String(n).padStart(2, '0');
const text = (v: Cell | undefined): string => (v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim());
/** 상호에서 회사 꼴 · 빈칸을 걷는다 — 「㈜한백」 · 「한백 」 · 세금계산서의 「주식회사 가나전기」 = 매입내역의 「가나전기」 */
const bareName = (s: string): string => s.replace(/주식회사|유한회사|\(주\)|\(유\)|㈜|㈲|\s/g, '');
/** 숫자 칸 — 엑셀의 떠도는 소수 자리(부가세가 소수 한 자리로 저장된 칸)는 원 단위로. 빈칸 · 글자는 null */
function numOf(v: Cell | undefined): number | null {
  if (v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[,\s원]/g, ''));
  return Number.isFinite(n) ? Math.round(n) : null;
}

/** 엑셀의 날짜 — 날 수(1900 체계 · 25569 = 1970-01-01) 또는 「2026-11-27」 · 「2026.11.27」 글. 못 읽으면 null */
export function excelDayOf(v: Cell | undefined): string | null {
  if (typeof v === 'number') {
    if (v < 20000 || v > 80000) return null;
    return new Date(Math.round((v - 25569) * 86_400_000)).toISOString().slice(0, 10);
  }
  const m = /^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?$/.exec(text(v));
  return m ? `${m[1]}-${pad(Number(m[2]))}-${pad(Number(m[3]))}` : null;
}

/** 매입내역의 차수 칸 → 차 번호 — 「HB31차」 · 「HB31차_1」 → 31. 소계(「HB31차 지급액」) · 그 밖은 null */
export function purchaseRoundOf(v: Cell | undefined): number | null {
  const m = /^HB\s*(\d+)\s*차(?:_\d+)?$/.exec(text(v));
  return m ? Number(m[1]) : null;
}
/** EPC 의 차수 칸 → 차 번호 — 「31차」 · 「31차_1」 → 31 */
const epcRoundOf = (v: Cell | undefined): number | null => {
  const m = /^(\d+)\s*차(?:_\d+)?$/.exec(text(v));
  return m ? Number(m[1]) : null;
};

/** 머리 줄에서 열 글자를 찾는다 — 없으면 던진다(엑셀 모양이 바뀌었다) */
function epcColumns(rows: readonly SheetRow[]): { head: number; col: Record<keyof typeof EPC_HEAD, string>; what: string | null } {
  for (const row of rows.slice(0, 20)) {
    const found: Partial<Record<keyof typeof EPC_HEAD, string>> = {};
    let what: string | null = null;
    for (const [letter, v] of Object.entries(row.c).sort(([a], [b]) => a.length - b.length || a.localeCompare(b))) {
      const name = text(v).replace(/\s/g, '');
      if (name === EPC_WHAT) what ??= letter;
      for (const [key, want] of Object.entries(EPC_HEAD) as Array<[keyof typeof EPC_HEAD, string]>) {
        if (name === want && !found[key]) found[key] = letter;
      }
    }
    if (found.round && found.receive) {
      const missing = (Object.keys(EPC_HEAD) as Array<keyof typeof EPC_HEAD>).filter((k) => !found[k]);
      if (missing.length) throw new Error(`EPC사업내역리스트의 머리에 ${missing.map((k) => EPC_HEAD[k]).join(' · ')} 칸이 없습니다 — 엑셀 모양이 바뀌었습니다.`);
      return { head: row.r, col: found as Record<keyof typeof EPC_HEAD, string>, what };
    }
  }
  throw new Error('EPC사업내역리스트에서 「차수」 · 「잔금 세금계산서」 머리 줄을 찾지 못했습니다 — 한백사업내역리스트 엑셀이 맞는지 봐 주세요.');
}

/** 매입내역의 머리(2행 E · F · G)가 공급가 · 부가세 · 합계금액인가 — 아니면 열 자리가 바뀐 것이라 던진다 */
function checkPurchaseHead(rows: readonly SheetRow[]): void {
  const head = rows.find((r) => text(r.c[P.supply]).replace(/\s/g, '') === '공급가');
  const ok = head && text(head.c[P.vat]).replace(/\s/g, '') === '부가세' && text(head.c[P.total]).replace(/\s/g, '') === '합계금액';
  if (!ok) throw new Error('매입내역 시트의 머리(공급가 · 부가세 · 합계금액)를 찾지 못했습니다 — 엑셀 모양이 바뀌었습니다.');
}

/** 열 글자 → 번호(A=1 · AA=27) — 한 머리 줄에서 왼쪽 · 오른쪽을 가른다 */
const colNo = (letters: string): number => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

/**
 * 총괄 시트의 그 차 「수금일자」 — 플러그링크 입금 예정일. 시트는 표 셋이 나란히 선다(「1) HB기준 매출내역」 B~N · 「2) HB기준 수금내역」
 * P~W · 「3) HB기준 매입내역」 X~). 머리 줄에서 「수금일자」를 찾고, 그 표의 「구분」은 그 왼쪽에서 가장 가까운 「구분」이다(매출내역의 「구분」
 * 둘이 더 왼쪽에 있다). 그 「구분」이 HB31(HB31차)인 줄 하나 — HB31_1 같은 정산 줄은 아니다. 시트 · 머리 · 줄 · 날이 없으면 null.
 */
export function ledgerInDateOf(rows: readonly SheetRow[] | undefined, round: number): string | null {
  if (!rows) return null;
  const want = new RegExp(`^HB\\s*${round}\\s*차?$`);
  for (const head of rows.slice(0, 20)) {
    const cells = Object.entries(head.c).map(([letter, v]) => ({ letter, name: text(v).replace(/\s/g, '') }));
    const day = cells.find((x) => x.name === '수금일자');
    if (!day) continue;
    const key = cells
      .filter((x) => x.name === '구분' && colNo(x.letter) < colNo(day.letter))
      .sort((a, b) => colNo(b.letter) - colNo(a.letter))[0];
    if (!key) return null;
    const hit = rows.find((r) => r.r > head.r && want.test(text(r.c[key.letter])));
    return hit ? excelDayOf(hit.c[day.letter]) : null;
  }
  return null;
}

/**
 * 금회기성이 매입내역과 다를 때 어느 거래처가 다른가 — 「 (거래처마다 다른 곳: 가나전기 EPC 1,000원 · 매입내역 1,200원)」. EPC 줄에 하도급사가
 * 다 적혀 있을 때만(하나라도 비면 거래처로 가를 수 없어 빈 글). 12-23 HB32차에서 한 하도급사의 매입내역 준공 줄에 다른 하도급사 몫이 더해져 있었다
 * — 합만 짚으면 어느 줄을 고칠지 엑셀을 뒤져야 했다.
 */
function grossByOrg(epc: ReadonlyArray<{ org: string; supply: number }>, purchase: ReadonlyArray<{ org: string; supply: number }>): string {
  if (epc.some((x) => !x.org)) return '';
  const sums = new Map<string, { name: string; epc: number; purchase: number }>();
  const add = (org: string, side: 'epc' | 'purchase', n: number) => {
    const key = bareName(org);
    const got = sums.get(key) ?? { name: org.trim(), epc: 0, purchase: 0 };
    got[side] += n;
    sums.set(key, got);
  };
  for (const x of epc) add(x.org, 'epc', x.supply);
  for (const x of purchase) add(x.org, 'purchase', x.supply);
  const off = [...sums.values()].filter((x) => Math.abs(x.epc - x.purchase) > 1);
  return off.length
    ? ` (거래처마다 다른 곳: ${off.map((x) => `${x.name} EPC ${won(x.epc)}원 · 매입내역 ${won(x.purchase)}원`).join(' / ')})`
    : '';
}

/** 매입내역의 차수 — 가장 큰 차(「지금」 차) */
export function latestPassthruRound(book: PassthruBook): number | null {
  const rounds = book.purchase.map((r) => purchaseRoundOf(r.c[P.round])).filter((n): n is number => n !== null);
  return rounds.length ? Math.max(...rounds) : null;
}

/**
 * 넘긴 엑셀 → 그 차의 재료. round 를 빼면 매입내역의 가장 큰 차. 틀리면 사람 말로 던진다 — 차가 없음 · 금액 셈이 안 맞음 · 지급일이 줄마다 다름 ·
 * 소계와 다름 · 받을 돈 없음 · 내려줄 줄 없음. 회수 줄(마이너스)은 빼고 읽는다(12-23 — 머리말).
 */
export function passthruReadOf(book: PassthruBook, round?: number | null): PassthruRead {
  checkPurchaseHead(book.purchase);
  const at = round ?? latestPassthruRound(book);
  if (!at) throw new Error('매입내역에서 차수(HB○○차) 줄을 찾지 못했습니다 — 한백사업내역리스트 엑셀이 맞는지 봐 주세요.');
  const tag = `HB${at}차`;

  /* 매입내역 — 그 차의 줄(HB31차 · HB31차_1 …) */
  const lines = book.purchase.filter((r) => purchaseRoundOf(r.c[P.round]) === at);
  if (lines.length === 0) throw new Error(`매입내역에 ${tag} 줄이 없습니다 — 차수를 확인해 주세요.`);
  const all = lines.map((r) => {
    const org = text(r.c[P.org]);
    const supply = numOf(r.c[P.supply]);
    const vat = numOf(r.c[P.vat]);
    const total = numOf(r.c[P.total]);
    if (!org) throw new Error(`매입내역 ${r.r}행(${tag})에 거래처가 없습니다.`);
    if (supply === null || vat === null) throw new Error(`매입내역 ${r.r}행(${org})의 공급가 · 부가세를 읽지 못했습니다.`);
    if (total !== null && Math.abs(supply + vat - total) > 1) {
      throw new Error(`매입내역 ${r.r}행(${org})의 금액이 맞지 않습니다(공급가 ${won(supply)} + 부가세 ${won(vat)} ≠ 합계 ${won(total)}).`);
    }
    return { r: r.r, org, what: text(r.c[P.what]), supply, vat, payDate: excelDayOf(r.c[P.payDate]), raw: r };
  });
  /* 소계(「HB31차 지급액」)와 견준다 — 한백 줄까지 다 더한 것 */
  const sub = book.purchase.find((r) => text(r.c[P.round]).replace(/\s/g, '') === `${tag}지급액`);
  const sum = all.reduce((s, x) => s + x.supply, 0);
  const subSupply = sub ? numOf(sub.c[P.supply]) : null;
  if (subSupply !== null && Math.abs(subSupply - sum) > 1) {
    throw new Error(`매입내역 「${tag} 지급액」(${won(subSupply)}원)과 ${tag} 줄의 합(${won(sum)}원)이 다릅니다 — 엑셀을 확인해 주세요.`);
  }
  /* ★회수 줄(공급가가 마이너스)은 이 글에 넣지 않는다★(한백 2026-12-23 「회수 되는건 앞으로 패스스루 정기 지급글에는 포함시키지 마. 그건
     제외하고 봐줘야해」 — HB32차에 다른 하도급사의 사업취소 회수 줄이 같은 차로 들어, 내려줄 돈 · 받을 돈이 다 마이너스로 읽혀 짓지 못했다).
     소계(「HB○차 지급액」)는 엑셀이 회수까지 더한 것이라 위에서 모든 줄로 견줬고, 빼는 것은 그 뒤 — 지급일 · 지급 줄 · EPC 의 받을 돈 · 금회기성
     견줌이다. 회수 글은 한백이 손으로 쓴다. 뺀 줄은 짚어 정산 담당이 한백에게 그대로 말한다. */
  const back = all.filter((x) => x.supply < 0);
  const kept = all.filter((x) => x.supply >= 0);
  const notes: string[] = back.map((x) => `${x.org} ${x.what || '줄'}(매입내역 ${x.r}행 · 공급가 ${won(x.supply)}원) — 회수 줄이라 이 글에서 뺐습니다.`);
  const days = [...new Set(kept.map((x) => x.payDate).filter((d): d is string => Boolean(d)))];
  if (days.length > 1) throw new Error(`매입내역 ${tag} 줄의 지급일이 다릅니다(${days.join(' · ')}) — 한 날로 맞춰 주세요.`);

  const own = kept.filter((x) => bareName(x.org) === HANBAEK);
  const pay = kept.filter((x) => bareName(x.org) !== HANBAEK);
  if (pay.length === 0) {
    throw new Error(back.length
      ? `매입내역 ${tag} 에 회수 줄을 빼면 하도급사 지급 줄이 없습니다 — 내려줄 돈이 없습니다(회수 글은 손으로 씁니다).`
      : `매입내역 ${tag} 에 하도급사 줄이 없습니다(한백 줄만 있다) — 내려줄 돈이 없습니다.`);
  }
  /* 계좌가 빈 줄은 같은 거래처의 다른 줄(가장 아래 — 최근)에서 빌린다 — 10월 HB30차_2 하자보수비 줄이 비어 한백이 손으로 채웠다 */
  const accountOf = (org: string) => [...book.purchase].reverse().find((r) =>
    bareName(text(r.c[P.org])) === bareName(org) && text(r.c[P.bank]) && /\d/.test(text(r.c[P.account])));
  const rows: PassthruPayRow[] = pay.map((x) => {
    let src = x.raw;
    if (!text(src.c[P.bank]) || !/\d/.test(text(src.c[P.account]))) {
      const other = accountOf(x.org);
      if (other) {
        notes.push(`${x.org} ${x.what || '줄'}(매입내역 ${x.r}행)에 계좌가 없어 같은 거래처의 ${text(other.c[P.round])} 줄(${other.r}행) 계좌를 썼습니다.`);
        src = other;
      } else {
        notes.push(`${x.org} ${x.what || '줄'}(매입내역 ${x.r}행)에 계좌가 없습니다 — 엑셀의 은행 · 계좌가 「-」로 빕니다.`);
      }
    }
    return {
      label: `${tag}_${x.what || '지급'}`,
      org: x.org,
      what: x.what,
      supply: x.supply,
      vat: x.vat,
      bank: text(src.c[P.bank]) || null,
      account: /\d/.test(text(src.c[P.account])) ? text(src.c[P.account]) : null,
      holder: text(src.c[P.holder]) || null,
      lines: [x.r],
    };
  });
  const paySum = rows.reduce((s, x) => s + x.supply, 0);
  if (paySum <= 0) throw new Error(`매입내역 ${tag} 하도급사 줄의 공급가 합이 ${won(paySum)}원입니다 — 내려줄 돈이 없습니다.`);

  /* EPC — 그 차의 줄(31차 · 31차_1 …). 받을 돈은 잔금 세금계산서 합, 달은 해당년도 · 해당월 */
  const { head, col, what } = epcColumns(book.epc);
  const epcAll = book.epc.filter((r) => r.r > head && epcRoundOf(r.c[col.round]) === at);
  if (epcAll.length === 0) throw new Error(`EPC사업내역리스트에 ${at}차 줄이 없습니다 — 받을 돈(잔금 세금계산서)을 셀 수 없습니다.`);
  /* 회수 줄 — 잔금 세금계산서나 금회기성이 마이너스(매입내역의 회수 줄과 같은 까닭으로 뺀다 · 해당월이 다를 수 있어 달도 남은 줄로 센다).
     ★「구분」이 준공인 줄은 회수가 아니다★ — 선금을 잔금보다 많이 받은 현장이 준공하면 그 줄의 잔금이 마이너스다(HB25차가 그랬다: 하도급사에는
     준공금이 그대로 나갔고, 그 달 글의 받을 돈은 이 줄까지 더한 값이었다). 빼면 받을 돈이 그만큼 크게 나간다 */
  const isBack = (r: SheetRow) => !(what && text(r.c[what]) === EPC_DONE)
    && ((numOf(r.c[col.receive]) ?? 0) < 0 || (numOf(r.c[col.gross]) ?? 0) < 0);
  const epc = epcAll.filter((r) => !isBack(r));
  const epcBack = epcAll.filter(isBack);
  if (epcBack.length) {
    const subs = [...new Set(epcBack.map((r) => text(r.c[col.sub])).filter(Boolean))];
    notes.push(`EPC사업내역리스트 ${at}차의 회수 줄 ${epcBack.length}개(${epcBack.map((r) => `${r.r}행`).join(' · ')}${subs.length ? ` · ${subs.join(' · ')}` : ''} · `
      + `잔금 세금계산서 ${won(epcBack.reduce((s, r) => s + (numOf(r.c[col.receive]) ?? 0), 0))}원) — 받을 돈에서 뺐습니다.`);
  }
  if (epc.length === 0) throw new Error(`EPC사업내역리스트 ${at}차에 회수 줄만 있습니다 — 받을 돈이 없습니다(회수 글은 손으로 씁니다).`);
  const receive = epc.reduce((s, r) => s + (numOf(r.c[col.receive]) ?? 0), 0);
  if (receive <= 0) throw new Error(`EPC사업내역리스트 ${at}차 줄의 잔금 세금계산서 합이 ${won(receive)}원입니다 — 받을 돈이 없습니다.`);
  const gross = epc.reduce((s, r) => s + (numOf(r.c[col.gross]) ?? 0), 0);
  const keptSum = kept.reduce((s, x) => s + x.supply, 0);
  if (Math.abs(gross - keptSum) > 1) {
    notes.push(`EPC사업내역리스트 ${at}차 금회기성 합(${won(gross)}원)이 매입내역 ${tag} 합(${won(keptSum)}원)과 다릅니다`
      + `${grossByOrg(epc.map((r) => ({ org: text(r.c[col.sub]), supply: numOf(r.c[col.gross]) ?? 0 })), kept)} — 엑셀을 한 번 봐 주세요.`);
  }
  const months = [...new Set(epc.map((r) => {
    const y = /^(\d{4})/.exec(text(r.c[col.year]))?.[1];
    const m = /^(\d{1,2})\s*월?$/.exec(text(r.c[col.month]))?.[1];
    return y && m && Number(m) >= 1 && Number(m) <= 12 ? `${y}-${pad(Number(m))}` : null;
  }).filter((x): x is string => Boolean(x)))];
  if (months.length > 1) throw new Error(`EPC사업내역리스트 ${at}차 줄의 해당월이 다릅니다(${months.join(' · ')}) — 엑셀을 확인해 주세요.`);
  const month = months[0] ?? days[0]?.slice(0, 7);
  if (!month || !MONTH_RE.test(month)) throw new Error(`EPC사업내역리스트 ${at}차 줄에서 해당년도 · 해당월을 읽지 못했습니다.`);

  return {
    round: at, month, receive, rows, payDate: days[0] ?? null, inDate: ledgerInDateOf(book.ledger, at),
    own: { supply: own.reduce((s, x) => s + x.supply, 0), rows: own.length },
    notes,
  };
}

/* ── 세금계산서 대조 ── (한백 2026-11-29 「세금계산서 내역과 엑셀이 일치해야해 … 엑셀에 올라가는 정보도 수정해줘야해」) */

/** 세액이 매입내역 부가세와 이만큼(장마다)까지 다르면 세금계산서 값으로 싣는다 — 줄마다 끊은 부가세의 차이. 넘으면 짓지 않는다 */
const VAT_SLACK = 10;
/** 줄 나누기를 찾는 걸음 상한 — 넘으면 「나눌 수 없음」(거래처 하나의 줄은 많아야 몇 줄이다) */
const SPLIT_STEPS = 100_000;

/**
 * 거래처 하나의 줄(공급가)을 세금계산서마다 나눈다 — 세금계산서 k 의 공급가액 = 맡은 줄의 합, 줄은 쪼개지 않는다. 세금계산서 차례대로 맡은 줄의
 * 자리(rows 의 번호 · 오름차순)를 돌려준다. 못 나누면 null(합이 다름 · 한 줄이 여러 장에 걸침 · 음수 줄이 있는데 여러 장).
 */
export function splitRowsByInvoice(rows: readonly number[], invoices: readonly number[]): number[][] | null {
  const sum = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);
  if (invoices.length === 0 || sum(rows) !== sum(invoices)) return null;
  if (invoices.length === 1) return [rows.map((_, i) => i)];
  if (rows.some((x) => x <= 0)) return null;
  const left = [...invoices];
  const pick: number[] = [];
  let steps = 0;
  const go = (i: number): boolean => {
    if (i === rows.length) return left.every((x) => x === 0);
    if (++steps > SPLIT_STEPS) return false;
    const tried = new Set<number>();
    for (let k = 0; k < left.length; k++) {
      /* 남은 액이 같은 세금계산서는 하나만 해 본다 — 뒤의 문제가 같다 */
      if (left[k] < rows[i] || tried.has(left[k])) continue;
      tried.add(left[k]);
      left[k] -= rows[i];
      pick[i] = k;
      if (go(i + 1)) return true;
      left[k] += rows[i];
    }
    return false;
  };
  return go(0) ? invoices.map((_, k) => pick.flatMap((p, i) => (p === k ? [i] : []))) : null;
}

/** 「349 · 352행(준공 · 하자보수비)」 — 매입내역 줄을 가리키는 말(행이 없는 옛 재료는 구분만) */
function linesName(rows: readonly PassthruPayRow[]): string {
  const lines = rows.flatMap((r) => r.lines ?? []);
  const whats = rows.map((r) => r.what || '지급').join(' · ');
  return lines.length ? `${lines.join(' · ')}행(${whats})` : `${whats} 줄`;
}

/**
 * 하도급사 세금계산서와 엑셀(매입내역 그 차수 줄 — 한백 줄 뺀 것)을 맞추고, 엑셀의 줄을 세금계산서마다 한 줄로 다시 짓는다. 세금계산서는 공급자
 * 상호로(없으면 예금주로) 거래처에 붙고, 거래처마다 세금계산서 공급가액 합 = 줄의 공급가 합이어야 한다. 한 장이 같은 거래처의 여러 줄을 합쳤으면
 * 그 줄들이 한 줄이 된다(내용 칸은 구분을 「+」로 — 「HB31차_준공+하자보수비」, 한백이 11-29 원본 엑셀에서 손으로 합친 모양). 공급가액 · 세액은
 * 세금계산서 값 — 세액이 그 줄들의 부가세와 10원 넘게 다르면 짓지 않는다. 줄의 차례는 매입내역 차례(합친 줄은 앞 줄 자리). 틀린 것을 다 모아 한 번에
 * 던진다 — 정산 담당이 한백에게 그대로 말한다.
 */
export function passthruInvoiceRowsOf(round: number, rows: readonly PassthruPayRow[], invoices: readonly PassthruInvoiceRead[]): {
  rows: PassthruPayRow[]; invoices: PassthruInvoice[]; notes: string[];
} {
  const tag = `HB${round}차`;
  if (invoices.length === 0) throw new Error(`하도급사 세금계산서가 없습니다 — 매입내역 ${tag} 줄과 맞춰 볼 세금계산서 PDF 를 넘겨 주세요.`);
  const problems: string[] = [];
  const notes: string[] = [];

  /* 한 장씩 — 다 읽혔는가 · 한백이 받은 것인가 · 금액 셋이 맞는가 */
  type Inv = { file: PassthruFile; supplier: string; key: string; issued: string | null; supply: number; vat: number; total: number };
  const good: Inv[] = [];
  for (const { file, read } of invoices) {
    const { supplier, receiver, supply, vat, total } = read;
    if (!supplier || supply === null || vat === null || total === null || supply <= 0) {
      problems.push(`${file.name} — 공급자 · 공급가액 · 세액 · 합계를 다 읽지 못했습니다(파일을 다시 넘겨 주세요).`);
    } else if (!bareName(receiver ?? '').includes(HANBAEK)) {
      problems.push(`${file.name} — 공급받는자가 한백이 아닙니다(${supplier} → ${receiver ?? '못 읽음'}). 하도급사가 한백에 끊은 세금계산서만 맞춰 봅니다.`);
    } else if (supply + vat !== total) {
      problems.push(`${file.name} — 금액이 맞지 않습니다(공급가액 ${won(supply)} + 세액 ${won(vat)} ≠ 합계 ${won(total)}).`);
    } else if (Math.abs(vat - supply / 10) > VAT_SLACK) {
      problems.push(`${file.name} — 세액 ${won(vat)}원이 공급가액 ${won(supply)}원의 10%와 다릅니다.`);
    } else {
      good.push({ file, supplier, key: bareName(supplier), issued: read.issued, supply, vat, total });
    }
  }

  /* 거래처마다 — 매입내역 차례대로. 세금계산서는 상호로, 없으면 예금주로 붙인다(「가나전기」 ↔ 예금주 「주식회사 가나전기」) */
  type Group = { org: string; key: string; names: Set<string>; rows: Array<{ row: PassthruPayRow; at: number }>; invs: Inv[] };
  const groups: Group[] = [];
  rows.forEach((row, at) => {
    const key = bareName(row.org);
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push((g = { org: row.org, key, names: new Set([key]), rows: [], invs: [] }));
    if (row.holder) g.names.add(bareName(row.holder));
    g.rows.push({ row, at });
  });
  for (const inv of good) {
    const g = groups.find((x) => x.key === inv.key) ?? groups.find((x) => x.names.has(inv.key));
    if (g) g.invs.push(inv);
    else problems.push(`${inv.file.name} — 공급자 ${inv.supplier}는 매입내역 ${tag}의 하도급사(${groups.map((x) => x.org).join(' · ')})가 아닙니다.`);
  }

  const out: Array<{ at: number; k: number; row: PassthruPayRow; invoice: PassthruInvoice }> = [];
  for (const g of groups) {
    const all = g.rows.map((x) => x.row);
    const rowSum = all.reduce((s, x) => s + x.supply, 0);
    if (g.invs.length === 0) {
      problems.push(`${g.org} 세금계산서가 없습니다(매입내역 ${linesName(all)} · 공급가 ${won(rowSum)}원) — 넘겨 주세요.`);
      continue;
    }
    const invSum = g.invs.reduce((s, x) => s + x.supply, 0);
    if (invSum !== rowSum) {
      const twice = g.invs.some((a, i) => g.invs.some((b, j) => j > i && a.supply === b.supply && a.vat === b.vat && a.issued === b.issued));
      problems.push(`${g.org} — 세금계산서 ${g.invs.length}장의 공급가액 합 ${won(invSum)}원이 매입내역 ${linesName(all)}의 공급가 합 `
        + `${won(rowSum)}원과 다릅니다${twice ? ' — 같은 세금계산서를 두 번 넘긴 것 같습니다' : ''}.`);
      continue;
    }
    const split = splitRowsByInvoice(all.map((x) => x.supply), g.invs.map((x) => x.supply));
    const parts = split ? split.map((idx) => idx.map((i) => g.rows[i])) : null;
    if (!parts) {
      notes.push(`${g.org} 세금계산서 ${g.invs.length}장이 매입내역 줄을 그대로 나누지 않아(한 줄이 여러 장에 걸친다) 세금계산서마다 한 줄로 실었습니다 — 합은 같습니다.`);
    }
    /* 세액 — 세금계산서 값으로 싣는다. 맡은 줄의 부가세와 10원 넘게 다르면 짓지 않는다(나누지 못했으면 거래처 합으로 견준다) */
    const pairs = parts ? g.invs.map((inv, k) => ({ invs: [inv], rows: parts[k] })) : [{ invs: g.invs, rows: g.rows }];
    let vatOff = false;
    for (const p of pairs) {
      const a = p.invs.reduce((s, x) => s + x.vat, 0);
      const b = p.rows.reduce((s, x) => s + x.row.vat, 0);
      const where = linesName(p.rows.map((x) => x.row));
      if (Math.abs(a - b) > VAT_SLACK * p.invs.length) {
        problems.push(`${g.org} — 세금계산서 세액 ${won(a)}원이 매입내역 ${where}의 부가세 ${won(b)}원과 다릅니다.`);
        vatOff = true;
      } else if (a !== b) {
        notes.push(`${g.org} 세액은 세금계산서 값(${won(a)}원)으로 실었습니다 — 매입내역 ${where}의 부가세는 ${won(b)}원.`);
      }
    }
    if (vatOff) continue;
    g.invs.forEach((inv, k) => {
      const mine = parts ? parts[k] : g.rows;
      const lines = mine.flatMap((x) => x.row.lines ?? []);
      const what = [...new Set(mine.map((x) => x.row.what).filter(Boolean))].join('+');
      const label = `${tag}_${what || '지급'}`;
      /* 계좌 — 맡은 줄의 것(엑셀에서 읽을 때 빈 줄은 이미 같은 거래처의 다른 줄에서 빌렸다) */
      const paid = mine.find((x) => x.row.account)?.row ?? mine[0].row;
      if (new Set(mine.map((x) => x.row.account).filter(Boolean)).size > 1) {
        notes.push(`${g.org} — 합친 줄(${linesName(mine.map((x) => x.row))})의 계좌가 서로 달라 앞 줄의 계좌를 실었습니다.`);
      }
      if (parts && mine.length > 1) {
        notes.push(`${g.org} 세금계산서 1장(공급가액 ${won(inv.supply)}원)이 매입내역 ${linesName(mine.map((x) => x.row))}을 합친 것이라 `
          + `엑셀에 한 줄(「${label}」)로 실었습니다.`);
      }
      out.push({
        at: mine[0].at,
        k,
        row: {
          label, org: g.org, what, supply: inv.supply, vat: inv.vat, bank: paid.bank, account: paid.account, holder: paid.holder, lines,
        },
        invoice: { file: inv.file, supplier: inv.supplier, issued: inv.issued, supply: inv.supply, vat: inv.vat, total: inv.total, lines },
      });
    });
  }
  if (problems.length) {
    throw new Error([`세금계산서가 매입내역 ${tag} 줄과 맞지 않아 짓지 않았습니다.`, ...problems.map((p) => `- ${p}`)].join('\n'));
  }
  out.sort((a, b) => a.at - b.at || a.k - b.k);
  return { rows: out.map((x) => x.row), invoices: out.map((x) => x.invoice), notes };
}

/**
 * 정산 담당 대화에 싣는 이 엑셀의 글자 — 요약만(lib/agents/file-text). 통째로 실으면 6만 자(≈ 9만 토큰)가 최근 대화 창에 남아, 5분 넘게
 * 쉬었다 부를 때마다 캐시를 다시 쓴다(11-28 시험 — 파일을 넘긴 첫 답 $0.53 중 $0.47). 금액 · 계좌는 agit_passthru_post 가 칸에서
 * 읽으니 담당은 시트 이름과 콘솔이 읽은 지금 차의 숫자만 본다 — 전체는 read_file. sheets 는 엑셀의 시트 이름(차례대로) ·
 * read 는 passthruReadOf 의 결과(못 읽었으면 그 까닭).
 */
export function passthruBriefOf(sheets: readonly string[], read: PassthruRead | Error): string {
  const lines = [
    `한백사업내역리스트 엑셀(시트 ${sheets.join(' · ')}) — 플러그링크 패스스루 집행 글의 재료다. 대화에는 요약만 싣는다 — 차수 · 금액 · 계좌 · `
      + '지급일 · 입금 예정일은 agit_passthru_post 가 엑셀 칸에서 읽어 글을 짓는다. 다른 칸을 봐야 하면 read_file 로 전체를 연다.',
  ];
  if (read instanceof Error) {
    lines.push(`콘솔이 지금 차(매입내역의 가장 큰 차)를 읽지 못했다 — ${read.message}`);
    return lines.join('\n');
  }
  const pay = passthruPayOf(read);
  lines.push(
    `콘솔이 읽은 지금 차(매입내역의 가장 큰 차): HB${read.round}차 · ${monthName(read.month)}`,
    `플러그링크 → 한백(부가세 전): ${won(read.receive)}원 · 입금 예정 ${read.inDate ?? '미정(총괄 시트에 수금일자 없음)'}`,
    `한백 → 하도급사 ${read.rows.length}건(부가세 전 ${won(pay)}원 · 포함 ${won(pay + passthruVatOf(read))}원) · 지급일 ${read.payDate ?? '없음'}: `
      + read.rows.map((r) => `${r.org} ${r.what || '지급'} ${won(r.supply)}원`).join(' · '),
    ...(read.own.rows ? [`한백 자신에게 가는 줄 ${read.own.rows}건(${won(read.own.supply)}원)은 지급에서 뺀다.`] : []),
    ...read.notes.map((n) => `참고: ${n}`),
  );
  return lines.join('\n');
}

/** 입금 예정일 · 지급 요청일 — YYYY-MM-DD 만(빈 글 · 없으면 null) */
export function passthruDayOf(raw: unknown, what: string): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  if (!DAY_RE.test(raw.trim())) throw new Error(`${what}은 YYYY-MM-DD 로 줍니다.`);
  return raw.trim();
}

/* ── 글 ── */

/** 「2026년 11월」 */
const monthName = (month: string): string => {
  const [y, m] = month.split('-').map(Number);
  return `${y}년 ${m}월`;
};
/** 「26년 11월」 */
export const passthruMonthName = (month: string): string => {
  const [y, m] = month.split('-').map(Number);
  return `${String(y).slice(2)}년 ${m}월`;
};
/** 「2026년 11월 26일 목요일」 */
const longDay = (day: string): string => {
  const [y, m, d] = day.split('-').map(Number);
  return `${y}년 ${m}월 ${d}일 ${WEEKDAYS[weekdayOf(day)]}요일`;
};

/** 글의 공사명 — 「플러그링크 마더EPC HB31차 (패스스루) 집행」(목록 · 감사기록의 이름 — lib/agit/post agitTitleOf 가 이 줄을 읽는다) */
export const passthruTitleOf = (round: number): string => `플러그링크 마더EPC HB${round}차 (패스스루) 집행`;

/** 부가세 — 엑셀 줄의 세액(세금계산서 값 · 옛 재료는 매입내역 값)을 그대로 더한다 */
export const passthruVatOf = (input: Pick<AgitPassthruInput, 'rows'>): number => input.rows.reduce((s, r) => s + r.vat, 0);
/** 내려줄 공급가 합 */
export const passthruPayOf = (input: Pick<AgitPassthruInput, 'rows'>): number => input.rows.reduce((s, r) => s + r.supply, 0);

/** 패스스루 집행 글 — payDate 는 지급 요청일(보통 매입내역 「지급일」) */
export function agitPassthruPostOf(payDate: string, input: AgitPassthruInput): AgitPostText {
  const [y, m, d] = payDate.split('-').map(Number);
  const title = passthruTitleOf(input.round);
  const pay = passthruPayOf(input);
  const vat = passthruVatOf(input);
  const text = [
    `# [긴급] 플러그링크 ${monthName(input.month)} 패스스루 집행 ${AGIT_URGENT_TAG}`,
    `> *지급 요청일: [긴급] ${y}. ${pad(m)}. ${pad(d)} (${WEEKDAYS[weekdayOf(payDate)]}요일)*`,
    '# 1. 배경',
    `- 공사명 : ${title}`,
    `# 2. ${monthName(input.month)} 패스스루 (부가세 전)`,
    '> *(플러그링크 → 한백)*',
    `> *- ${input.inDate ? `${longDay(input.inDate)} 입금 예정` : '입금 예정일 미정'}*`,
    `> *- 총 ${won(input.receive)}원*`,
    '>',
    '> *(한백 → 하도급사)*',
    `> *- ${longDay(payDate)} 지급 필요*`,
    `> *- 총 ${won(pay)}원*`,
    '## 청구금액:',
    `*부가세 전 ${won(pay)}원*`,
    `*부가세 포함 ${won(pay + vat)}원*`,
    `![${AGIT_IMAGE_ALT}](${AGIT_IMAGE_SLOT})`,
    '# *4. 긴급사유 기재*',
    `> ${PASSTHRU_URGENT_REASON}`,
    '# *5. 미지급시 예상되는 피해 및 영향*',
    `> ${PASSTHRU_URGENT_REASON}`,
    `cc ${AGIT_CC}`,
  ].join('\n');
  return {
    payDate, kind: AGIT_PASSTHRU_KIND, title, text, total: pay, batches: input.rows.length, urgent: PASSTHRU_URGENT_REASON, blocked: null,
  };
}

/* ── 첨부 zip ── */

export interface AgitPassthruPlan {
  /** 「HB31차 (패스스루)_26년 11월.zip」 */
  zipName: string;
  /** 「플러그링크 Mother EPC 26년 11월 하도급 지급요청_261127.xlsx」 */
  xlsxName: string;
  /** 엑셀 캡처 — 글의 청구금액 밑 그림(zip 에는 안 든다 — 10월 zip 그대로) */
  imageName: string;
  sheet: PurchaseSheet;
  /** zip 에 넣을 파일 — 맞춰 본 세금계산서(엑셀 줄 차례) · 그 밖의 증빙. 이름이 겹치면 뒤에 (2) */
  attach: PassthruFile[];
}

/** 파일 이름이 겹치면 「이름 (2).pdf」 */
function uniqueNames(files: readonly PassthruFile[]): PassthruFile[] {
  const seen = new Set<string>();
  return files.map((f) => {
    const clean = safeName(f.name) || '증빙.pdf';
    const dot = clean.lastIndexOf('.');
    const [base, ext] = dot > 0 ? [clean.slice(0, dot), clean.slice(dot)] : [clean, ''];
    let name = clean;
    for (let i = 2; seen.has(name.toLowerCase()); i++) name = `${base} (${i})${ext}`;
    seen.add(name.toLowerCase());
    return { url: f.url, name };
  });
}

/** 패스스루 글의 첨부 — 구매요청간소화 엑셀(세금계산서마다 한 줄 · 세액은 세금계산서 값 — 옛 재료는 매입내역 줄 · 값) · 세금계산서 · 그 밖의 증빙 */
export function agitPassthruBundleOf(payDate: string, input: AgitPassthruInput, madeOn: string): AgitPassthruPlan {
  const [, m] = input.month.split('-').map(Number);
  const mon = passthruMonthName(input.month);
  const base = safeName(`플러그링크 Mother EPC ${mon} 하도급 지급요청_${payDate.slice(2).replace(/-/g, '')}`);
  return {
    zipName: `${safeName(`HB${input.round}차 (패스스루)_${mon}`)}.zip`,
    xlsxName: `${base}.xlsx`,
    imageName: `${base}.png`,
    sheet: {
      subject: `${input.month.slice(0, 4)}년 플러그링크 마더EPC ${mon} 하도급 집행`,
      content: `플러그링크 마더EPC ${mon} 지급요청`,
      year: Number(payDate.slice(0, 4)),
      madeOn,
      month: m,
      rows: input.rows.map((r) => ({
        content: r.label,
        org: r.org,
        supply: r.supply,
        vat: r.vat,
        fixedVat: true,
        bank: r.bank ?? '-',
        account: r.account ?? '-',
        holder: r.holder ?? '-',
        note: '',
      })),
    },
    attach: uniqueNames([...(input.invoices ?? []).map((x) => x.file), ...input.attach]),
  };
}

/* ── 매월 25일 상신 알림 ── (한백 2026-11-28 「알림 시점은 매월 25일 필요」) */

/** 알림 날 — 매월 이날(쉬는 날이면 앞 영업일) */
export const PASSTHRU_REMIND_DAY = 25;

export interface PassthruRemindDue {
  /** 그 달 'YYYY-MM' */
  month: string;
  /** 알림 날 — 25일(쉬는 날이면 앞 영업일) */
  remindOn: string;
}

/** 알림 하나의 열쇠 — 그 달에 한 번(store/agents agentRemind) · 그 달의 패스스루 글을 아지트에 올리면 할 일이 끝난다(store/agit finishAgitPost) */
export const passthruRemindKey = (month: string): string => `pluglink-passthru:${month}`;

/**
 * 오늘 알릴 패스스루 — 그 달 25일(쉬는 날이면 앞 영업일) 아침에 한 번, 그날을 놓쳤으면 그 달 안에 늦게라도 한 번(열린구매 · 위탁운영수수료
 * 상신 알림과 같은 규칙). 지급일은 엑셀이 와야 알아서 25일에 묻는다.
 */
export function passthruRemindDue(today: string): PassthruRemindDue | null {
  const month = today.slice(0, 7);
  const remindOn = businessDayOnOrBefore(`${month}-${PASSTHRU_REMIND_DAY}`);
  return remindOn <= today ? { month, remindOn } : null;
}

/** 그날 남길 것 — 할 일 · 대화의 말 · 알림(lib/agents/remind-run → store/agents agentRemind). 모델을 부르지 않는다 */
export function passthruRemindPlan(due: PassthruRemindDue, today: string): RemindPlan {
  const title = `패스스루 집행 상신 — ${passthruMonthName(due.month)}`;
  const late = today > due.remindOn;
  return {
    key: passthruRemindKey(due.month),
    task: { title, note: '한백사업내역리스트 엑셀(매입내역 · EPC사업내역리스트)을 정산 담당 대화에', due: due.remindOn },
    say: [
      late
        ? `${passthruMonthName(due.month)} 플러그링크 패스스루 집행 상신 — 알림 날(${dayLabel(due.remindOn)})이 지났습니다. 엑셀이 준비됐으면 바로 넘겨 주세요.`
        : `${passthruMonthName(due.month)} 플러그링크 패스스루 집행 상신 — 오늘이 알림 날입니다(매월 ${PASSTHRU_REMIND_DAY}일).`,
      '이번 차수가 든 한백사업내역리스트 엑셀을 이 대화에 넘겨 주세요 — 차수 · 하도급사 지급 줄 · 플러그링크에서 받을 돈 · 지급일 · 입금 예정일은 '
        + '콘솔이 엑셀에서 읽어 긴급구매요청 초안을 짓습니다(입금 예정일은 「매출수금매입내역_총괄」 시트의 「수금일자」 — 다른 날이면 알려 주세요). '
        + '하도급사 세금계산서 PDF 도 같이 넘겨 주세요 — 콘솔이 읽어 매입내역 줄과 맞춰 보고(한 장이 여러 줄을 합친 것이면 엑셀에도 한 줄로) '
        + '첨부 zip 에 넣습니다. 공사하도급계약서 등 다른 증빙도 넘기면 같이 넣습니다.',
      '아지트에 올리면 이 할 일이 저절로 끝납니다.',
    ].join('\n'),
    alarm: {
      title,
      body: late
        ? `알림 날 ${dayLabel(due.remindOn)} 지남 — 한백사업내역리스트 엑셀을 정산 담당에게`
        : `오늘 ${dayLabel(due.remindOn)} — 한백사업내역리스트 엑셀을 정산 담당에게`,
    },
  };
}
