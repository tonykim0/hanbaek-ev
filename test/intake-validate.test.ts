/**
 * 접수 검증 — ★서류는 없어도 되지만 대수·연수는 있어야 한다★.
 *
 * 서류는 며칠에 걸쳐 모이므로 안 막는다 (한백 지시 2026-09-14 「기본 현장정보만 입력해서
 * 일단 계약접수 할 수 있게」) — 「필수」는 계약을 ★확인★하려면 있어야 한다는 뜻이지 현장을
 * 만들 수 없다는 뜻이 아니다(판정 정본은 lib/stage 의 docsFilled).
 *
 * ★대수와 연수는 다르다 — 계약서 첫 장에 찍혀 있다★ (한백 지시 2026-09-22 「막아. 계약연수랑
 * 계약대수는 반드시 확인되어야만 접수되도록」). 나중에 오는 값이 아닌데 경고로만 넘기니
 * 0 대인 현장이 아무 말 없이 나갔고(HB-2026-184), 대수가 없으면 단가도 못 붙고 기성·지급
 * 계획도 서지 않아 그 현장은 돈 쪽이 통째로 멈춘다.
 */
import { describe, expect, it } from 'vitest';
import { checkDraft } from '@/lib/intake-validate';
import type { IntakeDraft } from '@/types/project';

/** 현장 카드의 별표 칸과 대수만 채운 초안 — 서류는 없다 */
const basic = (over: Partial<IntakeDraft> = {}): IntakeDraft => ({
  cpo: '플러그링크',
  salesOrg: null, gcOrg: null,
  name: '서울 강남 행복아파트',
  addr: null, bldgType: null,
  contractParty: '입주자대표회의',
  parkTotal: null, mgr: null, tel: null, mail: null,
  preInstall: '없음', preNote: null,
  powerType: '모자분리', replType: null, bizType: '환경부',
  note: null,
  lines: [{ termYears: 7, qty: 2, powerType: '모자분리', replType: null, memo: null }],
  documents: [],
  ...over,
});

describe('checkDraft — 서류 없이 접수된다', () => {
  it('서류가 하나도 없어도 접수된다 — 며칠에 걸쳐 모이는 값이다', () => {
    expect(checkDraft(basic()).errors).toEqual([]);
  });

  it('빠진 서류는 막지 않고 말한다', () => {
    const { warnings } = checkDraft(basic());
    const missing = warnings.find((w) => w.message.includes('필수 서류'));
    expect(missing).toBeDefined();
    // 누르면 데려갈 자리 — 첫 빈 필수 칸
    expect(missing?.doc).toEqual(expect.any(String));
  });

  it('★대수가 없으면 막는다★ — 계약서 첫 장에 있는 값이다 (한백 지시 2026-09-22)', () => {
    const { errors } = checkDraft(basic({ lines: [] }));
    expect(errors.some((e) => e.includes('계약대수'))).toBe(true);
  });

  it('연수는 라인에 딸려 온다 — 5·7·10 이 아니면 그 라인이 막는다', () => {
    const bad = checkDraft(basic({
      lines: [{ termYears: 3, qty: 2, powerType: '모자분리', replType: null, memo: null }],
    }));
    expect(bad.errors.some((e) => e.includes('계약기간'))).toBe(true);
  });

  it('필수 서류 수는 그대로 센다 — 화면의 「필수 n/m」이 이 값을 쓴다', () => {
    const c = checkDraft(basic());
    expect(c.requiredCount).toBeGreaterThan(0);
    expect(c.satisfiedCount).toBe(0);
  });
});

describe('checkDraft — 현장 카드의 별표 칸은 그대로 막는다', () => {
  const first = (over: Partial<IntakeDraft>) => checkDraft(basic(over)).errors;

  it('현장명', () => expect(first({ name: '  ' })).toContain('현장명을 입력하세요.'));
  it('운영사', () => expect(first({ cpo: null as never }).length).toBeGreaterThan(0));
  it('계약주체', () => expect(first({ contractParty: null }).length).toBeGreaterThan(0));
  it('수전방식', () => expect(first({ powerType: null }).length).toBeGreaterThan(0));
  it('사업구분', () => expect(first({ bizType: null }).length).toBeGreaterThan(0));

  /* 기설치가 「있음」인데 현황이 비면 나중에 아무도 그 사실을 모른다 */
  it('기설치 있음이면 현황을 적어야 한다', () => {
    expect(first({ preInstall: '있음' }).some((e) => e.includes('기설치'))).toBe(true);
  });
});

/* ★없는 것과 잘못된 것은 다른 말이다★ — 안 적은 대수는 통과, 적어 놓고 틀린 것은 막는다 */
describe('checkDraft — 적힌 대수가 틀리면 그대로 막는다', () => {
  const line = (over: Partial<IntakeDraft['lines'][number]> = {}) =>
    ({ termYears: 7, qty: 1, powerType: null, replType: null, memo: null, ...over });

  it('대수가 0 이면 막는다', () => {
    expect(checkDraft(basic({ lines: [line({ qty: 0 })] })).errors.length).toBeGreaterThan(0);
  });

  it('계약기간이 목록 밖이면 막는다', () => {
    expect(checkDraft(basic({ lines: [line({ termYears: 3 })] })).errors.length).toBeGreaterThan(0);
  });

  it('혼용 현장은 라인마다 수전방식을 골라야 한다', () => {
    const errors = checkDraft(basic({
      powerType: '한전불입+모자분리', lines: [line({ powerType: null })],
    })).errors;
    expect(errors.some((e) => e.includes('수전방식'))).toBe(true);
  });

  it('제대로 적은 대수는 통과한다', () => {
    expect(checkDraft(basic({ lines: [line()] })).errors).toEqual([]);
  });
});

describe('checkDraft — 막는 문제는 어느 칸의 것인지 함께 말한다', () => {
  it('빈 칸마다 그 칸 이름이 붙고, 말은 errors 와 같은 순서다', () => {
    const r = checkDraft(basic({ name: ' ', powerType: null, bizType: null, lines: [] }));
    expect(r.issues.map((i) => i.field)).toEqual(['name', 'powerType', 'bizType', 'qty']);
    expect(r.issues.map((i) => i.message)).toEqual(r.errors);
  });

  it('라인의 대수·연수는 대수·계약연수 칸으로 간다', () => {
    const r = checkDraft(basic({ lines: [{ termYears: 3, qty: 0, powerType: '모자분리', replType: null, memo: null }] }));
    expect(r.issues.map((i) => i.field)).toEqual(['qty', 'termYears']);
  });

  it('다 채웠으면 막는 것이 없다', () => {
    expect(checkDraft(basic()).issues).toEqual([]);
  });
});

/**
 * ★라인은 한 수전이다 · 겸용이면 두 수전 모두★ (2026-10-29). 결과서 「전력인입」에 둘 다 체크된 현장은 실제로 둘 다 있다 —
 * 결과서에는 몇 기씩인지가 없어 협력사가 나눠 적는데, 한 칸만 적으면 대수 전부가 한쪽 단가로 계산됐다.
 */
describe('checkDraft — 수전방식', () => {
  const line = (powerType: IntakeDraft['lines'][number]['powerType'], qty = 3) =>
    ({ termYears: 7, qty, powerType, replType: null, memo: null });
  const MIXED = '한전불입+모자분리' as const;

  it('겸용인데 한 칸만 적으면 막는다', () => {
    const r = checkDraft(basic({ powerType: MIXED, lines: [line('한전불입', 7)] }));
    expect(r.issues).toEqual([{ field: 'qty', message: '한전불입·모자분리가 섞인 현장입니다 — 두 칸 모두 몇 기인지 적어주세요.' }]);
  });

  it('겸용이고 두 칸 다 적으면 통과', () => {
    expect(checkDraft(basic({ powerType: MIXED, lines: [line('한전불입', 9), line('모자분리', 2)] })).errors).toEqual([]);
  });

  it('라인에 겸용 값은 받지 않는다 — 어느 단가 케이스와도 안 맞는다', () => {
    const r = checkDraft(basic({ powerType: MIXED, lines: [line(MIXED as never), line('모자분리')] }));
    expect(r.errors.some((e) => e.includes('한전불입·모자분리 중 하나'))).toBe(true);
  });

  it('겸용이 아닌 현장의 라인은 현장 값과 같아야 한다', () => {
    const r = checkDraft(basic({ powerType: '모자분리', lines: [line('한전불입')] }));
    expect(r.errors).toEqual(['계약 라인 1: 현장 수전방식(모자분리)과 다릅니다.']);
  });
});
