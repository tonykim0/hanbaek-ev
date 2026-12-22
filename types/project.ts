/**
 * 통합 도메인 모델 — SYSTEM_ARCHITECTURE §6 의 논리 스키마.
 *
 * 이 타입들은 「추상화 계층이 다루는 스키마」이지 저장 형태가 아니다.
 * 물리 저장은 지금 노션, 나중에 자체 DB. 구현이 바뀌어도 이 파일은 안 바뀐다.
 *
 * 핵심 불변식:
 *  - 한 현장(Project)에 계약 라인(ContractLine)이 여럿. 단가는 라인별.
 *  - 단가 지정 = 스냅샷. 매트릭스를 나중에 고쳐도 지정된 라인 금액은 안 바뀐다.
 *  - 서류는 번호가 아니라 종류(kind)로 다룬다.
 */
import type { PreInstallCheck } from '@/lib/preinstall-check';
import type { ParkingCheck } from '@/lib/parking-check';
import type { ConsultDup } from '@/lib/consult-dup';

export type CpoName =
  | '플러그링크'
  | '나이스인프라'
  | '현대엔지니어링'
  | 'SK일렉링크'
  | '에버온';

/**
 * 고를 수 있는 값 목록.
 *
 * 유니온과 배열을 따로 적으면 갈린다 — 운영사가 lib/notion.ts 에도 한 벌 있었다.
 * `satisfies` 로 묶어 두면 유니온에 값을 더할 때 여기도 채우지 않으면 컴파일이 깨진다.
 */
export const CPO_NAMES = [
  '플러그링크', '나이스인프라', '현대엔지니어링', 'SK일렉링크', '에버온',
] as const satisfies readonly CpoName[];

/** 설치위치 — 결과서의 「실내,지하 / 실외,노상」. 둘 다인 현장이 있다 (한백 지시 2026-09-30) */
export type InstallLoc = '실내' | '실외' | '실내·실외';
export const INSTALL_LOCS = ['실내', '실외', '실내·실외'] as const satisfies readonly InstallLoc[];
/**
 * 단가 케이스의 설치위치 — 실내 · 실외로 받는 단가가 갈리는 운영사가 있다(나이스 자체투자 · 2026-11-24).
 * 케이스 쪽에는 둘 중 하나이거나 비어 있다(null — 구분 없음, 실내 · 실외 둘 다 덮는다). 현장의 「실내·실외」는
 * 케이스의 값이 아니다 — 그런 현장은 후보에 둘 다 뜨고 사람이 고른다(lib/pricing-match matchingRules).
 */
export type CaseLoc = Exclude<InstallLoc, '실내·실외'>;
export const CASE_LOCS = ['실내', '실외'] as const satisfies readonly CaseLoc[];

export type BuildingType = '공동주택' | '상업시설';
export const BUILDING_TYPES = ['공동주택', '상업시설'] as const satisfies readonly BuildingType[];
/**
 * 노션에 없는 신규 필드. 회의록 종류를 결정한다.
 * 「일반 법인」은 관리단·입대의 없이 회사 한 곳이 건물을 가진 계약이다(한백 지시 2026-10-21) — 회의록 대신 내부 결재
 * 문서(품의서·이사회 의사록)를 낸다(전남 고흥 녹동현대병원). 회의록 칸은 건설사처럼 조건부다(doc-rules).
 */
export type ContractParty = '입주자대표회의' | '관리단' | '건설사' | '일반 법인';
export type PowerType = '한전불입' | '모자분리' | '한전불입+모자분리';

/** 고를 수 있는 수전방식 — 「한전불입+모자분리」는 섞인 현장이라 접수에서만 쓴다 */
export const POWER_TYPES = ['모자분리', '한전불입', '한전불입+모자분리'] as const satisfies readonly PowerType[];
/**
 * 교체유형 — 사업구분과 묶여 있다.
 *
 * 환경부 보조금은 신규 설치에만 나오고, 기존 충전기를 교체하는 것은 자체투자다.
 * 「연동」은 설치·교체가 아니라 기 구축 충전기(건설사 설치 등)를 운영사 시스템에
 * 연결하는 제3의 사업이다(SK 부속합의서 150만 · PL 55/75만 — 2026-08-23 추가).
 * 실제로 존재하는 조합만 값으로 둔다 — 「환경부 + 제자리교체」처럼 있을 수 없는 조합을
 * 고를 수 있게 두면 그 현장의 단가가 어느 케이스에도 안 맞고, 왜 안 맞는지 알 수 없다.
 */
export type ReplType = '환경부 신규' | '자체투자 (제자리교체)' | '자체투자 (신규위치)' | '기설치 연동';
export const REPL_TYPES = [
  '환경부 신규', '자체투자 (제자리교체)', '자체투자 (신규위치)', '기설치 연동',
] as const satisfies readonly ReplType[];

/**
 * 케이스의 채널 — 한백이 그 현장에서 맡는 범위.
 *
 * 턴키가 기본이고, 한쪽만 맡는 현장은 단가 구성이 다르다 — 시공 채널은 영업단가 0,
 * 영업 채널은 시공단가 0. 예전에는 이것이 축에 없어서 「시공만」이 케이스 이름에만 적혀
 * 있었다 — 그래서 영업사가 있는 현장의 후보 목록에 영업 0원짜리가 「조건이 맞는 케이스」로 섞였다.
 * 현장 데이터로 유도하지 않는다 — 영업사 null 은 「없음」이 아니라 「아직 미지정」일 수 있다.
 * (옛 저장값 '시공만' 은 '시공' 으로 옮겼다 — 2026-08-21)
 */
export type Channel = '턴키' | '영업' | '시공';
export const CHANNELS = ['턴키', '영업', '시공'] as const satisfies readonly Channel[];
/*
 * ★「연동」을 「기설치 연동」으로 부른다★ (한백 지시 2026-09-07) — 이미 깔려 있는
 * 충전기를 운영사 시스템에 붙이는 사업이라, 그냥 「연동」이면 무엇을 연동하는지가 없다.
 * 프로덕션에 이 구분의 현장이 아직 0건일 때 갈았다(단가 케이스 6줄만 옮겼다 —
 * migrations/0062). 케이스 id 는 축의 영문 약칭(link)이라 안 바뀐다(lib/pricing-match).
 */
export type BizType = '환경부' | '자체투자' | '기설치 연동';

/** 화면의 후보와 서버 검사가 같은 목록을 본다 — 손으로 두 벌 적으면 갈린다 */
export const BIZ_TYPES = ['환경부', '자체투자', '기설치 연동'] as const satisfies readonly BizType[];

/**
 * 화면에 적는 사업구분 — ★저장값 「환경부」는 화면에서 「기후부」다★ (한백 2026-11-17 「응 둘다 해」 — 사업구분도 기후부로,
 * 저장값은 두고 표기만). 저장값을 옮기지 않는 까닭: 단가 케이스(pricing_rules.biz_type) · 현장 · 계약 묶음 · 서류 필수 규칙 ·
 * 판독 지시문이 그 글자를 같이 보고, 배포 중 옛 코드와 새 값이 어긋나면 단가가 안 맞는다. 그래서 거르는 열쇠 · 주소(?biz=환경부)도 그대로다.
 * ★사업구분을 화면에 날것으로 찍지 않는다★ — 카드 · 표 · 엑셀 · 필터 · 머리말 · 접수 폼 · 명세서가 이 함수를 거친다.
 */
export const BIZ_LABEL: Record<BizType, string> = { 환경부: '기후부', 자체투자: '자체투자', '기설치 연동': '기설치 연동' };

export function bizLabel(b: BizType): string;
export function bizLabel(b: BizType | null | undefined): string | null;
export function bizLabel(b: BizType | null | undefined): string | null {
  return b ? BIZ_LABEL[b] ?? b : null;
}

/** 사람이 적은 사업구분 — 화면 이름(기후부)과 저장값(환경부)을 둘 다 받아 저장값으로. 모르는 글자면 null */
export function bizTypeOf(input: string): BizType | null {
  const s = input.trim();
  if ((BIZ_TYPES as readonly string[]).includes(s)) return s as BizType;
  return BIZ_TYPES.find((b) => BIZ_LABEL[b] === s) ?? null;
}

/**
 * 교체유형이 허용하는 수전방식 — ★한전불입이 붙는 것은 환경부 신규뿐이다.★
 *
 * 연동은 모자분리 전제다(SK 부속합의서·PL 정책 모두 명시). 자체투자도 마찬가지다 —
 * ★한전불입을 해주는 운영사가 없다★(한백 2026-08-30). 한전불입금은 보조사업에서
 * 운영사가 대주는 돈이라, 제 돈으로 까는 투자사업에는 그 자리가 없다.
 *
 * 있을 수 없는 조합은 매트릭스에 행을 만들지 않고 케이스 저장도 막는다 — 고를 수 있게
 * 두면 그 케이스가 어느 현장에도 안 맞고 왜 안 맞는지 알 수 없다(교체유형 주석과 같은 이유).
 *
 * ★현장 쪽은 막지 않는다.★ ★아파트나 영업사가 한전불입금을 대신 내는 조건이면 가능하다★
 * (한백 2026-08-30) — 실제로 그렇게 진행한 현장이 있다(전남 무안 전남개발공사 ·
 * 충북 청주 율량동 현대아파트). 누가 그 돈을 내느냐는 계약에서 정하는 것이라 시스템이
 * 판정할 자리가 아니다. 그런 현장은 한백이 모자분리 케이스를 손으로 지정한다 — 단가
 * 축에 없는 조합이라 라인이 자동으로는 안 맞고, 그래서 「막힌 라인」에 서서 눈에 띈다.
 * 그게 맞는 동작이다: 조건을 확인하고 사람이 붙이라는 뜻이다.
 */
export function powerTypesOfRepl(repl: ReplType): ReadonlyArray<'한전불입' | '모자분리'> {
  return repl === '환경부 신규' ? ['한전불입', '모자분리'] : ['모자분리'];
}

/** 교체유형이 사업구분을 정한다 — 따로 고르게 두면 두 값이 어긋난다 */
export function bizTypeOfRepl(repl: ReplType): BizType {
  return repl === '환경부 신규' ? '환경부' : repl === '기설치 연동' ? '기설치 연동' : '자체투자';
}

/**
 * 자체투자에서 교체유형(제자리교체·신규위치)이 단가를 가르는 운영사.
 *
 * 에버온(140/150/160 대 170/180/190만)·SK일렉링크(위치변경 190~210만)만 실제로 갈린다.
 * 나이스인프라·현대엔지니어링·플러그링크는 금액이 같아 단가 케이스도 한 칸뿐이고,
 * 화면에도 그 구분을 적지 않는다 — 「자체투자」 한 마디다(한백 2026-08-26).
 */
/*
 * ★SK일렉링크는 다시 가른다★ (한백 지시 2026-09-17 「신규설치냐 제자리교체냐 따로 지정해야해 ·
 * 9월 1일 이전에는 이게 나뉘어져 있어서 갈라야해」).
 *
 * 2026-09-10 에 뺐었다 — 9/1 정책이 「구분없이 220·230」이라서다. 그런데 이 집합은 ★운영사★만
 * 보고 ★시기★를 못 본다. 빼는 순간 9/1 이전 계약분까지 같이 눕었다: 7/20~8/31 은 제자리교체
 * 150 과 신규위치 200·210 이 실제로 갈리는데, 새로 들어오는 자체투자 라인이 전부 제자리교체로
 * 눕어 50~60만이 조용히 낮게 붙었다(한백이 잡았다). 이미 붙은 라인은 무사했다 — 매칭은 라인의
 * 교체유형을 보고, 프로덕션에 신규위치 라인 11개가 그대로 남아 있었다.
 *
 * 그래서 축은 늘 세워 두고 ★값이 같은 시기는 케이스를 두 벌 둔다★ — 9/1 자투는 제자리교체와
 * 신규위치가 같은 220·230 이다(migrations/0079). 고르는 사람은 사실대로 고르고, 9/1 뒤에는
 * 어느 쪽을 골라도 금액이 같다. 시기를 아는 축으로 바꾸는 것(replTypesOf 에 날짜를 넘기는 것)이
 * 더 옳지만, 부르는 자리가 열 곳이 넘고 그중 접수 폼은 계약일을 아직 모른다.
 */
/*
 * ★나머지 셋은 구분이 없다 — 한백 확인 2026-09-22★
 * 「플러그링크·나이스·현대엔지니어링의 자체투자에서는 제자리교체랑 위치로 옮겨서 설치하는거
 *  구분이 없어」. 단가표도 그렇다: 그 셋의 활성 자체투자 케이스는 제자리교체뿐이고
 *  신규위치는 0 개다(프로덕션 실측 2026-09-22 — 플러그링크 4 · 나이스 2 · 현대 1).
 *
 * ★이 집합을 고치기 전에 이 문단을 읽는다.★ 운영사를 넣고 빼는 것이 곧 돈이다 — 뺀 운영사의
 * 새 라인은 전부 제자리교체로 눕고, 그 운영사가 위치로 단가를 가르면 그 차액만큼 조용히 낮게
 * 붙는다(2026-09-10 → 09-17 에 SK 로 실제로 겪었다: 50~60만). 넣고 빼는 근거는 ★그 운영사의
 * 정책표★이지 이번 시기 금액이 같다는 사실이 아니다.
 */
export const SPLITS_SELF_REPL: ReadonlySet<CpoName> = new Set(['에버온', 'SK일렉링크']);

/**
 * 화면에 적을 교체유형 — 안 가르는 운영사의 자체투자는 괄호를 떼고 「자체투자」로 적는다.
 *
 * 케이스 이름을 만드는 자리(단가 관리)와 라인에 붙는 꼬리표(현장 상세)가 같은 함수를 봐야
 * 한다. 한 곳만 고치면 같은 케이스가 두 얼굴로 뜬다.
 */
export function replLabel(cpo: CpoName, repl: ReplType): string {
  if (repl === '환경부 신규') return '기후부 신규'; // 사업구분과 같은 이름 — 저장값은 그대로다(bizLabel · 2026-11-17)
  return repl.startsWith('자체투자') && !SPLITS_SELF_REPL.has(cpo) ? '자체투자' : repl;
}

/**
 * 그 운영사의 단가표가 세울 교체유형 — 안 가르는 운영사는 자체투자가 한 줄이다.
 *
 * 라벨만 「자체투자」로 바꾸면(replLabel) 매트릭스에 같은 이름의 행이 둘 서고, 아래 행은
 * 늘 비어 있다 — 「여기 케이스가 빠졌나」로 읽힌다. 축 자체를 세우지 않는 것이 맞다.
 * 남기는 쪽은 제자리교체다 — 접수 화면(SELF_REPLS[0])·케이스 id 가 그것을 대표값으로 쓴다.
 */
export function replTypesOf(cpo: CpoName): readonly ReplType[] {
  return SPLITS_SELF_REPL.has(cpo) ? REPL_TYPES : REPL_TYPES.filter((r) => r !== '자체투자 (신규위치)');
}

/**
 * 저장할 교체유형 — 안 가르는 운영사의 신규위치는 제자리교체로 눕힌다.
 *
 * 화면은 이미 그 축을 세우지 않지만(replTypesOf) 값이 들어오는 길은 화면만이 아니다 —
 * 노션 이관과 접수 API 는 직접 부를 수 있고, 실제로 노션의 「위치변경교체」가 그대로
 * 신규위치로 들어와 있었다(충북 청주 율량동 현대아파트). 들어오는 자리에서 눕혀야
 * 「화면엔 안 보이는데 값은 갈려 있는」 라인이 다시 생기지 않는다.
 */
export function normalizeRepl<T extends ReplType | null>(cpo: CpoName, repl: T): T {
  return (repl === '자체투자 (신규위치)' && !SPLITS_SELF_REPL.has(cpo)
    ? '자체투자 (제자리교체)'
    : repl) as T;
}

/** 자체투자를 가르는 운영사가 머리말 「사업구분」에서 고르는 두 값 — 저장값(교체유형) 그대로다 */
const SELF_REPL_CHOICES = ['자체투자 (제자리교체)', '자체투자 (신규위치)'] as const satisfies readonly ReplType[];

/**
 * 사업구분이 정해질 때의 교체유형 — ★교체유형이 사업구분을 정하므로(bizTypeOfRepl) 둘은 같이 간다★.
 *
 * 2026-11-26 — 머리말에서 사업구분만 기후부 → 자체투자로 바꾼 운영 현장 6곳의 교체유형이 「환경부 신규」로 남아 있었다
 * (현장 · 라인 둘 다). 금액은 한백이 자체투자 케이스를 손으로 붙여 맞았지만, 단가 후보는 라인의 교체유형으로 서서 기후부
 * 케이스가 맞는 후보로 떴고 한 곳은 실제로 그 케이스에 붙어 있었다.
 *
 * 기후부는 「환경부 신규」, 연동은 「기설치 연동」 하나뿐이다. 자체투자는 고른 것 → 이미 자체투자인 지금 값 → 안 가르는
 * 운영사면 제자리교체(replTypesOf 의 대표값). ★가르는 운영사(SK · 에버온)가 고르지 않았으면 null★ — 제자리교체로 눕히면
 * 신규위치 현장이 조용히 다른 단가 후보를 받는다(SPLITS_SELF_REPL 주석의 2026-09-17). 부르는 쪽이 거절한다.
 */
export function replOfBiz(cpo: CpoName, bizType: BizType, chosen: ReplType | null, current: ReplType | null): ReplType | null {
  if (bizType === '환경부') return '환경부 신규';
  if (bizType === '기설치 연동') return '기설치 연동';
  if (chosen && bizTypeOfRepl(chosen) === '자체투자') return normalizeRepl(cpo, chosen);
  if (current && bizTypeOfRepl(current) === '자체투자') return normalizeRepl(cpo, current);
  return SPLITS_SELF_REPL.has(cpo) ? null : '자체투자 (제자리교체)';
}

/**
 * 머리말 「사업구분」에 적은 값 — 사업구분과, 고른 교체유형. 모르는 글이면 null.
 *
 * 화면 이름(기후부)과 저장값(환경부)을 둘 다 받고(bizTypeOf), SK · 에버온 후보의 「자체투자 (제자리교체)」 ·
 * 「자체투자 (신규위치)」는 사업구분 자체투자 + 그 교체유형이다(bizChoicesOf · replOfBiz).
 */
export function bizChoiceOf(input: string): { bizType: BizType; replType: ReplType | null } | null {
  const s = input.trim();
  const repl = SELF_REPL_CHOICES.find((r) => r === s);
  if (repl) return { bizType: '자체투자', replType: repl };
  const bizType = bizTypeOf(s);
  return bizType ? { bizType, replType: null } : null;
}

/** 머리말 「사업구분」의 후보 — 자체투자를 가르는 운영사는 자체투자 자리에 두 값을 세운다(bizChoiceOf) */
export function bizChoicesOf(cpo: CpoName): string[] {
  return BIZ_TYPES.flatMap((b) => (b === '자체투자' && SPLITS_SELF_REPL.has(cpo) ? [...SELF_REPL_CHOICES] : [bizLabel(b)]));
}

/** 머리말 「사업구분」에 적을 값 — 가르는 운영사의 자체투자는 교체유형까지 적는다(후보와 같은 이름이라 「수정」의 입력칸이 후보 그대로 든다) */
export function bizFactLabel(cpo: CpoName, bizType: BizType | null, repl: ReplType | null): string | null {
  if (bizType === '자체투자' && SPLITS_SELF_REPL.has(cpo) && repl && bizTypeOfRepl(repl) === '자체투자') return repl;
  return bizLabel(bizType);
}

/**
 * 환경부 보조금을 받는 사업인가 — 대기번호·기설치 조사가 이것으로 갈린다.
 *
 * 자체투자와 연동은 보조금이 없으니 대기번호도, 기설치 조사도 「해당없음」이다.
 * 지점마다 `=== '자체투자'` 로 적으면 사업구분이 늘 때(연동, 2026-08-23) 전부 빠뜨린다 —
 * 실제로 그렇게 여섯 군데가 자체투자만 보고 있었다. null(미지정)은 보수적으로
 * 보조 사업으로 본다 — 조사·번호를 빠뜨리는 쪽이 더 아픈 실수다.
 */
export function subsidized(bizType: BizType | null): boolean {
  return bizType === '환경부' || bizType === null;
}
/**
 * 기설치 충전기 — 두 값뿐이다.
 *
 * 예전에 '확인불가' 를 뒀는데, 그것은 기설치 상태가 아니라 「조사를 못 했다」는 뜻이다.
 * 그 자리는 preChecked(조사 여부)가 맡는다 — 값과 진행상태를 한 칸에 섞으면
 * 「확인불가인데 조사함」 같은 상태가 생긴다.
 */
export type PreInstall = '없음' | '있음';

/** 현장이 통과하는 단계 */
export type Stage = 'intake' | 'construction' | 'settlement';
/** 담당 — 지금 누가 움직여야 하는가 */
export type Court = '한백' | '영업사' | '시공사' | '운영사';

/**
 * 기성 트리거 — 매트릭스 전 케이스 실측 결과 딱 4가지.
 * ※ '준공마감' 은 운영사가 정한다. 우리 공정 일정에서 유도할 수 없다.
 */
export type Trigger = '환경부 승인' | '착공' | '준공마감' | '해당없음';
export type PayoutType = '정액' | '잔액' | '해당없음';

// ── 현장 ────────────────────────────────────────────────────────
export interface Project {
  id: string;
  /** 한백_현장관리번호 (노션 PK) */
  mgmtNo: string | null;
  cpo: CpoName;
  salesOrg: string | null;
  gcOrg: string | null;
  name: string;
  addr: string | null;
  bldgType: BuildingType | null;
  /** 설치위치 — null 이면 미지정 */
  installLoc: InstallLoc | null;
  contractParty: ContractParty | null;
  parkTotal: number | null;
  mgr: string | null;
  /**
   * 계약주체의 대표자 — 사업자등록증·고유번호증의 「대표자」 (한백 지시 2026-10-08). 접수 판독이 채우고, 사업자등록증 칸에
   * 파일이 들어오면 비었을 때 읽어 채운다(lib/rep-name-run). 한백이 현장 정보에서 고친다.
   */
  repName: string | null;
  /**
   * 계약서상 계약일 YYYY-MM-DD — 계약서 끝 서명란 위의 「계약일」 (한백 지시 2026-10-08). 계약서 수령일(createdAt ·
   * 계약접수일)과 다르다: 받은 날이 아니라 계약서에 적힌 날. 접수 판독이 채우고, 계약서 칸에 파일이 들어오면 비었을 때
   * 읽어 채운다(lib/fact-read-run). 한백이 머리말에서 고친다.
   */
  contractDate: string | null;
  tel: string | null;
  mail: string | null;
  preInstall: PreInstall;
  preNote: string | null;
  /**
   * 사전현장컨설팅 결과서 「6. 중복설치」를 판독이 읽은 것 — 나이스인프라 제출 정보 7번 「기설치 현황」의 정본
   * (한백 2026-11-03 · lib/consult-dup). 아직 못 읽었으면 null.
   */
  consultDup?: ConsultDup | null;
  /**
   * ★한백이 기설치 대조 없이 넘겼다★ (한백 2026-11-26 「기설치 조사에서 대조없이 넘어갈수있게 force 버튼」) — 대조가 계약 확인을
   * 막지 않는다(lib/preinstall-check preCheckBlocker). 대조 결과의 「확인함」(accepted)과 달리 결과에 붙지 않아 다시 대조하거나
   * 서류가 바뀌어도 그대로다 — 무르는 것은 한백의 「넘김 취소」. null 이면 넘기지 않았다. at 은 ISO 시각.
   */
  preCheckSkipped?: { by: string; at: string } | null;
  /**
   * ★한백이 건축물대장 대조 없이 넘겼다★ (한백 2026-11-30 「건축물대장 대조에서 없이 넘어갈수있도록 해줘. 나만」) — 위 기설치
   * 넘김과 같은 꼴: 대조가 계약 확인을 막지 않고(lib/parking-check parkingBlocker), 다시 대조하거나 서류가 바뀌어도 그대로다.
   * 무르는 것은 한백 관리자의 「넘김 취소」. null 이면 넘기지 않았다. at 은 ISO 시각.
   */
  parkingCheckSkipped?: { by: string; at: string } | null;
  /**
   * 기설치 조사를 했는가.
   *
   * ★'없음' 과 「아직 안 봤음」은 다른 것이다.★ 접수 기본값이 '없음' 이라 이 값 없이는
   * 둘이 같은 모양으로 보인다 — 환경부 사업은 현장마다 조사를 해야 하고,
   * 안 한 현장을 골라내는 것이 그 업무의 절반이다.
   */
  preChecked: boolean;
  powerType: PowerType | null;
  /**
   * 현장 대표 교체유형 — 계약 라인이 전부 같을 때만 채운다.
   * 섞인 현장은 null 이고, 그때는 라인의 값이 정본이다.
   */
  replType: ReplType | null;
  bizType: BizType | null;
  /** 환경부 사업연도 — 단가 케이스·대기번호의 연도와 같은 축. 접수 연도가 기본값 */
  bizYear: number | null;
  /**
   * 환경부 보조금 신청 대기번호.
   *
   * 운영사가 환경부에 접수하고, 접수되면 이 번호를 우리에게 알려준다 —
   * 우리가 환경부에서 직접 받는 값이 아니라 운영사를 거쳐 온다(2026-08-20 한백 확인).
   *
   * 「2026-595」처럼 사업연도가 붙은 형태로도 오고 번호만 오기도 한다 —
   * 쪼개지 않고 받은 그대로 둔다. 쪼개는 규칙을 정하면 형식이 다른 값이 들어올 때 깨진다.
   */
  envQueueNo: string | null;
  /** 옛 접수 「비고」 — 더 쓰지 않는다(2026-12-01). 접수 메모는 계약 갈래의 진행현황 글이다(notes) */
  note: string | null;
  /**
   * 한백이 계약을 확인한 날. null 이면 아직 확인 전이다.
   *
   * ★단계를 저장하지 않는다는 규칙과 어긋나지 않는다.★ 이것은 단계가 아니라
   * 「한백이 봤다」는 사실이다 — 서류가 다 차고 단가가 붙어도, 사람이 한 번 훑어보기
   * 전에는 계약완료로 넘기지 않는다. 그 확인 여부는 자료에서 유도할 수 없어 저장한다.
   *
   * 서류가 반려되면 지워진다. 반려는 「이 계약은 아직 아니다」는 판정이라
   * 앞서 한 확인을 무효로 만든다 — 보완한 뒤 다시 확인해야 한다.
   */
  contractConfirmedAt: string | null;
  /**
   * 지급조건(단가 케이스·정산 규칙)을 확정한 날. null 이면 아직 고칠 수 있다.
   *
   * ★확정되면 단가와 정산 규칙을 못 바꾼다★ — 그 둘이 계획·잔액·기성·마진을 전부
   * 정하기 때문이다. 지급이 나가면 자동으로 찍힌다(돈이 움직인 뒤의 변경이 제일 위험하다).
   * 고쳐야 하면 관리자가 해제하고 고친 뒤 다시 확정한다(화면 규칙 7: 되돌릴 길).
   */
  payoutTermsConfirmedAt: string | null;
  /**
   * ★현장 대당 영업비·시공비★ — 이 현장만 단가 케이스와 다른 값을 준다(원, ★값 그대로★, null 이면 케이스 값).
   * 한백 지시 2026-10-20 「개별적으로 수정해야 할 케이스가 생기니까 케이스별로」 · 「가감 말고 그냥 130 으로」.
   * 케이스(여러 현장 공용)와 계약 라인은 그대로고, 계산이 케이스 값 대신 이것을 쓴다(lib/settlement siteRuleOf).
   * 운영사에게 받는 대당 금액은 그대로라 한백 마진이 그 차이만큼 준다. ★화면에 고치는 자리도, 따로 표시하는 자리도 없다★ — 바뀐 금액이 기존 칸에 그대로 나올 뿐이다.
   * 한백이 Claude Code 로 요청하면 DB 에 직접 적는다(한백 결정). 협력사에게는 가감·사유가 가지 않는다(redactForViewer).
   */
  salesUnitOverride: number | null;
  consUnitOverride: number | null;
  /** 왜 바꿨는가 — 한백만 본다 */
  unitOverrideNote: string | null;
  /**
   * ★2차(잔액) 조기 지급★ — 적힌 날이 있으면 그 구분의 2차가 준공완료 없이 열린다(lib/settlement payoutReleaseOf ·
   * migrations/0157). 한백 지시 2026-12-22 「영업비2차 잔액만 조금 일찍 지급해야해서 지급가능으로 설정해줘」(HB-2026-183).
   * 준공완료일을 손으로 찍지 않는 것은 단계 · 기성 · 준공서류가 같이 움직여서다 — 이 칸은 지급만 연다. 금액은 그대로 잔액이다.
   * 화면에 고치는 자리는 없다 — 현장 대당 금액처럼 한백이 Claude Code 로 요청하면 DB 에 직접 적는다. 날짜는 협력사도 본다
   * (지급관리의 「조기 지급 MM-DD」 — 돈이 열린 사실이라), 사유는 한백만(redactForViewer).
   */
  salesStep2EarlyAt: string | null;
  consStep2EarlyAt: string | null;
  /** 왜 일찍 여는가 — 한백만 본다 */
  step2EarlyNote: string | null;
  /**
   * 협력사가 계약서 접수를 마쳤다고 누른 날. null 이면 아직 모으는 중이다.
   *
   * ★왜 저장하는가★ 필수 서류 칸이 차는 것만으로 계약검토로 올리면, 협력사가 아직
   * 고치는 중인 것이 한백의 검토 칸에 선다 — 「다 냈다」고 말할 자리가 없었다.
   * 단계를 저장하는 것이 아니다: 이것도 확인일처럼 「사람이 한 일」의 기록이고,
   * 칸은 그 기록에서 유도된다(lib/board.ts).
   */
  contractSubmittedAt: string | null;
  /**
   * 한백이 이 계약에 처음 보완요청(서류 반려)을 한 날. null 이면 한 번도 없었다.
   *
   * ★왜 저장하는가★ 반려된 서류를 다시 올리면 반려가 풀려서(pg-store uploadDocument)
   * 보완이 끝난 순간 「되돌려진 적이 있다」는 흔적이 없어진다. 그러면 그 현장이
   * 계약접수 — 처음 서류를 모으는 자리 — 로 떨어진다. 계약완료였다가 보완요청을 받은
   * 현장이 처음 접수하는 현장과 같은 칸에 서는 것은 실제와 어긋난다(한백 지적
   * 2026-08-25): 그 협력사가 할 일은 접수가 아니라 재검토 요청이다.
   *
   * 한 번 서면 지우지 않는다 — 보완을 몇 번 돌아도 「한 번 되돌려졌다」는 사실은 같다.
   * 그래서 첫 보완요청일이다.
   */
  contractFixAskedAt: string | null;
  createdAt: string;
  /** 한백이 현장별로 적용하는 정산 규칙. 미지정이면 기성이 계산되지 않는다. */
  settlementRuleId: string | null;
  settlementAppliedAt: string | null;
  /** 멈춤 상태. null 이면 정상 진행 중. */
  holdState: HoldState | null;
  holdNote: string | null;
}

// ── 단가 규칙 · 정산 규칙 ────────────────────────────────────────
/**
 * 정산 단계의 금액 산정 방식.
 *   고정 — 대당 고정액 (운영사가 못 박은 선급금)
 *   비율 — 턴키 × 비율
 *   잔액 — 턴키 − 앞단계 합계
 */
export type StepBasis =
  | { kind: '고정'; unit: number }
  | { kind: '비율'; ratio: number }
  | { kind: '잔액' };

export interface SettlementStepRule {
  trigger: Trigger;
  basis: StepBasis;
}

/**
 * 충전기 모델 — 등록해 두고 현장에서 고른다 (한백 지시 2026-08-26).
 *
 * 금액이 없어 협력사도 본다. 쓰지 않게 된 모델은 지우지 않고 내린다(active=false) —
 * 옛 현장이 참조하고 있어서 지우면 그 현장의 모델 이름이 사라진다.
 */
/** 협력사별 자주 쓰는 충전기 수령지 — 현장의 수령지 칸에 골라 넣는다 (2026-09-30) */
export interface RecvPreset {
  id: string;
  /** 시공사 이름 — normalizeOrg 를 거친 값 */
  org: string;
  addr: string;
  name: string | null;
  phone: string | null;
}

export interface ChargerModel {
  id: string;
  name: string;
  maker: string | null;
  note: string | null;
  active: boolean;
}

/**
 * 정산 규칙 — 단가와 분리된 별도 테이블. 한백이 내부적으로 관리하고 현장별로 적용한다.
 * ★불변★ 추가·비활성만. 한 번 현장에 적용되면 수정하지 않는다.
 */
export interface SettlementRule {
  id: string;
  name: string;
  /** 1~3단계 */
  steps: SettlementStepRule[];
  note: string | null;
  active: boolean;
}

/**
 * 화면에서 규칙을 고를 때 받는 후보. 이름에 기성 모양(트리거·금액)이 들어 있어
 * 협력사에게 보내면 안 된다 — 서버가 한백일 때만 만들어 넘긴다(단가 후보와 같은 이유).
 */
export type SettlementRuleChoice = Pick<SettlementRule, 'id' | 'name'>;

/**
 * 프로모션 한 구간 — 몇 개월간 얼마(원/kWh)인가. 구간이 이어져 전체 프로모션이 된다.
 * 나이스 10년: 6개월 149원 → 6개월 220원. 7년: 6개월 149원 한 구간.
 */
export interface PromoStep {
  months: number;
  /** 원/kWh */
  rate: number;
}

/**
 * 프로모션 연장 한 가지 — 몇 개월을 어느 요금으로 늘릴 때 영업비에서 얼마를 떼는가.
 *
 * ★한 숫자로 못 담는다.★ 예전에는 `promoExtendDeduct: number | null` 하나였다
 * (「1개월 연장당 차감액」). 플러그링크가 실제로 준 값은 「6개월 149원 연장 20만 ·
 * 6개월 249원 연장 10만」이다(한백 확정 2026-08-23) — 늘리는 요금이 무엇이냐에 따라
 * 차감액이 갈리고, 개월당으로 나눠 적으면 그 갈림이 사라진다.
 * 옛 칸은 어느 운영사에도 값이 없었으므로(전부 null) 이 목록으로 갈아치웠다.
 */
export interface PromoExtendOption {
  /** 이 한 번의 연장이 늘리는 기간 */
  months: number;
  /** 늘리는 구간의 요금 (원/kWh) — 싸게 늘릴수록 영업비에서 더 뗀다 */
  rate: number;
  /** 영업비 차감 (원/대) */
  deduct: number;
  /**
   * 이 케이스에서 연장할 수 있는 최대 기간 — 「최대 1년」처럼 사람이 읽는 말.
   *
   * ★옵션의 값이 아니라 케이스의 값이다.★ 옵션마다 같은 값이 들어간다 — 칸을 새로 만들지
   * 않으려고 여기 실었다(한백 2026-08-29 「연장 행 값 끝에 한 줄 더」). 화면은 한 번만
   * 적는다(중복은 그리는 자리에서 걷는다).
   *
   * 플러그링크가 그 자리다: 문서가 연장을 계약기간별로 가르는 것은 상한뿐이고(7년 1년 ·
   * 10년 2년) 차감 단가는 요금으로만 갈린다. 그전에는 이 사실이 「기타」 칸에 문장으로
   * 적혀 있어서, 연장 행을 보는 사람은 그 말을 못 봤다.
   */
  cap?: string;
}

/**
 * 단가 규칙 (매트릭스 케이스).
 *
 * ★불변★ 한 번 계약 라인에 지정되면 수정하지 않는다. 조건이 바뀌면 새 행을 추가한다.
 * 그래서 계약 라인은 값을 복사하지 않고 이 케이스를 참조만 한다 — 스냅샷이 필요 없다.
 */
export interface PricingRule {
  id: string;
  caseName: string;
  cpo: CpoName;
  bizType: BizType;
  /** 수전방식별로 케이스를 쪼갠다. 겸용 행은 두 개로 분리했다. */
  powerType: '모자분리' | '한전불입';
  /** 7·10년 겸용 케이스가 있어 배열이다 */
  termYears: number[];
  bldgTypes: BuildingType[];
  replType: ReplType;
  channel: Channel;
  /**
   * 설치위치 — null 이면 구분 없음(실내 · 실외 둘 다). 정해 두면 그 위치의 현장만 덮는다 —
   * 같은 칸 · 같은 시기에 실내 케이스와 실외 케이스가 나란히 선다(cellsOf 가 위치까지 칸으로 친다).
   */
  installLoc: CaseLoc | null;
  bizYear: number;
  startDate: string;
  salesUnit: number;
  consUnit: number;
  margin: number;
  /**
   * 운영사가 대주는 자재 — 「충전기 / 열화상카메라(POE허브) / 스탠드폴 / 가림막」처럼 적는다.
   * 목록(열거값)으로 두지 않는다 — 운영사마다 품목이 갈리고 미지급품목까지 있어서,
   * 목록을 만들면 곧 「그 밖」 칸이 필요해지고 실제 값은 거기 다 들어간다.
   */
  supplyItems: string | null;
  /**
   * 프로모션 구간 — 순서대로 이어진다. 나이스 10년은 [{6,149},{6,220}] (총 12개월).
   *
   * 기간·요금 한 쌍으로 두지 않는다. 원문이 구간을 이어 붙이는 꼴이라(7년 조건에 6개월
   * 추가) 한 쌍만 있으면 뒤 구간을 적을 자리가 없고, 그러면 비고 문장으로 새어나간다.
   * null 은 「미지정」, 빈 배열은 「프로모션 없음」이다 — 둘은 다른 말이다(화면 규칙 10번).
   */
  promo: PromoStep[] | null;
  /**
   * 프로모션을 더 붙일 때 고를 수 있는 연장 — 요금마다 영업비 차감액이 다르다.
   *
   * 금액이지만 협력사에게 가리지 않는다(한백 확인 2026-08-22) — 마진·원가와 달리 이것은
   * 영업사가 프로모션을 더 붙일지 판단하는 데 필요한 조건이다. 자기 영업비에서 나가는 돈이다.
   * null 은 「미지정」, 빈 배열은 「연장 없음」이다 — 둘은 다른 말이다(화면 규칙 10번).
   */
  promoExtend: PromoExtendOption[] | null;
  /** 충전요금 (원/kWh) — 프로모션이 끝난 뒤의 정상 요금 */
  chargeRate: number | null;
  /** 설치조건 — 전용면 비율·내구연한·기수 산정처럼 「할 수 있는가」를 정하는 것 */
  installTerms: string | null;
  /** 기타지원 — 한전불입금·전기안전점검 수수료·열화상처럼 운영사가 대주는 것 */
  otherSupport: string | null;
  /** 병행 설치 — 다른 운영사 충전기와 같은 현장에 함께 설 수 있는가 (나이스: 단독이면 일부, 혼합 불가) */
  coexistTerms: string | null;
  /** 그 밖의 조건 — 교체공사 범위·계약 전 확인사항처럼 위 칸 어디에도 안 드는 것 */
  miscTerms: string | null;
  /** 이 케이스에 통상 붙는 정산 규칙 — 제안값. 실제 적용은 현장(Project)에 둔다. */
  defaultSettlementRuleId: string;
  supervisionBearer: string | null;
  safetyFeeBearer: string | null;
  /**
   * 부기 — 매트릭스 단가 칸 밑에 붙는 한 줄. 그 금액을 읽는 순간 같이 봐야 하는 조건이다
   * (한전불입 10기 이내처럼). 긴 조건은 정책 칸(설치조건·기타 등)에 적는다 — 여기는 칸이 좁다.
   */
  note: string | null;
  active: boolean;
}

/**
 * 새로 만드는 단가 케이스.
 *
 * id 는 저장소가 축에서 만든다 — 사람이 적게 두면 「pl-y10」 같은 이름이 겹치고, 겹치면
 * 이미 다른 현장이 참조하는 케이스를 덮어쓴다. active 도 없다 — 만들면 쓰는 것이다.
 *
 * 정산 규칙은 id 로 고르지 않고 단계로 적는다 — 받는 단가(턴키)를 운영사에게 몇 차로
 * 어떻게 받는지. 저장소가 같은 모양의 규칙을 찾아 붙이고, 없으면 만든다(불변·재사용).
 * 빈 배열은 「기성 미정」이다 — 규칙이 아직 안 정해진 운영사가 실제로 있다.
 */
export type NewPricingRule = Omit<PricingRule, 'id' | 'active' | 'defaultSettlementRuleId' | 'installLoc'> & {
  settlementSteps: SettlementStepRule[];
  /** 빼면 구분 없음 — 이 칸이 생기기 전의 정의(lib/pricing-policy-*)는 이 칸을 모른다 */
  installLoc?: CaseLoc | null;
};

/**
 * 단가 판정에 쓰이는 라인 한 줄의 축 — 막힌 라인을 세는 데 쓴다. [한백 전용 조회]
 * 금액은 없다. 축과 참조뿐이다.
 */
export interface LineAxes {
  projectId: string;
  projectName: string;
  lineId: string;
  cpo: CpoName;
  bizType: BizType | null;
  bldgType: BuildingType | null;
  /** 현장의 설치위치 — 실내 · 실외로 갈리는 케이스를 가른다 */
  installLoc: InstallLoc | null;
  projectReplType: ReplType | null;
  termYears: number;
  qty: number;
  powerType: Exclude<PowerType, '한전불입+모자분리'> | null;
  lineReplType: ReplType | null;
  pricingRuleId: string | null;
}

export interface ContractLine {
  id: string;
  projectId: string;
  termYears: number;
  qty: number;
  /** 이 라인의 수전방식 — 혼용 현장은 라인별로 갈린다 */
  powerType: Exclude<PowerType, '한전불입+모자분리'> | null;
  /**
   * 이 라인의 교체유형 — 자체투자 현장은 라인별로 갈린다.
   *
   * 제자리교체와 신규위치가 한 현장에 섞인다. 단가 케이스가 그 축으로도 갈리므로
   * (lib/pricing-match.ts) 현장에 하나만 두면 섞인 현장의 절반이 틀린 단가를 받는다.
   */
  replType: ReplType | null;
  memo: string | null;
  /** null 이면 「단가 미지정」. 영업사에게 금액이 안 보인다. */
  pricingRuleId: string | null;
  /** 단가를 확정한 날 */
  pricedAt: string | null;
}

/**
 * 화면으로 나가는 단가 케이스.
 *
 * 금액 셋이 nullable 인 이유: 보는 사람에 따라 지운 채로 나가기 때문이다.
 * 화면에서 가리는 것만으로는 부족하다 — 서버가 렌더한 데이터가 통째로 브라우저에 실려서
 * 페이지 소스를 열면 그대로 보인다. 그래서 저장소 계층에서 아예 null 로 만든다.
 *
 * 타입이 nullable 이므로 새 화면을 만들 때도 「없을 수 있다」를 강제로 다루게 된다.
 */
export type PricingRuleView = Omit<
  PricingRule,
  'salesUnit' | 'consUnit' | 'margin' | 'supervisionBearer' | 'safetyFeeBearer'
> & {
  salesUnit: number | null;
  consUnit: number | null;
  margin: number | null;
  /**
   * 부담 주체 둘 — ★협력사에게는 null 이다★ (한백 지시 2026-09-04, 감사 H5).
   *
   * 금액 셋만 지우고 이 둘은 통과시키고 있었다. 그런데 값이 「영업비 차감」·「한백 대납
   * (회수)」·「한백 수령 · 하도급 미지급(턴키금액 포함)」 같은 우리 원가 사정이고,
   * 협력사가 자기 현장 상세를 열면 페이지 소스(RSC 페이로드)에 그대로 실려 나갔다 —
   * 프로덕션 실측 2026-09-04: 협력사가 볼 수 있는 계약 라인 148개에 실려 있었다.
   * 마진이 새 나갔던 것과 같은 경로다.
   *
   * 화면에는 원래 안 나온다(폼이 늘 null 을 보낸다 — pricing-policy-nice-h2 주석).
   * 화면에서 뺀 것을 데이터로 계속 보내고 있었을 뿐이다.
   */
  supervisionBearer: string | null;
  safetyFeeBearer: string | null;
};

/** 화면이 받는 조립된 라인 — 참조가 풀려 있다 */
export interface ContractLineView extends ContractLine {
  /** 이 현장에 실제로 적용되는 단가 — 현장 대당 금액(Project.salesUnitOverride 등)이 적혀 있으면 그 값이다 */
  rule: PricingRuleView | null;
}

// ── 서류 ────────────────────────────────────────────────────────
export type DocStatus = 'none' | 'uploaded' | 'approved' | 'rejected';

/**
 * 서류 칸에 붙은 파일 하나.
 *
 * ★한 칸에 여러 장이 온다★ (한백 지시 2026-08-25). 회의록이 두 장으로 스캔되거나 실사
 * 사진대지가 동·호별로 갈려 오는 일이 흔한데, 예전에는 한 칸에 파일 하나여서 나중에 올린
 * 것이 앞의 것을 갈아치웠다(그리고 앞 파일은 저장소에서도 지워졌다) — 남은 장을 올릴 자리가
 * 없으니 사람이 미리 하나로 합쳐야 했다.
 */
export interface DocFile {
  name: string;
  /** 실제 파일 주소 (Vercel Blob) */
  url: string;
  uploadedBy: string | null;
  uploadedAt: string | null;
  /**
   * ★판독기가 그 문서에서 읽은 제목★ — 열지 않고도 칸이 맞는지 보라고 있는 값이다
   * (한백 2026-08-31 「파일을 하나하나 열어보는 걸 최소화하는 것」).
   *
   * 「합의서」 칸에 「전기차 등록대수 확인 공문」이 앉아 있으면 그 자리에서 어긋남이 보인다.
   * AI 가 「맞다/틀리다」를 판정하지 않는다 — 읽은 것을 그대로 적고 판단은 사람이 한다.
   * 그래서 오탐이 생길 자리가 없다(접수 검수를 껐던 이유가 오탐이었다).
   *
   * 접수 ZIP 에서 온 파일에만 있다. 사람이 칸에서 직접 올린 파일에는 없다 — 그때는
   * 어느 칸에 넣는지 사람이 이미 골랐다.
   */
  title?: string | null;
  /**
   * ★휴대폰으로 찍은 사진으로 보이는 근거★ — 없으면 스캔본으로 본다
   * (한백 2026-08-31 「휴대폰 카메라로 찍은 사진같으면 반려 필요」).
   *
   * 카메라로 찍은 서류는 기울고 그림자가 지고 가장자리가 잘려 운영사에 낼 수 없다.
   * 판정은 결정적이다 — 파일이 스스로 적어 둔 것만 본다(EXIF 카메라 정보 · 페이지가
   * 용지 규격인가, lib/photo-check). AI 에게 「사진인가요」를 묻지 않는다: 틀린 지적은
   * 없는 것보다 나쁘고, 멀쩡한 스캔을 반려하게 만든다.
   *
   * 막지 않는다 — 표만 붙고 반려는 사람이 누른다(서류 검수와 같은 방식).
   */
  photo?: string[] | null;
  /**
   * ★건축물대장이 열람용인가★ (한백 지시 2026-09-04 「열람용(워터마크) 있으면 계약접수
   * 단계에서 경고」). 열람용은 참고용이라 운영사·환경부에 못 낸다 — 발급용을 다시 받아야 한다.
   *
   * 이것은 판정이 아니라 ★문서에 인쇄된 글자를 옮긴 것★이다(title 과 같다) — 「사진인가요」
   * 같은 주관적 물음이 아니라 표제부에 큰 글씨로 찍힌 말이라, 판독에게 물어도 흔들리지 않는다.
   * 막지 않는다 — 접수는 되고 경고와 꼬리표만 붙는다(photo 와 같은 방식).
   */
  stamp?: string | null;
  /**
   * ★계약서에 운영사(충전사업자) 직인이 찍혔는가★ — 현대엔지니어링·SK일렉링크 계약서만(한백 지시 2026-10-07,
   * lib/cpo-seal). true 찍힘 · false 운영사 칸이 비어 있음 · null 서명 칸을 못 찾음. 없으면(undefined) 아직 안 읽었다.
   * 협력사가 낸 판은 아파트 쪽만 날인돼 오는 일이 많다 — 운영사가 역날인한 판이 따로 돈다. 막지 않는다 — 꼬리표만.
   */
  cpoSeal?: boolean | null;
  /**
   * ★보완하며 새로 올린 파일★ (한백 지시 2026-10-08 「반려된 상태에서 협력사가 파일을 또 새로 올리면 이번에 어떤 부분이
   * 업데이트됐는지 그 칸만 하이라이트」). 반려·보완요청을 받은 뒤 협력사가 올린 장에 붙고, 한백의 다음 판정(반려·보완요청·
   * 계약 확인)에서 걷힌다 — 그래서 늘 「이번 판」에 새로 온 것만 남는다(lib/data/store/docs clearResubmitMarks).
   * reason 은 그 칸이 받았던 반려 사유 — 반려 없이 같이 고쳐 올린 칸은 null.
   */
  resubmit?: { reason: string | null };
  /**
   * ★이 장에서 읽어 현장 정보의 빈 칸에 넣은 값★ (lib/fact-read-run). 이 장이 빠지면 아직 그 값 그대로인 칸을 비우고
   * 남은 서류에서 다시 읽는다 — 잘못 올렸다 뺀 남의 현장 계약서의 계약일이 그대로 남은 일이 있었다(HB-2026-282, 2026-10-29).
   */
  filled?: FilledFacts | null;
}

/** 서류에서 읽어 현장 정보에 넣는 칸 (lib/fact-read) */
export type FactField = 'repName' | 'contractDate' | 'addr' | 'parkTotal' | 'mgr' | 'tel' | 'mail';

/** 파일 한 장이 현장 정보에 넣은 값 — DocFile.filled */
export interface FilledFacts {
  facts: Partial<Record<FactField, string | number>>;
  /** 주소를 넣으며 현장명 앞에 지역을 붙였으면 그 앞뒤 이름 — 이 장이 빠지면 되돌린다 */
  name?: { from: string; to: string };
}

export interface ProjectDocument {
  kind: string;
  /**
   * 이 칸에 붙은 파일들 — 올린 순서(오래된 것이 먼저). ★파일 목록의 정본이다.★
   * 빈 배열이면 아직 아무것도 안 올라왔다.
   */
  files: DocFile[];
  /** 첫 파일의 이름 — files[0] 에서 딴다. 칸 하나를 한 줄로 말할 때 쓴다. */
  filename: string | null;
  /** 첫 파일의 주소 — files[0] 에서 딴다. null 이면 파일이 아직 없다. */
  blobUrl: string | null;
  status: DocStatus;
  rejectReason: string | null;
  /** 마지막으로 올린 사람·날 (파일마다는 files 가 갖는다) */
  uploadedBy: string | null;
  uploadedAt: string | null;
}

// ── 공정 ────────────────────────────────────────────────────────
/**
 * 시공 진행현황 — 한백이 실제로 쓰는 흐름 그대로다.
 *
 * 순서가 곧 진행이다. 배열 순서를 바꾸면 화면의 진행 표시가 함께 바뀐다.
 */
/**
 * 현장을 설명하는 값 중 한백이 고칠 수 있는 것 (repository setProjectFacts).
 *
 * 접수 판독이 채우는 칸들이라 틀릴 수 있다. 「돈도 흐름도 안 건드리는 값」만 여기 있다 —
 * 운영사·사업구분·수전방식·교체유형이 빠진 이유는 setProjectFacts 머리말에 적었다.
 */
export type ProjectFactsPatch = {
  addr?: string | null;
  /** 계약접수일 — 수주 현황의 월·사업연도가 이 날짜로 묶인다(lib/business-year) */
  createdAt?: string;
  bldgType?: BuildingType | null;
  installLoc?: InstallLoc | null;
  contractParty?: ContractParty | null;
  parkTotal?: number | null;
  mgr?: string | null;
  repName?: string | null;
  /** 계약서상 계약일 YYYY-MM-DD */
  contractDate?: string | null;
  tel?: string | null;
  mail?: string | null;
  note?: string | null;
};

/**
 * 단가·흐름을 고르는 ★축★ (repository setProjectAxes).
 *
 * 위 ProjectFactsPatch 와 갈라 두는 이유는 파급이 다르기 때문이다 — 이 셋은 단가 케이스를
 * 고르는 축이고, 사업구분은 공정 흐름(stepsOf)까지 바꾼다. 그래서 문이 따로고, 잠금과
 * 흐름 검사와 단가 해제가 이 문에만 붙는다.
 */
export type ProjectAxesPatch = {
  cpo?: CpoName;
  bizType?: BizType;
  powerType?: PowerType | null;
};

/**
 * 새로 다는 계약 라인 (repository addContractLine).
 *
 * ★접수는 대수 없이도 통과한다★ — checkDraft 가 「대수를 아직 안 적었습니다 — 현장
 * 상세에서 채웁니다」로 넘긴다. 그런데 채울 자리가 없었다(한백 지적 2026-09-17
 * 「이건 왜 계약대수 수정이 안 돼?」 — 라인이 0개인 현장이었다). 이것이 그 자리다.
 */
export type NewContractLine = {
  qty: number;
  termYears: number;
  powerType: PowerType | null;
  replType: ReplType | null;
};

/** 계약 라인에서 고칠 수 있는 것 (repository setLineFacts) — 대수는 돈이라 잠금을 본다 */
export type LineFactsPatch = {
  qty?: number;
  termYears?: number;
};

/** 계약주체로 고를 수 있는 값 — 화면의 후보와 서버 검사가 같은 목록을 본다 */
export const CONTRACT_PARTIES = ['입주자대표회의', '관리단', '건설사', '일반 법인'] as const satisfies readonly ContractParty[];

/** 계약연수로 고를 수 있는 값 — 단가 케이스의 축이라 아무 숫자나 받지 않는다 */
export const TERM_YEARS = [5, 7, 10] as const;

export const PROCESS_STATUSES = [
  /*
   * 첫 상태는 「계약이 끝났고 공정은 아직 시작 안 됐다」는 뜻이다.
   * 계약이 안 끝난 현장도 이 값을 갖는다 — 저장된 이 값은 계약이 끝난 뒤에만 의미가 있고,
   * 계약 단계의 자리(계약접수·계약보완)는 서류·단가에서 유도된다(lib/board.ts).
   */
  '계약완료',
  /*
   * 운영사에 계약서를 낸 자리 (2026-08-20 한백 확인).
   *
   * ★이름은 「계약서 제출」이다★ (한백 지시 2026-11-17 — 「운영사 계약서 제출」이었다). 저장값도 같이 옮겼다
   * (migrations/0133) — 옛 값이 남으면 asProcessStatus 가 받아 준다(lib/process LEGACY_STATUS).
   *
   * ★승인을 기다리는 칸이다 — 운영사가 아니라 기후부(환경부)의.★ 내면 운영사는 다 승인·접수한다(형식이다).
   * 운영사가 기후부에 접수하면 대기번호를 우리에게 알려주고(project.envQueueNo), 승인이 나면 승인일을 알려준다.
   * 그 승인일이 다음 칸 「기후부 승인」을 연다.
   *
   * ★이 칸이 없으면 안 낸 현장과 낸 현장이 계약완료에 같이 있다.★ 계약완료 다음이 곧바로
   * 「충전기 발주」였는데 그건 운영사 시공승인까지 끝났다는 뜻이라, 그 사이 몇 주가
   * 한 칸에 뭉쳐 있었다 — 우리가 안 낸 것인지 환경부를 기다리는 것인지 알 수 없었다.
   */
  '계약서 제출',
  /*
   * 기후부(환경부) 승인이 난 자리 (한백 지시 2026-11-17 「계약관리 칸반에 기후부 승인이라는 단계를 하나 더 — 행위신고 전에」).
   *
   * 「계약서 제출」 한 칸에 승인을 기다리는 현장과 승인이 난 현장이 같이 서 있었다 — 운영 193건 중 승인일이 적힌
   * 5건이 나머지와 구별되지 않았다(2026-11-17 실측). 승인이 났으면 한백이 시공으로 넘길 차례다.
   *
   * ★들어오는 조건은 환경부 승인일이다★ (lib/process STATUS_GATES) — 한백이 그 날짜를 적으면 「계약서 제출」에 서 있던
   * 현장이 저절로 이 칸으로 오고, 잘못 적어 지우면 되돌아간다(store/process followApproval).
   * ★자체투자·기설치 연동은 이 칸을 안 지난다★ — 받을 승인이 없다(lib/process stepsOf).
   *
   * 행위신고 앞이다 — 예전 주석은 행위신고를 「승인을 기다리는 동안 미리 해놓는 일」이라 적었지만, 운영의 행위신고 30건 중
   * 환경부 사업 17건이 전부 승인일이 있었다(같은 날 실측). 승인이 난 뒤에 넘긴다.
   */
  '기후부 승인',
  /*
   * 행위신고를 접수하는 자리 — 시공팀의 첫 일이다(1~2주, 한백 확인). 완료 체크가 「충전기 발주」를 연다.
   * 환경부 사업은 기후부 승인 뒤에 온다(위 칸) · 자체투자는 계약서 제출에서 바로 온다.
   */
  '행위신고',
  '충전기 발주',
  /*
   * 충전기가 현장에 와 있는 자리 — 수령 완료 체크가 조건이다.
   * 발주~수령이 몇 주 걸리는 실제 병목이라, 기다리는 현장과 착공만 남은 현장을 가른다.
   */
  '충전기 수령',
  /*
   * 공사가 실제로 시작된 자리 (2026-08-21 한백 확인 — 시공을 더 쪼갠다).
   * 착공일이 있어야 들어온다(수령은 앞 단계가 이미 확인했다). 「충전기 발주」와
   * 갈라야 시작해야 하는 현장과 진행 중인 현장이 한 칸에 뭉치지 않는다.
   */
  '착공',
  /*
   * ★「설치완료」였다 — 칸 이름을 그 안에서 하는 일로 바꿨다★ (한백 지시 2026-09-04).
   *
   * 설치가 끝났다는 것은 이 칸에 ★들어오는 조건★이고(설치완료일·설치완료 사진), 들어와서
   * 하는 일은 통신·개통이다 — 이 칸이 담는 상자도 「개통」 하나뿐이다. 상태를 칸 이름으로
   * 쓰면 보드에 「설치완료」라는 칸이 서서, 거기 있는 현장이 무엇을 기다리는지 안 보인다.
   *
   * ★지급 트리거 이름 「설치완료」는 그대로다★ (lib/settlement payoutReleaseOf) — 시공비
   * 1차를 여는 것은 「설치가 끝났다」는 사실이고, 그것은 칸이 아니다. 1차 영업비 트리거를
   * 「계약완료」 칸과 갈라 「계약서류 확인 완료」로 부른 것과 같은 이유다(2026-09-02).
   */
  '개통 및 통신확인',
  /*
   * ★「개통완료」 칸을 걷었다★ (한백 지시 2026-08-31). 통신완료일·개통완료일은 앞 칸의
   * 개통 상자가 이미 받는다 — 그것을 적고 나서 「개통완료」라는 칸에 한 번 더 서는
   * 것이 걸음만 늘렸다. 2차 지급 조건도 준공완료로 옮겼으므로(lib/settlement
   * payoutReleaseOf) 이 칸이 지키던 자리가 없어졌다. 개통 상자는 이제 곧바로
   * 「준공서류 접수/검토」를 연다.
   */
  '준공서류 접수/검토',
  '준공보완',
  /* 「준공」이었다 — 끝났다는 말이 분명하도록 이름을 바꿨다(한백 지시 2026-08-31) */
  '준공완료',
] as const;

export type ProcessStatus = (typeof PROCESS_STATUSES)[number];

/**
 * 현장이 멈춘 상태. 진행 흐름과 별개다 — 섞으면 「설치완료면서 멈춤」을 표현할 수 없다.
 *
 * ★계약중단 하나다 (한백 지시 2026-08-31 「보류는 없애고 계약중단만 냅둬」).★
 * 「보류」(사정이 풀리면 재개)를 같이 두었는데, 둘의 차이는 「돌아올 것 같은가」라는
 * 짐작뿐이고 화면이 하는 일은 똑같았다 — 흐름에서 빼고, 할 일에서 지우고, 보드 끝에
 * 세운다. 갈래가 둘이면 세울 때마다 어느 쪽인지 고민하게 되고 칸도 하나 더 먹는다.
 * 다시 할 현장은 재개하면 그만이라 「보류」라는 이름이 따로 필요하지 않다.
 *
 * 옛 이름 'DROP' 은 읽을 때 계약중단으로 바꾼다(저장소가 한다).
 * 세울 때는 사유가 필수다 — 왜 멈췄는지 없으면 몇 달 뒤 아무도 모른다.
 */
export type HoldState = '계약중단';
export const HOLD_STATES = ['계약중단'] as const satisfies readonly HoldState[];

/** 노션 공정관리 마스터의 실제 날짜 필드 (준공서류일·기자재발주일은 없다) */
export interface ProcessInfo {
  projectId: string;
  /** 계약 마스터에서 롤업으로 오는 값 */
  envApprovalDate: string | null;
  chargerOrderDate: string | null;
  chargerShipDate: string | null;
  chargerRecvDate: string | null;
  startPlanDate: string | null;
  /**
   * 운영사에 계약서를 냈는가. 「계약서 제출」로 넘어가는 근거다.
   * 날짜가 아니라 여부다 — 체크한 날이 저장되지만 화면은 제출됨/미제출만 보여준다.
   * 한백이 하는 일이고 협력사는 몰라도 되는 값이라, 협력사 화면에는 줄을 안 그린다.
   */
  cpoSubmitDate: string | null;
  /**
   * ★쓰지 않는다 (한백 2026-08-27).★ 옛 「운영사 시공승인일」이다.
   *
   * 한백은 환경부 승인일과 이 날짜를 같은 날로 본다 — 프로덕션 76건 중 둘 다 적힌 두
   * 건이 날짜가 같았고 어긋난 건은 없었다. 그래서 envApprovalDate 한 칸이 겸한다:
   * 화면의 「환경부 승인일」·「충전기 발주」 조건·기성 트리거가 전부 그것을 본다.
   *
   * 칸을 지우지 않는 것은 배포 순서 때문이다 — 마이그레이션이 배포보다 먼저 도니까,
   * 지우면 아직 바뀌기 전 배포가 이 칸을 찾다 터진다. 값이 다 옮겨졌고(0033) 적는 길도
   * 없으니 남겨 둬도 해가 없다. 새 코드가 다 나간 뒤 따로 지운다.
   */
  cpoApprovalDate: string | null;
  /** 「착공」 트리거의 근거 */
  startActualDate: string | null;
  installDoneDate: string | null;
  /**
   * 설치 실적 — 몇 거점에 몇 기를 설치했나. 시공사가 설치완료 때 적는다.
   * 계약 대수(qty)와 다를 수 있다 — 계약은 약속이고 이것은 실제로 세운 것이다.
   */
  installedSpots: number | null;
  installedUnits: number | null;
  commDoneDate: string | null;
  /** 개통완료일 — 통신까지 끝나고 실제 개통된 날. 시공사가 적는다 */
  openDate: string | null;
  /**
   * 묶음별 완료 체크 — 파일을 다 올리고 작업이 끝났는지 사람이 선언한다(체크한 날 저장).
   * 파일이 있다는 것과 일이 끝났다는 것은 다른 말이라, 단계 이동은 이 체크를 조건으로
   * 잠근다(lib/process.ts STATUS_GATES). 시공사가 체크하고 한백이 해제할 수 있다.
   */
  /**
   * 행위신고일 — 신고를 접수한 날. 파일을 올리면 그 날짜가 기본으로 들어가고(비어 있을
   * 때만), 실제 접수일이 다르면 고친다.
   */
  notifyDate: string | null;
  /*
   * 시공 기록 날짜 (migrations/0121, 한백 지시 2026-11-05) — 기록만이다(단계를 넘기는 조건이 아니다).
   * 자리는 시공 탭의 그 구간 상자(components/project/construction/milestones), 표의 열은 lib/project-table.
   */
  /** 행위신고 완료일 — 신고증명서를 받은 날. 「완료」 선언(notifyDoneAt)과 다른 칸이다 */
  notifyCertDate: string | null;
  /** 착공서류(안전계획서 · 위험성평가) 제출일 */
  preStartSubmitDate: string | null;
  /** 기초 및 배관/배선일 */
  foundationDate: string | null;
  /** 충전기 및 캐노피 설치일 — 설치완료일(다 마친 날)과 다르다 */
  chargerInstallDate: string | null;
  /** 전기사용신청일 */
  elecApplyDate: string | null;
  /** 사용전점검/검사일(모자분리에서는 「전기안전점검」) */
  safetyCheckDate: string | null;
  /** 한전 외선공사일 — 한전불입만 */
  kepcoLineDate: string | null;
  /** 계량기 부설일 — 한전불입만 */
  meterDate: string | null;
  /** 지자체 사용검사 신청일 */
  useInspectApplyDate: string | null;
  notifyDoneAt: string | null;       // 행위신고 완료 → 「충전기 발주」 조건 (연동은 「개통 및 통신확인」)
  /**
   * 행위신고 불필요로 판정한 날 — 신고 없이 시공으로 가는 현장이 있다 (한백 지시 2026-08-26).
   *
   * ★완료와 한 칸에 담지 않는다.★ 안 하는 일을 「했다」고 체크하면 그 현장은 신고를 낸
   * 것으로 남고, 나중에 「신고한 현장」을 세면 섞인다 — 「없음」과 「해당없음」은 다른
   * 값이다(화면 규칙 10). 둘 중 하나면 「충전기 발주」의 조건이 찬다.
   */
  notifySkippedAt: string | null;
  /**
   * 행위신고가 필요하다고 판정한 날.
   *
   * ★불필요의 반대편을 따로 담는 이유★ 「아직 안 정했다」와 「필요하다고 정했다」가
   * 같은 값(둘 다 null)이면, 화면은 신고일·파일 칸을 언제 열어야 하는지 알 수 없다.
   * 필요여부를 먼저 고르게 하고(한백 지시 2026-08-26), 고른 뒤에 그 아래를 연다.
   * 이 칸은 단계를 열지 않는다 — 넘어가는 것은 완료(또는 불필요)다.
   */
  notifyRequiredAt: string | null;
  /** 발주한 수량 — 한백이 적는다. 수령과 가른다(부분 입고를 알아야 한다) */
  chargerOrderQty: number | null;
  modemOrderQty: number | null;
  /** 수령한 수량 — 충전기 몇 대, 모뎀 몇 개가 현장에 왔나. 시공사가 수령 때 센다. */
  chargerQty: number | null;
  modemQty: number | null;
  /**
   * 이 현장에 들어가는 충전기 모델 — 목록에서 고른다(charger_models). 미선택이면 null.
   * 이름은 싣지 않는다 — 화면이 이미 목록을 받아 고르므로 거기서 찾는다(같은 값을 두 곳에 두지 않는다).
   */
  chargerModelId: string | null;
  /**
   * 충전기 수령지 — 주소·담당자·연락처 (한백 지시 2026-09-30).
   * 환경부 승인 직후 한백이 발주를 넣을 때 필요하다. 협력사가 행위신고 칸에서 적는다.
   */
  recvAddr: string | null;
  recvName: string | null;
  recvPhone: string | null;
  chargerDoneAt: string | null;      // 충전기 수령 완료 → 「충전기 수령」 조건
  installConfirmedAt: string | null; // 설치 완료 → 「설치완료」 조건
  openDoneAt: string | null;         // 개통 완료 → 「준공서류 접수/검토」 조건
  completionSubmitAt: string | null; // 준공서류 제출 완료 → 「준공보완·준공완료」 조건
  /**
   * 준공완료로 넘어간 날 — ★영업비·시공비 2차 지급의 조건이다★ (한백 2026-08-31).
   *
   * 앞서는 개통완료였다. 개통은 됐어도 준공서류가 안 끝난 현장에 잔금이 나갈 수 있었다.
   * 준공완료는 상태를 옮기는 것이 곧 선언이라 따로 체크 칸을 두지 않는다 — 그 칸에
   * 들어설 때 저장소가 찍고, 되돌리면 지운다(계약서 제출일과 같은 방식).
   */
  completeDoneAt: string | null;
  docs: ProjectDocument[];
  status: ProcessStatus;
  memo: string | null;
}

// ── 정산 ────────────────────────────────────────────────────────
/**
 * 기성 차수의 자리 (한백 지시 2026-11-02 — 한백은 운영사에 기성을 실제로 청구한다):
 *
 *   waiting    조건 대기 — 트리거(환경부 승인·착공·준공마감)가 아직 안 찼다
 *   scheduled  청구 예정 — 조건이 이번 달에 찼다. ★다음 달 1일부터★ 청구할 수 있다
 *   open       청구 가능 — 청구할 수 있는데 아직 청구를 기록하지 않았다
 *   claimed    미수 — 청구했는데 아직 안 들어왔다
 *   collected  수금 완료
 *
 * 수주잔고 = waiting + scheduled + open(아직 청구하지 않은 돈) · 미수금 = claimed.
 */
export type StepState = 'na' | 'waiting' | 'scheduled' | 'open' | 'claimed' | 'collected';

export interface SettlementStep {
  no: 1 | 2 | 3;
  trigger: Trigger;
  /** 화면 표시용 — 고정 / 비율 / 잔액 */
  basisLabel: string;
  /** 계획액 = 대당금액 × 대수, 잔액이면 (턴키 − 앞단계 정액합) × 대수 */
  planAmount: number | null;
  state: StepState;
  /**
   * 조건이 찬 날 — 트리거의 근거 날짜다(환경부 승인일·실착공일·준공마감일).
   *
   * 수금일(collectedAt)과 다르다: 이쪽은 「언제부터 받을 수 있었나」고 저쪽은 「언제 받았나」다.
   * 할 일 목록이 이 날로 급함을 잰다 — 받을 수 있게 된 지 오래된 것이 위로 선다.
   */
  openedAt: string | null;
  /** 청구할 수 있는 첫날 — 조건이 찬 달의 다음 달 1일. 조건이 안 찼으면 null */
  claimableFrom: string | null;
  /** 운영사에 청구한 날 — 수금은 이 날이 있는 차수에만 적는다. 옛 수금 기록은 비어 있다 */
  claimedAt: string | null;
  collectedAt: string | null;
  /**
   * 실제로 받은 금액. null 이면 계획액(planAmount)대로 받은 것이다.
   *
   * 협의로 턴키단가와 다르게 받는 현장이 있어서 따로 적는다(migrations/0034) —
   * 그 한 건 때문에 협의용 단가 케이스를 만들면 단가표가 정책표가 아니게 된다.
   */
  collectedAmount: number | null;
}

export interface Settlement {
  projectId: string;
  steps: SettlementStep[];
  /**
   * ★운영사가 통보하는 준공마감일.
   * 공정 마일스톤에서 유도할 수 없어 별도로 받는다. 대부분 운영사의 최종 기성(잔액) 트리거.
   */
  cpoCloseDate: string | null;
  /**
   * 전기안전점검수수료 — 운영사에게서 ★따로 받는★ 돈 (한백 2026-09-06).
   * 기성 차수와 별개이고 받을 돈 합계와 한백 마진에 같이 든다.
   * 받는 운영사는 lib/settlement 의 SAFETY_FEE_CPOS 가 정한다.
   */
  safetyFee: number | null;
  /** 그 수수료를 운영사에 청구한 날 — 수금은 이 날이 있어야 적는다 (2026-11-02) */
  safetyFeeClaimedAt: string | null;
  /** 그 수수료를 받은 날 */
  safetyFeeCollectedAt: string | null;
  /** 지급 비고 */
  payNote: string | null;
}

/**
 * 협력사도 보는 정산 값 — 자기 지급에 딸린 것만.
 *
 * 기성(차수·트리거·금액)과 정산 규칙은 여기 없다. 그것은 운영사에게서 한백이 받는 돈이라
 * 협력사가 알 일이 아니고, 규칙 이름에는 금액이 그대로 적혀 있다
 * (「환경부 승인 300,000원 → 착공 800,000원 → …」).
 */
export interface PartnerSettlementView {
  projectId: string;
  /** 정산 메모 — 한백이 적고 협력사가 읽는다 */
  payNote: string | null;
}

/**
 * 한백 전용 묶음 — ★협력사 응답에는 이 키가 아예 없다.★
 *
 * 예전에는 하나의 상세를 만든 뒤 금액만 null 로 지웠다(redactForViewer). 그러면 새 필드가
 * 늘 때마다 지우는 것을 잊고 새어나간다 — 실제로 `settlementRule` 이 통째로 나가고 있었다
 * (2026-08-22 실측: 규칙 이름과 steps.basis.unit 에 기성 전액이 그대로).
 * 그래서 「지우는 것」이 아니라 「애초에 없는 것」으로 바꿨다. 옵셔널이라 화면은
 * `detail.admin?.…` 로 접근하고, 타입이 없을 수 있음을 강제한다.
 */
export interface AdminOnlyDetail {
  /** 이 현장에 적용된 정산 규칙 (참조 해소됨) — 이름·단계에 기성 금액이 들어 있다 */
  settlementRule: SettlementRule | null;
  /** 기성 차수 — 트리거·산정방식·금액·수금 상태 */
  steps: SettlementStep[];
  /** 운영사가 통보하는 준공마감일 */
  cpoCloseDate: string | null;
  /** 전기안전점검수수료 — 운영사에게서 따로 받는 돈. 받을 돈 합계와 마진에 든다 */
  safetyFee: number | null;
  /** 그 수수료를 운영사에 청구한 날 — 수금은 이 날이 있어야 적는다 (2026-11-02) */
  safetyFeeClaimedAt: string | null;
  /** 그 수수료를 받은 날 */
  safetyFeeCollectedAt: string | null;
  /**
   * 그 수수료의 영수증 — ★협력사가 공정에서 내는 서류다★ (한백 2026-09-06).
   * 정본은 공정 서류 한 칸(safetyFeeReceipt)이고 이 값은 그것을 실어 온 사본이다.
   * 기성 탭은 읽기만 한다 — 올리고 빼는 것은 시공 탭의 그 칸이 한다.
   */
  safetyFeeReceipts: DocFile[];
  /**
   * 그 칸의 검수 상태 — ★파일이 있다는 것만으로는 근거가 아니다★ (2026-09-08).
   * 반려된 칸에도 파일은 남아 있어서 장수로는 못 가른다. 판정은 한 자리에서 한다
   * (lib/settlement safetyFeeReceiptState).
   */
  safetyFeeReceiptStatus: DocStatus;
  /** 반려 사유 — 반려일 때만 있다. 협력사가 무엇을 고쳐야 하는지가 이 한 줄이다 */
  safetyFeeReceiptReason: string | null;
}

/**
 * 협력사 지급관리 화면의 한 줄 — 현장 × 구분(영업비·시공비).
 *
 * 계획(plan)은 단가 케이스 × 대수에서 유도되고, 조정·확정은 원장에서 온다.
 * 저장소가 보는 사람 몫만 만들어 준다(listPayoutOverview) — 화면이 가리지 않는다.
 */
export interface PayoutPlanRow {
  key: string;
  projectId: string;
  projectName: string;
  cpo: string;
  kind: PayoutKind;
  org: string | null;
  plan: number;
  adjust: number;
  /**
   * 조정을 회차로 가른 것 — [미귀속, 1차분, 2차분]. 합은 adjust 와 같다.
   * 회차 기준액을 여기서 만든다(lib/settlement.ts payoutStepsOf).
   */
  adjustBy: [number, number, number];
  confirmed: number;
  /**
   * 원장에 박힌 회차 지급액 — [1차, 2차]. null 이면 아직 안 나갔다.
   *
   * ★나간 회차는 원장이 정본이다★ — 뒤늦게 조정이 붙어도 그 회차는 다시 열리지 않는다.
   * 없으면 증액 조정 하나에 확정된 1차가 「지급 가능」으로 되살아나고, 누르면 중복 회차로
   * 그날 배치가 통째로 선다(lib/data/store/payouts.ts 의 중복 검사).
   */
  ledger: [number | null, number | null];
  /** 자기 쪽 단가가 안 붙은 라인 수 — 계획 금액이 그만큼 비어 있다 */
  unpriced: number;
  /**
   * 멈춘 현장인가 — 계약중단이면 그 값, 아니면 null.
   *
   * ★멈춘 계약에는 돈이 나가지 않는다★ (한백 지시 2026-09-04). 지급 판정이 보던 것은
   * 단가·서류·트리거 셋뿐이라 「이 계약이 살아 있나」를 아무도 안 봤다 — 계약파기로
   * 중단한 현장의 영업비 1차가 「지급 가능」으로 서 있었다(감사 H3).
   */
  holdState: HoldState | null;
  /**
   * ★받은 것을 그대로 내려주는 현장인가★ (한백 지시 2026-09-22 · 화두에너지솔루션).
   *
   * 그런 현장은 「1차 70% · 2차 잔액」으로 나가지 않는다 — 「1차 70% / 2차 잔액 대로는
   * 지급 안 할거야」(한백 2026-09-23). 시점은 나중에 정하기로 했으므로, 지금 화면에 회차를
   * 세우면 나가지도 않을 금액을 적는 것이고 ★체크 한 번에 70% 가 실제로 나간다.★
   * 그래서 이 줄은 회차를 접고 총 지급액만 보여준다.
   */
  passThrough: boolean;
  milestones: PayoutMilestones;
  /** 지급을 막는 미제출 필수 서류 (이관 현장은 면제라 빈 배열) */
  payoutDocsMissing: string[];
  /**
   * 반려된 계약 서류 수 — ★돌려보낸 계약에는 영업비가 나가지 않는다★ (2026-09-17 설계검증).
   *
   * 70% 를 여는 사실이 「한백 확인」에서 「협력사 접수」로 옮겨 오면서 생긴 자리다. 확인은
   * 반려가 0건일 때만 찍히는데(stage.ts 의 ready), 접수는 반려를 보지 않는다 — 그래서
   * 한백이 방금 돌려보낸 계약도 협력사가 「계약 재검토 요청」을 한 번 누르면 70% 가 다시
   * 열렸다. 미제출 서류(payoutDocsMissing)로는 못 잡는다: 이관 현장은 그 셈이 면제고,
   * 필수가 아닌 칸의 반려는 애초에 거기 안 든다.
   * 시공비는 0 으로 온다 — 그쪽 1차는 설치완료가 열고, 그 구간에서는 반려가 접수를
   * 지우지도 않는다(store/docs 의 started).
   */
  docsRejected: number;
  /** 회차 지급 기록의 지급일 — 원장에서 유도 */
  step1At: string | null;
  step2At: string | null;
  /** 회차 원장 항목 id — 표에서 가확정을 취소(원장 삭제)할 때 가리킨다 */
  step1EntryId: string | null;
  step2EntryId: string | null;
  /**
   * 턴키 상계 — 영업비로 더 나간 돈을 시공비 잔금에서 뺀 금액(lib/settlement payoutSidesOf, 한백 지시 2026-11-10).
   * 영업비 줄은 +, 시공비 줄은 −, 없으면 0. ★adjust · adjustBy 에 이미 들어 있다★ — 화면이 사람이 적은 조정과
   * 갈라 적을 때만 쓴다.
   */
  crossOffset: number;
  /**
   * 실사 비용 — 실사 결과의 추가공사비 · 자재비를 영업비에서 빼서 시공비로 넘긴 금액(lib/settlement payoutSidesOf ·
   * 한백 2026-12-02). 영업비 줄은 −, 시공비 줄은 +, 없으면 0. ★adjust · adjustBy 에 이미 들어 있다★ — crossOffset 과 같다.
   */
  surveyCost: number;
}

/**
 * 실사관리에서 이어 낸 현장의 실사 비용 — 실사 결과의 추가공사비 · 자재비(원 · 부가세 별도).
 * ★영업비에서 빼서 시공비로 넘긴다 — 원장에 적지 않고 콘솔이 센다★(lib/settlement surveyShiftOf · payoutSidesOf).
 * 실사는 접수로 현장이 생기면 닫혀 결과를 못 고치므로 이 값은 그 뒤로 움직이지 않는다.
 */
export interface SurveyCharge {
  /** 그 실사 번호(SV-…) */
  surveyId: string;
  /** 추가공사비 합 */
  extra: number;
  /** 자재비 합 */
  material: number;
}

// ── 하도급사 지급 원장 ───────────────────────────────────────────
/**
 * 지급 명목. 두 갈래다 —
 *   지급: 돈이 실제로 움직였다. 회수는 음수로 저장된다(중복지급을 돌려받는 것).
 *   조정: 줘야 할 금액 자체가 바뀐다. 계획(단가×대수)에 더하거나 뺀다.
 *
 * ★여기의 「회수」는 기성의 「수금」과 다른 말이다.★ 이쪽은 협력사에게 나간 돈을
 * 돌려받는 것(음수 지급)이고, 저쪽은 운영사에게서 돈이 들어오는 것이다. 예전에는 둘 다
 * 「회수」였는데 방향이 정반대라 매번 어느 쪽인지 따져야 했다 — 들어오는 쪽만 「수금」으로
 * 바꿨다(lib/settlement.ts STEP_LABEL, 2026-08-23). 이쪽 이름은 원래 뜻에 맞으니 그대로 둔다.
 *
 * ★왜 원장인가★ 계획(70/30)만 있던 때는 선금·차액·회수·차감이 전부 비고 문장으로만
 * 남았다 — 노션 정산관리 115행 중 10행이 그랬다. 문장은 합산이 안 되고, 월별 지급명세와
 * 거래명세서는 송금 대상으로 확정한 지급의 합이다.
 *
 * 자재비·추가공사비는 영업·시공이 분리된 채널에서만 생긴다(턴키 업체는 영업비·시공비
 * 안에서 해결). 영업자 부담이므로 시공비에 (+), 영업비에 차감(−) 두 건으로 적는다.
 */
/*
 * manual — 사람이 금액을 적을 수 있는 명목인가.
 * 1차·2차 회차 금액은 정해져 있다(총 지급금액의 70%/30%) — 시스템이 계산해 넣고,
 * 사람은 지급 확정(누구에게 얼마를 어느 날 보낼지)만 한다. 수기 입력을 열어두면 유도값과 어긋난 금액이
 * 남고 어느 쪽이 맞는지 알 수 없게 된다 (한백 확인 2026-08-20).
 * 선금·차액은 원장을 만들기 전의 기록용으로만 남긴다 — 새로 적을 수 없다.
 */
export const PAYOUT_CATEGORIES = [
  { key: '1차', type: '지급', sign: 1, manual: false },
  { key: '2차', type: '지급', sign: 1, manual: false },
  { key: '선금', type: '지급', sign: 1, manual: false },
  { key: '차액', type: '지급', sign: 1, manual: false },
  { key: '회수', type: '지급', sign: -1, manual: true },
  { key: '자재비', type: '조정', sign: 1, manual: true },
  { key: '추가공사비', type: '조정', sign: 1, manual: true },
  { key: '차감', type: '조정', sign: -1, manual: true },
  /*
   * 프로모션 연장의 영업비 차감 — 「차감」과 따로 둔다(한백 지시 2026-08-24).
   * 명목이 곧 화면의 라벨이라, 뭉뚱그리면 명세서에서 왜 깎였는지 알 수 없다.
   * 케이스의 연장 옵션(promoExtend)에서 자동으로 만드는 것은 나중에 — 지금은 손으로 적는다.
   */
  { key: '프로모션 비용 차감', type: '조정', sign: -1, manual: true },
  // 재정산은 방향이 정해져 있지 않다(추가 지급도, 감액도 있다) — 화면이 방향을 받는다
  { key: '재정산', type: '조정', sign: 0, manual: true },
] as const;
export type PayoutCategory = (typeof PAYOUT_CATEGORIES)[number]['key'];
export type PayoutEntryType = (typeof PAYOUT_CATEGORIES)[number]['type'];

export type PayoutKind = '영업비' | '시공비';
export const PAYOUT_KINDS = ['영업비', '시공비'] as const satisfies readonly PayoutKind[];

export interface PayoutEntry {
  id: string;
  projectId: string;
  /** 어느 쪽 돈인가 — 영업비는 영업사, 시공비는 시공사에게 간다 */
  kind: PayoutKind;
  category: PayoutCategory;
  /** 원 단위 정수. 부호가 있다 — 회수·차감은 음수. */
  amount: number;
  /**
   * ★어느 회차 몫인가★ — 1 · 2, null 이면 회차를 안 정한 총액 조정이다
   * (한백 지시 2026-09-04 「영업비 1,2차 시공비 1차,2차 각각 영역에서 차감」).
   *
   * 지급 줄에서는 명목과 짝이다 — 「1차」 줄은 1, 「2차」 줄은 2. 저장소가 채운다.
   * ★사람이 고르는 것은 조정 줄에서다.★ 고르면 그 회차 기준액에서 통째로 빼거나 더하고,
   * 안 고르면 예전처럼 총액에 붙어 70/30 으로 갈라진다 — 옛 줄이 null 인 이유이자,
   * 그 줄들의 계산이 한 자리도 안 바뀌는 까닭이다(lib/settlement.ts payoutStepsOf).
   */
  step: 1 | 2 | null;
  /** 지급일(지급) 또는 발생일(조정), YYYY-MM-DD */
  at: string;
  note: string | null;
  createdAt: string;
}

/** 원장에 넣을 때 받는 입력 — id·시각은 저장소가 만든다 */
export type NewPayoutEntry = Omit<PayoutEntry, 'id' | 'projectId' | 'createdAt'>;

// ── 화면이 받는 묶음 ─────────────────────────────────────────────
export interface ProjectSummary {
  id: string;
  /** 한백_현장관리번호 — 노션과 맞춰 볼 때 쓴다 */
  mgmtNo: string | null;
  name: string;
  addr: string | null;
  cpo: CpoName;
  salesOrg: string | null;
  gcOrg: string | null;
  bldgType: BuildingType | null;
  bizType: BizType | null;
  powerType: PowerType | null;
  envQueueNo: string | null;
  createdAt: string;
  lines: Array<{ termYears: number; qty: number }>;
  stage: Stage;
  /** 공정 진행현황. 보드에서 이 현장이 서는 칸이다. */
  status: ProcessStatus;
  /** 멈춘 현장. null 이면 진행 중. */
  holdState: HoldState | null;
  court: Court;
  /** 마지막 진척 후 경과일. 노션엔 없는 지표. */
  stalledDays: number;
  /**
   * 마지막으로 반려한 시각 (감사기록에서 온다). 반려가 살아 있는 동안 계속 자란다 —
   * stalledDays 는 파일 한 장만 올려도 0 이 되므로 「반려한 지 며칠」을 못 답한다.
   */
  rejectedAt: string | null;
  /** 협력사가 계약서 접수·재검토 요청을 누른 날 — 한백이 안 본 지 며칠인가의 기준 */
  submittedAt: string | null;
  priced: boolean;
  /** 반려된 서류 칸의 수 — 협력사가 목록에서 바로 알아야 한다(기설치 두 칸도 든다) */
  rejectedDocs: number;
  /**
   * 그중 파일이 없는 칸 — 아직 안 낸 것이다(「누락 서류 보완요청」이 세웠다).
   * 할 일 문구가 「미제출 N건 제출」과 「반려 N건 보완」을 가르는 데 쓴다.
   */
  rejectedEmptyDocs: number;
  /**
   * 필수 서류 칸이 다 찼는가 (반려 여부는 별개).
   * 계약접수(아직 모으는 중)와 계약검토(다 찼으니 한백 차례)를 가르는 값이다.
   */
  docsFilled: boolean;
  /** 협력사가 계약서 접수를 마쳤다고 눌렀는가 — 계약접수와 계약검토를 가른다 */
  submitted: boolean;
  /**
   * 한백이 보완요청을 한 적이 있는가 (project.contractFixAskedAt).
   * 그 뒤로 협력사가 내는 것은 접수가 아니라 재검토 요청이다 — 칸 이름이 갈린다.
   */
  fixAsked: boolean;
  /**
   * 지금 넘어갈 수 있는 공정 단계.
   * 보드가 놓을 수 없는 칸을 미리 가리는 데 쓴다 — 조건은 lib/process.ts 가 정한다.
   */
  entryOk: ProcessStatus[];
  /**
   * 다음 단계와 그 준비 상태 — 보드 카드가 다음 걸음을 민다.
   * ready 면 카드에서 바로 넘길 수 있고, 아니면 need(막는 것)가 카드에 적힌다.
   */
  nextStep: { status: ProcessStatus; ready: boolean; need: string | null } | null;
  /**
   * 시공 마일스톤 스냅샷 — 표가 「모든 걸 한눈에」 그리는 데 쓴다.
   * 날짜의 유무가 곧 그 일의 여부다. 완료 체크(…DoneAt)는 boolean 으로 얹는다.
   * 일정 값이라 협력사에게도 나간다 — 금액이 아니다.
   */
  milestones: {
    envApprovalDate: string | null;
    cpoApprovalDate: string | null;
    notifyDate: string | null;
    notifyDone: boolean;
    /** 행위신고 대상 아님(notifySkippedAt) — 표가 「해당없음」으로 그린다(감사 L5, 미지정 「—」과 다른 말) */
    notifySkipped: boolean;
    chargerOrderDate: string | null;
    chargerRecvDate: string | null;
    chargerDone: boolean;
    startDate: string | null;
    installDoneDate: string | null;
    installConfirmed: boolean;
    /** 개통완료일 — 통신완료일(commDoneDate)이 아니라 실제 개통된 날을 표에 그린다 */
    openDate: string | null;
    openDone: boolean;
    completionSubmitAt: string | null;
    /* 시공 기록 날짜 (migrations/0121) — 표의 열과 엑셀이 쓴다(lib/project-table) */
    notifyCertDate: string | null;
    preStartSubmitDate: string | null;
    foundationDate: string | null;
    chargerInstallDate: string | null;
    elecApplyDate: string | null;
    safetyCheckDate: string | null;
    kepcoLineDate: string | null;
    meterDate: string | null;
    useInspectApplyDate: string | null;
  };
}

/**
 * 정산관리 화면이 받는 요약. [한백 전용]
 *
 * ★ProjectSummary 와 합치지 않는다.★ 저 목록은 협력사 브라우저로도 나가는데
 * 여기에는 계획액·수금액이 들어 있다. 한 타입으로 묶으면 「이 화면은 금액을 안 쓴다」는
 * 약속을 타입이 지켜주지 못하고, 언젠가 협력사 화면으로 실려 나간다.
 */
/**
 * 검수가 오간 자취 한 줄 — ★반려하고 다시 올린 왕복을 되짚는 자리다.★
 *
 * ★왜 필요한가★ 반려 사유는 다시 올리는 순간 지워진다(그래야 통과 상태인데 사유가 같이
 * 뜨는 일이 없다). 그래서 협력사가 「계약 재검토 요청」을 보내오면 한백은 ★무엇 때문에
 * 돌려보냈고 무엇이 새로 왔는지★를 알 길이 없었다(한백 지적 2026-09-01).
 *
 * 새로 적는 것이 아니다 — audit_log 에 이미 다 남아 있는데 읽는 코드가 없었다.
 */
/**
 * 공지 — 한백이 협력사 전체에 알리는 글.
 *
 * 읽음 여부는 여기 없다 — 그것은 공지의 것이 아니라 사람의 것이다
 * (users.notices_read_at, 상단바 배지가 센다).
 */
/**
 * 공지에 붙는 파일 — 양식·서식처럼 협력사가 받아 가는 것 (한백 지시 2026-09-06).
 *
 * 서류(DocFile)와 갈라 둔다: 저기는 검수 대상이라 판독 제목·반려·사진 판정이 붙지만
 * 여기는 받아 가는 것뿐이다. 같은 타입을 쓰면 쓰지도 않는 칸이 따라온다.
 */
export interface NoticeFile {
  name: string;
  /** 실제 파일 주소 (Vercel Blob) */
  url: string;
  /** 바이트 — 목록에 크기를 적는다(받기 전에 얼마인지 보여야 한다) */
  size: number;
  /** ISO 문자열 */
  uploadedAt: string;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  /** ISO 문자열 — 화면이 날짜로 접어 그린다 */
  createdAt: string;
  /** 고친 적 있으면 그 시각 — 배지는 보지 않는다 */
  updatedAt: string | null;
  /** 붙은 파일 — 없으면 빈 배열이다(null 을 두지 않는다: 세는 자리가 갈린다) */
  files: NoticeFile[];
}

/**
 * 공지의 메모 — 한백과 협력사 모두가 보는 한 줄기 (migrations/0094 · 0095, 한백 지시 2026-10-07).
 */
export interface NoticeMessage {
  id: string;
  noticeId: string;
  /** 쓴 쪽 — 「한백」 또는 협력사 이름 */
  author: string;
  body: string;
  /** 남긴 시각 (YYYY-MM-DD HH:mm) */
  at: string;
  /** 내가 쓴 것 — 지울 수 있다 */
  mine: boolean;
}

export interface ReviewEvent {
  id: string;
  /** 누가 — 「에코일렉(ecoelec)」처럼 이름과 계정이 같이 적혀 있다 */
  actor: string;
  /** 무엇을 했나 — 「서류 반려」·「서류 재업로드」·「계약서 접수」… */
  action: string;
  /** 어느 서류인가 — 서류 종류 키. 계약 확인처럼 서류가 아닌 것은 null */
  kind: string | null;
  /** 반려 사유 등 — 「rejected: …」에서 사유만 꺼낸 것 */
  note: string | null;
  /** ISO 시각 */
  at: string;
}

export interface PayoutMilestones {
  /**
   * 영업비 1차 — ★협력사가 계약서류를 접수한 날★ (한백 지시 2026-09-17
   * 「계약서류 확인 완료시 70%가 아니라 계약서류 접수 시 70%」).
   *
   * 한백이 확인을 마친 날(contractConfirmedAt)이었다. 확인은 한백의 일이라, 협력사는 낼 것을
   * 다 내고도 우리 손이 갈 때까지 돈이 안 열렸다 — 접수는 협력사가 자기 힘으로 끝낼 수 있는
   * 사실이다. 되돌아가는 길도 막히지 않는다: 계약보완을 걸거나 서류를 반려하면 접수 선언이
   * 지워지므로(store/contract·store/docs) 이 트리거도 같이 닫힌다.
   */
  contractSubmittedAt: string | null;
  /** 시공비 1차 — 설치 완료 체크일 */
  installCompletedAt: string | null;
  /** 영업비·시공비 2차 — ★준공완료일★ (2026-08-31 에 개통완료에서 옮겼다) */
  completedAt: string | null;
  /**
   * 2차를 준공완료 전에 연 날 — 구분마다(Project.salesStep2EarlyAt · consStep2EarlyAt, 2026-12-22).
   * 없거나 비면 준공완료만 2차를 연다.
   */
  step2EarlyAt?: { 영업비: string | null; 시공비: string | null };
}

export interface SettlementSummary {
  id: string;
  name: string;
  cpo: CpoName;
  /** 계약 총 대수 */
  qty: number;
  stage: Stage;
  status: ProcessStatus;
  /** 적용된 정산 규칙 이름. null 이면 기성이 계산되지 않는다. */
  ruleName: string | null;
  steps: SettlementStep[];
  /** 계획액 합계 */
  planTotal: number;
  /** 수금된 금액 합계 — 운영사에게서 들어온 돈 */
  collectedTotal: number;
  /** 운영사가 통보한 준공마감일 — 마지막 기성(잔액)의 근거 */
  cpoCloseDate: string | null;
  /**
   * 전기안전점검수수료 — 차수 밖에서 따로 받는 돈. ★planTotal·collectedTotal 에 이미 들어 있다★
   * (한백 2026-09-06 「운영사로부터 받을 돈 합계에 들어가」). 그래서 차수 셋의 합과 planTotal 이
   * 다를 수 있고, 화면은 그 차이를 「점검수수료 N 포함」으로 적어야 한다.
   */
  safetyFee: number | null;
  /** 그 수수료를 운영사에 청구한 날 — 수금은 이 날이 있어야 적는다 (2026-11-02) */
  safetyFeeClaimedAt: string | null;
  safetyFeeCollectedAt: string | null;
  /** 영수증 장수 — 표에서는 몇 장인지만 세고, 파일은 현장 상세에서 본다 */
  safetyFeeReceiptCount: number;
  /**
   * 그 영수증 칸의 검수 상태 — ★장수와 같이 봐야 근거가 왔는지 알 수 있다★ (2026-09-08).
   * 반려된 칸에도 파일이 남으므로 장수만으로는 「영수증 1장」이라 적히고 만다
   * (판정: lib/settlement safetyFeeReceiptState).
   */
  safetyFeeReceiptStatus: DocStatus;

  /*
   * 여기부터는 반대 방향이다 — 한백이 협력사에게 내려주는 돈.
   * 위(steps·planTotal)는 운영사에게서 받는 기성이다. 두 방향을 한 화면에 섞으면
   * 「얼마 남았나」가 어느 쪽 이야기인지 알 수 없다.
   */
  salesOrg: string | null;
  gcOrg: string | null;
  /** 지급 회차를 여는 업무 완료일 */
  payoutMilestones: PayoutMilestones;
  /** 영업비 지급 전에 반드시 갖춰야 하는 서류 — 미제출 필수 서류 전체 */
  salesPayoutDocsMissing: string[];
  /**
   * ★받은 것을 그대로 내려주는 현장인가★ (한백 지시 2026-09-22 · 화두에너지솔루션).
   *
   * 한백 몫에서 뺀다 — 「패스스루건은 따로 우리 마진이 없기 때문에 한백 마진에서 제외하자」
   * (한백 2026-09-23). 지금은 셈만으로도 0 이 되지만(기성 − 영업비 − 시공비, 계획이 턴키다)
   * 그것은 우연히 맞는 것이다: 협의로 계획과 다르게 받으면 그 차액이 한백 마진으로 새어
   * 들어간다. 그 돈도 그 회사 것이므로 현장째 빼는 것이 사실에 맞다.
   */
  passThrough: boolean;
  /** 영업비 계획 = Σ(영업비/대 × 대수) */
  salesTotal: number;
  /** 시공비 계획 = Σ(시공비/대 × 대수) */
  consTotal: number;
  /** 한백 마진 총액 = 받을 기성 − 내려줄 지급 */
  marginTotal: number;
  /** 단가가 안 붙은 라인 수. 0 이 아니면 위 금액이 실제보다 적다. */
  unpricedLines: number;
  /*
   * 원장에서 유도한 실적. 계획 + 조정 − 지급 = 잔액.
   * 지급일 4칸으로 저장하던 것을 원장 합으로 바꿨다 — 선금·차액·회수가 날짜 한 칸에
   * 들어가지 않는다.
   */
  salesAdjust: number;
  salesPaid: number;
  salesLastPaidAt: string | null;
  consAdjust: number;
  consPaid: number;
  consLastPaidAt: string | null;
  /** 회차 지급 기록(1차·2차)의 지급일 — 없으면 그 회차가 아직 안 나갔거나 원장 전의 기록이다 */
  salesStep1At: string | null;
  salesStep2At: string | null;
  consStep1At: string | null;
  consStep2At: string | null;
  payNote: string | null;
}

/**
 * 진행현황 한 줄 — 한백·협력사가 남기는 특이사항.
 *
 * 어느 칸에도 안 들어가는 사정이 여기 온다(관리사무소 사정으로 공사 연기, 한전 불입 지연…).
 * 사람 이름 대신 소속만 남긴다 — 회사마다 계정이 하나라 이름이 늘 같다.
 */
/**
 * 진행현황이 서는 자리 — ★탭마다 자기 이야기를 갖는다★ (한백 지시 2026-09-17·09-18).
 * 머리말 아래 한 자리에 다 쌓일 때는 계약 때 오간 말과 시공 중의 사정이 한 줄기로 섞여서,
 * 한쪽을 보는 사람이 다른 쪽을 걷어내며 읽어야 했다.
 *
 * 「기성」은 ★한백만 보고 한백만 쓴다★ — 운영사에게서 받는 돈 이야기라 협력사에게는 그 탭
 * 자체가 없다. 협력사 응답에서는 그 갈래를 빼고(redactForViewer), 쓰는 문도 한백에게만 연다
 * (api/projects/[id]/notes). 협력사 정산관리 탭은 이 갈래를 쓰지 않는다 — 거기는 원래 있던
 * 지급 메모(settlements.pay_note)가 그 자리를 맡는다(한백 지시 2026-09-18 「기존에있던 메모를
 * 제목만 바꿔서 이동」).
 */
export const NOTE_SCOPES = ['계약', '시공', '기성'] as const;
export type NoteScope = (typeof NOTE_SCOPES)[number];

/** 진행현황 글 한 줄의 한도 — 남기기 · 고치기 · 접수 메모(lib/intake-validate)가 같은 수를 본다 */
export const NOTE_MAX = 2000;

/** 들어온 값이 갈래인가 — 라우트와 저장소가 같은 판정을 본다 */
export function isNoteScope(v: unknown): v is NoteScope {
  return typeof v === 'string' && (NOTE_SCOPES as readonly string[]).includes(v);
}

/**
 * 알림 한 줄 — 진행현황 글 · 서류 반려 · 누락 서류 보완요청 · 환경부 대기번호·승인(lib/notify.ts).
 * 글 알림은 글이 정본이라 본문·쓴 쪽을 글에서 읽는다. 반려·보완요청·환경부 대기번호·승인은 알림 줄이 제 머리(title)와 본문(body)을 갖는다.
 */
/**
 * note(진행현황 글) · reject(서류 반려) · ask(누락 서류 보완요청) · notice(공지 메시지, migrations/0094) ·
 * approval(환경부 승인일을 처음 넣음 — lib/notify approvalNotice) · queue(환경부 대기번호를 처음 넣음 — queueNotice)
 */
/**
 * 알림의 갈래 — note 진행현황 글 · reject 반려 · ask 누락 서류 보완요청 · notice 공지 메모 · approval 환경부 승인 · queue 대기번호 ·
 * agent 에이전트 담당이 못 한 일(접수된 현장의 양식 메일에 붙일 서류가 없음 — 한백 관리자에게, lib/site-mail · migrations/0113)
 */
/**
 * agent — 담당이 못 한 일(현장의 양식 메일에 붙일 서류 없음, lib/site-mail) · remind — 담당의 정기 알림(정산 담당의 열린구매 상신,
 * lib/agents/open-purchase — 현장 없이 그 담당을 가리킨다)
 */
/**
 * approvalCancel — 환경부 승인 취소(잘못 넣은 승인일을 지움, 한백 지시 2026-11-17). 승인 알림을 이미 읽은 사람에게만 간다 —
 * 안 읽은 승인 알림은 거둔다(store/notifications retractApproval).
 */
/**
 * kepcoUp · kepcoDown — 한전 여유용량 조회가 돌아옴 · 끊김(매일 아침 크론 app/api/cron/kepco · lib/solar/kepco-health, 한백 2026-12-07
 * 「한전 503은 매일 다시 시도해보고」). 태양광 알림이고 한백 관리자만 받는다 · 현장 · 공지 · 담당이 없다 — 누르면 제안서 생성이고 누를 때 읽힌다.
 */
/**
 * siteNote — 태양광 현장의 진행현황 글(한백 2026-12-08 · migrations/0150). 전기차 note 와 같은 규칙(그 현장을 같이 쓰는 사람 모두, 쓴 사람만
 * 빼고 — lib/notify siteNoteAudience)이고 태양광 알림이다. 갈래(탭)가 없다 — 누르면 그 현장 상세고, 거기를 열면 읽힌다.
 */
export type NotificationKind =
  | 'note' | 'reject' | 'ask' | 'notice' | 'approval' | 'approvalCancel' | 'queue' | 'agent' | 'remind' | 'kepcoUp' | 'kepcoDown'
  | 'siteNote';

/** 바깥 자료(한전)의 상태 알림인가 — 서는 탭 · 현장이 없고 쓴 쪽은 「자동 확인」 */
export const isSourceNotice = (kind: NotificationKind): boolean => kind === 'kepcoUp' || kind === 'kepcoDown';

export interface NoteNotification {
  id: string;
  kind: NotificationKind;
  /** 현장 알림이면 그 현장 — 공지 메시지 알림은 null */
  projectId: string | null;
  projectName: string | null;
  /** 공지 메모 알림이면 그 공지 — 줄을 누르면 그 공지를 펼친다 */
  noticeId: string | null;
  noticeTitle: string | null;
  /** 담당의 정기 알림이면 그 담당 — 줄을 누르면 그 담당과의 대화(/admin/agents/[id]) */
  agentId: string | null;
  agentName: string | null;
  /** 태양광 현장의 진행현황 글 알림(siteNote)이면 그 현장 — 줄을 누르면 그 현장 상세(/solar/sites/[id]) */
  siteId: string | null;
  siteName: string | null;
  /** 진행현황 글 알림일 때만 */
  noteId: string | null;
  /** 반려·보완요청의 머리 — 「반려 — 계약서」 · 「누락 서류 보완요청 3건」 */
  title: string | null;
  /** 현장 알림이 서는 탭의 갈래 — 공지 메시지 알림은 탭이 없어 null */
  scope: NoteScope | null;
  /** 글을 쓴 쪽 — 「한백」 또는 협력사 이름 */
  author: string;
  body: string;
  /** 알림이 온 시각 (YYYY-MM-DD HH:mm) */
  at: string;
  read: boolean;
}

export interface ProjectNote {
  id: string;
  author: string;
  body: string;
  /** 어느 탭에 서는 글인가 */
  scope: NoteScope;
  /** 남긴 시각 (YYYY-MM-DD HH:mm) */
  at: string;
  /** 고친 시각. null 이면 처음 쓴 그대로다. */
  editedAt: string | null;
}

/**
 * 지급 한 줄 — 「어느 현장의 무슨 비용 몇 차를 누구에게 얼마」.
 *
 * 노션 「26 정산관리」의 영업비 1·2차 / 시공비 1·2차 뷰와 같은 단위다. 현장 한 건이
 * 영업비 2줄 + 시공비 2줄로 최대 네 줄이 된다 — 달마다 나가는 돈을 세려면 이 단위여야 한다.
 *
 * ★협력사에게도 나간다.★ 그래서 마진·기성은 여기 없다. 자기가 받는 쪽 줄만 받는다 —
 * 영업만 맡은 회사에게 시공비 줄을 보내지 않는다(effectiveVisibility).
 */
/**
 * 지급 내역 한 줄 — 원장에서 송금 대상으로 확정한 지급 한 건이다.
 * 아직 안 나간 몫은 여기 없다 — 잔액은 하도급사 지급관리(/payouts)가 센다.
 */
export interface PayoutRow {
  /** 원장 항목 id — 거래명세서에서 항목을 뺄 때(확정 취소) 가리킨다 */
  entryId: string;
  projectId: string;
  projectName: string;
  cpo: CpoName;
  /** 받는 곳. null 이면 아직 정해지지 않았다. */
  org: string | null;
  kind: PayoutKind;
  /** 명목 — 원장의 category */
  label: string;
  /** 확정 지급액(부호 있음 — 회수는 음수) */
  amount: number;
  /** 지급일 */
  paidAt: string;
  note: string | null;
  /**
   * 현장 기본정보 — 거래명세서에 적는다(한백 요청 2026-08-24).
   *
   * 원장 한 건은 현장 × 구분 × 명목이라 계약 라인 하나가 아니다. 그래서 라인들을 합쳐
   * 싣는다: 대수는 더하고, 연수·전력인입은 갈리면 여럿을 그대로 둔다 — 「7·10년」처럼
   * 보이는 것이 「섞여 있다」는 사실을 지우지 않는다.
   */
  site: {
    /**
     * 사업구분 — 환경부 · 자체투자 · 연동.
     *
     * 라인의 교체유형에서 나온다(bizTypeOfRepl). 라인이 갈리면 여럿이고, 라인에 교체유형이
     * 아직 없으면 현장 대표값으로 내려간다 — 둘 다 없으면 빈 배열(「미지정」)이다.
     */
    bizTypes: BizType[];
    /** 계약기간(년) — 라인마다 갈리면 여럿 */
    termYears: number[];
    /** 전력인입(수전방식) — 라인마다 갈린다. 아직 안 정해진 라인은 빠진다 */
    powerTypes: Array<'모자분리' | '한전불입'>;
    /** 계약대수 합 */
    qty: number;
  };
}

/**
 * 브라우저 형식을 Blob 에 그대로 실어도 되는 목록 — docContentType 만 본다.
 *
 * ★서류 칸의 허용 목록으로는 더 쓰지 않는다★ (한백 지시 2026-09-02 「파일 종류에 대해
 * 제한을 두지 마」) — 두 라우트(intake-file · documents/[kind]/file)에서 걷었다.
 * 목록이 있는 한 오피스 변종 MIME 이 튕긴다(한컴 엑셀 실사고 2026-08-26). 형식이 아니라
 * 내용이 틀린 서류는 검수에서 반려한다.
 */
export const DOC_FILE_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  // 엑셀 — .xlsx · .xls
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  // 워드 — .docx · .doc
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'application/octet-stream',
] as const;

/**
 * 파일 이름의 확장자로 정한 형식 — 브라우저가 말하는 형식을 믿지 않는다.
 *
 * ★왜★ 한컴오피스가 깔린 컴퓨터는 `.xlsx` 를 `application/haansoftxlsx` 로 말한다.
 * 표준 MIME 만 목록에 두었더니 Blob 이 「Content type mismatch」로 거절했다 — 같은
 * 엑셀인데 저장한 프로그램에 따라 되고 안 되고가 갈렸다(한백 2026-08-26). 폴라리스·
 * 네이버 등 변종은 앞으로도 늘어난다. 이름을 쫓지 않고 확장자로 못 박는다.
 *
 * 모르는 확장자는 octet-stream 으로 올린다 — 원래도 허용하던 값이라 넓어지는 것은
 * 없고, 어느 오피스로 저장했느냐에 따라 갈리던 것이 없어진다.
 */
const DOC_TYPE_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
};

/** 이 파일을 Blob 에 올릴 때 붙일 형식 — 확장자가 먼저다 */
export function docContentType(filename: string, browserType = ''): string {
  const ext = (filename.split('.').pop() ?? '').toLowerCase();
  return DOC_TYPE_BY_EXT[ext]
    ?? ((DOC_FILE_TYPES as readonly string[]).includes(browserType)
      ? browserType
      : 'application/octet-stream');
}

/**
 * 서류 한 개의 크기 상한 — 라우트(토큰의 maximumSizeInBytes)와 화면이 같은 값을 봐야
 * 「올려 보고 나서야 튕기는」 일이 안 생긴다. 사진대지 엑셀은 사진이 박혀 있어 이 선을
 * 넘는 일이 잦다 — 넘으면 화면이 크기를 적어 준다.
 */
export const MAX_DOC_BYTES = 100 * 1024 * 1024;

/**
 * 이보다 크면 ★줄여서 올린다★ (한백 지시 2026-09-04 「100메가 넘어가면 그렇게 해줘」).
 * 넘긴 파일은 막지 않고 그 자리에서 사진을 다시 구워 올린다(lib/shrink) — 실측으로
 * 실사보고서 PDF 159MB 가 3.7MB, 사진대지 엑셀 16MB 가 3.9MB 가 된다. 덩치의 96% 이상이
 * 줄이지 않은 휴대폰 원본 사진이기 때문이다.
 */
export const SHRINK_OVER_BYTES = MAX_DOC_BYTES;

/**
 * 접수 ZIP 의 상한 (한백 지시 2026-10-01 「50메가 이상 파일 받게 해」) — 라우트의 토큰과
 * 화면이 같은 값을 본다. 안쪽 PDF 는 판독이 나눠 읽는다(lib/claude-chunked). 이보다 크면
 * 올리기 전에 화면이 줄여 달라고 말한다 — 올리는 데만 몇 분 걸리고 나서 튕기면 안 된다.
 */
export const MAX_INTAKE_ZIP_BYTES = 200 * 1024 * 1024;

/**
 * multipart 로 서버에 바로 올리는 파일의 상한 — Blob 을 안 거치는 자리다.
 *
 * 서버리스 본문 한도(4.5MB) 아래로 잡는다. 라우트 셋이 같은 이유로 같은 수를 쓰고 있었다
 * (협력사 서류 · 안전관리비 영수증 · 공지 첨부) — 한 곳에 모은다. ★화면도 이 값을 본다★:
 * 화면이 모르면 4.2MB 짜리 휴대폰 사진을 올려 보고 나서야 튕긴다.
 *
 * 넘으면 막지 않고 ★그 자리에서 사진을 다시 구워 올린다★ (한백 지시 2026-09-05 —
 * 제일전기통신 사업자등록증·통장사본이 4.2MB 로 막혔다). 서류 칸이 100MB 에서 하는 일과
 * 같은 길이다(lib/shrink) — 휴대폰 사진 한 장은 1600px·q72 로 구우면 대개 수백 KB 가 된다.
 */
export const MAX_FORM_BYTES = 4 * 1024 * 1024;

/**
 * 세금계산서 첨부로 받는 형식 — 서버 검사(tax-invoice 라우트)와 화면의 input accept 가
 * 같은 목록을 봐야 한 쪽만 고쳐 조용히 걸러지는 파일이 안 생긴다.
 */
export const TAX_INVOICE_TYPES = [
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
] as const;

/**
 * 세금계산서 — 배치(지급처 × 구분 × 지급일)에 붙는다. [한백 전용]
 *
 * 협력사가 발행해 보낸 것을 명세서 옆에 붙여 두는 보관용 첨부다 — 검토·대조·확정과
 * 무관하다(한백 확인 2026-08-24). 금액 칸은 옛 대조 기능의 잔재로 지금은 쓰지 않는다.
 */
export interface TaxInvoice {
  id: string;
  /** 발행한 협력사 — 배치의 지급처와 같은 문자열 */
  org: string;
  /** 영업비 | 시공비 — 영업·시공은 계산서를 따로 끊는다. 배치도 이 축으로 갈린다. */
  kind: PayoutKind;
  /** 배치의 지급일 (YYYY-MM-DD) */
  payDate: string;
  blobUrl: string;
  filename: string;
  /** 공급가액 — 거래명세서 합계와 대조하는 기준. null = 아직 미확인 */
  supplyAmount: number | null;
  /** 세액 */
  taxAmount: number | null;
  /** 합계금액 (공급가액 + 세액) */
  totalAmount: number | null;
  uploadedAt: string;
}

/**
 * 확정된 배치 — 행이 있으면 확정, 없으면 가확정. [협력사는 자기 지급처 것만]
 * 세금계산서와 무관하다 — 계산서는 검토 없는 보관용 첨부다(한백 확인 2026-08-24).
 */
export interface BatchFinal {
  org: string;
  kind: PayoutKind;
  payDate: string;
  finalizedAt: string;
}

export interface ContractState {
  /**
   * 서류 조건을 면제받는 현장인가 — 노션 이관분(lib/stage docsOutsideConsole).
   *
   * 셈(requiredTotal·satisfied)은 정직하게 남고 ready 만 열린다. 화면이 막는 이유를 적을 때
   * 이 값을 봐야 한다 — 안 보면 「눌리는데 이름은 계약 확인 불가」가 된다.
   */
  docsExempt: boolean;
  /** 이 현장에 필요한 필수 서류 칸 수 */
  requiredTotal: number;
  /** 그중 통과한 것 (제출됐고 반려 안 됨) */
  satisfied: number;
  /**
   * 파일이 아직 없는 필수 칸 수 — 접수를 막는 것은 이 수다(docsFilled 와 같은 셈).
   *
   * ★satisfied 로 세면 단추가 거짓말을 한다★ (2026-08-29 흐름 워크스루) — 파일 없이
   * 반려로 세워 둔 칸은 「통과 아님」이라 satisfied 에서 빠지지만, 접수 화면이 만든
   * 빈 칸(파일 붙이기 전)은 status='uploaded' 라 satisfied 에는 들고 blobUrl 은 없다.
   * 그래서 「필수 서류 0건 남음 — 접수 불가」라는 말이 나왔다.
   */
  filesMissing: number;
  /**
   * 필수 서류 칸이 다 찼는가 — 반려 여부는 보지 않는다.
   *
   * ★접수와 검토를 가르는 사실이다.★ 칸이 비어 있으면 협력사가 더 낼 것이 있고(계약접수),
   * 다 찼으면 한백이 볼 차례다(계약검토). 반려는 그보다 먼저 잡히므로(계약보완) 여기서
   * 반려를 셈에 넣으면 두 판정이 겹친다.
   */
  docsFilled: boolean;
  /**
   * 반려된 서류 수 — 필수 여부를 가리지 않는다.
   *
   * 조건부·선택 서류가 반려됐어도 계약은 못 넘어간다. 반려는 「이 계약은 아직 아니다」는
   * 판정이고, 그 판정이 남은 계약을 넘기면 보드의 「계약보완」 칸과 실제가 어긋난다.
   */
  rejected: number;
  /**
   * 그중 파일이 한 장도 없는 칸 — 「누락 서류 보완요청」이 세운 자리다.
   *
   * ★안 낸 것과 퇴짜 맞은 것을 가르는 값이다.★ 둘 다 status='rejected' 라 rejected 로는
   * 못 가른다. 협력사가 할 일이 다르므로(내라 / 고쳐서 다시 내라) 문구도 갈려야 한다.
   */
  rejectedEmpty: number;
  /** 라인마다 단가가 붙었는가 */
  allPriced: boolean;
  /** 한백 확인만 남았는가 — 확인 버튼이 열리는 조건이고 저장소도 이것을 본다 */
  ready: boolean;
  /**
   * 지급을 막는 미제출 필수 서류 — ★두 장이 아니라 필수 전체다★ (한백 2026-08-31).
   * 이관 현장은 서류 조건을 면제받으므로 빈 배열로 온다(contractStateOf docsExempt).
   */
  payoutDocsMissing: string[];
}

export interface ProjectDetail {
  project: Project;
  lines: ContractLineView[];
  documents: ProjectDocument[];
  process: ProcessInfo;
  /** 협력사도 보는 정산 값 — 기성·규칙은 admin 에 있다 */
  settlement: PartnerSettlementView;
  /**
   * 한백 전용 묶음 — 협력사 응답에는 이 키가 없다(AdminOnlyDetail 주석 참조).
   * 화면은 `detail.admin?.…` 로 읽는다.
   */
  admin?: AdminOnlyDetail;
  stage: Stage;
  /**
   * 계약이 어디까지 왔고 무엇에 막혀 있는가 (lib/stage.ts 의 contractStateOf).
   *
   * ★화면은 이것을 다시 계산하지 않는다.★ 예전에는 현장 상세가 required.every(...) 로
   * 다시 세고 목록 요약이 또 자기 식으로 셌다. 조건을 하나 바꾸면 그 곳들이 갈려서
   * 「버튼은 눌리는데 저장이 거절되는」 상태가 생긴다.
   */
  contract: ContractState;
  court: Court;
  stalledDays: number;
  /** 진행현황 — 최근 것이 위로 온다 */
  notes: ProjectNote[];
  /**
   * 하도급사 지급 원장 — 날짜 오름차순.
   * 협력사에게는 자기 쪽(영업비/시공비)만 실려 간다(redactForViewer).
   */
  payoutEntries: PayoutEntry[];
  /**
   * 기설치 이력 엑셀 ↔ 증빙의 마지막 대조 — 상세를 열 때만 읽는다(목록은 안 쓴다).
   * 협력사도 본다: 어긋난 곳을 고쳐 다시 내는 것이 협력사의 일이다. 금액이 없다.
   */
  preinstallCheck?: PreInstallCheck | null;
  /**
   * 건축물대장 대조(건축물대장·결과서·신청서)의 마지막 결과 — 상세를 열 때만 읽는다.
   * 협력사도 본다: 어긋난 서류를 고쳐 다시 내는 것이 협력사의 일이다. 금액이 없다.
   */
  parkingCheck?: ParkingCheck | null;
  /**
   * 실사관리에서 이어 낸 현장의 실사 비용(추가공사비 · 자재비) — 없으면 null. 지급을 세는 자리가 영업비에서 빼서
   * 시공비로 넘긴다(lib/settlement surveyShiftOf). 협력사도 자기 쪽 돈이라 받는다 — 정산을 안 보는 계정에게는 안 간다(redactForViewer).
   */
  surveyCharge?: SurveyCharge | null;
}

// ── 접수 입력 ────────────────────────────────────────────────────
/** 협력사가 콘솔에서 접수할 때 채우는 것 (INTAKE_SPEC §2) */
export interface IntakeDraft {
  cpo: CpoName;
  /**
   * 접수 업체 — 한백이 대신 접수할 때만 쓴다.
   *
   * 협력사가 접수하면 서버가 접수자의 소속으로 채운다. 이 값은 무시된다 —
   * 협력사가 남의 회사 이름을 넣어 남의 현장을 만들 수 있으면 안 된다.
   *
   * 한백이 계정 없는 업체의 건을 대신 받는 경우가 간혹 있어서, 그때 이름만 적어 둔다.
   * 비워두면 「어느 업체도 아닌 현장」이 되고 한백만 본다.
   */
  salesOrg: string | null;
  gcOrg: string | null;
  name: string;
  addr: string | null;
  bldgType: BuildingType | null;
  /**
   * 설치위치 — 판독이 결과서에서 읽은 값을 그대로 싣는다(화면에 칸이 없다, 담당자와 같다).
   * 없어도 된다 — 화면 없이 부르는 접수·옛 초안이 이 칸을 모른다.
   */
  installLoc?: InstallLoc | null;
  contractParty: ContractParty | null;
  parkTotal: number | null;
  mgr: string | null;
  /** 대표자 — 판독이 사업자등록증·고유번호증에서 읽은 값(화면에 칸이 없다, 담당자와 같다). 옛 초안·API 는 모른다 */
  repName?: string | null;
  /** 계약서상 계약일 — 판독이 이번 계약서(가장 최근 계약일)에서 읽은 값 YYYY-MM-DD */
  contractDate?: string | null;
  tel: string | null;
  mail: string | null;
  preInstall: PreInstall;
  preNote: string | null;
  /* 기설치 조사 여부(preChecked)는 여기 없다 — 접수 뒤의 일이라 서버가 false 로 만든다 */
  powerType: PowerType | null;
  replType: ReplType | null;
  bizType: BizType | null;
  /** 접수 메모(화면 이름 「메모」 · 옛 「비고」) — 접수하면 계약 갈래의 진행현황 글이 된다(store createProject) */
  note: string | null;
  lines: Array<{
    termYears: number;
    qty: number;
    powerType: Exclude<PowerType, '한전불입+모자분리'> | null;
    replType: ReplType | null;
    memo: string | null;
  }>;
  /** 칸별로 붙인 파일 이름. 파일 자체는 별도 업로드 경로로 간다. */
  documents: Array<{ kind: string; filename: string }>;
  /**
   * 실사관리에서 이어 낸 접수 — 그 실사 번호(SV-…, 2026-12-01). 있으면 현장의 영업사 · 시공사는 실사의 것이고(보낸 값이 아니다),
   * 접수로 생긴 현장이 그 실사에 적힌다(lib/data/site-surveys claimForIntake · linkProject).
   */
  surveyId?: string | null;
}
