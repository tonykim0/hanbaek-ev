/**
 * 기설치 증빙을 읽는다 — 행위신고증명서 · 설치 계약서 · 전기안전점검확인서 …에 ★적힌 것★만.
 *
 * 판독은 읽기만 한다. 엑셀과 맞는지는 코드가 가른다(lib/preinstall-check) — 판독에게
 * 「맞는지 봐 달라」고 물으면 같은 서류에 날마다 다른 답이 온다.
 *
 * 서식이 제각각이다: 행위신고증명서의 「①행위전 ②행위후」 표는 기수를 숫자 칸에 적기도 하고
 * (2021 금천효성1차: 4 → 8) 용도 글자 안에 적고 숫자 칸은 면적 0 으로 두기도 한다
 * (2025 같은 현장: 「기존8면+신규설치8면 총16면」). 그래서 숫자 칸이 아니라 ★충전기 기수★를
 * 읽으라고 묻는다.
 *
 * 서버 전용.
 */
import type { NormalizedFile } from './files';
import { askPdfJson, preparePdfs } from './vision-ask';
import { nameOfAnswer, shownName } from './check-kit';
import { EVIDENCE_DOCS, type EvidenceAct, type EvidenceDoc, type SheetScan } from './preinstall-check';

/* 판독 호출(모델·거절 처리·나눠 읽기)은 lib/vision-ask 에 있다 — 운영사 직인 읽기(lib/cpo-seal)와 같이 쓴다 */

const DOCS = EVIDENCE_DOCS;
const KINDS = ['신규 설치', '교체 설치', '철거'] as const;

/*
 * ★2026-11-30 — 엑셀 한 줄과 증빙을 항목마다 견주려고 더 읽는다★ (한백 「실제 설치이력 파일 내용과 증빙이 하나하나 다 일치하는지」):
 * 서류 종류를 공단 인정 범위에 맞춰 가르고(lib/preinstall-check EVIDENCE_ACCEPT — 자산양수도계약서 · 사진 · 의결서는 인정 안 됨),
 * 이 단지의 서류인지 볼 신청자 · 주소, 운영사, 기수 없이 용량만 적힌 문서(전기안전점검확인서 「380V / 28kW」)의 용량을 읽는다.
 * 판단은 여전히 코드다 — 여기서는 적힌 것만.
 */
export function evidencePrompt(names: string[]): string {
  return `한백 EV 충전기 사업의 「기설치 충전기 증빙」 문서들입니다. 각 문서에 ★인쇄된 것(손글씨 포함 — 적힌 것)만★ 읽어 JSON 으로 답하세요.
판단·추측·계산 결과를 지어내지 마세요. 안 보이면 null 입니다. JSON 외의 글은 쓰지 마세요.

## 문서 (${names.length}개 — originalName 에 이 이름을 그대로)
${names.map((n, i) => `${i + 1}. ${shownName(n)}`).join('\n')}

## 답 모양
{"acts":[{"originalName":"…","doc":"계약서","title":"전기자동차 충전기 설치 계약서(공용)","date":"2022-09-01","number":null,"kind":"신규 설치","before":null,"after":null,"count":4,"charger":"완속충전기","kw":null,"site":"호남신학대학교","addr":"광주광역시 남구 제중로 77 (양림동)","operator":"GS커넥트주식회사","issuer":null}]}

## 항목
- 문서마다 한 항목 이상. 기수가 안 보이는 문서도 항목을 내고 숫자는 null.
  한 문서(증명서 한 장)에 행위가 둘 이상 적혀 있으면(예: 교체 설치 + 신규 설치) 행위마다 한 항목.
  한 파일에 서로 다른 문서가 묶여 있으면(계약서 + 사진) 문서마다 한 항목.
- doc: ${DOCS.join(' · ')} 중 하나.
  행위신고 = 공동주택 행위신고증명서 · 행위허가증명서 · 행위신고 처리 통보(지자체).
  사용검사 = 사용검사필증 · 사용검사 관련 지자체 공문.
  계약서 = 충전기 설치 계약서 · 설치 협약서 · 부지사용 협약서(충전기를 놓기로 한 계약).
  양수도계약서 = 자산양수도 · 사업양수도 · 양도양수 계약서(충전기의 주인 · 운영사가 바뀐 계약).
  안전점검 = 한국전기안전공사 전기안전점검확인서 · 사용전검사 필증 · 안전점검 필증.
  한전포털 = 한국전력 「전력데이터 개방 포털」의 충전기 내역 화면.
  공문 = 지자체 · 공사 · 공단 등 기관의 공문(위 둘이 아닌 것). 사진대지 = 사진을 붙여 설명한 대지.
  도면 = 설계도면 · 배치도. 사진 = 사진만 있는 것. 의결서 = 입주자대표회의 의결서 · 회의록.
  신청서 = 충전기 설치 신청서. 설치확인서 = 운영사 · 충전사업자가 발급한 설치 완료 확인서 · 설치 확인서(계약서가 아니다).
  어느 것도 아니면 기타.
- title: 문서 첫머리에 인쇄된 제목.
- date: 문서의 발급·신고·증명 날짜(YYYY-MM-DD). 행위신고증명서는 「위와 같이 신고를 하였음을 증명합니다」 아래 날짜.
  계약서는 계약일, 필증 · 점검확인서는 발급일(점검일만 있으면 점검일), 한전포털은 화면에 적힌 설치 · 사용 시작일.
- number: 신고번호·허가번호·문서번호가 인쇄돼 있으면 그대로(「제」·「호」는 빼고). 없으면 null.
- before / after: 「①행위전」「②행위후」에 적힌 ★전기차 충전기 기수(= 충전기 주차면 수)★.
  ★서식은 「용도 · 면적(㎡)」 두 칸인데, 충전기 신고는 면적 칸에 기수를 적는 일이 흔하다★ —
  용도가 전기차충전기·충전시설인 칸 옆의 숫자는 면적 칸에 있어도 기수로 읽는다
  (예: 용도 「부대시설(전기차충전기)」 · 면적 칸 「4」 → 4).
  용도 글자 안에 기수가 따로 적혀 있으면 그것이 먼저다 — 그때 면적 칸은 0 인 일이 많다
  (예: 「주차장(설치전-기존설치8면)」 · 0 → before 8, 「기존8면+신규설치8면 총16면」 · 0 → after 16).
  행위전 용도가 그냥 주차장·지하주차장이고 충전기 표기가 없으면 before 는 0.
  행위신고가 아닌 문서는 null.
- count: 이 행위로 설치·교체·철거한 기수가 문서에 적혀 있으면 그 수(예: 「전기차충전기8기설치」 → 8).
  계약서 · 필증 · 포털 내역은 거기 적힌 충전기 대수(수량 칸 「4기」 · 손글씨 「4기」 포함 · 포털은 줄 수).
  적혀 있지 않으면 null — 전후 차이를 계산하거나 용량을 나눠 넣지 말 것.
- charger: 충전기 종류가 적혀 있으면 그대로(「완속충전기」 · 「급속」 · 「과금형 콘센트」 · 「7kW」). 없으면 null.
- kw: 기수 대신 설비 용량만 적혀 있으면(예: 전기안전점검확인서 「점검전기설비 380V / 28kW」) 그 kW 숫자. 없으면 null.
- site: 신청자 · 설치 장소 · 고객의 이름(아파트 단지명 · 관리사무소 · 기관명). 충전사업자 이름이 아니다. 없으면 null.
- addr: 설치 장소 · 신청자의 주소를 적힌 그대로(도로명이든 지번이든). 충전사업자 · 기관의 주소가 아니다. 없으면 null.
- operator: 충전사업자 · 공급자 · 운영사 이름(「GS커넥트주식회사」 · 「에버온」). 점검확인서 · 포털은 신청인 · 사업자 칸. 없으면 null.
- issuer: 그 문서를 발급 · 증명한 기관(「○○시 ○○구청」 · 「한국전기안전공사」 · 「한국전력공사」). 계약서처럼 당사자끼리 쓴 문서는 null.
- kind: ${KINDS.join(' · ')} 중 하나. 충전기가 새로 늘면 신규 설치, 바꾸면 교체 설치, 걷으면 철거. 알 수 없으면 null.`;
}

interface RawAct {
  originalName?: unknown; doc?: unknown; title?: unknown; date?: unknown; number?: unknown;
  kind?: unknown; before?: unknown; after?: unknown; count?: unknown;
  charger?: unknown; kw?: unknown; site?: unknown; addr?: unknown; operator?: unknown; issuer?: unknown;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);
const kwOf = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v * 10) / 10 : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const ymd = (v: unknown): string | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(v) ?? '');
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};

/**
 * 운영사의 설치 완료 확인서 — 판독이 기타 · 계약서 · 공문으로 고르는 일이 있어 제목으로 바로잡는다(공단 인정 목록에 없다 —
 * 계약서로 두면 인정으로 넘어간다, 한백 2026-12-01 「이건 모호. 공단 반려가능성있음」)
 */
export function docOfAnswer(doc: unknown, title: string | null): EvidenceDoc {
  const d: EvidenceDoc = DOCS.includes(doc as EvidenceDoc) ? (doc as EvidenceDoc) : '기타';
  const t = (title ?? '').normalize('NFC').replace(/\s+/g, '');
  if ((d === '기타' || d === '계약서' || d === '공문') && /설치(?:완료)?확인서/.test(t) && !/계약/.test(t)) return '설치확인서';
  return d;
}

/** 판독의 답을 다듬는다 — 이름은 보낸 것 중 하나로, 값은 정해진 것 중 하나로 */
export function actsOf(raw: unknown, names: string[]): EvidenceAct[] {
  const list = (raw as { acts?: RawAct[] } | null)?.acts;
  if (!Array.isArray(list)) return [];
  return list.flatMap((a) => {
    const file = nameOfAnswer(names, str(a.originalName));
    if (!file) return [];
    return [{
      file,
      doc: docOfAnswer(a.doc, str(a.title)),
      title: str(a.title),
      date: ymd(a.date),
      number: str(a.number)?.replace(/^제\s*/, '').replace(/\s*호$/, '') ?? null,
      kind: (KINDS as readonly string[]).includes(a.kind as string) ? (a.kind as EvidenceAct['kind']) : null,
      before: num(a.before),
      after: num(a.after),
      count: num(a.count),
      charger: str(a.charger),
      kw: kwOf(a.kw),
      site: str(a.site),
      addr: str(a.addr),
      operator: str(a.operator),
      issuer: str(a.issuer),
    }];
  });
}

const ask = (batch: NormalizedFile[], text: string) => askPdfJson(batch, text, 'preinstall-check');
const prepare = (files: { name: string; buffer: Buffer }[]) => preparePdfs(files, 'preinstall-check');

/** 증빙 칸의 파일들을 읽는다 */
export async function readEvidence(
  files: { name: string; buffer: Buffer }[]
): Promise<{ acts: EvidenceAct[]; unread: string[] }> {
  const { batches, unread } = await prepare(files);
  const acts: EvidenceAct[] = [];
  for (const batch of batches) {
    const names = batch.map((f) => f.name);
    const got = actsOf(await ask(batch, evidencePrompt(names)), names);
    acts.push(...got);
    // 답에 아예 없는 파일은 읽지 못한 것이다
    for (const n of names) if (!got.some((a) => a.file === n)) unread.push(n);
  }
  return { acts, unread };
}

/* ── 설치이력 스캔본(날인본) ─────────────────────────────────────────────────
 * ★기설치가 없을 때 운영사·아파트 직인이 없으면 보완요청★ (한백 지시 2026-10-07).
 * 날인본은 엑셀에 도장 그림을 박아 오기도 하지만(lib/legacy-sheet 가 코드로 본다), 출력해 찍고 스캔해
 * 오는 일이 많다 — 경주국태그린빌의 첫 판은 아파트 직인만 있고 사업수행기관 칸이 비어 보완요청됐다.
 * 스캔본은 그림이라 판독이 본다. 도장이 찍혔는지만 묻는다 — 누구 도장인지는 이름 칸이 말한다.
 */

export function scanPrompt(names: string[]): string {
  return `「신청지점(대기번호)별 충전기 설치 및 철거·교체 현황」(기설치 충전기 설치이력) 양식을 출력해 날인하고 스캔한 문서입니다.
인쇄된 것과 찍힌 것만 읽어 JSON 으로 답하세요. 추측하지 마세요. JSON 외의 글은 쓰지 마세요.

## 문서 (${names.length}개 — originalName 에 이 이름을 그대로)
${names.map((n, i) => `${i + 1}. ${shownName(n)}`).join('\n')}

## 답 모양
{"files":[{"originalName":"…","form":true,"applicant":{"name":"세경1차아파트관리사무소","seal":true},"operator":{"name":"현대엔지니어링 주식회사","seal":false},"total":0}]}

## 항목
- form: 서명 칸 「(설치 신청자)」·「(사업수행기관)」이 있으면 true. 서명 칸이 없는 옛 양식이거나 다른 문서면 false 이고
  applicant·operator 는 null. (total 은 form 과 상관없이 읽는다.)
- applicant: 「(설치 신청자)」 칸. name = 「신청자명 :」 뒤에 적힌 이름(비었으면 null).
  seal = 그 칸 안이나 칸에 걸쳐 ★도장(인영)이 찍혀 있으면 true★ — 붉은(흑백 스캔이면 검은) 네모·동그라미 도장 자국.
  「(인)」 글자만 있고 도장이 없으면 false. 손글씨 서명만 있어도 false.
- operator: 「(사업수행기관)」 칸. name = 「사업자명 :」 뒤. seal 은 위와 같다.
- total: 표 「전체」 줄의 「최종 기설치 수량(H)」 숫자. 행위 기수가 0보다 큰 줄이 하나도 없으면 0.
  충전기 설치·철거 현황 표가 아닌 문서이거나 안 보이면 null.`;
}

const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);

export function scansOf(raw: unknown, names: string[]): SheetScan[] {
  const list = (raw as { files?: Record<string, unknown>[] } | null)?.files;
  if (!Array.isArray(list)) return [];
  return list.flatMap((f) => {
    const file = nameOfAnswer(names, str(f.originalName));
    if (!file) return [];
    const side = (v: unknown) => {
      const s = (v ?? {}) as Record<string, unknown>;
      return { name: str(s.name), seal: bool(s.seal) };
    };
    return [{ file, form: f.form === true, applicant: side(f.applicant), operator: side(f.operator), total: num(f.total) }];
  });
}

/** 설치이력 칸의 스캔본(PDF·사진)을 읽는다 */
export async function readSheetScans(
  files: { name: string; buffer: Buffer }[]
): Promise<{ scans: SheetScan[]; unread: string[] }> {
  const { batches, unread } = await prepare(files);
  const scans: SheetScan[] = [];
  for (const batch of batches) {
    const names = batch.map((f) => f.name);
    const got = scansOf(await ask(batch, scanPrompt(names)), names);
    scans.push(...got);
    for (const n of names) if (!got.some((s) => s.file === n)) unread.push(n);
  }
  return { scans, unread };
}
