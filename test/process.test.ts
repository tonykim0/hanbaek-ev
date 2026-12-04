/**
 * 공정 게이트 — 무엇이 있어야 다음 칸으로 가나.
 *
 * ★오늘(2026-08-27) 이 판정을 통째로 갈아엎었다(I 항목)★ — 그때는 임시 스크립트로 확인하고
 * 지웠다. 그 확인을 여기 항구화한다. 게이트는 화면과 서버가 같이 보는 유일한 판정이라,
 * 어긋나면 「단추는 활성인데 서버가 거절」이 된다.
 */
import { describe, expect, it } from 'vitest';
import {
  advanceBlockers, advanceTargetOf, approvalCancelBlock, asProcessStatus, assertProcessWrite, canEnter, CHECK_ADVANCES,
  CHECK_AT, CHECK_HOME, entryOkOf, nextStatusOf, prevStatusOf, STATUS_GATES, stepsOf,
  COURT_AFTER_STATUS, declarationBlockers, isHanbaekOnlyProcessField, mayForceDeclaration, mayForceStatus, statusIndex,
  canChangeContractDocs, CONTRACT_DOCS_LOCK_AT, contractDocsLockedWhy, PARTNER_DOCS_CLOSED_AT, processEditOf, hasKepcoWork, mayMoveStatus, partnerMayMove,
} from '@/lib/process';
import type { GateContext } from '@/lib/process';
import type { ProcessInfo, ProcessStatus } from '@/types/project';

/** 필요한 칸만 채운 공정 — 나머지는 비어 있는 현장이다 */
const P = (o: Record<string, unknown> = {}): ProcessInfo =>
  ({ docs: [], status: '행위신고', ...o }) as unknown as ProcessInfo;

/** 환경부 사업 — 승인일을 기다린다 */
const ENV: GateContext = { subsidized: true, powerType: '모자분리', bizType: '환경부', cpo: null };
/** 자체투자·연동 — 환경부 승인도 대기번호도 없다 (한백 2026-08-28) */
const SELF: GateContext = { subsidized: false, powerType: '모자분리', bizType: '자체투자', cpo: null };
const doc = (kind: string) => ({ kind, status: 'uploaded' });

describe('advanceBlockers — 진행 단추를 막는 것들', () => {
  it('행위신고: 아무것도 없으면 대상 여부부터 고르라고 한다', () => {
    expect(advanceBlockers('충전기 발주', 'notifyDoneAt', P(), ENV))
      .toEqual(['행위신고 대상 여부 선택', '기후부 승인일 (한백 입력)']);
  });

  it('행위신고: 대상을 고르면 신고일·파일을 묻는다', () => {
    expect(advanceBlockers('충전기 발주', 'notifyDoneAt', P({ notifyRequiredAt: '2026-08-27' }), ENV))
      .toEqual(['행위신고일', '신고 파일', '기후부 승인일 (한백 입력)']);
  });

  it('행위신고: 대상 아님 + 기후부 승인일이면 열린다', () => {
    expect(advanceBlockers('충전기 발주', 'notifySkippedAt',
      P({ notifySkippedAt: '2026-08-27', envApprovalDate: '2026-08-01' }), ENV)).toEqual([]);
  });

  it('★발주: 네 칸을 묻는다 — 모뎀 발주 수량이 빠졌던 자리다★', () => {
    expect(advanceBlockers('충전기 수령', null, P(), ENV)).toEqual([
      '충전기 발주일', '충전기 모델', '충전기 발주 수량', '모뎀 발주 수량',
    ]);
  });

  it('★발주: 충전기 출고일은 비어 있어도 수령으로 넘어간다★', () => {
    const p = P({ chargerOrderDate: 'd', chargerModelId: 'm', chargerOrderQty: 2, modemOrderQty: 2 });
    expect(advanceBlockers('충전기 수령', null, p, ENV)).toEqual([]);
  });

  it('발주: 수량이 0 이어도 「적었다」로 본다 — null 만 안 적은 것이다', () => {
    const p = P({
      chargerOrderDate: 'd', chargerShipDate: 'd', chargerModelId: 'm',
      chargerOrderQty: 0, modemOrderQty: 0,
    });
    expect(advanceBlockers('충전기 수령', null, p, ENV)).toEqual([]);
  });

  it('수령: 수령일만 있으면 수량 둘을 묻는다', () => {
    expect(advanceBlockers('착공', 'chargerDoneAt', P({ chargerRecvDate: 'd' }), ENV))
      .toEqual(['충전기 수령 수량', '모뎀 수령 수량']);
  });

  it('설치: 선언 조건이 먼저 오고, 게이트의 착공일이 뒤에 온다', () => {
    const p = P({ installDoneDate: 'd' });
    expect(advanceBlockers('개통 및 통신확인', 'installConfirmedAt', p, ENV)).toEqual(['설치완료 사진', '착공일']);
  });

  it('★같은 말을 두 번 하지 않는다★ — 선언 조건과 게이트가 겹치면 한 번만', () => {
    const blockers = advanceBlockers('개통 및 통신확인', 'installConfirmedAt', P(), ENV);
    expect(blockers.filter((b) => b === '설치완료 사진')).toHaveLength(1);
  });

  /*
   * 「개통완료」 칸을 걷으면서(한백 2026-08-31) 개통 조건이 준공서류 칸으로 옮겨 왔다.
   * ★조건을 같이 걷으면 개통도 안 한 현장이 준공서류로 넘어간다★ — 그래서 여기서 지킨다.
   */
  it('개통: 통신·개통 선언이 다 있어야 준공서류 칸이 열린다', () => {
    const done = P({ commDoneDate: 'd', openDate: 'd' });
    expect(advanceBlockers('준공서류 접수/검토', 'openDoneAt', done, ENV)).toEqual([]);
    const noComm = P({ openDate: 'd' });
    expect(advanceBlockers('준공서류 접수/검토', 'openDoneAt', noComm, ENV)).toEqual(['통신완료일']);
  });
});

describe('자체투자 — 환경부 승인이 없는 현장 (한백 2026-08-28)', () => {
  /*
   * 전남 무안 전남개발공사에서 나왔다 — 자체투자인데 「환경부 승인일 필요」로 행위신고에
   * 갇혀 있었다. 그때 프로덕션의 자체투자 17건 중 16건이 같은 자리에 서 있었다.
   * 없는 서류를 기다리게 두면 그 현장은 영원히 안 넘어간다.
   */
  it('대상 아님만 골라도 열린다 — 승인일을 묻지 않는다', () => {
    expect(advanceBlockers('충전기 발주', 'notifySkippedAt',
      P({ notifySkippedAt: '2026-08-28' }), SELF)).toEqual([]);
  });

  it('행위신고를 했으면 열린다 — 승인일 없이', () => {
    const p = P({ notifyRequiredAt: 'd', notifyDate: 'd', docs: [doc('notify')] });
    expect(advanceBlockers('충전기 발주', 'notifyDoneAt', p, SELF)).toEqual([]);
  });

  it('환경부 사업은 그대로 승인일을 묻는다 — 같은 현장 값, 사업구분만 다르다', () => {
    const p = P({ notifySkippedAt: '2026-08-28' });
    expect(advanceBlockers('충전기 발주', 'notifySkippedAt', p, SELF)).toEqual([]);
    expect(advanceBlockers('충전기 발주', 'notifySkippedAt', p, ENV)).toEqual(['기후부 승인일 (한백 입력)']);
  });

  it('서버도 같이 연다 — 화면만 열리면 눌렀을 때 거절된다', () => {
    const p = P({ status: '행위신고', notifySkippedAt: 'd' });
    expect(canEnter('충전기 발주', p, SELF)).toEqual({ ok: true });
    expect(canEnter('충전기 발주', p, ENV).ok).toBe(false);
  });
});

describe('canEnter — 서버가 막는 자리', () => {
  it('되돌리는 것은 언제나 열려 있다', () => {
    expect(canEnter('행위신고', P({ status: '착공' }), ENV)).toEqual({ ok: true });
  });

  it('★한 칸을 건너뛰면 지나치는 칸의 조건도 다 본다★', () => {
    const p = P({ status: '행위신고', envApprovalDate: 'd', notifySkippedAt: 'd' });
    const r = canEnter('착공', p, ENV);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.blockedBy).toMatch(/발주일/);
  });

  it('조건이 다 차면 다음 칸이 열린다', () => {
    const p = P({ status: '행위신고', envApprovalDate: 'd', notifySkippedAt: 'd' });
    expect(canEnter('충전기 발주', p, ENV)).toEqual({ ok: true });
  });

  it('막힌 이유는 사람이 읽는 말이다', () => {
    const r = canEnter('충전기 발주', P({ status: '행위신고' }), ENV);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.blockedBy).toBe('기후부 승인일 (한백 입력) · 행위신고 대상 여부');
  });
});

describe('완료 선언이 여는 칸 (CHECK_ADVANCES)', () => {
  it('선언마다 여는 칸이 하나씩 있다', () => {
    expect(CHECK_ADVANCES.notifyDoneAt).toBe('충전기 발주');
    expect(CHECK_ADVANCES.chargerDoneAt).toBe('착공');
    expect(CHECK_ADVANCES.installConfirmedAt).toBe('개통 및 통신확인');
    /* 「개통완료」 칸을 걷었다 — 개통 선언이 곧바로 준공서류 칸을 연다(2026-08-31) */
    expect(CHECK_ADVANCES.openDoneAt).toBe('준공서류 접수/검토');
  });
});

/*
 * ★선언의 선행조건은 서버도 본다★ (감사 2026-09-04 H2).
 *
 * CHECK_REQUIRES 가 화면(advanceBlockers)에만 걸려 있어서, 단추가 막혀도 라우트를 직접
 * 두드리면 그대로 찍혔다 — 설치완료 선언은 시공비 1차 지급 트리거이고 그 현장의 시공사가
 * 쓸 수 있는 칸이다. 저장소가 이 함수를 부른다(store/process 의 checkDeclarations).
 */
describe('declarationBlockers — 그 선언을 지금 찍을 수 있나', () => {
  it('설치완료: 사진도 완료일도 없으면 둘 다 막는다', () => {
    expect(declarationBlockers('installConfirmedAt', P(), ENV))
      .toEqual(['설치완료일', '설치완료 사진']);
  });

  it('설치완료: 둘 다 있으면 열린다', () => {
    const p = P({ installDoneDate: 'd', docs: [doc('photoDone')] });
    expect(declarationBlockers('installConfirmedAt', p, ENV)).toEqual([]);
  });

  it('수령: 수량 두 칸을 묻는다 — 0 은 적은 것이다', () => {
    expect(declarationBlockers('chargerDoneAt', P({ chargerRecvDate: 'd' }), ENV))
      .toEqual(['충전기 수령 수량', '모뎀 수령 수량']);
    const done = P({ chargerRecvDate: 'd', chargerQty: 0, modemQty: 0 });
    expect(declarationBlockers('chargerDoneAt', done, ENV)).toEqual([]);
  });

  it('화면과 같은 판정이다 — advanceBlockers 의 선언 몫이 이것이다', () => {
    const p = P({ installDoneDate: 'd' });
    const mine = declarationBlockers('installConfirmedAt', p, ENV);
    expect(advanceBlockers('개통 및 통신확인', 'installConfirmedAt', p, ENV)).toEqual(
      expect.arrayContaining(mine)
    );
  });

  it('선언 칸이 아니면 막을 것이 없다 — 날짜 칸은 그냥 적는다', () => {
    expect(declarationBlockers('installDoneDate', P(), ENV)).toEqual([]);
  });
});

describe('준공서류 제출 완료 — 세부 칸으로 본다 (2026-08-29 흐름 워크스루)', () => {
  const ALL = ['completeConfirm', 'costSurvey', 'safety', 'useInspect', 'asBuilt'];

  it('세부 칸이 다 차면 열린다 — 옛 「준공서류」 칸이 없어도', () => {
    const p = P({ status: '준공서류 접수/검토', docs: ALL.map(doc) });
    expect(advanceBlockers('준공완료', 'completionSubmitAt', p, ENV)).toEqual([]);
  });

  it('안 온 서류를 이름으로 말한다', () => {
    const p = P({ status: '준공서류 접수/검토', docs: [doc('completeConfirm'), doc('costSurvey')] });
    expect(advanceBlockers('준공완료', 'completionSubmitAt', p, ENV))
      .toEqual(['전기안전점검필증 혹은 사용전점검필증', '사용검사 필증', '운영사별 준공도서 엑셀파일']);
  });

  /* 한전불입은 전기안전관리자 선임신고증명서를 더 받는다 — 모자분리는 선임 대상이 아니다 */
  it('한전불입 현장은 선임신고증명서까지 본다', () => {
    const p = P({ status: '준공서류 접수/검토', docs: ALL.map(doc) });
    const kepco: GateContext = { subsidized: true, powerType: '한전불입', bizType: '환경부', cpo: null };
    expect(advanceBlockers('준공완료', 'completionSubmitAt', p, kepco))
      .toEqual(['전기안전관리자 선임신고증명서']);
  });

  /* 이관 현장은 준공서류를 한 칸에 냈다 — 그 파일이 있으면 세부 칸을 다시 받지 않는다 */
  it('옛 한 칸으로 낸 현장은 그것으로 갈음한다', () => {
    const p = P({ status: '준공서류 접수/검토', docs: [doc('completion')] });
    expect(advanceBlockers('준공완료', 'completionSubmitAt', p, ENV)).toEqual([]);
  });

  /*
   * ★상태 이동으로도 준공서류를 건너뛸 수 없다★ (감사 2026-09-04).
   *
   * 서류를 세는 자리가 「제출 완료」 선언 하나뿐이었는데, 보드의 넘기기·표의 단계
   * 고르기·스테퍼는 그 선언을 안 지나고 canEnter 만 본다. 개통완료 칸을 걷으면서
   * (0048) 준공서류 0장으로 준공완료까지 가는 길이 뚫렸고, 그 순간 completeDoneAt 이
   * 찍혀 2차 지급(30%)이 열렸다. 게이트가 같은 서류를 지키게 해서 두 길을 하나로 만든다.
   */
  it('★준공서류 0장이면 상태 이동으로도 준공완료에 못 들어간다★', () => {
    const r = canEnter('준공완료', P({ status: '준공서류 접수/검토', commDoneDate: 'd', openDoneAt: 'd' }), ENV);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.blockedBy).toMatch(/설치완료확인서|준공/);
  });

  it('준공보완에서도 같다 — 반려를 푼다고 서류가 온 것은 아니다', () => {
    const p = P({ status: '준공보완', commDoneDate: 'd', openDoneAt: 'd', docs: [doc('completeConfirm')] });
    expect(canEnter('준공완료', p, ENV).ok).toBe(false);
  });

  it('서류가 다 오면 선언 없이도 열린다 — 선언은 들어오는 길이지 나가는 조건이 아니다', () => {
    const p = P({ status: '준공서류 접수/검토', commDoneDate: 'd', openDoneAt: 'd', docs: ALL.map(doc) });
    expect(canEnter('준공완료', p, ENV)).toEqual({ ok: true });
  });

  it('이관 현장은 옛 한 칸으로 게이트도 통과한다', () => {
    const p = P({ status: '준공서류 접수/검토', commDoneDate: 'd', openDoneAt: 'd', docs: [doc('completion')] });
    expect(canEnter('준공완료', p, ENV)).toEqual({ ok: true });
  });
});

describe('차례 (COURT_AFTER_STATUS)', () => {
  it('★발주는 한백, 수령부터 현장★ — 칸을 가른 이유가 이것이다', () => {
    expect(COURT_AFTER_STATUS['충전기 발주']).toBe('한백');
    expect(COURT_AFTER_STATUS['충전기 수령']).toBe('시공사');
  });

  it('모든 칸에 차례가 정해져 있다', () => {
    for (const [status, court] of Object.entries(COURT_AFTER_STATUS)) {
      expect(court, status).toBeTruthy();
    }
  });
});

describe('한백만 적는 칸', () => {
  it('발주 쪽은 한백, 수령 쪽은 현장이다', () => {
    expect(isHanbaekOnlyProcessField('chargerOrderDate')).toBe(true);
    expect(isHanbaekOnlyProcessField('chargerShipDate')).toBe(true);
    expect(isHanbaekOnlyProcessField('chargerOrderQty')).toBe(true);
    expect(isHanbaekOnlyProcessField('chargerModelId')).toBe(true);
    expect(isHanbaekOnlyProcessField('chargerRecvDate')).toBe(false);
    expect(isHanbaekOnlyProcessField('chargerQty')).toBe(false);
  });

  it('★서버가 화면과 같은 판정을 한다★ — 시공사가 발주일을 적으면 막힌다', () => {
    const 시공사 = { role: 'cons', org: '대광이브이' };
    expect(() => assertProcessWrite(시공사, '대광이브이', ['chargerRecvDate'])).not.toThrow();
    expect(() => assertProcessWrite(시공사, '대광이브이', ['chargerOrderDate'])).toThrow(/한백/);
  });

  it('남의 현장에는 아무것도 못 적는다', () => {
    expect(() => assertProcessWrite({ role: 'cons', org: '차저스랩' }, '대광이브이', ['chargerRecvDate']))
      .toThrow(/시공사만/);
  });

  it('한백 관리자는 전부 적는다', () => {
    expect(() => assertProcessWrite({ role: 'admin', org: null }, '대광이브이', ['chargerOrderDate']))
      .not.toThrow();
  });
});

describe('processEditOf — 현장 상세와 시공관리 표가 같이 보는 손', () => {
  it('한백 관리자는 전부 · 열람 전용은 없음', () => {
    expect(processEditOf({ role: 'admin', org: null }, '대광이브이')).toBe('all');
    expect(processEditOf({ role: 'viewer', org: null }, '대광이브이')).toBe('none');
  });

  it('그 현장의 시공사·턴키업체는 한백 전용 칸을 뺀 나머지 — 소속의 빈칸은 견주지 않는다', () => {
    expect(processEditOf({ role: 'cons', org: '대광이브이 ' }, '대광이브이')).toBe('partner');
    expect(processEditOf({ role: 'salesCons', org: '대광이브이' }, '대광이브이')).toBe('partner');
  });

  it('남의 현장 · 영업사 · 시공사가 안 정해진 현장은 없음', () => {
    expect(processEditOf({ role: 'cons', org: '차저스랩' }, '대광이브이')).toBe('none');
    expect(processEditOf({ role: 'sales', org: '대광이브이' }, '대광이브이')).toBe('none');
    expect(processEditOf({ role: 'cons', org: null }, null)).toBe('none');
  });

  it('★저장소의 판정과 어긋나지 않는다★ — 화면이 연 칸을 서버가 거절하지 않는다', () => {
    const 시공사 = { role: 'cons', org: '대광이브이' };
    expect(processEditOf(시공사, '대광이브이')).toBe('partner');
    expect(() => assertProcessWrite(시공사, '대광이브이', ['startActualDate', 'openDate'])).not.toThrow();
  });
});

describe('asProcessStatus — 옛 값이 남아 있어도 사라지지 않는다', () => {
  it('아는 값은 그대로', () => {
    expect(asProcessStatus('착공')).toBe('착공');
  });

  it('★모르는 값은 첫 칸으로★ — 어느 칸에도 없으면 화면에서 조용히 사라진다', () => {
    expect(asProcessStatus('시공진행필요')).toBe('계약완료');
    expect(asProcessStatus(null)).toBe('계약완료');
  });
});

describe('statusIndex — 칸 순서', () => {
  it('앞뒤를 견줄 수 있다', () => {
    const order: ProcessStatus[] = ['행위신고', '충전기 발주', '충전기 수령', '착공'];
    const idx = order.map(statusIndex);
    expect(idx).toEqual([...idx].sort((a, b) => a - b));
  });
});

describe('canChangeContractDocs — 운영사에 낸 뒤로 계약 서류는 잠긴다', () => {
  it('낸 자리부터 협력사는 못 바꾼다', () => {
    expect(canChangeContractDocs('sales', CONTRACT_DOCS_LOCK_AT)).toBe(false);
    expect(canChangeContractDocs('cons', CONTRACT_DOCS_LOCK_AT)).toBe(false);
    expect(canChangeContractDocs('salesCons', CONTRACT_DOCS_LOCK_AT)).toBe(false);
  });

  it('★그 뒤 단계에서도 잠겨 있다★ — 낸 자리 한 칸만 막으면 다음 칸에서 다시 열린다', () => {
    for (const status of ['행위신고', '충전기 발주', '착공', '개통 및 통신확인', '준공완료'] as const) {
      expect(canChangeContractDocs('sales', status)).toBe(false);
    }
  });

  it('내기 전에는 협력사도 바꾼다 — 반려된 서류를 다시 올리는 길이다', () => {
    expect(canChangeContractDocs('sales', '계약완료')).toBe(true);
  });

  it('★한백은 낸 뒤에도 바꾼다★ — 운영사가 반려해 다시 내는 길이 있어야 한다', () => {
    expect(canChangeContractDocs('admin', '준공완료')).toBe(true);
  });

  it('열람 전용은 언제나 못 바꾼다', () => {
    expect(canChangeContractDocs('viewer', '계약완료')).toBe(false);
    expect(canChangeContractDocs('viewer', '계약완료', false)).toBe(false);
  });

  /*
   * ★고쳐 오라고 해 놓고 고칠 자리를 잠가 두지 않는다★ (한백 지적 2026-08-31
   * 「협력사에 반려해서 보완요청했는데 협력사는 파일 추가가 안 돼」).
   *
   * 반려·보완요청은 계약 확인만 푼다 — 공정 단계는 그대로 「계약서 제출」에
   * 남는다. 그래서 단계로만 재면 계속 잠겨 있었다. 프로덕션에서 2건이 그렇게 갇혔다.
   */
  it('★반려로 계약 확인이 풀리면 협력사가 다시 올릴 수 있다★', () => {
    expect(canChangeContractDocs('sales', CONTRACT_DOCS_LOCK_AT, false)).toBe(true);
    /* 착공 전 마지막 칸으로 본다 — 착공부터는 협력사 손이 닫혀 이 규칙보다 앞선다(아래 묶음) */
    expect(canChangeContractDocs('cons', '충전기 수령', false)).toBe(true);
  });

  it('확인이 살아 있으면 그대로 잠긴다 — 낸 서류가 정본이다', () => {
    expect(canChangeContractDocs('sales', CONTRACT_DOCS_LOCK_AT, true)).toBe(false);
  });

  it('안 주면 확인된 것으로 본다 — 빠뜨렸을 때 잠기는 쪽이어야 한다', () => {
    expect(canChangeContractDocs('sales', CONTRACT_DOCS_LOCK_AT)).toBe(false);
  });

  /*
   * ★빈 칸은 잠근 뒤에도 채운다★ (한백 지시 2026-09-03 「행위신고로 넘어가서
   * 계약서류에 파일업로드 안 된 곳에는 업로드하게」 — 협력사 관점).
   *
   * 잠금의 근거는 「낸 서류가 정본」인데 빈 칸은 낸 것이 없다 — 선택·조건부 서류가
   * 뒤늦게 오는 자리다. 채우면 그 칸도 잠긴다.
   */
  it('★빈 칸은 잠긴 뒤에도 협력사가 채울 수 있다★', () => {
    /* 착공 전 잠금 구간 셋 — 착공부터는 빈 칸도 닫힌다(아래 묶음) */
    for (const status of ['행위신고', '충전기 발주', '충전기 수령'] as const) {
      expect(canChangeContractDocs('sales', status, true, true), status).toBe(true);
      expect(canChangeContractDocs('cons', status, true, true), status).toBe(true);
    }
  });

  it('찬 칸은 그대로 잠긴다 — 빈 칸 예외는 더하는 것만 연다', () => {
    expect(canChangeContractDocs('sales', '행위신고', true, false)).toBe(false);
  });

  it('빈 칸 여부를 안 주면 차 있는 것으로 본다 — 빠뜨렸을 때 잠기는 쪽', () => {
    expect(canChangeContractDocs('sales', '행위신고', true)).toBe(false);
  });

  it('빈 칸 예외도 열람 전용은 못 탄다', () => {
    expect(canChangeContractDocs('viewer', '행위신고', true, true)).toBe(false);
  });

  /*
   * ★착공 뒤에는 협력사가 계약 서류를 못 바꾼다 — 예외 없이★ (한백 지시 2026-09-05
   * 「착공 뒤에는 협력사 수정 없이 우리만 수정할 수 있고, 필요하면 서류만 따로 받아서
   * 올리는 방식으로」).
   *
   * 그 전날(09-04) 착공 뒤 반려된 칸을 협력사가 다시 올릴 수 있게 「반려된 칸」 예외를
   * 넣었다가 걷었다 — 첫 장을 넣는 순간 예외가 사라져 두 장짜리 스캔이 반쪽으로 잠겼다
   * (감사 M12). 예외를 정교하게 만드는 대신 문을 닫았다: 공사 중 현장의 서류는 한백이
   * 받아서 올린다. 그래서 착공부터는 「확인이 풀렸다」도 「빈 칸이다」도 열쇠가 아니다.
   */
  it('★착공부터는 확인이 살아 있으면 빈 칸이어도 협력사는 못 올린다★', () => {
    for (const status of ['착공', '개통 및 통신확인', '준공서류 접수/검토', '준공보완', '준공완료'] as const) {
      expect(canChangeContractDocs('sales', status, true, true), status).toBe(false);
      expect(canChangeContractDocs('cons', status, true, false), status).toBe(false);
      expect(canChangeContractDocs('salesCons', status, true, true), status).toBe(false);
    }
  });

  /*
   * ★확인이 없으면 착공 뒤라도 연다★ (반박 검토 2026-09-05). 착공 뒤 반려는 확인을 지우지
   * 않으니 보통은 안 생기는 상태인데, 한백이 「확인 취소」를 누르면 생긴다 — 그러면
   * deriveStage 가 intake 로 유도해 현장이 계약보완/계약접수 칸에 서고 협력사 차례가 된다.
   * 그 자리에서 협력사가 못 올리면 새 교착이다. 확인이 없다 = 계약을 다시 열었다.
   */
  it('착공 뒤라도 한백이 확인을 취소해 계약을 다시 열면 협력사가 고친다', () => {
    for (const status of ['착공', '준공서류 접수/검토'] as const) {
      expect(canChangeContractDocs('sales', status, false, false), status).toBe(true);
      expect(canChangeContractDocs('cons', status, false, true), status).toBe(true);
    }
  });

  it('닫히는 자리는 착공이다 — 그 바로 앞 칸까지는 빈 칸 예외가 산다', () => {
    expect(PARTNER_DOCS_CLOSED_AT).toBe('착공');
    expect(canChangeContractDocs('sales', '충전기 수령', true, true)).toBe(true);
    expect(canChangeContractDocs('sales', '착공', true, true)).toBe(false);
  });

  it('★한백은 착공 뒤에도 바꾼다★ — 고칠 서류는 한백이 받아서 올린다', () => {
    expect(canChangeContractDocs('admin', '착공')).toBe(true);
    expect(canChangeContractDocs('admin', '준공완료', true, false)).toBe(true);
  });

  it('막는 이유가 구간에 맞게 갈린다 — 착공 뒤에는 「한백에 보내라」, 그 전에는 「빈 칸에는 올릴 수 있다」', () => {
    expect(contractDocsLockedWhy('착공')).toMatch(/한백/);
    expect(contractDocsLockedWhy('착공')).not.toMatch(/빈 칸에는 올릴 수/);
    expect(contractDocsLockedWhy('행위신고')).toMatch(/빈 칸에는 올릴 수/);
  });
});

/*
 * ★반려는 언제든, 승인은 다 낸 뒤에★ (한백 지시 2026-08-31).
 *
 * 그전에는 준공보완에 들어가는 조건이 「준공서류 제출 완료」였다 — 잘못된 서류가 이미
 * 올라와 있어도 시공사가 다 냈다고 선언하기 전에는 한백이 돌려보낼 수 없었고, 선언을
 * 안 하고 두면 그대로 멈춰 있었다. 검수를 「예외를 걸러내는 방식」으로 둔 것과 어긋난다.
 */
describe('준공서류 반려 — 제출 완료 선언을 기다리지 않는다', () => {
  const 개통 = { commDoneDate: 'd', openDoneAt: 'd' };

  it('제출 완료 선언이 없어도 준공보완으로 내려보낼 수 있다', () => {
    expect(canEnter('준공보완', P({ status: '준공서류 접수/검토', ...개통 }), ENV).ok).toBe(true);
  });

  /* 개통 조건까지 걷지는 않는다 — 개통도 안 한 현장을 준공보완에 세울 이유가 없다 */
  it('개통이 안 끝났으면 준공보완도 막는다', () => {
    const before = canEnter('준공보완', P({ status: '개통 및 통신확인' }), ENV);
    expect(before).toEqual({ ok: false, blockedBy: '통신완료일 · 개통 완료 선언' });
  });

  /* 승인 쪽은 그대로다 — 다 냈다는 선언 없이 준공으로 넘기면 빠진 서류가 묻힌다 */
  it('준공완료로 넘기려면 준공서류 제출 완료가 있어야 한다', () => {
    expect(advanceBlockers('준공완료', 'completionSubmitAt', P({ status: '준공서류 접수/검토' }), ENV))
      .not.toEqual([]);
  });
});

/**
 * 체크를 풀면 물러나야 하는가 — ★store 의 retreatAfterUncheck 가 이 판정을 쓴다.★
 *
 * CHECK_ADVANCES 는 한 칸을 두 체크가 가리킬 수 있다. 그중 그 칸을 ★실제로 여는★ 것만
 * 풀렸을 때 물러나야 한다: 그 칸에 서서 하는 선언(나갈 때 필요한 것)을 되돌렸다고
 * 단계가 후퇴하면, 열지도 않았던 걸음을 물러난다(2026-09-04 실버그 — 「준공서류 제출
 * 완료」를 되돌리면 「개통 및 통신확인」으로 떨어졌다).
 *
 * 판정을 지도(CHECK_ADVANCES)가 아니라 게이트에서 끌어오므로, 여기서 그 게이트를 못 박는다.
 */
describe('체크를 풀면 그 칸에서 물러나는가 — 게이트가 그 체크를 묻는가로 가른다', () => {
  /** 그 칸의 조건을 다 채운 공정 — 검사할 체크만 빼고 */
  const full = (o: Record<string, unknown>) => P({
    notifyRequiredAt: '2026-09-01', notifyDoneAt: '2026-09-01',
    envApprovalDate: '2026-08-01',
    chargerOrderDate: '2026-09-01', chargerShipDate: '2026-09-01', chargerModelId: 'm',
    chargerOrderQty: 2, modemOrderQty: 2, chargerDoneAt: '2026-09-01',
    startActualDate: '2026-09-02', installConfirmedAt: '2026-09-02',
    commDoneDate: '2026-09-03', openDoneAt: '2026-09-03',
    docs: [doc('photoDone')],
    ...o,
  });

  /* 이 넷은 자기 칸의 조건이다 — 풀면 그 칸에 못 들어가니 물러난다 */
  it.each([
    ['notifyDoneAt', '충전기 발주'],
    ['chargerDoneAt', '착공'],
    ['installConfirmedAt', '개통 및 통신확인'],
    ['openDoneAt', '준공서류 접수/검토'],
  ] as const)('%s 를 풀면 「%s」에 못 들어간다 → 물러난다', (field, target) => {
    expect(CHECK_ADVANCES[field]).toBe(target);
    expect(canEnter(target, full({}), ENV).ok).toBe(true);
    /* 행위신고는 「불필요」 쪽도 같은 칸을 여니 둘 다 비워야 막힌다 */
    const cleared = field === 'notifyDoneAt'
      ? full({ notifyDoneAt: null, notifySkippedAt: null })
      : full({ [field]: null });
    expect(canEnter(target, cleared, ENV).ok).toBe(false);
  });

  /*
   * ★completionSubmitAt 은 다르다★ — 「준공서류 접수/검토」를 여는 것은 openDoneAt 이고,
   * 이 선언은 그 칸에 서서 하는 것이다(나가는 조건 — CHECK_REQUIRES). 풀어도 그 칸에는
   * 그대로 들어올 수 있으니 물러나서는 안 된다.
   */
  it('★completionSubmitAt 을 풀어도 「준공서류 접수/검토」에 들어올 수 있다 → 물러나지 않는다★', () => {
    expect(CHECK_ADVANCES.completionSubmitAt).toBe('준공서류 접수/검토');
    expect(canEnter('준공서류 접수/검토', full({ completionSubmitAt: null }), ENV).ok).toBe(true);
  });

  it('그 칸을 두 체크가 가리키는 자리는 여기 둘뿐이다 — 늘면 위 판정을 다시 본다', () => {
    const byTarget = new Map<string, string[]>();
    for (const [f, t] of Object.entries(CHECK_ADVANCES)) {
      byTarget.set(t, [...(byTarget.get(t) ?? []), f]);
    }
    expect([...byTarget].filter(([, fs]) => fs.length > 1).map(([t]) => t).sort())
      .toEqual(['준공서류 접수/검토', '충전기 발주']);
  });
});

/**
 * 사업구분마다 지나는 칸이 다르다 — ★기설치 연동★ (한백 지시 2026-09-07).
 *
 * 칸 목록은 하나이고 현장마다 부분집합을 탄다(stepsOf). 이 시험이 지키는 것은 둘이다:
 * ① 두 흐름의 칸과 순서 ② ★표준 흐름의 「다음 칸」이 예전과 같다★ — 유도로 바꾸면서
 * 159개 현장이 지나는 길이 조용히 달라지면 안 된다(CHECK_ADVANCES 가 그 기준이다).
 */
describe('기설치 연동은 발주·수령을 안 지난다', () => {
  const ENVC = { bizType: '환경부' as const };
  const LINK = { bizType: '기설치 연동' as const };

  /*
   * ★새 칸을 만들지 않는다★ (한백 정정 2026-09-07) — 전기사용신청은 착공의 설치
   * 상자에서(전기사용신청 접수증), 전기안전점검은 준공서류 칸에서(사용전점검/검사 필증)
   * 이미 이뤄진다. 절차를 칸으로 새로 세웠다가 걷었다: 이미 있는 자리에 있는 일을
   * 칸으로 또 세우면 같은 일을 두 번 적게 되고, 보드에는 아무도 안 쓰는 칸이 선다.
   */
  it('빠지는 것은 충전기 발주·수령 둘뿐이다 — 착공은 남는다', () => {
    expect(stepsOf(LINK)).toEqual([
      '계약완료', '계약서 제출', '행위신고', '착공',
      '개통 및 통신확인', '준공서류 접수/검토', '준공보완', '준공완료',
    ]);
  });

  it('환경부는 전부 지난다 · 자체투자는 기후부 승인만 안 지난다', () => {
    expect(stepsOf(ENVC)).toEqual([
      '계약완료', '계약서 제출', '기후부 승인', '행위신고', '충전기 발주', '충전기 수령', '착공',
      '개통 및 통신확인', '준공서류 접수/검토', '준공보완', '준공완료',
    ]);
    expect(stepsOf({ bizType: '자체투자' })).toEqual(stepsOf(ENVC).filter((st) => st !== '기후부 승인'));
  });

  it('★행위신고 다음이 갈린다★ — 그래서 +1 로 세면 안 된다', () => {
    expect(nextStatusOf('행위신고', ENVC)).toBe('충전기 발주');
    expect(nextStatusOf('행위신고', LINK)).toBe('착공');
  });

  it('연동의 앞 칸도 건너뛴 칸을 안 가리킨다', () => {
    expect(prevStatusOf('착공', ENVC)).toBe('충전기 수령');
    expect(prevStatusOf('착공', LINK)).toBe('행위신고');
  });

  it('안 지나는 칸에 서 있어도 다음·앞을 찾는다 — 사업구분이 바뀐 옛 현장', () => {
    expect(nextStatusOf('충전기 발주', LINK)).toBe('착공');
    expect(prevStatusOf('충전기 수령', LINK)).toBe('행위신고');
  });

  it('★표준 흐름에서 여는 칸이 예전과 같다★ — CHECK_ADVANCES 가 기준', () => {
    for (const [field, target] of Object.entries(CHECK_ADVANCES)) {
      if (field === 'completionSubmitAt') continue; // 칸을 닫지 않는 선언이라 CHECK_AT 에 없다
      expect(advanceTargetOf(field, ENVC)).toBe(target);
    }
  });

  it('completionSubmitAt 은 칸을 안 연다 — 시공사 선언 한 번에 준공보완으로 가면 안 된다', () => {
    expect(advanceTargetOf('completionSubmitAt', ENVC)).toBeNull();
    expect(advanceTargetOf('completionSubmitAt', LINK)).toBeNull();
  });

  it('연동에서 행위신고를 끝내면 착공이 열린다 — 발주·수령을 건너뛴다', () => {
    expect(advanceTargetOf('notifyDoneAt', LINK)).toBe('착공');
    expect(advanceTargetOf('notifySkippedAt', LINK)).toBe('착공');
  });
});

/**
 * ★기설치 연동이 실제로 앞으로 갈 수 있는가★ — 흐름 갈래를 넣은 날 검증에서 나온 구멍들.
 *
 * 그때 시험 380개가 다 통과했는데도 그 사업구분은 행위신고에 갇혀 있었다. 이유는
 * ★advanceTargetOf 만 못 박고 canEnter 를 연동 ctx 로 부르는 시험이 하나도 없어서★다 —
 * 「다음 칸이 무엇인가」는 맞았지만 「그 칸에 들어갈 수 있는가」를 아무도 안 물었다.
 * 여는 칸과 들어갈 수 있는지는 다른 판정이고, 앞으로 가는 길은 canEnter 를 지난다.
 */
describe('기설치 연동이 실제로 앞으로 간다', () => {
  const ctxOf = (bizType: '환경부' | '기설치 연동') =>
    ({ subsidized: bizType === '환경부', powerType: '모자분리' as const, bizType, cpo: null });
  /** 행위신고까지 끝낸 현장 */
  const notified = P({
    status: '행위신고', notifyRequiredAt: '2026-09-01', notifyDate: '2026-09-01',
    notifyDoneAt: '2026-09-01', docs: [doc('notify')],
  });

  it('★행위신고를 끝내면 착공에 들어갈 수 있다★ — 건너뛴 칸의 게이트를 안 묻는다', () => {
    expect(canEnter('착공', notified, ctxOf('기설치 연동'))).toEqual({ ok: true });
  });

  it('신고도 안 했으면 착공이 막힌다 — 조건을 아예 비우지 않았다', () => {
    expect(canEnter('착공', P({ status: '행위신고' }), ctxOf('기설치 연동')).ok).toBe(false);
  });

  it('표준 흐름은 그대로 발주·수령을 묻는다 — 한 글자도 안 바뀌어야 한다', () => {
    const r = canEnter('착공', notified, ctxOf('환경부'));
    expect(r.ok).toBe(false);
    /* 환경부는 승인일부터 막힌다(발주 칸의 조건) — 연동에는 없는 문이다 */
    expect((r as { blockedBy: string }).blockedBy).toContain('기후부 승인일');
  });

  it('환경부는 수령 완료 없이 착공에 못 간다', () => {
    const ready = P({
      status: '충전기 수령', envApprovalDate: '2026-08-01', notifyDoneAt: '2026-09-01',
      chargerOrderDate: '2026-08-10', chargerShipDate: '2026-08-20', chargerModelId: 'm',
      chargerOrderQty: 2, modemOrderQty: 2,
    });
    expect(canEnter('착공', ready, ctxOf('환경부'))).toEqual({
      ok: false, blockedBy: '충전기 수령 완료',
    });
  });

  it('연동에서 앞으로 갈 수 있는 칸에 건너뛴 칸이 없다', () => {
    const ok = entryOkOf(notified, ctxOf('기설치 연동'));
    expect(ok).not.toContain('충전기 발주');
    expect(ok).not.toContain('충전기 수령');
    expect(ok).toContain('착공');
  });
});

/**
 * 건너뛴 칸으로는 어느 길로도 못 들어간다 — 검증 2차에서 나온 문들.
 *
 * 화면이 그 칸을 안 내밀게 고쳐도(nextStepOf·entryOkOf) 저장소를 직접 부르는 길이
 * 남아 있었다. canEnter 가 「사이에 검사할 칸이 없다」는 이유로 조용히 통과시켰다 —
 * 판정하는 곳에서 닫아야 모든 길이 닫힌다.
 */
describe('기설치 연동은 건너뛴 칸에 못 들어간다', () => {
  const LINK = { subsidized: false, powerType: '모자분리' as const, bizType: '기설치 연동' as const, cpo: null };
  const notified = P({
    status: '행위신고', notifyRequiredAt: 'd', notifyDate: 'd', notifyDoneAt: 'd',
    docs: [doc('notify')],
  });

  it.each(['충전기 발주', '충전기 수령'] as const)('%s 는 목표가 될 수 없다', (skipped) => {
    const r = canEnter(skipped, notified, LINK);
    expect(r.ok).toBe(false);
    expect((r as { blockedBy: string }).blockedBy).toContain('지나지 않는 단계');
  });

  it('앞으로 갈 수 있는 칸에도, 다음 칸에도 안 나온다', () => {
    expect(entryOkOf(notified, LINK)).not.toContain('충전기 발주');
    expect(nextStatusOf('행위신고', LINK)).toBe('착공');
  });

  it('표준 흐름은 그 둘을 정상으로 지난다 — 문이 잘못 닫히지 않았다', () => {
    const ENVC = { subsidized: true, powerType: '모자분리' as const, bizType: '환경부' as const, cpo: null };
    const ready = P({ status: '행위신고', envApprovalDate: 'd', notifyDoneAt: 'd' });
    expect(canEnter('충전기 발주', ready, ENVC)).toEqual({ ok: true });
  });
});

/**
 * 2차 검증에서 나온 회귀들 — ★내가 만든 것이라 여기 못 박는다.★
 *
 * 흐름 갈래를 넣으며 두 자리가 조용히 죽었다. 시험 389개가 다 통과했는데도 그랬다:
 * 저장소가 부르는 배치(목표 === 서 있는 칸, CHECK_AT 에 없는 필드)를 아무도 안 물었다.
 */
describe('체크를 풀면 물러난다 — canEnter 로 물으면 안 되는 자리', () => {
  const ENVC = { subsidized: true, powerType: '모자분리' as const, bizType: '환경부' as const, cpo: null };

  /*
   * ★canEnter 는 서 있는 칸을 목표로 주면 늘 ok 다★ — 「지금 서 있는 자리까지는 지난
   * 것으로 친다」(to <= from 즉시 ok). retreatAfterUncheck 가 그것으로 물었더니 문이
   * 늘 열려 한 번도 물러나지 않았다. 물어야 할 것은 그 칸의 게이트다.
   */
  it('canEnter 는 서 있는 칸을 늘 통과시킨다 — 되돌림 판정에 쓸 수 없다', () => {
    const bare = P({ status: '충전기 발주' });                  // 조건이 하나도 안 찬 현장
    expect(canEnter('충전기 발주', bare, ENVC)).toEqual({ ok: true });
    /* 그런데 그 칸의 게이트는 실제로 막고 있다 — 되돌림은 이것을 봐야 한다 */
    expect(STATUS_GATES['충전기 발주']?.(bare, ENVC).map((b) => b.label))
      .toEqual(['기후부 승인일 (한백 입력)', '행위신고 대상 여부']);
  });

  it('선언을 풀면 그 칸의 게이트가 다시 막는다 — 물러날 근거가 생긴다', () => {
    const opened = P({ status: '충전기 발주', envApprovalDate: 'd', notifyDoneAt: 'd' });
    expect(STATUS_GATES['충전기 발주']?.(opened, ENVC)).toEqual([]);        // 찍힌 동안은 안 막는다
    const undone = { ...opened, notifyDoneAt: null } as never;
    expect(STATUS_GATES['충전기 발주']?.(undone, ENVC).map((b) => b.label))
      .toEqual(['행위신고 대상 여부']);                                      // 풀면 막는다
  });

  /*
   * checkStepWindow 가 「선언이 사는 칸」을 CHECK_AT 으로만 재면, 칸을 닫지 않는 선언
   * (completionSubmitAt)은 키가 없어 창 검사가 통째로 사라진다 — 시공사가 착공에서
   * 준공서류 제출 완료를 찍을 수 있게 되고, 그 선언이 한백의 준공 승인 단추를 연다.
   */
  it('★칸을 닫지 않는 선언에도 사는 칸이 있다★ — CHECK_HOME 이 그것을 담는다', () => {
    expect(CHECK_AT).not.toHaveProperty('completionSubmitAt');
    expect(CHECK_HOME.completionSubmitAt).toBe('준공서류 접수/검토');
    /* 칸을 닫는 선언들은 두 지도가 같은 답을 준다 */
    for (const [f, at] of Object.entries(CHECK_AT)) {
      expect(CHECK_HOME[f as keyof typeof CHECK_HOME]).toBe(at);
    }
  });

  it('안 지나는 칸은 뒤로도 목표가 될 수 없다', () => {
    const LINK = { subsidized: false, powerType: '모자분리' as const, bizType: '기설치 연동' as const, cpo: null };
    /* 뒤로 가는 길(to < from)에서도 막혀야 한다 — 전에는 to<=from 단축이 먼저 걸렸다 */
    const late = P({ status: '준공서류 접수/검토' });
    expect(canEnter('충전기 수령', late, LINK).ok).toBe(false);
  });
});

/**
 * 준공보완은 앞으로 가는 길에 없다 — ★반려로만 들어가는 갈래★
 * (한백 확인 2026-09-08 「준공서류 접수/검토에서 반려된 준공보완이야.
 *  준공서류가 다 완료되어야만 준공완료로 넘어가」).
 */
describe('준공보완은 갈래지 걸음이 아니다', () => {
  const ENVC = { subsidized: true, powerType: '모자분리' as const, bizType: '환경부' as const, cpo: null };

  it('접수/검토의 다음은 준공완료다 — 준공보완을 건너뛴다', () => {
    expect(nextStatusOf('준공서류 접수/검토', ENVC)).toBe('준공완료');
    expect(prevStatusOf('준공완료', ENVC)).toBe('준공서류 접수/검토');
  });

  it('준공보완에 서 있으면 나가는 길이 있다 — 갈래도 빠져나와야 한다', () => {
    expect(nextStatusOf('준공보완', ENVC)).toBe('준공완료');
    expect(prevStatusOf('준공보완', ENVC)).toBe('준공서류 접수/검토');
  });

  it('★막는 이유가 준공서류다★ — 반려 칸의 조건이 길을 막는 것처럼 보이면 안 된다', () => {
    const atReview = P({ status: '준공서류 접수/검토' });
    const r = canEnter('준공완료', atReview, ENVC);
    expect(r.ok).toBe(false);
    const why = (r as { blockedBy: string }).blockedBy;
    expect(why).toContain('운영사별 준공도서 엑셀파일');                   // 준공완료의 조건
    expect(why).not.toContain('개통 완료 선언');           // 준공보완의 조건이 아니다
  });

  it('반려로는 들어갈 수 있다 — 갈래를 목표로 주면 그 게이트를 묻는다', () => {
    const ok = P({ status: '준공서류 접수/검토', commDoneDate: 'd', openDoneAt: 'd' });
    expect(canEnter('준공보완', ok, ENVC)).toEqual({ ok: true });
    expect(canEnter('준공보완', P({ status: '준공서류 접수/검토' }), ENVC).ok).toBe(false);
  });
});

/* SK일렉링크는 준공서류에 「운영시작확인서 (프로모션)」이 하나 더 있다 (한백 지시 2026-09-08) */
describe('준공서류 — SK일렉링크는 운영시작확인서 (프로모션)까지', () => {
  const SK: GateContext = { subsidized: false, powerType: '모자분리', bizType: '자체투자', cpo: 'SK일렉링크' };
  const ALL = ['safety', 'useInspect', 'asBuilt'];
  it('다른 서류가 다 와도 그것이 없으면 못 넘긴다', () => {
    const p = P({ status: '준공서류 접수/검토', docs: ALL.map(doc) });
    expect(advanceBlockers('준공완료', 'completionSubmitAt', p, SK)).toEqual(['운영시작확인서 (프로모션)']);
  });
  it('오면 열린다', () => {
    const p = P({ status: '준공서류 접수/검토', docs: [...ALL, 'promoStart'].map(doc) });
    expect(advanceBlockers('준공완료', 'completionSubmitAt', p, SK)).toEqual([]);
  });
  it('SK 가 아니면 묻지 않는다', () => {
    const p = P({ status: '준공서류 접수/검토', docs: ALL.map(doc) });
    expect(advanceBlockers('준공완료', 'completionSubmitAt', p, SELF)).toEqual([]);
  });
});

/*
 * ★한백은 준공서류 제출 완료를 서류가 덜 와도 찍는다★ (한백 지시 2026-09-14).
 * 그 선언은 단계를 옮기지 않는다 — 한백 자신의 검토 판정을 여는 자리다. 나머지 선언은
 * 지급 트리거라 그대로 막고(감사 2026-09-04 H2), 준공완료로 가는 문도 그대로다.
 */
describe('mayForceDeclaration — 강행은 준공서류 제출 완료 하나뿐', () => {
  it('한백은 준공서류 제출 완료를 강행할 수 있다', () => {
    expect(mayForceDeclaration('completionSubmitAt', 'admin')).toBe(true);
  });

  it('시공사·영업사·턴키·열람전용은 못 한다 — 안 내고 「냈다」고 말하면 선언이 뜻을 잃는다', () => {
    for (const role of ['cons', 'sales', 'salesCons', 'viewer'] as const) {
      expect(mayForceDeclaration('completionSubmitAt', role)).toBe(false);
    }
  });

  it('지급 트리거 선언은 한백도 못 강행한다 — 사진도 착공일도 없이 돈이 열린다', () => {
    for (const f of ['installConfirmedAt', 'openDoneAt', 'chargerDoneAt', 'notifyDoneAt']) {
      expect(mayForceDeclaration(f, 'admin')).toBe(false);
    }
  });

  it('★강행해도 준공완료의 문은 그대로다★ — 거기서 같은 서류를 다시 묻는다', () => {
    const p = P({ status: '준공서류 접수/검토', docs: [], completionSubmitAt: '2026-09-15' });
    expect(advanceBlockers('준공완료', 'completionSubmitAt', p, ENV).length).toBeGreaterThan(0);
  });
});

/*
 * ★한백은 준공완료를 조건이 덜 차도 넘긴다★ (한백 지시 2026-09-15 「준공완료 해도
 * 어차피 취소 가능해」). 되돌리면 completeDoneAt 이 지워진다 — 그래서 여는 문이다.
 */
describe('mayForceStatus — 강행은 준공완료 하나뿐', () => {
  it('한백은 준공완료를 강행할 수 있다', () => {
    expect(mayForceStatus('준공완료', 'admin')).toBe(true);
  });

  it('협력사·열람전용은 못 한다', () => {
    for (const role of ['cons', 'sales', 'salesCons', 'viewer'] as const) {
      expect(mayForceStatus('준공완료', role)).toBe(false);
    }
  });

  it('앞 칸들은 한백도 못 강행한다 — 날짜도 선언도 없이 뒤 칸이 열린다', () => {
    for (const st of ['착공', '개통 및 통신확인', '준공서류 접수/검토', '충전기 수령'] as const) {
      expect(mayForceStatus(st, 'admin')).toBe(false);
    }
  });

  /* 판정은 열어 주되 「무엇이 덜 왔는지」는 그대로 센다 — 확인창이 그 수를 적는다 */
  it('강행해도 막는 것의 목록은 그대로 나온다', () => {
    const p = P({ status: '준공서류 접수/검토', docs: [], completionSubmitAt: '2026-09-15' });
    expect(canEnter('준공완료', p, ENV).ok).toBe(false);
    expect(advanceBlockers('준공완료', 'completionSubmitAt', p, ENV).length).toBeGreaterThan(0);
  });
});

describe('hasKepcoWork — 한전 외선공사 · 계량기 부설이 있는 현장', () => {
  it('한전불입이 들면 있다 · 모자분리만이면 없다 · 모르면 있다고 본다(칸을 숨기지 않는다)', () => {
    expect(hasKepcoWork('한전불입')).toBe(true);
    expect(hasKepcoWork('한전불입+모자분리')).toBe(true);
    expect(hasKepcoWork('모자분리')).toBe(false);
    expect(hasKepcoWork(null)).toBe(true);
  });
});


/**
 * 기후부 승인 — 「계약서 제출」과 「행위신고」 사이의 칸 (한백 지시 2026-11-17).
 *
 * 들어오는 조건은 환경부 승인일 하나고, 받을 승인이 없는 사업구분(자체투자·기설치 연동)은 그 칸을 안 지난다.
 * 운영의 행위신고 30건 중 환경부 사업 17건이 전부 승인일이 있었다 — 그 사실을 문으로 세운 것이다.
 */
describe('기후부 승인 — 기후부 승인일이 있어야 서고, 그 뒤가 행위신고다', () => {
  const at = (o: Record<string, unknown> = {}) => P({ status: '계약서 제출', ...o });

  it('계약서 제출 다음이 사업구분으로 갈린다', () => {
    expect(nextStatusOf('계약서 제출', { bizType: '환경부' })).toBe('기후부 승인');
    expect(nextStatusOf('계약서 제출', { bizType: null })).toBe('기후부 승인'); // 모르면 환경부로 본다(subsidized)
    expect(nextStatusOf('계약서 제출', { bizType: '자체투자' })).toBe('행위신고');
    expect(nextStatusOf('계약서 제출', { bizType: '기설치 연동' })).toBe('행위신고');
  });

  it('행위신고의 앞 칸도 갈린다 — 되돌리면 지나온 칸으로 간다', () => {
    expect(prevStatusOf('행위신고', { bizType: '환경부' })).toBe('기후부 승인');
    expect(prevStatusOf('행위신고', { bizType: '자체투자' })).toBe('계약서 제출');
    expect(prevStatusOf('기후부 승인', { bizType: '환경부' })).toBe('계약서 제출');
  });

  it('승인일이 없으면 못 선다 — 있으면 선다', () => {
    expect(canEnter('기후부 승인', at(), ENV)).toEqual({ ok: false, blockedBy: '기후부 승인일 (한백 입력)' });
    expect(canEnter('기후부 승인', at({ envApprovalDate: '2026-11-10' }), ENV)).toEqual({ ok: true });
  });

  it('★승인 없이 행위신고로 건너뛸 수 없다★ — 지나는 칸의 조건을 다 묻는다', () => {
    expect(canEnter('행위신고', at(), ENV)).toEqual({ ok: false, blockedBy: '기후부 승인일 (한백 입력)' });
    expect(canEnter('행위신고', at({ envApprovalDate: '2026-11-10' }), ENV)).toEqual({ ok: true });
  });

  it('자체투자는 승인 없이 행위신고로 간다 — 그 칸이 길에 없다', () => {
    expect(canEnter('행위신고', at(), SELF)).toEqual({ ok: true });
    expect(canEnter('기후부 승인', at({ envApprovalDate: '2026-11-10' }), SELF).ok).toBe(false); // 안 지나는 칸
    expect(entryOkOf(at(), SELF)).not.toContain('기후부 승인');
  });

  it('이미 행위신고에 선 현장은 그대로다 — 지나온 자리는 다시 묻지 않는다', () => {
    expect(canEnter('행위신고', P({ status: '행위신고' }), ENV)).toEqual({ ok: true });
    // 발주의 승인일 조건은 남는다 — 이 칸이 생기기 전에 넘어온 현장이 있을 수 있다
    expect(canEnter('충전기 발주', P({ status: '행위신고', notifySkippedAt: 'd' }), ENV).ok).toBe(false);
  });

  it('승인이 난 칸은 한백 차례다 — 시공으로 넘기는 것은 한백이 한다', () => {
    expect(COURT_AFTER_STATUS['계약서 제출']).toBe('운영사');
    expect(COURT_AFTER_STATUS['기후부 승인']).toBe('한백');
  });

  it('옛 이름으로 저장된 값은 지금 이름으로 읽는다 — 공정 맨 앞으로 튕기지 않는다', () => {
    expect(asProcessStatus('운영사 계약서 제출')).toBe('계약서 제출');
    expect(asProcessStatus('기후부 승인')).toBe('기후부 승인');
    expect(asProcessStatus('없는 칸')).toBe('계약완료');
  });
});

/**
 * 승인 취소 — 잘못 넣은 환경부 승인일을 지울 수 있나 (한백 지시 2026-11-17).
 * 그 날짜가 연 것(뒤 단계 · 기성 차수)이 이미 움직였으면 그쪽을 먼저 되돌려야 한다.
 */
describe('approvalCancelBlock — 승인일을 지울 수 있나', () => {
  const step = (state: string, trigger = '환경부 승인', no = 1) => ({ no, trigger, state });

  it('기후부 승인까지는 지울 수 있다 — 거기 서 있으면 저장소가 계약서 제출로 되돌린다', () => {
    for (const cur of ['계약완료', '계약서 제출', '기후부 승인'] as const) {
      expect(approvalCancelBlock(cur, ENV, [step('open')]), cur).toBeNull();
    }
  });

  it('★행위신고 뒤로 간 현장은 못 지운다★ — 승인 없이 지나간 현장이 남는다', () => {
    expect(approvalCancelBlock('행위신고', ENV, [])).toMatch(/행위신고 까지 진행돼[\s\S]*기후부 승인 까지 먼저 되돌리세요/);
    expect(approvalCancelBlock('착공', ENV, [])).toMatch(/착공 까지 진행돼/);
  });

  it('자체투자는 어디서든 지운다 — 승인이 그 현장의 조건이 아니다', () => {
    expect(approvalCancelBlock('착공', SELF, [])).toBeNull();
  });

  it('★그 승인으로 연 기성을 청구·수금했으면 못 지운다★ — 조건 없는 청구가 남는다', () => {
    expect(approvalCancelBlock('기후부 승인', ENV, [step('claimed')])).toMatch(/1차\(기후부 승인\)를 이미 청구했습니다/);
    expect(approvalCancelBlock('기후부 승인', ENV, [step('collected', '환경부 승인', 2)]))
      .toMatch(/2차\(기후부 승인\)를 이미 수금했습니다/);
  });

  it('다른 트리거의 차수는 상관없다 — 착공으로 연 차수를 청구했어도 승인일은 지운다', () => {
    expect(approvalCancelBlock('기후부 승인', ENV, [step('claimed', '착공'), step('waiting')])).toBeNull();
  });
});

describe('손으로 옮기기 — 한백 · 협력사는 「기후부 승인 → 행위신고」 하나 (한백 2026-11-19)', () => {
  const site = { salesOrg: '에코일렉', gcOrg: '대상전력' };
  it('그 걸음만 협력사에게 열린다', () => {
    expect(partnerMayMove('기후부 승인', '행위신고')).toBe(true);
    expect(partnerMayMove('행위신고', '기후부 승인')).toBe(false);
    expect(partnerMayMove('계약서 제출', '기후부 승인')).toBe(false);
    expect(partnerMayMove('기후부 승인', '충전기 발주')).toBe(false);
    expect(partnerMayMove('행위신고', '충전기 발주')).toBe(false);
  });
  it('그 현장의 협력사(영업 · 시공 · 턴키)만 · 열람 전용은 없다 · 한백 관리자는 모든 걸음', () => {
    for (const [role, org] of [['sales', '에코일렉'], ['cons', '대상전력'], ['salesCons', ' 대상전력']] as const) {
      expect(mayMoveStatus({ role, org }, site, '기후부 승인', '행위신고'), `${role} ${org}`).toBe(true);
      expect(mayMoveStatus({ role, org }, site, '행위신고', '기후부 승인'), `${role} 되돌리기`).toBe(false);
    }
    expect(mayMoveStatus({ role: 'cons', org: '네이비인프라' }, site, '기후부 승인', '행위신고')).toBe(false);
    expect(mayMoveStatus({ role: 'cons', org: null }, site, '기후부 승인', '행위신고')).toBe(false);
    expect(mayMoveStatus({ role: 'viewer', org: null }, site, '기후부 승인', '행위신고')).toBe(false);
    expect(mayMoveStatus({ role: 'admin', org: null }, site, '행위신고', '기후부 승인')).toBe(true);
  });
});
