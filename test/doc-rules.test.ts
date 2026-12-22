/**
 * 서류 규칙 — 무엇을 받고, 그 현장에 그것이 필요한가.
 *
 * ★「없음」과 「해당없음」은 다른 값이다★ — 빠뜨린 것과 원래 안 내는 것을 같은 칸에 두면
 * 독촉할 곳을 못 찾는다(화면 규칙 10).
 */
import { describe, expect, it } from 'vitest';
import { DOC_KEYS, evaluateDocs, PROCESS_DOCS, processDocsFor, type DocContext } from '@/lib/doc-rules';
import { kindOfCategory } from '@/lib/doc-category-map';
import { ALL_DOC_KEYS, isKnownDocKind } from '@/lib/data/assemble';
import { CONTRACT_PARTIES } from '@/types/project';

const 준공서류 = ['completeConfirm', 'costSurvey', 'safety', 'safetyMgr', 'useInspect', 'asBuilt', 'promoStart'] as const;

describe('processDocsFor — 조건부 서류', () => {
  it('★전기안전관리자 선임신고증명서는 한전불입 현장만★', () => {
    const names = (power: string | null) =>
      processDocsFor(준공서류, { powerType: power as never, bizType: '환경부', cpo: null }).map((d) => d.name);

    expect(names('한전불입')).toContain('전기안전관리자 선임신고증명서');
    expect(names('모자분리')).not.toContain('전기안전관리자 선임신고증명서');
  });

  it('혼용도 한전불입을 쓰므로 낸다', () => {
    const names = processDocsFor(준공서류, { powerType: '한전불입+모자분리', bizType: '환경부', cpo: null })
      .map((d) => d.name);
    expect(names).toContain('전기안전관리자 선임신고증명서');
  });

  it('수전방식을 모르면 조건부 서류를 내밀지 않는다 — 안 낼 서류를 내라고 하지 않는다', () => {
    expect(processDocsFor(준공서류, { powerType: null, bizType: null, cpo: null })).toHaveLength(5);
  });

  it('조건이 없는 서류는 늘 받는다', () => {
    const names = processDocsFor(['photoDone', 'installReport'], { powerType: null, bizType: null, cpo: null })
      .map((d) => d.name);
    expect(names).toEqual(['설치완료사진', '설치완료보고서']);
  });

  it('적은 순서대로 나온다 — 화면이 그 순서로 그린다', () => {
    const keys = processDocsFor(['asBuilt', 'completeConfirm'], { powerType: null, bizType: null, cpo: null })
      .map((d) => d.key);
    expect(keys).toEqual(['asBuilt', 'completeConfirm']);
  });
});

describe('착공계 (SK제출용) — SK일렉링크만 (한백 지시 2026-09-17)', () => {
  const 착공 = ['preStartDocs', 'startNotice'] as const;
  const names = (cpo: DocContext['cpo']) =>
    processDocsFor(착공, { powerType: '모자분리', bizType: '환경부', cpo }).map((d) => d.name);

  it('SK 현장에는 착공 전 서류 바로 밑에 선다 — 순서가 곧 화면이다', () => {
    expect(names('SK일렉링크')).toEqual([
      '착공 전 서류 (TBM일지 · 상시위험성평가 등)',
      '착공계 제출 (SK제출용)',
    ]);
  });

  /* 낼 곳이 없는 칸을 세우면 시공 배지의 분모만 늘어 영영 안 차는 N/M 이 된다 */
  it('다른 운영사·미지정 현장에는 칸이 없다', () => {
    for (const cpo of ['플러그링크', '현대엔지니어링', '나이스인프라', '에버온', null] as const) {
      expect(names(cpo)).toEqual(['착공 전 서류 (TBM일지 · 상시위험성평가 등)']);
    }
  });
});

describe('PROCESS_DOCS — 종류 목록', () => {
  it('키가 겹치지 않는다 — 겹치면 한 칸에 두 서류가 앉는다', () => {
    const keys = PROCESS_DOCS.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('이름이 비어 있는 종류가 없다', () => {
    for (const d of PROCESS_DOCS) expect(d.name.trim(), d.key).not.toBe('');
  });
});

describe('견적서 (SK) — 계약 서류가 아니라 행위신고에서 받는다 (한백 지시 2026-10-13)', () => {
  const ctx = (over: Partial<DocContext>): DocContext => ({
    cpo: null, contractParty: null, bldgType: null,
    hasMotherSeparation: false, preInstall: '없음', bizType: null, submittedOn: null,
    ...over,
  });

  it('SK 계약 서류에 견적서 칸이 없다 — 접수도 영업비 지급조건도 막지 않는다', () => {
    const keys = evaluateDocs(ctx({ cpo: 'SK일렉링크', bizType: '자체투자' })).map((d) => d.key);
    expect(keys).not.toContain('quote');
    expect(DOC_KEYS).not.toContain('quote');
  });

  it('공정 서류 skQuote 는 SK 현장에만 선다', () => {
    const sk = processDocsFor(['skQuote'], { cpo: 'SK일렉링크', bizType: '환경부', powerType: null });
    expect(sk.map((d) => d.name)).toEqual(['견적서 (SK)']);
    expect(processDocsFor(['skQuote'], { cpo: '플러그링크', bizType: '환경부', powerType: null })).toEqual([]);
    expect(processDocsFor(['skQuote'], { cpo: null, bizType: null, powerType: null })).toEqual([]);
  });

  it('접수 판독이 견적서를 알아보면 기타 칸으로 간다 — 계약 칸이 없어도 파일을 버리지 않는다', () => {
    expect(kindOfCategory('견적서')).toBe('etc');
  });
});

describe('계약주체 「일반 법인」 — 회의록 칸은 조건부 (한백 지시 2026-10-21)', () => {
  const ctx = (over: Partial<DocContext>): DocContext => ({
    cpo: null, contractParty: null, bldgType: null,
    hasMotherSeparation: false, preInstall: '없음', bizType: null, submittedOn: null,
    ...over,
  });
  const minutes = (c: DocContext) => evaluateDocs(c).find((d) => d.key === 'minutes')!;

  it('회의를 여는 단체가 없어 회의록이 접수를 막지 않는다 — 내부 결재 문서가 오면 이 칸이다', () => {
    expect(minutes(ctx({ contractParty: '일반 법인' }))).toMatchObject({ req: 'c', label: '회의록 (일반 법인)' });
  });

  it('다른 계약주체는 그대로다', () => {
    expect(minutes(ctx({ contractParty: '관리단' }))).toMatchObject({ req: 'm', label: '관리단 회의록' });
    expect(minutes(ctx({ contractParty: '입주자대표회의' }))).toMatchObject({ req: 'm', label: '입주자대표회의 회의록' });
    expect(minutes(ctx({ contractParty: '건설사' }))).toMatchObject({ req: 'c', label: '회의록 (건설사)' });
  });

  it('접수 화면과 현장 정보·서버 검사가 같은 목록을 본다', () => {
    expect(CONTRACT_PARTIES).toContain('일반 법인');
  });
});

/*
 * ★서류 종류 목록은 한 벌이다★ (감사 2026-09-04 H6).
 *
 * 같은 목록이 두 곳에 있었다 — 정의(SPECS)와 lib/data/assemble 의 손으로 적은 ALL_DOC_KEYS.
 * 「SPECS 와 맞춰 둔다」는 주석이 달려 있었지만 실제로는 안 맞았다: 설치승낙서를 정의에
 * 더했을 때 그쪽이 안 따라왔고, 그 서류는 ★칸은 서는데 올릴 수가 없었다★ — 올리기·빼기가
 * 전부 「서류 종류가 올바르지 않습니다」로 막혔다(isKnownDocKind). 프로덕션에 그 종류의
 * 행이 0개였던 이유다. 이제 뽑아 쓰지만, 누가 다시 손으로 적으면 여기서 걸린다.
 */
describe('서류 종류 목록 — 정의와 저장소가 같은 것을 본다', () => {
  const ctx: DocContext = {
    cpo: null, contractParty: null, bldgType: null,
    hasMotherSeparation: false, preInstall: '없음', bizType: null, submittedOn: null,
  };

  it('★화면에 서는 칸은 전부 올릴 수 있다★', () => {
    for (const d of evaluateDocs(ctx)) {
      expect(isKnownDocKind(d.key), `${d.key} 를 올릴 수 없다`).toBe(true);
    }
  });

  it('설치승낙서가 그 목록에 있다 — 빠져 있던 자리다', () => {
    expect(ALL_DOC_KEYS).toContain('installConsent');
    expect(isKnownDocKind('installConsent')).toBe(true);
  });

  it('공정 서류도 아는 이름이다 — 두 표가 갈려 있어도 문은 하나다', () => {
    for (const d of PROCESS_DOCS) {
      expect(isKnownDocKind(d.key), d.key).toBe(true);
    }
  });

  it('모르는 이름은 막는다 — 경로 조작을 여기서 거른다', () => {
    expect(isKnownDocKind('../../etc/passwd')).toBe(false);
    expect(isKnownDocKind('')).toBe(false);
  });

  it('목록에 빈 이름이나 중복이 없다', () => {
    expect(ALL_DOC_KEYS.filter((k) => !k.trim())).toEqual([]);
    expect(new Set(ALL_DOC_KEYS).size).toBe(ALL_DOC_KEYS.length);
  });
});

/* ★운영시작확인서 (프로모션)은 SK일렉링크만★ (한백 지시 2026-09-08) */
describe('운영시작확인서 (프로모션) — SK일렉링크만 받는다', () => {
  const names = (cpo: Parameters<typeof processDocsFor>[1]['cpo']) =>
    processDocsFor(['promoStart'], { powerType: null, bizType: null, cpo }).map((d) => d.name);
  it('SK 현장에는 선다 — 사업구분과 무관하게', () => {
    expect(names('SK일렉링크')).toEqual(['운영시작확인서 (프로모션)']);
  });
  it('다른 운영사·미지정에는 칸이 없다', () => {
    expect(names('플러그링크')).toEqual([]);
    expect(names(null)).toEqual([]);
  });
});

/* ★변압기 공동이용계약서는 SK일렉링크만★ (한백 지시 2026-12-22) */
describe('변압기 공동이용계약서 — SK일렉링크만 받는다', () => {
  const names = (cpo: DocContext['cpo']) =>
    processDocsFor(['elecapply', 'kepcofee', 'transformerShare'], { powerType: '모자분리', bizType: '환경부', cpo })
      .map((d) => d.name);
  it('SK 현장에는 한전시설부담금 바로 밑에 선다', () => {
    expect(names('SK일렉링크')).toEqual(['전기사용신청 접수증', '한전시설부담금', '변압기 공동이용계약서']);
  });
  it('다른 운영사·미지정에는 칸이 없다', () => {
    for (const cpo of ['플러그링크', '현대엔지니어링', '나이스인프라', '에버온', null] as const) {
      expect(names(cpo)).toEqual(['전기사용신청 접수증', '한전시설부담금']);
    }
  });
});
