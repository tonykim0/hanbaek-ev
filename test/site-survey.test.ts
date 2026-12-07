/**
 * 실사관리 — 단계 · 차례 · 권한 · 막는 것 · 비용 내역 · 공사 단가 (lib/site-survey · lib/site-survey-costs).
 * 업체 이름 · 금액은 지어낸 것이다.
 */
import { describe, expect, it } from 'vitest';
import {
  canAssignGc, canContract, canEditRequest, canFail, canIntake, canRecord, canRemove, canReopen, canRequest, canSchedule, canSee,
  canUncontract, cleanRequest, cleanResult, EMPTY_EXISTING, installableOf, intakePrefillOf, isMyTurn, isResurvey, mandatoryOf, recognizedOf,
  recognizedText, requestBlocker, resultBlocker, stageOf, stageSince, surveyFilePathname, surveyIdOf, SURVEY_ID_RE, surveyTodoOf, turnOf,
  type RequestInput, type ResultInput, type SiteSurvey, type SurveyViewer,
} from '@/lib/site-survey';
import {
  BUILTIN_ITEMS, cleanCostLines, cleanCostRules, costPicks, costRulesBlocker, costRulesOf, lineAmount, linesTotal, wireName,
} from '@/lib/site-survey-costs';

const SALES = '가나영업';
const GC = '다라시공';

function survey(p: Partial<SiteSurvey> = {}): SiteSurvey {
  return {
    id: 'SV-2026-001',
    name: '가나아파트',
    address: '서울 중구 세종대로 1',
    addressDetail: null,
    parking: 500,
    existing: { fast: 0, slow: 2, billing: 5 },
    cpo: '플러그링크',
    bizType: '환경부',
    qty: 10,
    contactName: null,
    contactPhone: null,
    request: null,
    salesOrg: SALES,
    gcOrg: GC,
    requestedBy: 'u-sales',
    requestedAt: '2026-12-01T01:00:00.000Z',
    surveyDate: null,
    scheduledAt: null,
    surveyedAt: null,
    surveyedBy: null,
    result: null,
    powerType: null,
    extraWork: null,
    extraLines: [],
    materialLines: [],
    files: [],
    contractedAt: null,
    failedAt: null,
    failReason: null,
    reopenedAt: null,
    projectId: null,
    updatedAt: null,
    ...p,
  };
}

const admin: SurveyViewer = { role: 'admin', org: null };
const viewer: SurveyViewer = { role: 'viewer', org: null };
const sales: SurveyViewer = { role: 'sales', org: SALES };
const turnkeySales: SurveyViewer = { role: 'salesCons', org: SALES };
const gc: SurveyViewer = { role: 'cons', org: GC };
const stranger: SurveyViewer = { role: 'salesCons', org: '마바전기' };

const scheduled = { surveyDate: '2026-12-05', scheduledAt: '2026-12-02T00:00:00.000Z' };
const surveyed = { ...scheduled, surveyedAt: '2026-12-05T06:00:00.000Z', surveyedBy: 'u-gc', result: '설치 가능' as const, powerType: '모자분리' as const };

describe('단계는 한 일에서 셈한다', () => {
  it('요청 → 예정 → 완료 → 체결 → 접수 완료', () => {
    expect(stageOf(survey())).toBe('실사 요청');
    expect(stageOf(survey(scheduled))).toBe('실사 예정');
    expect(stageOf(survey(surveyed))).toBe('실사 완료');
    expect(stageOf(survey({ ...surveyed, contractedAt: '2026-12-06T00:00:00.000Z' }))).toBe('계약 체결 완료');
    expect(stageOf(survey({ ...surveyed, contractedAt: '2026-12-06T00:00:00.000Z', projectId: 'HB-2026-400' }))).toBe('접수 완료');
  });

  it('설치 불가는 보드 끝 · 실사 거부는 실사 완료 그대로', () => {
    expect(stageOf(survey({ ...surveyed, result: '설치 불가', powerType: null }))).toBe('설치 불가');
    expect(stageOf(survey({ ...surveyed, result: '실사 거부', powerType: null }))).toBe('실사 완료');
  });

  it('계약 실패는 체결보다 앞선다 — 닫힌 실사', () => {
    expect(stageOf(survey({ ...surveyed, contractedAt: '2026-12-06T00:00:00.000Z', failedAt: '2026-12-07T00:00:00.000Z' }))).toBe('계약 실패');
  });

  it('다시 진행한 실사는 닫혀 있던 날을 세지 않는다', () => {
    const s = survey({ ...surveyed, reopenedAt: '2026-12-20T00:00:00.000Z' });
    expect(stageSince(s)).toBe('2026-12-20T00:00:00.000Z');
  });
});

describe('차례', () => {
  it('시공팀이 없으면 한백이 고른다 · 있으면 시공팀이 일정', () => {
    expect(turnOf(survey({ gcOrg: null }))).toEqual({ who: '한백', what: '시공팀 지정' });
    expect(turnOf(survey())).toEqual({ who: '시공팀', what: '실사 일정 잡기' });
    expect(turnOf(survey(scheduled))).toEqual({ who: '시공팀', what: '실사 결과 올리기' });
  });

  it('실사 완료 뒤는 영업사 — 거부면 재실사 협의', () => {
    expect(turnOf(survey(surveyed))?.what).toBe('계약 체결 알리기');
    expect(turnOf(survey({ ...surveyed, result: '실사 거부', powerType: null }))?.what).toBe('재실사 협의');
  });

  it('끝난 · 멈춘 실사는 차례가 없다', () => {
    expect(turnOf(survey({ ...surveyed, result: '설치 불가', powerType: null }))).toBeNull();
    expect(turnOf(survey({ ...surveyed, projectId: 'HB-2026-400', contractedAt: '2026-12-06T00:00:00.000Z' }))).toBeNull();
  });

  it('내 차례 — 한백은 시공팀 지정만, 협력사는 제 쪽 일만', () => {
    expect(isMyTurn(admin, survey({ gcOrg: null }))).toBe(true);
    expect(isMyTurn(admin, survey())).toBe(false);
    expect(isMyTurn(gc, survey())).toBe(true);
    expect(isMyTurn(sales, survey())).toBe(false);
    expect(isMyTurn(sales, survey(surveyed))).toBe(true);
    expect(isMyTurn(gc, survey(surveyed))).toBe(false);
  });

  it('할 일(사이드바 「실사관리」의 수) — 협력사는 제 쪽 차례를 센다 (2026-12-07 「내 차례 수」)', () => {
    const kind = (v: SurveyViewer, s: SiteSurvey) => surveyTodoOf(v, s)?.kind ?? null;
    const contracted = { ...surveyed, contractedAt: '2026-12-06T00:00:00.000Z' };
    const refused = { ...surveyed, result: '실사 거부' as const, powerType: null };
    // 시공팀 쪽 — 그 실사의 시공팀 소속(시공 · 턴키)
    expect(kind(gc, survey())).toBe('실사 일정 잡기');
    expect(kind(gc, survey(scheduled))).toBe('실사 결과 올리기');
    expect(kind({ role: 'salesCons', org: GC }, survey())).toBe('실사 일정 잡기');
    // 영업사 쪽 — 그 실사를 요청한 소속(영업 · 12-01 ~ 02 에 요청한 턴키)
    expect(kind(sales, survey(surveyed))).toBe('계약 체결 알리기');
    expect(kind(sales, survey(refused))).toBe('재실사 협의');
    expect(kind(sales, survey(contracted))).toBe('계약 접수하기');
    expect(kind(turnkeySales, survey(contracted))).toBe('계약 접수하기');
    // 남의 쪽 · 남의 실사 · 시공 계정의 영업사 쪽은 아니다
    expect(kind(sales, survey())).toBeNull();
    expect(kind(gc, survey(surveyed))).toBeNull();
    expect(kind(stranger, survey())).toBeNull();
    expect(kind({ role: 'cons', org: SALES }, survey(surveyed))).toBeNull();
    // 한백 — 관리자 · 열람 전용 둘 다 시공팀 지정만(협력사의 차례는 세지 않는다)
    expect(kind(admin, survey({ gcOrg: null }))).toBe('시공팀 지정');
    expect(kind(viewer, survey({ gcOrg: null }))).toBe('시공팀 지정');
    expect(kind(admin, survey())).toBeNull();
    expect(kind(viewer, survey(surveyed))).toBeNull();
    // 시공팀이 정해지기 전에는 협력사 누구의 차례도 아니다
    expect(kind(gc, survey({ gcOrg: null }))).toBeNull();
    expect(kind(sales, survey({ gcOrg: null }))).toBeNull();
    // 끝난 · 멈춘 실사는 누구의 할 일도 아니다
    for (const v of [admin, viewer, sales, gc]) {
      expect(kind(v, survey({ ...surveyed, result: '설치 불가', powerType: null }))).toBeNull();
      expect(kind(v, survey({ ...contracted, projectId: 'HB-2026-400' }))).toBeNull();
      expect(kind(v, survey({ ...surveyed, failedAt: '2026-12-07T00:00:00.000Z', failReason: '입대의 부결' }))).toBeNull();
    }
  });

  it('할 일 카드의 둘째 줄 — 시공팀 쪽은 요청한 영업사(결과는 실사일), 영업사 쪽은 시공팀 · 결과', () => {
    expect(surveyTodoOf(admin, survey({ gcOrg: null }))?.what).toBe(`${SALES} 요청`);
    expect(surveyTodoOf(gc, survey())?.what).toBe(`${SALES} 요청`);
    expect(surveyTodoOf(gc, survey(scheduled))?.what).toBe('실사 12월 5일(토)');
    expect(surveyTodoOf(sales, survey(surveyed))?.what).toBe(`${GC} · 설치 가능`);
  });
});

describe('권한', () => {
  it('보는 것 — 한백의 눈은 전부, 협력사는 영업사거나 시공팀일 때만', () => {
    expect(canSee(viewer, survey())).toBe(true);
    expect(canSee(sales, survey())).toBe(true);
    expect(canSee(gc, survey())).toBe(true);
    expect(canSee(stranger, survey())).toBe(false);
    expect(canSee({ role: 'cons', org: null }, survey({ gcOrg: null }))).toBe(false);
  });

  it('요청 — 영업 · 한백 관리자. ★턴키는 요청이 없다★(2026-12-02) · 시공만 · 열람 전용도 못 한다', () => {
    expect(canRequest('sales')).toBe(true);
    expect(canRequest('admin')).toBe(true);
    expect(canRequest('salesCons')).toBe(false);
    expect(canRequest('cons')).toBe(false);
    expect(canRequest('viewer')).toBe(false);
  });

  it('턴키는 요청하지 않아도 시공팀으로 배정된 실사를 맡고, 전에 요청한 실사의 영업사 쪽 일은 그대로 한다', () => {
    const assigned = survey({ salesOrg: '마바영업', gcOrg: SALES });
    expect(canSchedule(turnkeySales, assigned)).toBe(true);
    // 12-01 ~ 12-02 에 턴키가 요청한 실사 — 체결 · 접수는 제 손에 남는다(SALES_ROLES)
    expect(canContract(turnkeySales, survey({ ...surveyed, salesOrg: SALES }))).toBe(true);
  });

  it('요청 고치기 — 영업사는 결과 전까지, 한백은 체결 전까지', () => {
    expect(canEditRequest(sales, survey(scheduled))).toBe(true);
    expect(canEditRequest(sales, survey(surveyed))).toBe(false);
    expect(canEditRequest(admin, survey(surveyed))).toBe(true);
    expect(canEditRequest(admin, survey({ ...surveyed, contractedAt: '2026-12-06T00:00:00.000Z' }))).toBe(false);
    expect(canEditRequest(gc, survey())).toBe(false);
  });

  it('★시공팀은 한백이 배정한다★ — 한백 관리자만, 결과 전까지(일정이 잡혀도 바꾼다) · 영업 쪽은 요청한 영업사도 못 한다', () => {
    expect(canAssignGc(admin, survey({ gcOrg: null }))).toBe(true);
    expect(canAssignGc(admin, survey())).toBe(true);
    expect(canAssignGc(admin, survey(scheduled))).toBe(true);
    expect(canAssignGc(admin, survey(surveyed))).toBe(false);
    expect(canAssignGc(admin, survey({ failedAt: '2026-12-07T00:00:00.000Z', failReason: '입대의 부결' }))).toBe(false);
    expect(canAssignGc(viewer, survey({ gcOrg: null }))).toBe(false);
    // 요청한 영업사 · 턴키도 시공팀을 고르지 않는다(12-01 하루는 일정 전까지 골랐다)
    expect(canAssignGc(sales, survey({ gcOrg: null }))).toBe(false);
    expect(canAssignGc(sales, survey())).toBe(false);
    expect(canAssignGc(turnkeySales, survey({ gcOrg: null }))).toBe(false);
    expect(canAssignGc(stranger, survey())).toBe(false);
    expect(canAssignGc(gc, survey())).toBe(false);
  });

  it('일정 — 지정된 시공팀(시공 계정)만. 영업만 하는 계정은 같은 소속이어도 못 잡는다', () => {
    expect(canSchedule(gc, survey())).toBe(true);
    expect(canSchedule(gc, survey({ gcOrg: null }))).toBe(false);
    expect(canSchedule(sales, survey({ gcOrg: SALES }))).toBe(false);
    expect(canSchedule(turnkeySales, survey({ gcOrg: SALES }))).toBe(true);
    expect(canSchedule(gc, survey(surveyed))).toBe(false);
  });

  it('실사 거부 뒤에는 재실사 일정을 잡는다', () => {
    const refused = survey({ ...surveyed, result: '실사 거부', powerType: null });
    expect(canSchedule(gc, refused)).toBe(true);
    expect(isResurvey(refused)).toBe(true);
    expect(isResurvey(survey(surveyed))).toBe(false);
  });

  it('결과 — 일정이 잡힌 뒤 체결 전까지 시공팀', () => {
    expect(canRecord(gc, survey())).toBe(false);
    expect(canRecord(gc, survey(scheduled))).toBe(true);
    expect(canRecord(gc, survey(surveyed))).toBe(true);
    expect(canRecord(gc, survey({ ...surveyed, contractedAt: '2026-12-06T00:00:00.000Z' }))).toBe(false);
    expect(canRecord(sales, survey(scheduled))).toBe(false);
  });

  it('계약 체결 · 접수 — 영업사 쪽. 거부 · 불가는 체결 못 한다', () => {
    expect(canContract(sales, survey(surveyed))).toBe(true);
    expect(canContract(gc, survey(surveyed))).toBe(false);
    expect(canContract(sales, survey({ ...surveyed, result: '실사 거부', powerType: null }))).toBe(false);
    expect(canContract(sales, survey({ ...surveyed, result: '설치 불가', powerType: null }))).toBe(false);
    const contracted = survey({ ...surveyed, contractedAt: '2026-12-06T00:00:00.000Z' });
    expect(canIntake(sales, contracted)).toBe(true);
    expect(canIntake(sales, survey(surveyed))).toBe(false);
    expect(canIntake(gc, contracted)).toBe(false);
    expect(canIntake(sales, { ...contracted, projectId: 'HB-2026-400' })).toBe(false);
    expect(canUncontract(sales, contracted)).toBe(true);
    expect(canUncontract(sales, { ...contracted, projectId: 'HB-2026-400' })).toBe(false);
  });

  it('실패 · 다시 진행 · 지우기', () => {
    expect(canFail(sales, survey())).toBe(true);
    expect(canFail(sales, survey({ ...surveyed, result: '설치 불가', powerType: null }))).toBe(false);
    const failed = survey({ ...surveyed, failedAt: '2026-12-07T00:00:00.000Z', failReason: '입대의 부결' });
    expect(canFail(sales, failed)).toBe(false);
    expect(canReopen(sales, failed)).toBe(true);
    expect(canReopen(gc, failed)).toBe(false);
    expect(canRemove(sales, survey())).toBe(true);
    expect(canRemove(sales, survey(scheduled))).toBe(false);
    expect(canRemove(admin, survey(surveyed))).toBe(true);
    expect(canRemove(admin, survey({ projectId: 'HB-2026-400' }))).toBe(false);
  });

  it('열람 전용은 손이 없다', () => {
    const contracted = survey({ ...surveyed, contractedAt: '2026-12-06T00:00:00.000Z' });
    for (const can of [canEditRequest, canAssignGc, canSchedule, canRecord, canContract, canUncontract, canIntake, canFail, canReopen, canRemove]) {
      expect(can(viewer, survey())).toBe(false);
      expect(can(viewer, contracted)).toBe(false);
    }
  });
});

describe('요청', () => {
  const ok: RequestInput = {
    name: '가나아파트', address: '서울 중구 세종대로 1', addressDetail: null, parking: 300,
    existing: { fast: 0, slow: 0, billing: 0 }, cpo: '플러그링크', bizType: '환경부', qty: 6,
    contactName: null, contactPhone: null, request: null,
  };

  it('막는 것은 칸 차례대로 · 단추 이름', () => {
    expect(requestBlocker(ok)).toBeNull();
    expect(requestBlocker({ ...ok, name: ' ' })).toBe('현장명 미입력 — 요청 불가');
    expect(requestBlocker({ ...ok, parking: null })).toBe('주차면 수 미입력 — 요청 불가');
    expect(requestBlocker({ ...ok, existing: { ...EMPTY_EXISTING, fast: 0 } })).toBe('기설치 완속 · 과금형 미입력 — 요청 불가');
    expect(requestBlocker({ ...ok, cpo: null })).toBe('운영사 미선택 — 요청 불가');
    expect(requestBlocker({ ...ok, qty: null })).toBe('설치 희망 대수 미입력 — 요청 불가');
  });

  it('다듬기 — 모르는 운영사는 버리고 0 대수는 비운다 · 막히면 그 말로', () => {
    expect(() => cleanRequest({ ...ok, cpo: '모르는운영사' })).toThrow('운영사 미선택');
    expect(() => cleanRequest({ ...ok, qty: 0 })).toThrow('설치 희망 대수 미입력');
    const c = cleanRequest({ ...ok, name: '  가나아파트 ', parking: '1,200', existing: { fast: '0', slow: 3, billing: 0 } });
    expect(c.name).toBe('가나아파트');
    expect(c.parking).toBe(1200);
    expect(c.existing).toEqual({ fast: 0, slow: 3, billing: 0 });
  });
});

describe('설치 가능 대수 — 주차면의 2% · 5%에서 기설치 인정 대수를 뺀다', () => {
  it('과금형은 4기까지 묶어 1 (올림)', () => {
    expect(recognizedOf({ fast: 1, slow: 2, billing: 5 })?.total).toBe(1 + 2 + 2);
    expect(recognizedOf({ fast: 1, slow: null, billing: 0 })).toBeNull();
  });

  it('의무는 올림 · 0 밑으로 안 간다', () => {
    const r = installableOf(250, { fast: 0, slow: 2, billing: 4 });
    expect(r?.have).toBe(3);
    expect(r?.rows).toEqual([
      { pct: 2, due: 5, count: 2 },
      { pct: 5, due: 13, count: 10 },
    ]);
    expect(installableOf(100, { fast: 3, slow: 0, billing: 0 })?.rows[0].count).toBe(0);
    expect(installableOf(null, { fast: 0, slow: 0, billing: 0 })).toBeNull();
  });

  it('표는 아는 것부터 찬다 — 주차면만 있으면 의무 대수만(올리기 전 수도 같이)', () => {
    expect(mandatoryOf(520)).toEqual([
      { pct: 2, raw: 10.4, count: 11 },
      { pct: 5, raw: 26, count: 26 },
    ]);
    expect(mandatoryOf(null)).toBeNull();
    expect(mandatoryOf(0)).toBeNull();
    // 기설치가 비었으면 맨 밑 줄은 아직 — 의무 대수 줄만 선다
    expect(installableOf(520, { fast: 1, slow: null, billing: 0 })).toBeNull();
  });

  it('기설치 인정이 어디서 왔나 — 0 인 칸은 빼고 과금형은 몇 기로 쳤는지', () => {
    const k = (e: { fast: number; slow: number; billing: number }) => recognizedText(recognizedOf(e)!);
    expect(k({ fast: 1, slow: 2, billing: 5 })).toBe('급속 1 + 완속 2 + 과금형 5기 → 2');
    expect(k({ fast: 0, slow: 3, billing: 0 })).toBe('완속 3');
    expect(k({ fast: 0, slow: 0, billing: 4 })).toBe('과금형 4기 → 1');
    expect(k({ fast: 0, slow: 0, billing: 0 })).toBe('0');
  });
});

describe('결과', () => {
  const ok: ResultInput = { result: '설치 가능', powerType: '모자분리', extraWork: '', extraLines: [], materialLines: [] };

  it('막는 것 — 결과 · 전력인입 · 조건 · 줄 · 실사보고서', () => {
    expect(resultBlocker({ ...ok, result: null }, 0)).toBe('실사 결과 미선택 — 완료 불가');
    expect(resultBlocker(ok, 0)).toBeNull();
    expect(resultBlocker({ ...ok, powerType: null }, 0)).toBe('전력인입 미선택 — 완료 불가');
    expect(resultBlocker({ ...ok, result: '조건부 가능' }, 1)).toBe('조건 미입력 — 완료 불가');
    expect(resultBlocker({ ...ok, result: '조건부 가능', extraWork: '분전반 증설' }, 0)).toBe('조건부 가능 · 실사보고서 0장 — 완료 불가');
    expect(resultBlocker({ ...ok, result: '조건부 가능', extraWork: '분전반 증설' }, 1)).toBeNull();
    expect(resultBlocker({ ...ok, result: '설치 불가', powerType: null }, 0)).toBe('불가 사유 미입력 — 완료 불가');
    expect(resultBlocker({ ...ok, extraLines: [{ id: 'a', name: '분전반', qty: 1, unit: 0 }] }, 0)).toBe('분전반 단가 미입력 — 완료 불가');
    expect(resultBlocker({ ...ok, materialLines: [{ id: 'a', name: '', qty: 1, unit: 10 }] }, 0)).toBe('자재 품목 미입력 — 완료 불가');
  });

  it('실사 거부는 거부 사유만 — 숨은 비용 줄이 막지 않는다', () => {
    const refused: ResultInput = { result: '실사 거부', powerType: null, extraWork: '', extraLines: [{ id: 'a', name: '', qty: 0, unit: 0 }], materialLines: [] };
    expect(resultBlocker(refused, 0)).toBe('거부 사유 미입력 — 완료 불가');
    expect(resultBlocker({ ...refused, extraWork: '관리사무소 거부' }, 0)).toBeNull();
    const c = cleanResult({ ...refused, powerType: '모자분리', extraWork: '관리사무소 거부' });
    expect(c.powerType).toBeNull();
    expect(c.extraLines).toEqual([]);
  });

  it('설치 불가는 전력인입을 걷는다', () => {
    expect(cleanResult({ result: '설치 불가', powerType: '한전불입', extraWork: '부지 없음' }).powerType).toBeNull();
    expect(cleanResult({ result: '모르는 결과' }).result).toBeNull();
  });
});

describe('접수로 넘길 값', () => {
  it('실사가 아는 것만 — 주소는 상세까지 붙인다', () => {
    const p = intakePrefillOf(survey({ ...surveyed, addressDetail: '101동 앞', contactPhone: '010-0000-0000' }));
    expect(p).toMatchObject({ surveyId: 'SV-2026-001', addr: '서울 중구 세종대로 1 101동 앞', parkTotal: 500, powerType: '모자분리', qty: 10, salesOrg: SALES, gcOrg: GC });
  });
});

describe('번호 · 파일 자리', () => {
  it('SV-연도-순번', () => {
    expect(surveyIdOf(2026, 7)).toBe('SV-2026-007');
    expect(SURVEY_ID_RE.test('SV-2026-1234')).toBe(true);
    expect(SURVEY_ID_RE.test('HB-2026-001')).toBe(false);
  });

  it('그 실사의 폴더 밑 · 영문 이름', () => {
    const p = surveyFilePathname('SV-2026-001', '실사보고서 최종.PDF', new Date('2026-12-01T03:04:05Z'));
    expect(p).toMatch(/^site-surveys\/SV-2026-001\/20261201030405-[a-z0-9]+\.pdf$/);
  });
});

describe('비용 내역', () => {
  it('금액 = 수량 × 단가 (원 단위 반올림)', () => {
    expect(lineAmount({ qty: 12.5, unit: 3333 })).toBe(41663);
    expect(linesTotal([{ qty: 2, unit: 100 }, { qty: 1.5, unit: 1000 }])).toBe(1700);
  });

  it('줄 다듬기 — 모양이 틀린 줄은 값 0 으로 남긴다(조용히 버리지 않는다)', () => {
    const lines = cleanCostLines([{ id: 'a', name: ' 분전반 ', qty: 1.234, unit: 1000 }, { name: '볼라드', qty: -1, unit: 1.5 }]);
    expect(lines).toEqual([
      { id: 'a', name: '분전반', qty: 1.23, unit: 1000 },
      { id: 'l2', name: '볼라드', qty: 0, unit: 0 },
    ]);
    expect(cleanCostLines('x')).toEqual([]);
    expect(() => cleanCostLines(Array.from({ length: 41 }, () => ({})))).toThrow('40개까지');
  });
});

describe('공사 단가', () => {
  it('비어 있으면 처음부터 있는 품목만 · 단가 0', () => {
    const r = costRulesOf(null);
    expect(r.freeM).toBeNull();
    expect(r.items.map((x) => x.id)).toEqual(BUILTIN_ITEMS.map((x) => x.id));
    expect(r.items.every((x) => x.unit === 0)).toBe(true);
  });

  it('처음부터 있는 품목은 이름 · 단위를 못 바꾼다 · 모르는 굵기는 버린다', () => {
    const r = costRulesOf({
      freeM: 10,
      wire: { '6': 1000, '7': 999 },
      pipe: { '16': 500 },
      items: [{ id: 'panel', kind: 'material', name: '바꾼 이름', per: 'm', unit: 70000 }, { id: 'ci-x', kind: 'extra', name: '보도블럭', per: '㎡', unit: 30000 }],
    });
    expect(r.wire).toEqual({ '6': 1000 });
    expect(r.items.find((x) => x.id === 'panel')).toMatchObject({ name: '분전반', kind: 'extra', per: '개', unit: 70000 });
    expect(r.items.find((x) => x.id === 'ci-x')).toMatchObject({ name: '보도블럭', per: '㎡', unit: 30000 });
  });

  it('저장 전 — 이름 빈 품목 · 같은 이름은 거절', () => {
    expect(() => cleanCostRules({ items: [{ id: 'ci-a', kind: 'extra', name: '', per: '개', unit: 1 }] })).toThrow('이름이 빈 품목');
    expect(() => cleanCostRules({ items: [{ id: 'ci-a', kind: 'extra', name: '분전반', per: '개', unit: 1 }] })).toThrow('같은 이름의 품목이 둘');
    const rules = costRulesOf(null);
    expect(costRulesBlocker(rules)).toBeNull();
    expect(costRulesBlocker({ ...rules, items: [...rules.items, { id: 'ci-a', kind: 'extra', name: ' ', per: '개', unit: 0 }] })).toBe('품목 이름 미입력 — 저장 불가');
  });

  it('고를 것 — 공사는 배선 · 배관 초과분까지, 자재는 자재만', () => {
    const rules = costRulesOf({ freeM: 30, wire: { '25': 8000 } });
    const extra = costPicks('extra', rules);
    expect(extra.find((x) => x.key === 'w:25')).toMatchObject({ group: '배선 — 기본 30m 초과분', name: `배선 초과분 — ${wireName(25)}`, unit: 8000, per: 'm' });
    expect(extra.some((x) => x.key === 'i:stand')).toBe(false);
    const material = costPicks('material', rules);
    expect(material.map((x) => x.key)).toEqual(['i:stand', 'i:canopy', 'i:bollard']);
    expect(material[0].qty).toBe('site');
    expect(wireName(70)).toBe('0.6/1kv F-CV 1C×70㎟ (4ea)');
  });
});
