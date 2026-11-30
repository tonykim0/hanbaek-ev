/**
 * 기설치 이력 엑셀 ↔ 증빙 대조 — ★판정은 코드가 한다★ (한백 지시 2026-10-06).
 *
 * 증빙(행위신고증명서 · 설치 계약서 · 전기안전점검확인서 …)의 내용은 판독이 읽어 오고(lib/legacy-evidence),
 * 엑셀은 코드가 읽는다(lib/legacy-sheet). 맞는지 가르는 것은 여기 — 같은 입력이면 같은 답이다.
 *
 * ★엑셀 한 줄 = 한 행위, 그 행위의 증빙과 항목마다 견준다★ (한백 2026-11-30 「실제 기설치 충전기 설치이력파일 내용과 증빙이 하나하나
 * 다 일치하는지가 중요한거야」). 그전에는 짝을 신고번호 · 행위 일자(하루까지 같은 것)로만 지어, 일자 칸이 비었거나 「2021. 11」처럼
 * 달까지만 적은 줄(운영 설치이력 155줄 중 날짜가 온전한 줄은 42줄)은 증빙을 열어 보지도 않고 「날짜 없음 행위의 증빙을 찾지 못함」으로
 * 끝났다. 이제는:
 *   · 짝 — 신고번호 → 같은 날 → 같은 달 → 자료명(J)이 말하는 서류 종류 · 기수 · 운영사, 점수가 높은 것부터(pairScore).
 *     자료명에 적힌 날짜(「계약서(2022.09.01)」)도 그 줄의 일자다(whenOf). 남은 줄 하나 · 남은 증빙 하나면 그 둘이 짝이다.
 *   · 항목 — 서류(공단 인정 범위) · 일자 · 구분 · 기수 · 현장(이 단지의 서류인가) · 운영사(나란히만)를 FieldCheck 로 남겨
 *     화면이 엑셀 값과 증빙 값을 나란히 보인다.
 *   · ★공단 인정 범위★ (한백 2026-11-30 「자산양수도계약서 인정안됨」 + 공단 안내 「기설치수량 증빙자료 인정 범위」) — EVIDENCE_ACCEPT.
 *   · ★「지금 서 있는 수」를 행위신고의 「행위 전」으로 받치지 않는다★ — 공단이 인정하지 않는다(그 수가 어떻게 생겼는지 모른다:
 *     15기를 놓고 5기를 걷었을 수도 있다). 그래서 그 견줌(standing)을 걷었다 — 줄마다 그 행위의 증빙을 본다.
 *
 * ★판정이 반려하지는 않는다 — 짚기만 한다.★ 판독은 스캔 품질에 따라 틀리고, 반려는 사람이 누른다.
 * 막는 것은 ★대조를 했느냐★다 (한백 지시 2026-10-07 「검증 필수」): 보조사업 현장은 대조가 맞음이거나
 * 한백이 결과를 보고 「확인함」으로 넘겨야 계약을 확인한다 — preCheckBlocker 가 그 한 곳이다.
 */
import type { LegacyRow, LegacySheet } from './legacy-sheet';
import { siteMatchOf, type SiteRef } from './site-match';

/**
 * 증빙 문서의 종류. 「필증」 · 「회의록」은 옛 판독(2026-11-30 전)의 말이다 — 지금은 안전점검 · 사용검사 · 의결서로 갈린다.
 * 행위신고만 「엑셀에 없는 행위」를 짚는다(나머지가 짝 없이 남으면 참고다).
 */
export type EvidenceDoc =
  | '행위신고' | '사용검사' | '계약서' | '양수도계약서' | '안전점검' | '한전포털' | '공문' | '사진대지'
  | '도면' | '사진' | '의결서' | '신청서' | '설치확인서' | '기타'
  | '필증' | '회의록';

/** 판독이 고르는 종류 — 옛 말(필증 · 회의록)은 빼고 */
export const EVIDENCE_DOCS: EvidenceDoc[] = [
  '행위신고', '사용검사', '계약서', '양수도계약서', '안전점검', '한전포털', '공문', '사진대지', '도면', '사진', '의결서', '신청서', '설치확인서', '기타',
];

/** 화면의 이름 */
export const DOC_LABEL: Record<EvidenceDoc, string> = {
  행위신고: '행위신고증명서', 사용검사: '사용검사 공문', 계약서: '설치 계약서', 양수도계약서: '자산양수도계약서',
  안전점검: '전기안전점검확인서', 한전포털: '한전 전력데이터 개방 포털 내역', 공문: '공문', 사진대지: '사진대지',
  도면: '설계도면', 사진: '사진', 의결서: '입대의 의결서·회의록', 신청서: '설치 신청서', 설치확인서: '설치 완료 확인서',
  기타: '기타', 필증: '필증', 회의록: '회의록',
};

/**
 * ★기설치 증빙 인정 범위 — 공단 기준★ (한백 2026-11-30). 공단은 엑셀에 적은 「행위가 발생한 시점」을 받치는 자료를 본다.
 * 승인된 예: 설치 당시 계약서 · 한전 「전력데이터 개방 포털」 내역 · 전기안전점검확인서 · 철거 · 증설의 사용검사 관련 지자체 공문 ·
 * 공문 및 사진대지(공인기관 공문만 — 행위일자 · 기수 · 내용 · 도로명주소가 다 적혀야) · 준공 당시 건설사 설계도면.
 * 그 밖은 「신청 자체가 불가」하다. 한백: 자산양수도계약서는 인정 안 된다(설치가 아니라 운영사가 바뀐 것이다).
 *   ok  인정 — 행위신고증명서는 그 신고의 행위(증설 · 철거)를 받치는 지자체 증명서로 본다(「행위 전」 수로 지금 수를 받치는 것만 안 된다).
 *       ★단 수량이 적힌 것만★(한백 2026-12-01 「행위신고증명서에 반드시 수량이 있어야해. 수량이 없는 것들은 불인정」) — accepted()
 *   no  인정 안 됨 — 줄이 어긋남이 된다
 *   ask 사람이 본다 — 사진대지(공문과 같이여야) · 종류를 못 가린 것 · 운영사가 발급한 설치 완료 확인서(공단 목록에 없다 —
 *       한백 2026-12-01 「이건 모호. 공단 반려가능성있음」 — 막지도 통과시키지도 않고 반려될 수 있다고 짚는다)
 */
export const EVIDENCE_ACCEPT: Record<EvidenceDoc, 'ok' | 'no' | 'ask'> = {
  행위신고: 'ok', 사용검사: 'ok', 계약서: 'ok', 안전점검: 'ok', 한전포털: 'ok', 공문: 'ok', 도면: 'ok', 필증: 'ok',
  양수도계약서: 'no', 사진: 'no', 의결서: 'no', 신청서: 'no', 회의록: 'no',
  사진대지: 'ask', 설치확인서: 'ask', 기타: 'ask',
};

/** 공단이 인정하는 증빙인가 — 종류가 인정이어도 수량 없는 행위신고증명서는 인정 안 된다 */
export const accepted = (act: EvidenceAct): boolean =>
  EVIDENCE_ACCEPT[act.doc] === 'ok' && !(act.doc === '행위신고' && countOf(act) === null);

/** 판독이 증빙에서 읽은 행위 하나 */
export interface EvidenceAct {
  /** 칸 안의 파일 이름 */
  file: string;
  doc: EvidenceDoc;
  title: string | null;
  /** 발급 · 신고 · 계약 · 점검 일자 YYYY-MM-DD */
  date: string | null;
  /** 신고번호 — 「2021-공동주택과-행위신고(증설)-116」 */
  number: string | null;
  kind: '신규 설치' | '교체 설치' | '철거' | null;
  /** 행위 전 · 후의 충전기 기수 */
  before: number | null;
  after: number | null;
  /** 이 행위로 설치 · 교체 · 철거한 기수 — 문서에 적힌 것 */
  count: number | null;
  /*
   * 아래는 2026-11-30 부터 읽는다 — 옛 결과에는 없다.
   */
  /** 신청자 · 설치 장소의 이름(단지명 · 관리사무소 · 기관) */
  site?: string | null;
  /** 설치 장소 주소 — 적힌 그대로 */
  addr?: string | null;
  /** 충전사업자 · 공급자(운영사) 이름 */
  operator?: string | null;
  /** 충전기 종류 — 적힌 그대로(「완속충전기」 · 「과금형 콘센트」 · 「7kW」) */
  charger?: string | null;
  /** 기수 없이 용량만 적힌 문서의 총 용량(kW) — 전기안전점검확인서 「380V / 28kW」 */
  kw?: number | null;
  /** 발급 · 증명한 기관(지자체 · 한국전기안전공사 · 한전 …) */
  issuer?: string | null;
}

export type LineVerdict =
  | 'ok'           // 맞음
  | 'diff'         // 어긋남 — 항목이 다르거나 공단이 인정하지 않는 증빙
  | 'unsure'       // 확인 필요 — 짝은 지었는데 증빙에서 못 읽은 항목이 있다(기수 없음 · 용량만 · 주소 없음 …)
  | 'no-evidence'  // 엑셀 줄에 짝 증빙이 없다
  | 'exempt'       // 보조사업 설치분 — 설치 증빙 면제(안내문 유형 2)
  | 'review'       // 설계도면이 증빙인 줄(준공 시 설치) — 날짜로 짝지을 수 없어 사람이 본다
  | 'no-count'     // (옛 결과) 짝은 있는데 증빙에서 기수를 못 읽었다 — 지금은 unsure 의 한 갈래다
  | 'no-row'       // 행위신고가 있는데 엑셀에 그 줄이 없다
  | 'current'      // 이번 설치 건으로 낸 신고 — 이력이 아니다
  | 'extra';       // 짝 없는 받침 자료(계약서 · 사진 등) — 짚지 않는다

export type FieldKey = '서류' | '일자' | '구분' | '기수' | '현장' | '운영사';

/** 엑셀 한 줄과 그 증빙의 한 항목 — 화면이 두 값을 나란히 보인다 */
export interface FieldCheck {
  key: FieldKey;
  /** 엑셀 쪽(현장은 콘솔의 현장) — 적힌 그대로, 없으면 null */
  sheet: string | null;
  /** 증빙 쪽 — 판독이 읽은 것, 없으면 null */
  evidence: string | null;
  /** ok 맞음 · diff 다름 · unsure 확인 필요(못 읽음) · info 견주지 않고 나란히만 */
  verdict: 'ok' | 'diff' | 'unsure' | 'info';
  /** 다름 · 확인 필요 · 덧붙일 말 — 짧게 */
  why?: string | null;
}

export interface CheckLine {
  verdict: LineVerdict;
  row: LegacyRow | null;
  act: EvidenceAct | null;
  /** 증빙이 말하는 이 행위의 기수 */
  actCount: number | null;
  /** 어긋남 · 빠짐의 한 줄 — 사람이 읽는다 */
  why: string | null;
  /** 항목마다 — 2026-11-30 부터. 옛 결과에는 없다 */
  fields?: FieldCheck[];
  /** 짝을 지은 근거 — 「신고번호」 · 「같은 날」 · 「같은 달」 · 「서류 종류 · 기수」 · 「남은 증빙 하나」 */
  pairedBy?: string | null;
  /**
   * 같은 행위를 받치는 다른 증빙 — 행위신고 뒤의 사용검사 공문 · 필증, 계약 뒤의 점검확인서처럼. 엑셀 일자에 들거나 그 뒤
   * 한 해 안이고 다른 항목이 어긋나지 않는 것만 붙인다(짝 없는 증빙으로 따로 짚지 않게). 줄의 판정은 act 가 정한다.
   */
  more?: Array<{ act: EvidenceAct; fields: FieldCheck[] }>;
}

/**
 * 대조의 판 — 견주는 것이 바뀌면 올린다. 낮은 판의 결과는 계약 확인을 다시 막고(preCheckBlocker) 다음 자동 대조가 다시 돈다
 * (건축물대장 대조 PARKING_CHECK_VERSION 과 같은 문). 2 = 항목별 대조 · 공단 인정 범위 · 「행위 전」 견줌 걷음(2026-11-30).
 */
export const PRECHECK_VERSION = 2;

/** 낮은 판의 결과가 계약 확인을 막는 까닭 — 단추 이름(「… — 계약 확인 불가」)과 대조 머리의 꼬리표가 같은 말을 쓴다 */
export const OUTDATED_REASON = '기설치 다시 대조 — 항목별 대조 · 공단 인정 범위 추가';

/** 낮은 판의 결과인가 — 증빙과 견준 줄이 있었던 결과만(기설치 없음 · 대조 못 함 · 보조사업 이력은 판이 올라도 답이 같다) */
export const outdatedPreCheck = (c: PreInstallCheck): boolean =>
  (c.version ?? 1) < PRECHECK_VERSION && !c.subsidyOnly && c.lines.some((l) => l.row !== null && l.verdict !== 'exempt');

export interface PreInstallCheck {
  /** 대조의 판(PRECHECK_VERSION) — 옛 결과에는 없다(= 1) */
  version?: number;
  checkedAt: string;
  /** 대조에 쓴 파일 주소 — 칸의 파일이 이것과 달라지면 「다시 대조」 */
  files: string[];
  sheetFile: string | null;
  sheet: Pick<LegacySheet, 'standing' | 'final' | 'badSplit' | 'none'> | null;
  lines: CheckLine[];
  /** (옛 결과) 지금 서 있는 수 — 엑셀 ↔ 마지막 행위신고의 행위 전 · 후. 판 2 부터 null 이다(공단이 「행위 전」 수를 인정하지 않는다) */
  standing: { sheet: number; evidence: number | null; from: string | null; verdict: 'ok' | 'diff' | 'unknown' } | null;
  /** 판독이 못 읽은 증빙 파일 */
  unread: string[];
  /** 대조 자체를 못 한 이유 — 엑셀이 없다 등 */
  problem: string | null;
  /**
   * 기설치가 없을 때 — 설치이력의 운영사·아파트 직인 (한백 지시 2026-10-07). 기설치가 있거나 알 수 없으면 null.
   * 옛 데이터(이 칸이 생기기 전 대조)에는 없다.
   */
  seal?: SealCheck | null;
  /**
   * 한백이 결과를 보고 넘겼다 — 짚을 것·개별 검토가 남아도 계약 확인을 열어 준다 (한백 지시 2026-10-07).
   * 이 결과에 붙는다: 다시 대조하면 새 결과라 사라진다. 설계도면 증빙(개별 검토)은 코드가 맞다고 할 수
   * 없어 이 길이 아니면 영영 못 넘어간다.
   */
  accepted?: { by: string; at: string } | null;
  /**
   * 엑셀의 모든 줄이 보조사업 설치분이다(사업연도·대기번호 — subsidyOnly) — 증빙을 읽지 않았고 계약 확인을 막지 않는다
   * (한백 지시 2026-10-08). 옛 결과에는 없다.
   */
  subsidyOnly?: boolean;
}

/** 설치이력 스캔본(날인본) 한 장에서 판독이 읽은 것 — lib/legacy-evidence 가 채운다 */
export interface SheetScan {
  file: string;
  /** 서명 칸이 있는 그 양식인가 — 아니면 applicant·operator 는 null */
  form: boolean;
  applicant: { name: string | null; seal: boolean | null };
  operator: { name: string | null; seal: boolean | null };
  /** 「전체」 줄의 최종 기설치 수량 — 안 보이면 null */
  total: number | null;
}

export interface SealCheck {
  /** 설치 신청자(아파트) 직인 */
  applicant: boolean;
  /** 사업수행기관(운영사) 직인 */
  operator: boolean;
  /** 본 파일 — 엑셀(도장 그림)·스캔본(판독) */
  from: string[];
  /** 서명 칸이 있는 양식이 하나도 없다 — 옛 양식이라 날인할 자리가 없다 */
  oldForm: boolean;
}

/**
 * ★기설치가 없으면 설치이력에 운영사·아파트 직인이 둘 다 있어야 한다★ (한백 지시 2026-10-07).
 *
 * 기설치가 있는 현장은 증빙(행위신고증명서 등)이 수량을 받치지만, 없는 현장은 「없음」을 두 쪽이 날인한
 * 설치이력 한 장이 증빙의 전부다 — 경주국태그린빌의 첫 판이 사업수행기관 칸이 비어 보완요청됐다.
 * 직인은 엑셀에 박힌 도장 그림(lib/legacy-sheet, 코드)이나 스캔본(판독)에서 본다 — 어느 쪽이든 한
 * 곳에 있으면 있는 것이다(엑셀은 이름만 적고 출력본에 찍어 내는 일이 흔하다).
 *
 * 기설치가 없는가: 엑셀이 있으면 엑셀로(기수가 0보다 큰 줄이 없음), 없으면 스캔본의 「전체」 합계로.
 * 둘 다 모르면 null — 모르는 것을 보완요청하지 않는다.
 */
export function sealOf(sheet: LegacySheet | null, scans: SheetScan[], sheetFile: string | null): SealCheck | null {
  const none = sheet
    ? sheet.rows.every((r) => !r.d)
    : scans.some((s) => s.total === 0) && !scans.some((s) => (s.total ?? 0) > 0);
  if (!none) return null;
  const signed = scans.filter((s) => s.form);
  return {
    applicant: !!sheet?.sign?.applicant.seal || signed.some((s) => s.applicant.seal === true),
    operator: !!sheet?.sign?.operator.seal || signed.some((s) => s.operator.seal === true),
    from: [...(sheet && sheetFile ? [sheetFile] : []), ...scans.map((s) => s.file)],
    oldForm: !sheet?.sign && signed.length === 0,
  };
}

/**
 * ★플러그링크·SK일렉링크는 운영사(충전사업자) 직인을 받지 않는다★ (한백 지시 2026-10-14 「플러그링크, SK일렉링크는
 * 충전사업자 직인 없어도 돼」) — 아파트 직인만 본다. 글로스터호텔청주점이 관리단 도장만 찍어 와 「직인 없음」으로
 * 반려됐다. 판독(sealOf)은 그대로 둘 다 읽어 남기고 빠진 것을 셀 때 뺀다 — 이 지시 전의 대조 결과에도 바로 맞는다.
 */
const OPERATOR_SEAL_EXEMPT: readonly string[] = ['플러그링크', 'SK일렉링크'];
export const operatorSealNeeded = (cpo: string) => !OPERATOR_SEAL_EXEMPT.includes(cpo);

/** 빠진 직인 — 보완요청 사유에 그대로 쓴다. 운영사 직인은 받는 운영사만(operatorSealNeeded) */
export function missingSeals(s: SealCheck, cpo: string): string[] {
  return [
    !s.applicant ? '아파트(설치 신청자)' : null,
    !s.operator && operatorSealNeeded(cpo) ? '운영사(사업수행기관)' : null,
  ].filter((x): x is string => x !== null);
}

/**
 * 보완요청 사유 — 화면의 「반려 — 직인 없음」이 이 글로 설치이력 칸의 반려 사유를 채워 둔다(고칠 수 있다).
 * ★한 줄로 짧게★ (한백 지시 2026-10-08 「기설치 없음 설치이력에 직인이 없습니다.」) — 어느 쪽이 빠졌는지·어떻게
 * 하라는지를 붙였더니 길었다. 빠진 쪽은 대조 결과의 「직인」 줄이 말한다.
 */
export const SEAL_FIX_REASON = '기설치 없음 설치이력에 직인이 없습니다.';

/**
 * 보조사업 표기 — ★사업연도와 대기번호가 둘 다 있어야 한다★ (한백 지시 2026-10-08 「순수하게 보조금 사업으로 이뤄졌고
 * 사업연도와 대기번호가 있으면 별도의 증빙자료 필요없으므로 검수 불필요」). 그 둘이면 충전기·보조금 이력 조회에서 찾아진다
 * (안내문 유형 2 — K열에 사업연도 + 대기번호). 「완속보조금」·「보조금 이력 존재」만으로는 찾을 수 없어 면제가 아니다.
 *
 * 실제 설치이력 엑셀 177개에서 모은 모양(2026-10-08): 「사업연도: 2023년, 대기번호: 5710」 · 「사업연도 2025 대기번호 1829」 ·
 * 「2022 보조금 사업 대기번호2914」 · 「2022.09_대기번호2914」 · 「대기번호 2022년 252번」 · 「대기번호 1704 2023년 보조금 사업」.
 * 안내문의 「(2024년 1111번)」과 이력 조회의 신청번호 「2024-1111」도 받는다.
 * J(증빙 자료명)·K(비고) 어느 쪽에 적어도 된다 — 양식은 K 라지만 J 에 적는 일이 많다.
 */
export function subsidyIdOf(text: string | null | undefined): { year: number; no: number } | null {
  const t = (text ?? '').normalize('NFC');
  // 「2024년 1111번」 — 해와 번호가 붙어 온다. 「2024년 2번 교체」 같은 글과 섞이지 않게 보조사업 말이 있을 때만
  const pair = /보조|대기|사업\s*연도/.test(t) ? /(?<!\d)(20[1-3]\d)\s*년\s*(\d{1,6})\s*번/.exec(t) : null;
  if (pair) return { year: +pair[1], no: +pair[2] };
  // 신청번호 「2024-1111」 — 날짜(2023-02-21)·세움터 접수번호와 섞이지 않게 이름표가 붙어 있을 때만
  const dash = /(?:대기|신청)\s*번호\s*[:：]?\s*(20[1-3]\d)\s*-\s*(\d{1,6})(?![\d-])/.exec(t);
  if (dash) return { year: +dash[1], no: +dash[2] };
  const num = /대기\s*번호\s*[:：]?\s*(\d{1,6})/.exec(t);
  if (!num) return null;
  // 해는 번호 자리를 뺀 나머지에서 찾는다 — 번호가 「2014」 같은 모양이면 해로 읽힌다
  const rest = `${t.slice(0, num.index)} ${t.slice(num.index + num[0].length)}`;
  const year = /사업\s*연도\s*[:：]?\s*(20[1-3]\d)/.exec(rest) ?? /(?<!\d)(20[1-3]\d)(?!\d)/.exec(rest);
  return year ? { year: +year[1], no: +num[1] } : null;
}

const rowSubsidy = (row: LegacyRow) => subsidyIdOf(`${row.evidence ?? ''} ${row.note ?? ''}`);

/**
 * ★순수 보조사업 이력 — 모든 줄에 사업연도·대기번호가 있다★ (한백 지시 2026-10-08). 그러면 따로 증빙이 필요 없어
 * 대조(검수)를 하지 않는다: 증빙을 판독에 보내지 않고, 계약 확인도 막지 않는다(preCheckBlocker). 한 줄이라도
 * 보조사업이 아니면(자부담 설치·행위신고 증빙 줄) 평소대로 대조한다 — 그때도 보조사업 줄은 그 줄만 면제다.
 */
export function subsidyOnly(sheet: LegacySheet): boolean {
  return sheet.rows.length > 0 && sheet.rows.every((r) => rowSubsidy(r) !== null);
}

/**
 * 사람이 따로 봐야 하는 줄의 수 — 어긋남이 아니라 코드가 판정할 수 없는 줄이다(설계도면 증빙).
 * 짚을 것(issueCount)에 섞지 않는다: 섞으면 준공 때 설치한 현장은 늘 「어긋남」으로 보인다.
 */
export function reviewCount(c: PreInstallCheck): number {
  return c.problem ? 0 : c.lines.filter((l) => l.verdict === 'review').length;
}

/** 짚을 것의 수 — 화면 꼬리표와 할 일이 같은 수를 센다. 운영사는 직인을 받는지 가린다(missingSeals) */
export function issueCount(c: PreInstallCheck, cpo: string): number {
  const seal = c.seal && missingSeals(c.seal, cpo).length > 0 ? 1 : 0;
  // 줄 대조를 못 했어도 직인은 본다(스캔본만 낸 현장) — 둘을 같이 센다
  if (c.problem) return 1 + seal;
  return c.lines.filter((l) => l.verdict === 'diff' || l.verdict === 'unsure' || l.verdict === 'no-evidence'
      || l.verdict === 'no-row' || l.verdict === 'no-count').length
    + (c.standing?.verdict === 'diff' ? 1 : 0)
    + (c.sheet?.badSplit.length ?? 0)
    + seal;
}

const flat = (s: string | null | undefined) => (s ?? '').normalize('NFC').replace(/\s+/g, '');
/** 신고번호를 견줄 모양 — 「제 … 호」와 띄어쓰기를 걷는다 */
const numberKey = (s: string) => flat(s).replace(/^제/, '').replace(/호$/, '');

/** 이 행위로 늘거나 준 기수 — 적힌 수가 먼저, 없으면 전·후 차이 */
export function countOf(act: EvidenceAct): number | null {
  if (act.count !== null) return act.count;
  if (act.before === null || act.after === null) return null;
  return Math.abs(act.after - act.before);
}

const kindKey = (k: string | null) => {
  const f = flat(k);
  if (/교체/.test(f)) return '교체';
  if (/철거/.test(f)) return '철거';
  if (/신규|설치/.test(f)) return '신규';
  return null;
};

const pad2 = (n: number) => String(n).padStart(2, '0');

/** 글자 안의 온전한 날짜 — 「계약서(2022.09.01)」 · 「[2022-07-08]」 · 「2023년 7월 20일」. 신고번호(「2022-건축과-…」)에는 안 걸린다 */
function fullDateIn(text: string): string | null {
  for (const m of text.normalize('NFC').matchAll(/(?<!\d)((?:19|20)\d\d)\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})(?!\d)/g)) {
    const mo = Number(m[2]); const d = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${m[1]}-${pad2(mo)}-${pad2(d)}`;
  }
  return null;
}

/** 글자 안의 해 · 달 — 「2021. 11」 · 「2025.08-」 · 「설치시기 : 2023.07」 */
function monthIn(text: string): string | null {
  for (const m of text.normalize('NFC').matchAll(/(?<!\d)((?:19|20)\d\d)\s*[.\-/년]\s*(\d{1,2})(?!\d)/g)) {
    const mo = Number(m[2]);
    if (mo >= 1 && mo <= 12) return `${m[1]}-${pad2(mo)}`;
  }
  return null;
}

const yearIn = (text: string): string | null => /(?<!\d)((?:19|20)\d\d)(?!\d)/.exec(text.normalize('NFC'))?.[1] ?? null;

/** 엑셀 한 줄의 「언제」 — 어디서 얼마나 온전히 읽었는가 */
export interface RowWhen {
  date: string | null;
  /** YYYY-MM */
  month: string | null;
  year: string | null;
  /** 일자 칸(B) · 증빙 자료명 · 비고(J · K) — 둘 다 없으면 null */
  from: '일자' | '자료명' | null;
}

/**
 * 엑셀 줄의 행위 시점 — 일자 칸이 온전하면 그것, 아니면 자료명 · 비고에 적힌 날짜(「계약서(2022.09.01)」), 그것도 없으면
 * 일자 칸의 해 · 달(「2021. 11」). 자료명의 날짜는 일자 칸이 말하는 해 · 달과 어긋나지 않을 때만 쓴다.
 * 운영 설치이력 144개(2026-11-30): 날짜가 온전한 줄 42 · 보조사업 57 · 나머지 56줄 중 일자 칸이 빈 줄 44 · 달이나 해까지만 12.
 */
export function whenOf(row: LegacyRow): RowWhen {
  if (row.date) return { date: row.date, month: row.date.slice(0, 7), year: row.date.slice(0, 4), from: '일자' };
  const b = row.dateText ?? '';
  const bMonth = monthIn(b);
  const bYear = bMonth?.slice(0, 4) ?? yearIn(b);
  const text = `${row.evidence ?? ''} ${row.note ?? ''}`;
  const jDate = fullDateIn(text);
  const fits = (v: string) => !bYear || v.startsWith(bMonth ?? bYear);
  if (jDate && fits(jDate)) return { date: jDate, month: jDate.slice(0, 7), year: jDate.slice(0, 4), from: '자료명' };
  if (bMonth) return { date: null, month: bMonth, year: bYear, from: '일자' };
  const jMonth = monthIn(text);
  if (jMonth && fits(jMonth)) return { date: null, month: jMonth, year: jMonth.slice(0, 4), from: '자료명' };
  if (bYear) return { date: null, month: null, year: bYear, from: '일자' };
  return { date: null, month: null, year: null, from: null };
}

/** 자료명(J)이 말하는 증빙 종류 — 짝을 지을 때 그 종류의 증빙에 점수를 준다 */
function docsNamedIn(evidence: string | null): Set<EvidenceDoc> {
  const t = flat(evidence);
  const out = new Set<EvidenceDoc>();
  if (/행위신고|행위허가|신고증명/.test(t)) out.add('행위신고');
  if (/사용검사/.test(t)) out.add('사용검사');
  if (/양수도|양도/.test(t)) out.add('양수도계약서');
  else if (/계약|협약/.test(t)) out.add('계약서');
  // 「전기안전점검필증」은 점검확인서다 — 「필증」만 있으면 어느 쪽인지 모른다(사용검사필증 · 점검필증)
  if (/점검|사용전검사/.test(t)) { out.add('안전점검'); out.add('필증'); }
  else if (/필증/.test(t)) { out.add('안전점검'); out.add('사용검사'); out.add('필증'); }
  if (/포털|전력데이터/.test(t)) out.add('한전포털');
  if (/공문|과-\d+호/.test(t)) out.add('공문');
  if (/사진대지/.test(t)) out.add('사진대지');
  else if (/사진/.test(t)) out.add('사진');
  if (/의결|회의록/.test(t)) { out.add('의결서'); out.add('회의록'); }
  if (/신청서/.test(t)) out.add('신청서');
  return out;
}

/** 운영사 이름의 낱말 — 「(주)」 · 「주식회사」를 걷고 소문자로 */
const opKey = (s: string | null | undefined) => flat(s).toLowerCase().replace(/\(주\)|㈜|주식회사|\(유\)/g, '');
function sameOperator(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = opKey(a); const y = opKey(b);
  return x.length >= 2 && y.length >= 2 && (x.includes(y) || y.includes(x));
}

/** 과금형 콘센트 줄인가 — 엑셀 산정란(D)은 환산 수량이고 비고에 실제 수량을 적는다(공단 안내 「과금형 콘센트 기설치수량 작성 방법」) */
const isOutlet = (...texts: Array<string | null | undefined>) => texts.some((t) => /과금형|콘센트/.test(flat(t)));

/**
 * 과금형 콘센트의 산정 수 — 4기가 1기다(공단 작성 방법 · 한백 2026-12-01 「4기가 1기로 산정돼. 5기면 2기로」). 남는 것은 올린다 —
 * 5기 → 2기 · 18기 → 5기(공단 안내의 예). 반올림이면 5기가 1기라 한백의 예와 어긋나 올림으로 했다.
 */
export const outletUnits = (n: number) => Math.ceil(n / 4);

const qtyIn = (t: string | null | undefined): number | null => {
  const m = /(?<![\d.])(\d{1,4})\s*(?:기|대|개)(?![가-힣a-zA-Z])/.exec((t ?? '').normalize('NFC'));
  return m ? Number(m[1]) : null;
};

/**
 * 과금형 콘센트의 실제 수량 — 비고(K)에 적는다(공단 작성 방법). 자료명(J)의 수는 산정란(D)과 다를 때만 실제 수량으로 본다 —
 * 「차지인 4기 계약서」에 산정 4기면 그 4는 산정란의 수를 옮겨 적은 것이다. 「3kW」 · 「1,2차」에는 안 걸린다.
 */
function actualQtyAt(row: LegacyRow): { n: number; from: '비고' | '자료명' } | null {
  const k = qtyIn(row.note);
  if (k !== null) return { n: k, from: '비고' };
  const j = qtyIn(row.evidence);
  return j !== null && j !== row.d ? { n: j, from: '자료명' } : null;
}
/** 짝을 지을 때 — 자료명 · 비고에 적힌 수 어느 쪽이든 */
const actualQtyOf = (row: LegacyRow) => qtyIn(row.note) ?? qtyIn(row.evidence);

const hasNumber = (row: LegacyRow, act: EvidenceAct) =>
  !!act.number && flat(`${row.evidence ?? ''}${row.note ?? ''}`).includes(numberKey(act.number));

/**
 * 짝의 점수 — 신고번호 100 · 같은 날 40 · 같은 달 25 · 같은 해 8 · 자료명이 말하는 서류 10 · 기수 10 · 운영사 5 (행위신고 +1 —
 * 같은 날 문서가 여럿이면 수량을 말하는 쪽). 10 점이 안 되면 짝이 아니다(해만 같은 것으로는 짓지 않는다).
 * 짝이 될 만하면(10 점부터) ★공단이 인정하는 서류가 12 점 앞선다★(rank) — 자료명이 「차지인 입대의 의결서」라도 같은 칸에 차지인
 * 4기 설치 계약서가 있으면 그 계약서가 그 행위의 증빙이다(운영 HB-2026-135 — 의결서와 짝을 지어 「인정 안 됨」으로 짚었었다).
 * 수량 없는 행위신고증명서는 앞서지 않는다(accepted) — 같은 행위의 계약서 · 점검확인서가 있으면 그것이 증빙이다.
 * 과금형 콘센트는 증빙의 실제 수량을 4기당 1기로 바꾼 수도 산정란과 견준다(outletUnits).
 */
function pairScore(row: LegacyRow, when: RowWhen, act: EvidenceAct): { score: number; rank: number; by: string } {
  let score = 0;
  const by: string[] = [];
  if (hasNumber(row, act)) { score += 100; by.push('신고번호'); }
  if (act.date && when.date === act.date) { score += 40; by.push('같은 날'); }
  else if (act.date && when.month && act.date.startsWith(when.month)) { score += 25; by.push('같은 달'); }
  else if (act.date && when.year && act.date.startsWith(when.year)) { score += 8; by.push('같은 해'); }
  if (docsNamedIn(row.evidence).has(act.doc)) { score += 10; by.push('서류 종류'); }
  const n = countOf(act);
  if (n !== null && row.d !== null && (n === row.d || n === actualQtyOf(row)
    || (isOutlet(row.evidence, row.note, act.charger) && outletUnits(n) === row.d))) { score += 10; by.push('기수'); }
  if (sameOperator(row.note, act.operator) || sameOperator(row.evidence, act.operator)) { score += 5; by.push('운영사'); }
  if (act.doc === '행위신고' && n !== null) score += 1;
  return { score, rank: score >= 10 && accepted(act) ? score + 12 : score, by: by.join(' · ') };
}

/**
 * 같은 서류인가 — 협력사가 같은 공문을 여러 PDF 에 겹쳐 올리는 일이 흔하다(운영 HB-2026-055: 네 파일에 같은 처리 알림 · 필증이
 * 두세 번씩 — 겹친 것이 「엑셀에 없는 행위신고」로 짚혔다). 제목과 일자 · 번호 · 기수 중 하나가 있어야 같다고 본다
 * (제목도 아무것도 없는 사진끼리는 서로 다른 사진이다).
 */
const dupKey = (a: EvidenceAct): string | null =>
  a.title && (a.date || a.number || countOf(a) !== null)
    ? [a.doc, flat(a.title), a.date ?? '', a.number ? numberKey(a.number) : '', countOf(a) ?? '', a.kind ?? '',
      a.before ?? '', a.after ?? '', a.kw ?? '', flat(a.charger), opKey(a.operator)].join('|') : null;

const fmtKw = (kw: number) => `${Number.isInteger(kw) ? kw : kw.toFixed(1)}kW`;

/** 증빙 쪽 값 — 짝이 없는 증빙도 같은 모양으로 보인다 */
function actFacts(act: EvidenceAct) {
  const n = countOf(act);
  const span = act.before !== null || act.after !== null ? ` (${act.before ?? '?'} → ${act.after ?? '?'})` : '';
  return {
    doc: act.title && act.title !== DOC_LABEL[act.doc] ? `${DOC_LABEL[act.doc]} 「${act.title}」` : DOC_LABEL[act.doc],
    date: act.date,
    kind: act.kind,
    count: n !== null ? `${n}기${span}${act.charger ? ` · ${act.charger}` : ''}`
      : act.kw ? `기수 없음 · ${fmtKw(act.kw)}` : null,
    site: [act.site, act.addr].filter(Boolean).join(' · ') || null,
    operator: act.operator ?? null,
  };
}

/** 증빙 일자가 엑셀이 말하는 날 · 달 · 해에 드는가 */
const sameWhen = (when: RowWhen, date: string) =>
  when.date ? when.date === date : when.month ? date.startsWith(when.month) : !!when.year && date.startsWith(when.year);

/** 행위 뒤에 나는 서류 — 사용검사 공문 · 필증, 전기안전점검확인서 */
const FOLLOW_UP: ReadonlySet<EvidenceDoc> = new Set(['사용검사', '안전점검', '필증']);

/** 뒤에 나는 서류가 엑셀 일자보다 뒤(한 해 안)인가 — 그 행위의 뒤처리일 수 있다 */
function afterAct(act: EvidenceAct, when: RowWhen): boolean {
  if (!FOLLOW_UP.has(act.doc) || !act.date || !when.year) return false;
  const start = when.date ?? (when.month ? `${when.month}-01` : `${when.year}-01-01`);
  const end = `${Number(start.slice(0, 4)) + 1}${start.slice(4)}`;
  return act.date > start && act.date <= end;
}

const sheetDateText = (row: LegacyRow, when: RowWhen) => {
  const b = row.dateText ?? row.date;
  if (when.from === '자료명') return `${b ? `「${b}」` : '비어 있음'} · 자료명에 ${when.date ?? when.month}`;
  return b ?? '비어 있음';
};

/**
 * 과금형 콘센트 줄의 기수 — 엑셀 산정란(D)은 환산 수량, 비고(K)가 실제 수량이다(공단 작성 방법). 셋을 본다:
 * 증빙의 수 = 실제 수량 · 산정란 = 실제 수량(없으면 증빙의 수)을 4기당 1기로 올린 수 · 비고에 실제 수량이 적혔는가.
 */
function outletField(row: LegacyRow, act: EvidenceAct, n: number | null, evCount: string | null): FieldCheck {
  const at = actualQtyAt(row);
  const actual = at?.n ?? null;
  const sheet = [row.d !== null ? `산정 ${row.d}기` : '산정 없음', at ? `실제 ${at.n}기(${at.from})` : null].filter(Boolean).join(' · ');
  const evidence = n !== null ? `${evCount} → 산정 ${outletUnits(n)}기` : evCount;
  const base = actual ?? n;
  const diffs: string[] = [];
  if (actual !== null && n !== null && n !== actual) diffs.push('실제 수량이 다름');
  if (base !== null && row.d !== null && row.d !== outletUnits(base)) {
    diffs.push(`산정란 — 콘센트 ${base}기면 ${outletUnits(base)}기(4기당 1기 · 남으면 올림)`);
  }
  if (diffs.length > 0) return { key: '기수', sheet, evidence, verdict: 'diff', why: diffs.join(' · ') };
  const unsure = n === null ? (act.kw ? `증빙에 기수 없이 용량(${fmtKw(act.kw)})만` : '증빙에서 기수를 읽지 못함')
    : row.d === null ? '엑셀 산정란 비어 있음'
    : actual === null ? '과금형 콘센트 — 비고란에 실제 수량 없음' : null;
  return unsure
    ? { key: '기수', sheet, evidence, verdict: 'unsure', why: unsure }
    : { key: '기수', sheet, evidence, verdict: 'ok', why: null };
}

/**
 * 짝지은 엑셀 줄과 증빙을 항목마다 견준다.
 * ★엑셀 일자가 비었거나 달까지만이어도 줄을 막지 않는다★ — 그 줄의 증빙이 맞는지가 물음이고, 빈 일자는 곁글로 남긴다(한백에게
 * 2026-11-30 제안한 그대로). 증빙에 일자 · 기수 · 주소가 없으면 확인 필요다 — 공단은 행위일자 · 기수 · 내용 · 주소가 다 적힌 자료만 본다.
 */
function fieldsOf(row: LegacyRow, act: EvidenceAct, site: SiteRef | null): FieldCheck[] {
  const when = whenOf(row);
  const f = actFacts(act);
  const out: FieldCheck[] = [];

  const n = countOf(act);
  const accept = EVIDENCE_ACCEPT[act.doc];
  const noQty = act.doc === '행위신고' && n === null;
  out.push({
    key: '서류', sheet: row.evidence, evidence: f.doc,
    verdict: accepted(act) ? 'ok' : accept === 'ask' ? 'unsure' : 'diff',
    why: noQty ? '수량 없는 행위신고증명서 — 공단 인정 안 됨'
      : accept === 'no' ? `${DOC_LABEL[act.doc]} — 공단 인정 안 됨`
      : act.doc === '사진대지' ? '사진대지는 공인기관 공문과 같이여야 인정'
      : act.doc === '설치확인서' ? '공단 인정 목록에 없음 — 반려될 수 있음'
      : accept === 'ask' ? '어떤 서류인지 가리지 못함' : null,
  });

  const sheetDate = sheetDateText(row, when);
  if (!act.date) out.push({ key: '일자', sheet: sheetDate, evidence: null, verdict: 'unsure', why: '증빙에 일자 없음' });
  else if (when.year && !sameWhen(when, act.date) && afterAct(act, when)) {
    // 사용검사 · 점검은 행위신고 · 설치 뒤에 난다 — 엑셀 일자가 신고일이면 어긋남이 아니다(운영 HB-2026-087 · 055)
    out.push({ key: '일자', sheet: sheetDate, evidence: act.date, verdict: 'unsure', why: `${DOC_LABEL[act.doc]} 일자가 엑셀 일자 뒤 — 같은 행위인지 확인` });
  } else if (when.date) {
    out.push(when.date === act.date
      ? { key: '일자', sheet: sheetDate, evidence: act.date, verdict: 'ok' }
      : { key: '일자', sheet: sheetDate, evidence: act.date, verdict: 'diff', why: '일자가 다름' });
  } else if (when.month) {
    out.push(act.date.startsWith(when.month)
      ? { key: '일자', sheet: sheetDate, evidence: act.date, verdict: 'ok', why: '엑셀은 달까지만' }
      : { key: '일자', sheet: sheetDate, evidence: act.date, verdict: 'diff', why: '달이 다름' });
  } else if (when.year) {
    out.push(act.date.startsWith(when.year)
      ? { key: '일자', sheet: sheetDate, evidence: act.date, verdict: 'info', why: '엑셀은 해까지만' }
      : { key: '일자', sheet: sheetDate, evidence: act.date, verdict: 'diff', why: '해가 다름' });
  } else {
    out.push({ key: '일자', sheet: sheetDate, evidence: act.date, verdict: 'info', why: '엑셀 일자 비어 있음' });
  }

  const rk = kindKey(row.kind);
  const ak = kindKey(act.kind);
  if (row.kind || act.kind) {
    out.push({
      key: '구분', sheet: row.kind, evidence: act.kind,
      verdict: rk && ak ? (rk === ak ? 'ok' : 'diff') : 'info', why: rk && ak && rk !== ak ? '구분이 다름' : null,
    });
  }

  if (noQty) {
    out.push({ key: '기수', sheet: row.d === null ? null : `${row.d}기`, evidence: f.count, verdict: 'diff', why: '행위신고증명서에 수량 없음' });
  } else if (isOutlet(row.evidence, row.note, act.charger)) {
    out.push(outletField(row, act, n, f.count));
  } else if (n === null) {
    out.push({ key: '기수', sheet: row.d === null ? null : `${row.d}기`, evidence: f.count, verdict: 'unsure',
      why: act.kw ? `증빙에 기수 없이 용량(${fmtKw(act.kw)})만` : '증빙에서 기수를 읽지 못함' });
  } else if (row.d === null) {
    out.push({ key: '기수', sheet: null, evidence: f.count, verdict: 'unsure', why: '엑셀에 기수 없음' });
  } else {
    out.push(n === row.d
      ? { key: '기수', sheet: `${row.d}기`, evidence: f.count, verdict: 'ok' }
      : { key: '기수', sheet: `${row.d}기`, evidence: f.count, verdict: 'diff', why: '기수가 다름' });
  }

  if (site) {
    const consoleSite = `콘솔 ${[site.name, site.addr].filter(Boolean).join(' · ')}`;
    if (!act.site && !act.addr) {
      out.push({ key: '현장', sheet: consoleSite, evidence: null, verdict: 'unsure', why: '증빙에 현장 이름 · 주소 없음' });
    } else {
      const m = siteMatchOf(site, { name: act.site ?? null, addr: act.addr ?? null });
      out.push({
        key: '현장', sheet: consoleSite, evidence: f.site,
        verdict: m === 'same' ? 'ok' : m === 'other' ? 'diff' : 'info',
        why: m === 'other' ? '다른 현장의 증빙으로 보임' : m === 'unknown' ? '이 현장인지 가리지 못함' : null,
      });
    }
  }

  // 운영사는 나란히만 — 양도 · 인수로 이름이 바뀌는 일이 흔하다(티비유 → 에바 · 지엔텔 → GS차지비).
  // 엑셀에는 운영사 칸이 없고 비고(K)에 적는다 — 비고의 다른 말(「과금형 콘센트 18기」)이 운영사로 읽히지 않게 비고라고 적는다
  if (row.note || act.operator) {
    out.push({ key: '운영사', sheet: row.note ? `비고 「${row.note}」` : null, evidence: act.operator ?? null, verdict: 'info' });
  }
  return out;
}

/** 짝 없는 증빙의 항목 — 견주지 않고 읽은 것만 */
function looseFields(act: EvidenceAct): FieldCheck[] {
  const f = actFacts(act);
  return ([
    ['서류', f.doc], ['일자', f.date], ['구분', f.kind], ['기수', f.count], ['현장', f.site], ['운영사', f.operator],
  ] as Array<[FieldKey, string | null]>)
    .filter(([, v]) => v !== null)
    .map(([key, evidence]) => ({ key, sheet: null, evidence, verdict: 'info' as const }));
}

/** 항목들로 줄의 판정 — 다름이 하나라도 있으면 어긋남, 못 읽은 것이 있으면 확인 필요 */
function lineOf(row: LegacyRow, act: EvidenceAct, fields: FieldCheck[], pairedBy: string): CheckLine {
  const bad = fields.filter((x) => x.verdict === 'diff');
  const unsure = fields.filter((x) => x.verdict === 'unsure');
  // 다름은 두 값을 같이 적는다(서류는 까닭이 곧 값이다 — 「자산양수도계약서 — 공단 인정 안 됨」) · 확인 필요는 까닭만
  const say = (xs: FieldCheck[]) => xs.map((x) => (x.verdict === 'diff' && x.key !== '서류'
    ? `${x.key} — 엑셀 ${x.sheet ?? '없음'} · 증빙 ${x.evidence ?? '없음'}`
    : `${x.key} — ${x.why ?? `엑셀 ${x.sheet ?? '없음'} · 증빙 ${x.evidence ?? '없음'}`}`)).join(' · ');
  return {
    verdict: bad.length > 0 ? 'diff' : unsure.length > 0 ? 'unsure' : 'ok',
    row, act, actCount: countOf(act), fields, pairedBy,
    why: bad.length > 0 ? say(bad) : unsure.length > 0 ? say(unsure) : null,
  };
}

/** 설계도면이 증빙인 줄 — 「도면」 · 「준공 시」 */
const isDrawingRow = (row: LegacyRow) => /도면|준공시|준공당시/.test(flat(`${row.evidence ?? ''}${row.note ?? ''}`));

export function compareLegacy(
  sheet: LegacySheet,
  input: EvidenceAct[],
  ctx: {
    /** 계약 접수일 — 이 날 이후의 신고는 이번 설치 건이다. 모르면 null */
    since: string | null;
    /** 콘솔의 그 현장 — 증빙이 이 단지의 것인지 본다. 없으면 그 항목을 견주지 않는다 */
    site?: SiteRef | null;
  }
): Pick<PreInstallCheck, 'lines' | 'standing'> {
  const isCurrent = (a: EvidenceAct) => a.doc === '행위신고' && !!ctx.since && !!a.date && a.date >= ctx.since;
  const site = ctx.site ?? null;
  // 같은 서류가 여러 파일에 겹쳐 있으면 하나로 본다 — 겹친 수는 그 증빙의 곁글로(dupKey)
  const copies = new Map<EvidenceAct, number>();
  const acts: EvidenceAct[] = [];
  {
    const first = new Map<string, EvidenceAct>();
    for (const a of input) {
      const k = dupKey(a);
      const seen = k ? first.get(k) : undefined;
      // 한 파일 안의 같은 모양은 다른 서류다(동마다 같은 양식) — 다른 파일에 또 있을 때만 겹친 것
      if (seen && seen.file !== a.file) { copies.set(seen, (copies.get(seen) ?? 0) + 1); continue; }
      if (k) first.set(k, a);
      acts.push(a);
    }
  }
  const copyNote = (a: EvidenceAct) => (copies.get(a) ? `같은 서류가 ${copies.get(a)}번 더 있음` : null);
  const used = new Set<EvidenceAct>();
  const paired = new Map<LegacyRow, CheckLine>();

  // 짝을 지을 줄 — 보조사업 설치분(증빙 면제)과 설계도면 줄(사람이 본다)은 따로 간다
  const candidates = sheet.rows.filter((r) => !rowSubsidy(r) && !isDrawingRow(r));
  const pool = acts.filter((a) => !isCurrent(a) && a.doc !== '도면');

  // 점수가 높은 짝부터 — 같은 점수면 엑셀 줄 차례 · 증빙 차례
  const scored = candidates.flatMap((row, ri) => {
    const when = whenOf(row);
    return pool.map((act, ai) => ({ row, act, ri, ai, ...pairScore(row, when, act) }));
  }).filter((x) => x.score >= 10)
    .sort((a, b) => b.rank - a.rank || a.ri - b.ri || a.ai - b.ai);
  for (const x of scored) {
    if (paired.has(x.row) || used.has(x.act)) continue;
    used.add(x.act);
    paired.set(x.row, lineOf(x.row, x.act, fieldsOf(x.row, x.act, site), x.by));
  }
  // 남은 줄 하나 · 남은 증빙 하나면 그 둘이 짝이다 — 일자 칸이 비고 자료명도 엉성한 줄(「계약서류」)이 흔하다
  const restRows = candidates.filter((r) => !paired.has(r));
  const restActs = pool.filter((a) => !used.has(a));
  if (restRows.length === 1 && restActs.length === 1) {
    used.add(restActs[0]);
    paired.set(restRows[0], lineOf(restRows[0], restActs[0], fieldsOf(restRows[0], restActs[0], site), '남은 증빙 하나'));
  }

  // 같은 행위를 받치는 다른 증빙 — 짝 없이 남은 것 중 그 줄의 일자에 들거나 그 뒤 한 해 안이고 어긋나는 항목이 없는 것(more)
  for (const act of pool) {
    if (used.has(act) || !act.date) continue;
    let best: { line: CheckLine; fields: FieldCheck[]; score: number } | null = null;
    for (const line of paired.values()) {
      const row = line.row!;
      const when = whenOf(row);
      if (!hasNumber(row, act) && !sameWhen(when, act.date) && !afterAct(act, when)) continue;
      const { score } = pairScore(row, when, act);
      if (score < 10 || (best && best.score >= score)) continue;
      const fields = fieldsOf(row, act, site);
      // 수량 없는 행위신고증명서는 그 서류가 인정되지 않을 뿐 같은 행위다 — 다른 증빙이 받치는 줄에 붙는다(「엑셀에 없는 행위신고」로 짚지 않게)
      const noQty = act.doc === '행위신고' && countOf(act) === null;
      if (fields.some((x) => x.verdict === 'diff' && !(noQty && (x.key === '서류' || x.key === '기수')))) continue;
      best = { line, fields, score };
    }
    if (!best) continue;
    used.add(act);
    best.line.more = [...(best.line.more ?? []), { act, fields: best.fields }];
  }
  // 붙인 증빙이 더 낫게 받치면(맞음 > 확인 필요 > 어긋남) 그것이 그 줄의 증빙이다
  const RANK: Partial<Record<LineVerdict, number>> = { ok: 2, unsure: 1, diff: 0 };
  for (const [row, line] of paired) {
    if (!line.more) continue;
    const all = [{ act: line.act!, fields: line.fields ?? [] }, ...line.more];
    const judged = all.map((x) => ({ x, line: lineOf(row, x.act, x.fields, line.pairedBy ?? '') }));
    const top = judged.reduce((a, b) => ((RANK[b.line.verdict] ?? 0) > (RANK[a.line.verdict] ?? 0) ? b : a));
    if (top.x === all[0]) continue;
    paired.set(row, { ...top.line, pairedBy: line.pairedBy, more: all.filter((x) => x !== top.x) });
  }

  const lines: CheckLine[] = [];
  for (const row of sheet.rows) {
    const line = paired.get(row);
    if (line) { lines.push(line); continue; }
    // 보조사업 설치분 — 사업연도·대기번호가 있어야 면제다(subsidyIdOf). 읽은 번호를 곁글로 남겨 사람이 이력 조회와 견준다
    const id = rowSubsidy(row);
    if (id) {
      lines.push({ verdict: 'exempt', row, act: null, actCount: null, why: `보조사업 ${id.year}년 ${id.no}번 · 증빙 면제` });
      continue;
    }
    /*
     * ★설계도면이 증빙인 줄은 「개별 검토 필요」다★ (한백 지시 2026-10-06).
     * 준공 때 건설사가 설치한 충전기는 행위신고가 없어 도면으로 센다(안내문 유형 6 · 공단도 「준공 당시 건설사 설계도면」을 받는다) —
     * 행위 일자는 사용승인일이라 도면에 찍힌 날짜와 짝이 안 맞고, 기수도 도면의 기호를 세어야 한다.
     * 코드가 맞다 틀리다 할 수 없으니 「증빙 없음」으로 짚지 않고 사람에게 넘긴다.
     * 증빙 칸에 도면이 있으면 그 줄에 붙여 어느 파일을 보면 되는지 보이게 한다.
     */
    if (isDrawingRow(row)) {
      const drawing = acts.find((a) => a.doc === '도면' && !used.has(a));
      if (drawing) used.add(drawing);
      lines.push({
        verdict: 'review', row, act: drawing ?? null, actCount: drawing ? countOf(drawing) : null,
        why: drawing ? '설계도면 증빙' : '설계도면 증빙 — 증빙 칸에서 도면을 찾지 못함',
      });
      continue;
    }
    const w = whenOf(row);
    lines.push({
      verdict: 'no-evidence', row, act: null, actCount: null,
      why: /보조/.test(flat(`${row.evidence ?? ''}${row.note ?? ''}`))
        ? '보조사업 표기에 사업연도·대기번호가 없어 면제 불가'
        : `${row.kind ?? '행위'} ${row.d ?? '?'}기${w.date ?? w.month ? ` (${w.date ?? w.month})` : ''}의 증빙을 찾지 못함`,
    });
  }

  for (const act of acts) {
    if (used.has(act)) continue;
    const current = isCurrent(act);
    const loose = act.doc === '행위신고' && !current;
    lines.push({
      verdict: current ? 'current' : loose ? 'no-row' : 'extra',
      row: null, act, actCount: countOf(act), fields: looseFields(act),
      why: [current ? '이번 설치 건의 신고 — 기설치 이력이 아님'
        : loose ? `${act.date ?? '날짜 없음'} 행위신고가 엑셀에 없음${countOf(act) === null ? ' · 수량 없음(공단 인정 안 됨)' : ''}`
        : EVIDENCE_ACCEPT[act.doc] === 'no' ? `${DOC_LABEL[act.doc]} — 공단 인정 안 됨 · 어느 줄에도 안 붙음` : '어느 줄에도 안 붙음',
      copyNote(act)].filter(Boolean).join(' · '),
    });
  }
  // 짝지은 증빙이 겹쳐 있었으면 그 줄의 서류 항목에도 적는다(어긋남은 아니다)
  const noted = (act: EvidenceAct, fields: FieldCheck[]) => {
    const note = copyNote(act);
    return note ? fields.map((f) => (f.key === '서류' && !f.why ? { ...f, why: note } : f)) : fields;
  };
  for (const l of lines) {
    if (!l.row || !l.act) continue;
    if (l.fields) l.fields = noted(l.act, l.fields);
    if (l.more) l.more = l.more.map((m) => ({ act: m.act, fields: noted(m.act, m.fields) }));
  }

  /*
   * ★「지금 서 있는 수」를 행위신고의 「행위 전 · 후」로 견주지 않는다★ (공단 기준 — 한백 2026-11-30). 그 수가 어떻게 생긴 것인지
   * 알 수 없어 공단이 인정하지 않는다. 엑셀의 줄마다 그 행위의 증빙이 맞는지가 전부다 — standing 은 null(옛 결과에만 있다).
   * 콘솔의 조사 결과(있음/없음)와 견주던 줄은 2026-10-15 에 걷었다(components/project/PreInstall 머리 주석).
   */
  return { lines, standing: null };
}

/** 대조에 쓴 파일과 지금 칸의 파일이 같은가 — 다르면 지난 결과를 믿지 않는다(「서류가 바뀜」) */
export function sameFiles(a: string[], b: string[]): boolean {
  return a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');
}

/** 대조가 견주는 칸 — 설치이력·증빙. 지금 이 두 칸의 파일이 「대조에 쓴 파일」과 같아야 한다 */
export const CHECKED_KINDS = ['legacylog', 'legacyev'] as const;

/** 두 칸의 지금 파일 주소 — 화면(PreInstall)과 저장소(계약 확인)가 같은 값을 만든다 */
export function checkedFilesOf(documents: Array<{ kind: string; files: Array<{ url: string }> }>): string[] {
  return CHECKED_KINDS.flatMap((k) => documents.find((d) => d.kind === k)?.files.map((f) => f.url) ?? []);
}

/**
 * ★설치이력을 PDF 로도 냈으면 대조하지 않는다★ (한백 지시 2026-10-07 「기설치 설치이력을 PDF 로도 올린 거면 모든 자료를
 * 한꺼번에 다 줬다는 거야 — 대조 안 해도 돼, 계약 확인으로 넘어가게」). 설치이력 칸에 PDF(스캔한 날인본·이력+증빙
 * 묶음)가 한 장이라도 있으면 그 현장은 자료를 한 묶음으로 다 낸 것으로 보고 대조를 계약 확인의 조건에서 뺀다.
 * 대조 결과가 있으면 화면은 그대로 보여준다(참고) — 막지만 않는다.
 */
export function bundledAsPdf(documents: Array<{ kind: string; files: Array<{ name: string }> }>): boolean {
  return documents.find((d) => d.kind === 'legacylog')?.files.some((f) => /\.pdf$/i.test(f.name)) ?? false;
}

/**
 * ★계약 확인을 막는 대조 사정★ — null 이면 통과 (한백 지시 2026-10-07 「검증 필수」).
 *
 * 보조사업(기설치 조사를 하는 현장)이고 서류가 콘솔에 있는 현장만 본다 — 이관 현장은 서류가 노션에
 * 있어 대조할 것이 없다(계약 확인의 docsExempt 와 같은 면제). 통과는 둘 중 하나다:
 *   · 지금 칸의 파일로 돌린 대조가 짚을 것 0 · 개별 검토 0
 *   · 남아 있어도 한백이 그 결과를 보고 「확인함」으로 넘김(accepted)
 * 파일이 바뀌면 둘 다 무효다 — 확인한 것은 그때의 서류다.
 *
 * ★한백이 대조 없이 넘기면 보지 않는다★ (skipped · 한백 2026-11-26 「기설치 조사에서 대조없이 넘어갈수있게 force 버튼」) —
 * 대조 전 · 서류 바뀜처럼 볼 결과가 없을 때 쓰는 문이다. 결과가 아니라 현장에 붙어(projects.pre_check_skipped_*) 다시 대조하거나
 * 서류가 바뀌어도 그대로고, 무르는 것은 한백의 「넘김 취소」다.
 *
 * 글은 계약 확인 단추 이름에 그대로 붙는다(「… — 계약 확인 불가」, 화면 규칙 3).
 */
export function preCheckBlocker(input: {
  /** 보조사업이고 이관 현장이 아닌가 */
  needed: boolean;
  check: PreInstallCheck | null | undefined;
  /** 지금 설치이력·증빙 칸의 파일 주소(checkedFilesOf) */
  currentFiles: string[];
  /** 설치이력을 PDF 로도 냈다 — 대조하지 않는다(bundledAsPdf) */
  bundled?: boolean;
  /** 한백이 대조 없이 넘겼다(project.preCheckSkipped) */
  skipped?: boolean;
  /** 현장의 운영사 — 운영사 직인을 받는지 가른다(operatorSealNeeded) */
  cpo: string;
}): string | null {
  if (!input.needed || input.bundled || input.skipped) return null;
  const c = input.check;
  if (!c) return '기설치 대조 전';
  if (!sameFiles(c.files, input.currentFiles)) return '기설치 서류 바뀜 — 다시 대조';
  // 순수 보조사업 이력 — 증빙이 필요 없어 검수하지 않는다(subsidyOnly, 한백 지시 2026-10-08)
  if (c.subsidyOnly) return null;
  // 항목별 대조 · 공단 인정 범위 전의 결과 — 그때의 「맞음」 · 「확인함」은 지금 기준이 아니다(PRECHECK_VERSION)
  if (outdatedPreCheck(c)) return OUTDATED_REASON;
  const left = issueCount(c, input.cpo) + reviewCount(c);
  if (left > 0 && !c.accepted) return `기설치 대조 ${left}건 미확인`;
  return null;
}
