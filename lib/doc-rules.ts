/**
 * 접수 서류 마스터 + 조건부 필수 규칙 — INTAKE_SPEC §3.
 *
 * 서류는 번호가 아니라 종류(key)로 다룬다. 자동분류가 종류를 판별해 각 칸에 채운다.
 * 해당없는 서류도 칸을 없애지 않는다 — 「빠뜨린 것」과 「원래 불필요한 것」을 구분해야 한다.
 *
 * ※ lib/notion.ts 의 buildMissingDocsNote() 와 규칙이 다르다.
 *   그쪽은 계약주체 필드가 노션에 없어 건축물유형으로 회의록을 판정한다.
 *   이 파일이 정본이고, 노션 구현을 붙일 때 그쪽을 이 규칙으로 맞춘다.
 */
import type {
  BizType,
  BuildingType,
  ContractParty,
  CpoName,
  PowerType,
  PreInstall,
} from '@/types/project';
import { subsidized } from '@/types/project';
import { safetyFeeApplies } from '@/lib/settlement';

/** m=필수 · c=조건부필수 · o=해당없음 */
export type DocReq = 'm' | 'c' | 'o';

export interface DocContext {
  /**
   * 운영사. 모를 수도 있다.
   *
   * 콘솔은 운영사 다섯 곳을 안다(CpoName). 포털의 접수 판독은 그보다 넓은 목록을 읽어서
   * 「대영채비」처럼 콘솔이 모르는 이름이 올 수 있고, 아직 못 읽은 경우도 있다. 그때는
   * 운영사별 조건을 걸지 않는다 — 모르는 운영사에게 그 운영사 양식을 요구할 수 없다.
   */
  cpo: CpoName | null;
  contractParty: ContractParty | null;
  bldgType: BuildingType | null;
  /** 계약 라인 중 하나라도 모자분리면 true (혼용 현장 대응) */
  hasMotherSeparation: boolean;
  preInstall: PreInstall;
  /**
   * 사업구분. 기설치 서류가 이것으로 갈린다.
   *
   * 기설치 조사는 환경부 사업의 요건이다 — 보조금이 기설치 여부로 갈리기 때문이다.
   * 자체투자는 조사할 이유가 없으므로 그 서류도 해당없음이다(2026-08-20 한백 확인).
   */
  bizType: BizType | null;
  /**
   * 계약서를 접수한 날 — 접수 없이 확인만 찍힌 옛 현장은 확인일. 아직 안 냈으면(접수 화면 · 접수 전 현장) null.
   * 나중에 생긴 필수 칸을 그전에 낸 현장에 소급해 걸지 않으려고 본다(나이스인프라 계약서 초안).
   */
  submittedOn: string | null;
}

interface DocSpec {
  key: string;
  name: string;
  ext?: string;
  /**
   * 기설치 조사에 딸린 서류.
   *
   * 서류 목록에서 빼고 「기설치」 구역에서 다룬다 — 현장마다 기설치 조사를 해야 하는데,
   * 그 증빙이 서류 열여섯 칸 사이에 섞여 있으면 조사가 됐는지 안 됐는지 보이지 않는다.
   * 필수 판정에서는 빠지지 않는다(접수 조건은 그대로다).
   */
  preinstall?: boolean;
  req: (ctx: DocContext) => DocReq;
  label?: (ctx: DocContext) => string;
}

/**
 * 프로모션 요금 합의서를 받는 운영사.
 *
 * 이 둘만 필수인 이유는 **양식이 이 둘밖에 없다**는 것이다(2026-08-20 한백 확인) —
 * 다른 운영사는 낼 서류 자체가 존재하지 않는다. 「면제」가 아니라 「없다」다.
 * 플러그링크는 보조금·자체투자 양식 둘 다 합의서를 담는다 — 자투 양식에는 2026-09-09 에 넣었다(한백 지시).
 * 그전에는 자투 양식에 합의서가 없어서, 이 규칙이 자투 현장에 낼 수 없는 서류를 필수로 걸고 있었다.
 *
 * 예전 이름은 SURVEY_CPOS 였다. 실사보고서용으로 만든 상수를 합의서에 다시 쓴 것이라
 * 무엇을 가리키는 목록인지 이름이 거짓말을 하고 있었다.
 */
const AGREEMENT_CPOS: CpoName[] = ['플러그링크', '나이스인프라'];

/**
 * 환경부 사업만 내는 서류.
 *
 * 「자체투자가 아니면」이 아니라 「환경부면」으로 센다. 두 값뿐이라 지금은 같은 답이지만,
 * 사업구분을 아직 모르는 현장(null)에서 갈린다 — 모르는 것을 필수로 걸면 낼 수 없는
 * 서류 때문에 계약이 막힌다.
 */
const envOnly = (c: DocContext): DocReq => (c.bizType === '환경부' ? 'm' : 'o');

/**
 * ★나이스인프라는 계약서 초안을 워드로 따로 받는다★ (한백 지시 2026-10-31 「계약서 접수할 때 계약서 초안 워드파일 올릴 수
 * 있도록 따로 칸 만들어주고 필수값으로」).
 *
 * ★이 칸이 생긴 뒤에 내는 계약만 필수다★ — 그전에 접수한 현장은 낼 때 이 칸이 없었다. 소급해 필수로 걸면 계약 확인과
 * 영업비 지급조건(lib/stage payoutDocsMissing)이 한꺼번에 막히고, 착공한 현장은 협력사가 올릴 수도 없다
 * (PARTNER_DOCS_CLOSED_AT) — 문이 아니라 벽이다. 그 현장들은 조건부(있으면 받는다)다. 접수를 무르거나 반려로 접수가
 * 풀린 현장은 다시 낼 때 이 칸까지 낸다.
 * 배포한 날(11-01) 접수분까지 조건부 쪽이다 — 배포 전에 낸 것과 가를 수 없다. 배포 뒤에 낸 것은 접수 문(docsFilled)이 이미 받았다.
 */
const NICE_DRAFT_FROM = '2026-11-02';
const niceDraft = (c: DocContext): DocReq => {
  if (c.cpo !== '나이스인프라') return 'o';
  return c.submittedOn === null || c.submittedOn >= NICE_DRAFT_FROM ? 'm' : 'c';
};

const SPECS: DocSpec[] = [
  /*
   * 「전기차충전 토탈솔루션 계약서」였다 (한백 2026-08-28) — 운영사가 그 양식에 붙인
   * 상품명이라, 우리 화면과 ZIP 파일명에까지 따라와 있었다. 어느 운영사든 이 칸에 오는
   * 것은 계약서 하나뿐이고, 운영사 이름은 이미 현장에 적혀 있다.
   */
  { key: 'contract', name: '계약서', req: () => 'm' },
  // 계약서 바로 밑 — 같은 계약의 고칠 수 있는 판이다. 확장자는 안내일 뿐 형식을 막지 않는다(한백 지시 2026-09-02)
  { key: 'contractDraft', name: '계약서 초안 (워드)', ext: '.docx', req: niceDraft },
  {
    key: 'agreement',
    name: '프로모션 요금 합의서',
    req: (c) => (c.cpo && AGREEMENT_CPOS.includes(c.cpo) ? 'm' : 'o'),
  },
  { key: 'sealuse', name: '직인사용 동의서', req: () => 'm' },
  /*
   * 개인정보 동의서와 설치신청서는 환경부 서류다 (2026-08-20 한백 확인).
   * 환경부에 보조금을 신청하면서 내는 것이라, 자체투자 현장은 낼 곳이 없다.
   * 사업구분을 모르면(null) 요구하지 않는다 — 모르는 것을 누락이라 적으면
   * 사람이 매번 확인해야 하고, 그러면 이 판정을 아무도 믿지 않게 된다.
   */
  { key: 'privacy', name: '개인정보 수집·이용 동의서', req: (c) => envOnly(c) },
  { key: 'apply', name: '전기차 완속충전시설 설치신청서', req: (c) => envOnly(c) },
  { key: 'consult', name: '사전현장컨설팅 결과서', req: () => 'm' },
  {
    key: 'minutes',
    name: '회의록',
    /*
     * 건설사·일반 법인은 회의를 여는 단체가 없다 — 있으면 받는다(조건부). 일반 법인은 내부 결재 문서(품의서·이사회
     * 의사록)가 이 칸에 온다(한백 지시 2026-10-21 · 녹동현대병원). 필수로 걸면 낼 수 없는 회의록 때문에 접수가 막힌다.
     */
    req: (c) => (resolveParty(c) === '건설사' || resolveParty(c) === '일반 법인' ? 'c' : 'm'),
    label: (c) => {
      const party = resolveParty(c);
      if (party === '입주자대표회의') return '입주자대표회의 회의록';
      if (party === '관리단') return '관리단 회의록';
      if (party === '건설사') return '회의록 (건설사)';
      if (party === '일반 법인') return '회의록 (일반 법인)';
      return '회의록';
    },
  },
  {
    key: 'kepcobill',
    name: '한국전력 전기요금 청구서',
    req: (c) => (c.hasMotherSeparation ? 'm' : 'o'),
  },
  { key: 'bldgreg', name: '건축물대장', req: () => 'm' },
  { key: 'bizreg', name: '사업자등록증 (고유번호증)', req: () => 'm' },
  {
    /*
     * 실사보고서와 사진대지는 같은 것이다 (2026-08-19 한백 확인).
     * 예전에는 운영사에 따라 둘로 갈라 두고 서로를 면제시켰는데, 같은 서류라면
     * 칸이 둘일 이유가 없다 — 어느 칸에 넣어야 하는지를 협력사가 판단해야 했다.
     *
     * 확장자를 못 박지 않는다. 운영사마다 엑셀로도 오고 PDF 로도 온다.
     */
    key: 'survey',
    name: '실사보고서 (사진대지)',
    req: () => 'm',
  },
  {
    key: 'legacylog',
    name: '기설치 충전기 설치이력',
    ext: '.xlsx',
    /*
     * 환경부 사업만 낸다. 기설치가 없어도 '없음' 확인용으로 제출받지만, 자체투자는
     * 조사 자체를 하지 않으므로 낼 것이 없다 — 여기서 필수로 두면 자체투자 현장이
     * 만들 수 없는 엑셀 때문에 계약이 영구히 막힌다.
     */
    req: (c) => envOnly(c),
    preinstall: true,
  },
  {
    key: 'legacyev',
    name: '기설치 증빙자료',
    // 기설치가 있는 환경부 현장만 증빙이 필수다. 없으면 낼 것이 없다.
    req: (c) => (c.bizType === '환경부' && c.preInstall === '있음' ? 'm' : 'o'),
    preinstall: true,
  },
  {
    key: 'checklist2',
    name: '별지2 사전체크리스트 (현대엔지니어링)',
    req: (c) => (c.cpo === '현대엔지니어링' ? 'm' : 'o'),
  },
  {
    /*
     * 규칙에 없는 서류가 오는 자리. 필수로 두지 않는다 — 채울 것이 정해져 있지 않은 칸을
     * 필수로 걸면 접수가 영구히 막힌다.
     */
    key: 'etc',
    name: '기타',
    req: () => 'o',
  },
  {
    key: 'approval',
    name: '설치승인서 (현대엔지니어링)',
    // 현대엔지니어링 현장에만 존재한다(2026-08-19 한백 확인).
    // 필수인지 「있으면 받는다」인지는 미확인이라 조건부로 둔다 —
    // 필수로 잘못 걸면 접수 완료가 영구히 막힌다.
    req: (c) => (c.cpo === '현대엔지니어링' ? 'c' : 'o'),
  },
  {
    /*
     * 설치승낙서 — 건물 쪽이 「여기에 설치해도 좋다」고 적어 주는 글 (한백 지시 2026-09-02).
     *
     * ★선택이다.★ 어느 현장에서 요구되는지 아직 정해지지 않았다 — 필수로 잘못 걸면 그
     * 현장의 접수가 영구히 막힌다(이 파일이 여러 번 겪은 실수다). 받는 자리를 먼저 만들고,
     * 요구해야 하는 조건이 확인되면 req 를 좁힌다.
     *
     * ★설치승인서(현대엔지니어링)와 다른 서류다★ — 한 글자 차이라 사람도 판독기도 헷갈린다.
     * 승인서는 운영사가 우리에게 내주는 것이고, 승낙서는 건물 쪽이 내주는 것이다.
     * 이름 규칙(categoryFromFileName)으로 「승낙」을 못 박아 판독이 흔들려도 갈리게 했다.
     */
    key: 'installConsent',
    name: '설치승낙서',
    req: () => 'o',
  },
  /*
   * ★견적서 (SK) 는 계약 서류가 아니다★ (한백 지시 2026-10-13 「SK의 경우 견적서를 계약접수단계가 아닌 행위신고 단계에서
   * 받아줘」) — 공정 서류 skQuote 로 옮겼다(아래 PROCESS_DOCS · 시공 탭 행위신고 구간). 이미 받은 45건은
   * migrations/0099 가 옮겼다. 접수 판독이 견적서를 알아보면 기타 칸으로 간다(doc-category-map).
   * 그전에는 SK 전체 필수(2026-09-03)라 영업비 지급조건(payoutDocsMissing)에도 들었다 — 영업비 1차는 접수가 여는
   * 돈이라, 그 뒤에 받는 서류가 막을 수 없다.
   */
];

/**
 * 계약주체가 비어 있으면 건축물유형으로 추정한다.
 * 기존 노션 현장에는 계약주체가 없어서(신규 필드) 소급 입력 없이 굴러가야 한다.
 */
export function resolveParty(ctx: DocContext): ContractParty | null {
  if (ctx.contractParty) return ctx.contractParty;
  if (ctx.bldgType === '공동주택') return '입주자대표회의';
  if (ctx.bldgType === '상업시설') return '관리단';
  return null;
}

export interface EvaluatedDoc {
  key: string;
  label: string;
  req: DocReq;
  ext: string | null;
  /** 기설치 구역에서 다루는 서류 — 서류 목록에서는 빠진다 */
  preinstall: boolean;
}

/**
 * 계약 서류 종류 이름 — ★정의(SPECS)에서 뽑는다★ (감사 2026-09-04 H6).
 *
 * 같은 목록을 lib/data/assemble 에 손으로 한 벌 더 적고 있었다(ALL_DOC_KEYS). 그래서
 * 설치승낙서를 여기 더했을 때 그쪽이 안 따라왔고, ★그 서류는 아예 못 올라갔다★ —
 * 칸은 화면에 서는데(이 목록이 그린다) 올리기·빼기가 전부 「서류 종류가 올바르지
 * 않습니다」로 막혔다(isKnownDocKind). 프로덕션에 그 종류의 행이 0개였던 이유다.
 *
 * 두 벌이면 언제고 또 갈린다 — 서류를 더하는 자리는 SPECS 하나이므로 여기서 뽑는다.
 * 순서도 그대로 따라간다(화면이 그리는 순서다).
 */
export const DOC_KEYS: readonly string[] = SPECS.map((s) => s.key);

/** 계약 서류 키의 이름 — 문맥 없는 자리(검수 이력 등)에서 쓴다. 모르는 키면 undefined */
export function docNameOf(kind: string): string | undefined {
  return SPECS.find((s) => s.key === kind)?.name;
}

/** 현장 조건에 따라 서류 15칸의 필수 여부를 확정한다 */
export function evaluateDocs(ctx: DocContext): EvaluatedDoc[] {
  return SPECS.map((s) => ({
    key: s.key,
    label: s.label ? s.label(ctx) : s.name,
    req: s.req(ctx),
    ext: s.ext ?? null,
    preinstall: s.preinstall ?? false,
  }));
}

export function buildDocContext(input: {
  cpo: CpoName | null;
  contractParty: ContractParty | null;
  bldgType: BuildingType | null;
  projectPowerType: PowerType | null;
  linePowerTypes: Array<PowerType | null>;
  preInstall: PreInstall;
  bizType: BizType | null;
  submittedOn: string | null;
}): DocContext {
  const all = [input.projectPowerType, ...input.linePowerTypes];
  return {
    cpo: input.cpo,
    contractParty: input.contractParty,
    bldgType: input.bldgType,
    hasMotherSeparation: all.some((p) => p === '모자분리' || p === '한전불입+모자분리'),
    preInstall: input.preInstall,
    bizType: input.bizType,
    submittedOn: input.submittedOn,
  };
}

/** 현장의 「계약서를 낸 날」 — 접수 선언이 없는 옛 현장(이관분 등)은 확인일로 받친다(lib/settlement payoutMilestonesOf 와 같다) */
export const submittedOnOf = (p: { contractSubmittedAt: string | null; contractConfirmedAt: string | null }): string | null =>
  p.contractSubmittedAt ?? p.contractConfirmedAt;

/**
 * 이 현장에 기설치 조사가 필요한가.
 *
 * 환경부 보조금이 기설치 여부로 갈리기 때문에 보조 사업만 조사한다 —
 * 자체투자·연동은 해당없음이다. 화면·표·필터가 같은 판정을 봐야 해서 여기 한 곳에 둔다.
 */
export const needsPreInstallCheck = (bizType: BizType | null): boolean =>
  subsidized(bizType);

/** 공정 서류 슬롯 — 노션 공정관리 마스터의 file 속성들 */
export const PROCESS_DOCS = [
  { key: 'notify', name: '행위신고' },
  /*
   * ★견적서 (SK) — SK일렉링크만, 행위신고 구간에서 받는다★ (한백 지시 2026-10-13). 계약 서류(quote)였던 것을 옮겼다.
   * 아래 발주 견적서와 ★다른 서류다★(한백 확인) — SK 정책이 시공 전 설치도면·견적서를 서면 승인받게 하는 그 견적서다
   * (lib/pricing-policy-sk-h2.ts). 받아 두는 칸이다 — 행위신고를 넘기는 조건이 아니다(착공계와 같은 방식).
   * 키를 'quote' 로 두지 않은 것은 옛 계약 서류 행·감사 기록과 갈리게 하려는 것이다.
   */
  { key: 'skQuote', name: '견적서 (SK)', only: (c: ProcessDocCtx) => c.cpo === 'SK일렉링크' },
  /*
   * 발주 때 같이 받는다 (한백 지시 2026-08-31).
   * ★키를 'quote' 로 두지 않았다★ — 그때 계약 서류에 그 키가 있었고(견적서 (SK)), 두 표를 가르는 판정이
   * ★이름이 겹치지 않는다★는 전제 위에 서 있다(isProcessDocKind).
   */
  /* 이름만 바꿨다 — 키(orderQuote)와 올린 파일은 그대로다 (2026-12-05 직원 요청 「견적서 → 일렉링크_공사원가조사서(기후부)」) */
  { key: 'orderQuote', name: '일렉링크_공사원가조사서(기후부)' },
  /*
   * ★설치완료 때 같이 내는 세 장★ (한백 지시 2026-08-26) — 운영사 시스템의 「공통」 묶음이
   * 그렇다: 시공일자 · 설치완료보고서 · 충전시설 설치 신고서 · 전기사용신청 접수증.
   * 시공일자는 새 칸을 만들지 않았다 — 설치완료일이 그 값이다(같은 값을 두 번 두지 않는다).
   */
  { key: 'installReport', name: '설치완료보고서' },
  /*
   * ★설치 상자에서 발주 상자로 옮겼다★ (한백 지시 2026-08-31) — 신고는 설치 전에 하는
   * 일이라 설치완료 묶음에 있을 자리가 아니었다.
   */
  /* 이름만 바꿨다 (2026-12-05 직원 요청 — 「지자체」). 「(필수)」는 걷었다(2026-12-07 리뷰): 이 칸을 막는 조건이 없어 이름만 필수로 말했고(화면 규칙 2 · 3), ZIP · 표준 파일 이름에도 붙었다. 막는 조건을 만들지(어느 운영사 · 어느 단계)는 따로 정한다 */
  { key: 'installNotice', name: '지자체 충전시설 설치 신고서' },
  /* 착공 전에 갖추는 안전서류 묶음 — 한 칸에 여러 장이 붙는다(한백 지시 2026-08-31) */
  { key: 'preStartDocs', name: '착공 전 서류 (TBM일지 · 상시위험성평가 등)' },
  /*
   * ★착공계 — SK일렉링크만★ (한백 지시 2026-09-17 「공정 > 착공에서 착공 전 서류 밑에
   * 파일 업로드 하나 더하게 해줘 · 착공계 제출 (SK제출용)」).
   *
   * 이름이 말하는 대로 SK 에 내는 서류다 — 다른 운영사 현장에 세우면 낼 곳이 없는 칸이
   * 116곳에 서고, 시공 배지의 분모도 같이 늘어 영영 안 차는 N/M 이 된다.
   * 조건은 여기 하나다(운영시작확인서와 같은 방식). 착공을 막지는 않는다 — 게이트
   * (lib/process)가 보는 서류가 아니라 받아 두는 칸이다.
   */
  { key: 'startNotice', name: '착공계 제출 (SK제출용)', only: (c: ProcessDocCtx) => c.cpo === 'SK일렉링크' },
  // 올리는 것은 신청서가 아니라 접수증이다 — 이름이 파일과 같아야 무엇을 올릴지 안다
  { key: 'elecapply', name: '전기사용신청 접수증' },
  { key: 'kepcofee', name: '한전시설부담금' },
  /*
   * ★변압기 공동이용계약서 — SK일렉링크 현장만★ (한백 지시 2026-12-22 「개통 및 통신확인에서 변압기 공동이용계약서를
   * 받아야 하는데 … 운영사 SK일렉링크 현장만」). 다른 운영사에는 낼 곳이 없어 칸이 서지 않는다 — 조건은 여기 하나다.
   * 받아 두는 서류일 뿐 어느 단계의 조건도 아니다(lib/process 의 게이트 · COMPLETION_DOCS 에 넣지 않는다).
   */
  { key: 'transformerShare', name: '변압기 공동이용계약서', only: (c: ProcessDocCtx) => c.cpo === 'SK일렉링크' },
  { key: 'completion', name: '준공서류' },
  /*
   * ★준공 단계에 받는 서류★ (한백 2026-08-27). 환경부 제출분 둘과 대관서류 넷이다.
   * 설치사진대장·도면은 받지 않는다(한백 확인) — 칸을 만들지 않는다.
   */
  /*
   * ★환경부 사업만 받는다★ (한백 확인 2026-09-08 「환경부에만 해당」).
   *
   * 이름 그대로 환경부(환경공단)에 내는 둘이라, 보조사업이 아닌 현장에는 존재하지
   * 않는 서류다. 그런데 조건이 없어 전 현장 필수였고 — 준공완료 게이트가 이 목록을
   * 그대로 묻는다 — ★자체투자·기설치 연동은 준공완료에 영영 못 들어갔다★.
   * 실측(2026-09-08): 자체투자 20건 중 이 둘을 낸 현장 0건, 그중 2건이 이미
   * 「준공서류 접수/검토」에 서 있었다(전남개발공사·예다음아르띠에).
   *
   * 한쪽만 열리는 것이 특히 나빴다: 준공마감(setCpoCloseDate)은 공정 상태를 안 보므로
   * ★받을 기성은 열리는데 내려줄 2차 지급은 안 열린다★(준공완료가 complete_done_at 을
   * 찍는다). 나머지 넷은 관공서 서류라 사업구분과 무관하게 다 받는다(한백 확인).
   */
  /* 이름만 바꿨다 (2026-12-05 직원 요청) — 키 · 올린 파일 · 준공완료 조건은 그대로 */
  { key: 'completeConfirm', name: '보조금지급신청서_기후부(설치완료확인서)', only: (c: ProcessDocCtx) => subsidized(c.bizType) },
  { key: 'costSurvey', name: '기후부_운영사별 공사원가조사서', only: (c: ProcessDocCtx) => subsidized(c.bizType) },
  // 대관서류 — 관공서에 내는 넷. 이름은 실제 파일 이름과 같게 적는다
  /*
   * ★점검과 검사를 한 이름에 담는다★ (한백 지시 2026-09-08). 한전불입은 75kW 미만이면
   * 「사용전점검」(수수료 없음), 이상이면 「사용전검사」(수수료·감리·선임)를 받고, 둘 중 하나의
   * 필증이 나온다 — 「사용전점검필증」이라 적으면 검사 대상 현장은 자기 서류가 아닌 줄 읽는다.
   * 예전 이름 「안전점검필증 (사용전점검필증)」은 괄호가 둘째 줄로 넘어가 걷었는데
   * (한백 지적 2026-09-04), 이 이름은 짧고 괄호가 없어 그 자리가 다시 생기지 않는다.
   * 정기 안전점검이 아니라 ★사용 전★의 것이라는 뜻은 그대로다.
   */
  /* 이름 (2026-12-05 직원 요청) — 모자분리 전기안전점검 · 한전불입 사용전점검의 필증 둘을 다 적는다 */
  { key: 'safety', name: '전기안전점검필증 혹은 사용전점검필증' },
  /*
   * ★전기안전점검수수료 영수증 — 협력사가 낸다★ (한백 2026-09-06 「영수증도 협력사쪽에서
   * 업로드하게 해줘. 공정과정에서」). 준공완료 뒤 협력사에게서 받아 그것으로 운영사에
   * 청구한다(그 돈은 한백 몫이고 협력사에게는 안 준다).
   *
   * 받는 운영사만이다 — 플러그링크·에버온은 그 수수료를 따로 받지 않아 낼 것도 없다
   * (판정 정본은 lib/settlement 의 SAFETY_FEE_CPOS 하나다).
   *
   * ★자리는 사용전점검/검사 필증 바로 밑이다★ (한백 2026-09-06) — 같은 전기안전점검에서
   * 나오는 둘이라 나란히 선다. 화면 순서는 상자가 정한다(construction/milestones).
   *
   * ★준공완료의 조건이 아니다★ — 준공 「뒤에」 오는 서류라 lib/process 의 COMPLETION_DOCS
   * 에 넣지 않는다. 넣으면 영수증이 없어 준공을 못 끝내고, 준공을 못 끝내서 영수증이 안
   * 오는 교착이 된다(옛 「준공서류」 칸이 그 꼴이었다).
   */
  {
    key: 'safetyFeeReceipt',
    name: '전기안전점검수수료 영수증',
    only: (c: ProcessDocCtx) => c.cpo !== null && safetyFeeApplies(c.cpo),
  },
  /*
   * 전기안전관리자 선임신고증명서 — ★한전불입 현장만★ (한백 2026-08-27).
   * 모자분리는 세대 계량이라 선임 대상이 아니다. 혼용도 한전불입을 쓰므로 포함한다.
   */
  {
    key: 'safetyMgr',
    name: '전기안전관리자 선임신고증명서',
    only: (c: ProcessDocCtx) => Boolean(c.powerType?.includes('한전불입')),
  },
  { key: 'useInspect', name: '사용검사 필증' },
  /* 이름만 바꿨다 (2026-12-05 직원 요청 「준공도서 → 운영사별 준공도서 엑셀파일」) — 형식은 막지 않는다 */
  { key: 'asBuilt', name: '운영사별 준공도서 엑셀파일' },
  /*
   * ★운영시작확인서 (프로모션) — SK일렉링크만★ (한백 지시 2026-09-08 「준공서류 접수/검토에서
   * 추가해줘 SK만 해당」). 다른 운영사에는 없는 서류라 칸이 서지 않는다 — 조건은 여기 하나다.
   * 준공서류라 준공완료의 조건에도 든다(lib/process COMPLETION_DOCS).
   */
  { key: 'promoStart', name: '운영시작확인서 (프로모션)', only: (c: ProcessDocCtx) => c.cpo === 'SK일렉링크' },
  { key: 'photoDone', name: '설치완료사진' },
  /* 이름 (2026-12-05 직원 요청) — 플러그링크 현장에만 서는 것은 시공 탭 개통 상자가 정한다(milestones — 이미 올린 파일은 남긴다) */
  { key: 'comm', name: '통신확인 (플러그링크_deviceid 파일)' },
] as const;

/**
 * 공정 서류 종류의 키 — 상자가 「어느 서류를 그리나」를 적을 때 이 타입을 쓴다.
 *
 * ★문자열로 두면 오타가 조용히 지나간다★ (2026-08-27) — 상자는 목록에 적힌 종류를
 * PROCESS_DOCS 에서 찾아 그리는데, 못 찾으면 아무것도 안 그리고 끝난다. 이름을 바꾸자
 * 줄이 통째로 사라졌던 것과 같은 갈래다(J). 타입으로 못 박으면 컴파일이 잡는다.
 */
export type ProcessDocKey = (typeof PROCESS_DOCS)[number]['key'];

/**
 * 조건부 서류가 보는 것 — 그 현장에 그 서류가 필요한가.
 *
 * ★조건을 화면이 아니라 정의 옆에 둔다★ — 「한전불입만」을 상자 쪽에 적었더니, 서류가
 * 무엇인지 아는 곳(doc-rules)과 언제 필요한지 아는 곳(화면)이 갈렸다. 서버는 그 현장에
 * 그 서류가 필요한지 알 길이 없었다. 계약 서류가 이미 이 꼴이다(`req: (c) => 'm'|'o'`).
 */
export interface ProcessDocCtx {
  powerType: PowerType | null;
  bizType: BizType | null;
  /** 운영사 — 전기안전점검수수료 영수증이 이 값으로 갈린다 */
  cpo: CpoName | null;
}

/** 이 현장에서 실제로 받는 서류만 남긴다 — 조건이 없는 것은 늘 받는다 */
export function processDocsFor(
  keys: readonly ProcessDocKey[],
  ctx: ProcessDocCtx
): Array<{ key: ProcessDocKey; name: string }> {
  return keys.flatMap((key) => {
    const spec = PROCESS_DOCS.find((d) => d.key === key);
    if (!spec) return [];
    const only = 'only' in spec ? spec.only : undefined;
    return only && !only(ctx) ? [] : [{ key: spec.key, name: spec.name }];
  });
}
