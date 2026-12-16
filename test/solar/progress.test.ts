/**
 * 태양광 현장의 진행 — 실사관리 · 시공관리 (2026-12-07 한백 「실사관리 / 계약관리 / 시공관리로 나눠줘 · 태양광 공정에 맞춰서」 → 2026-12-16
 * 계약관리를 실사관리에 합쳤다 · 보류).
 * 칸은 저장하지 않고 적힌 일에서 셈한다 · 일은 차례대로만 적힌다 · 손은 쪽마다(한백 · 실사 협력사 · 담당 협력사) — 화면과 저장소가
 * 같이 보는 판정이라 여기서 묶는다(저장소의 문은 test/db/solar-progress.test.ts).
 */
import { describe, expect, it } from 'vitest';
import {
  actionLabel, actionOf, boardOf, BUILD_BOARD, BUILD_STEPS, buildRowId, canAct, checkRowId, cleanDay, cleanKw, doneOf, EMPTY_PROGRESS, FILE_SLOT_LABEL,
  fileSlotOf, holdDue, isHeld, isMyTurn, platformLock, progressPatch, PROPOSAL_PRODUCTS, ROW_ID, sectionsOf, sidesOf, slotSide, stageOf, stageSince, SURVEY_BOARD, turnAnchorOf,
  turnOf, type ProgressSite, type SiteProgress,
} from '@/lib/solar/progress';
import { CHECK_ITEMS, type Checklist } from '@/lib/solar/checklist';

const TODAY = '2026-12-07';
const [PICK] = PROPOSAL_PRODUCTS;
const site = (p: Partial<ProgressSite> = {}): ProgressSite & { org: string | null; createdAt: string } => ({
  ...EMPTY_PROGRESS,
  kind: 'roof',
  org: '가협력사',
  createdAt: '2026-12-01T03:00:00.000Z',
  ...p,
});
// 체크리스트에 다 답한 모습(지붕형 — 항목 전부) — 처음 제안은 이것이 차야 한다(2026-12-10 · lib/solar/checklist)
const FULL: Checklist = Object.fromEntries(
  CHECK_ITEMS.map((i) => [i.key, { answer: i.options[0].label, note: i.options[0].note ? '메모' : null, by: 'test', at: '2026-12-05' }]),
);
// 상담 항목만 — 실사 전에 서류부터 채운 모습(같은 날 밤 · 남았으면 실사 전의 차례가 담당 협력사다)
const CONSULT: Checklist = Object.fromEntries(Object.entries(FULL).filter(([k]) => CHECK_ITEMS.find((i) => i.key === k)!.group === 'consult'));
// 차례대로 쌓은 현장 — 각 칸에 선 모습
const assigned = site({ surveyOrg: '나협력사', checklist: CONSULT });
const scheduled = site({ surveyOrg: '나협력사', surveyDate: '2026-12-10', checklist: CONSULT });
const surveyed = site({ ...scheduled, surveyedAt: '2026-12-05', surveyResult: '설치 가능', surveyKw: 98.5, checklist: FULL });
const proposed = site({ ...surveyed, partner: PICK.company, product: PICK.label, proposedAt: '2026-12-06' });
const contracted = site({ ...proposed, contractedAt: '2026-12-06', contractKw: 95 });
const handed = site({ ...contracted, handedAt: '2026-12-07' });
const apply = (s: ProgressSite, patch: Partial<SiteProgress>) => ({ ...s, ...patch });
// 지상형에 서는 항목만 다 답한 모습 — 지붕 다섯이 없다
const ROOF_ONLY = ['roofType', 'roof', 'structure', 'leak', 'rooftop'];
const groundOnly = (): Checklist => Object.fromEntries(Object.entries(FULL).filter(([k]) => !ROOF_ONLY.includes(k)));

describe('칸은 적힌 일에서 셈한다', () => {
  it('실사 — 상담 → 실사 예정 → 실사 완료 → 제안 대기 | 설치 불가 (2026-12-11 — 체크리스트가 칸을 가른다)', () => {
    expect(stageOf(site())).toBe('상담');
    // 실사 협력사를 배정해도 · 상담 체크리스트가 남아도 칸은 그대로 — 실사일을 잡아야 예정이다(상담 체크리스트는 실사를 막지 않는다)
    expect(stageOf(assigned)).toBe('상담');
    expect(stageOf({ ...assigned, checklist: {} })).toBe('상담');
    expect(stageOf(scheduled)).toBe('실사 예정');
    expect(stageOf({ ...scheduled, checklist: {} })).toBe('실사 예정');
    // 결과를 올렸고 체크리스트가 남음 — 실사 완료 · 다 참 — 제안 대기(제안 단추와 같은 판정)
    expect(stageOf({ ...surveyed, checklist: CONSULT })).toBe('실사 완료');
    expect(stageOf({ ...surveyed, checklist: {} })).toBe('실사 완료');
    expect(stageOf(surveyed)).toBe('제안 대기');
    expect(stageOf({ ...surveyed, surveyResult: '조건부 가능' })).toBe('제안 대기');
    // 지상형은 지붕 다섯이 없어도 다 찬 것이다 · 지붕형은 아니다
    expect(stageOf({ ...surveyed, kind: 'ground', checklist: groundOnly() })).toBe('제안 대기');
    expect(stageOf({ ...surveyed, checklist: groundOnly() })).toBe('실사 완료');
    // 설치 불가는 체크리스트와 상관없이 멈춘다
    expect(stageOf({ ...surveyed, surveyResult: '설치 불가', surveyKw: null })).toBe('설치 불가');
    expect(stageOf({ ...surveyed, checklist: {}, surveyResult: '설치 불가', surveyKw: null })).toBe('설치 불가');
  });

  it('계약 — 제안 → 계약 체결 → 사업자 접수 | 계약 실패', () => {
    expect(stageOf(proposed)).toBe('제안');
    expect(stageOf(contracted)).toBe('계약 체결');
    expect(stageOf(handed)).toBe('사업자 접수');
    expect(stageOf({ ...contracted, failedAt: TODAY, failReason: '고객 변심' })).toBe('계약 실패');
    expect(stageOf({ ...surveyed, failedAt: TODAY, failReason: '고객 변심' })).toBe('계약 실패');
  });

  it('시공 — 가장 뒤에 적힌 날짜의 칸', () => {
    let s: ProgressSite = handed;
    for (const step of BUILD_STEPS) {
      s = { ...s, [step.key]: TODAY };
      expect(stageOf(s)).toBe(step.stage);
    }
    expect(stageOf(s)).toBe('상업운전');
  });

  it('보드 둘 — 실사관리는 계약 체결까지(영업의 끝), 사업자 접수부터 시공관리 (2026-12-16 계약관리를 합쳤다)', () => {
    expect(SURVEY_BOARD).toEqual(['상담', '실사 예정', '실사 완료', '제안 대기', '제안', '계약 체결', '설치 불가', '계약 실패']);
    expect(BUILD_BOARD).toEqual(['사업자 접수', '발전사업허가', '계통 접수', '착공', '설치 완료', '사용전검사', '상업운전']);
    expect(boardOf('설치 불가')).toBe('survey');
    expect(boardOf('제안')).toBe('survey');
    expect(boardOf('계약 체결')).toBe('survey');
    expect(boardOf('계약 실패')).toBe('survey');
    expect(boardOf('사업자 접수')).toBe('build');
    expect(boardOf('착공')).toBe('build');
  });

  it('상세의 구역 — 실사 단계는 ① 상담 ② 실사만, ③ 계약은 실사 완료부터, ④ 시공은 사업자 접수부터 (2026-12-09)', () => {
    const none = { contract: false, build: false };
    expect(sectionsOf(site())).toEqual(none);
    expect(sectionsOf(assigned)).toEqual(none);
    expect(sectionsOf(scheduled)).toEqual(none);
    // 설치 불가는 계약으로 가지 않는다
    expect(sectionsOf({ ...surveyed, surveyResult: '설치 불가', surveyKw: null })).toEqual(none);
    // 실사 완료 · 제안 대기 — 다음 일 「제안」이 ③ 에 있다
    expect(sectionsOf({ ...surveyed, checklist: CONSULT })).toEqual({ contract: true, build: false });
    expect(sectionsOf(surveyed)).toEqual({ contract: true, build: false });
    expect(sectionsOf(proposed)).toEqual({ contract: true, build: false });
    expect(sectionsOf(contracted)).toEqual({ contract: true, build: false });
    expect(sectionsOf({ ...contracted, failedAt: TODAY, failReason: '고객 변심' })).toEqual({ contract: true, build: false });
    expect(sectionsOf(handed)).toEqual({ contract: true, build: true });
    expect(sectionsOf({ ...handed, permitAt: TODAY })).toEqual({ contract: true, build: true });
  });

  it('칸에 들어온 날 — 상담은 접수한 날(한국 날짜) · 실사 예정은 실사일 · 제안 대기는 체크리스트가 다 찬 날', () => {
    expect(stageSince(site())).toBe('2026-12-01');
    // 접수 시각은 한국 날짜로 — 한국 12월 11일 01:20 은 UTC 로 12월 10일이다(앞 열 자를 자르면 「1일 경과」)
    expect(stageSince({ ...site(), createdAt: '2026-12-10T16:20:00.000Z' })).toBe('2026-12-11');
    expect(stageSince(scheduled)).toBe('2026-12-10');
    expect(stageSince({ ...surveyed, checklist: CONSULT })).toBe('2026-12-05');
    // 제안 대기 — 결과일과 마지막 답 중 늦은 날(답의 시각도 한국 날짜로 — 12-08 16:00 UTC 는 12-09)
    expect(stageSince(surveyed)).toBe('2026-12-05');
    const late = { ...FULL, grid: { ...FULL.grid!, at: '2026-12-08T16:00:00.000Z' } };
    expect(stageSince({ ...surveyed, checklist: late })).toBe('2026-12-09');
    // 그 형태에 안 서는 항목의 답은 세지 않는다(지상형의 지붕 답)
    expect(stageSince({ ...surveyed, kind: 'ground', checklist: { ...groundOnly(), leak: { ...FULL.leak!, at: '2026-12-08T03:00:00.000Z' } } })).toBe('2026-12-05');
    expect(stageSince(handed)).toBe('2026-12-07');
    expect(stageSince({ ...handed, permitAt: '2026-12-07', gridAt: '2026-12-07' })).toBe('2026-12-07');
  });
});

describe('차례', () => {
  it('누가 무엇을 할 차례인가', () => {
    expect(turnOf(site())).toEqual({ who: 'hanbaek', what: '실사 협력사 배정' });
    expect(turnOf(assigned)).toEqual({ who: 'surveyor', what: '실사 일정 잡기' });
    expect(turnOf(scheduled)).toEqual({ who: 'surveyor', what: '실사 결과 올리기' });
    expect(turnOf(surveyed)).toEqual({ who: 'hanbaek', what: '제안 적기' });
    expect(turnOf({ ...surveyed, checklist: CONSULT })).toEqual({ who: 'surveyor', what: '실사 체크리스트 7개 채우기' });
    // 계약 · 시공 날짜는 당분간 한백이 적는다(2026-12-07) — 차례의 임자는 그 일의 손(ACTION_SIDE)이다
    expect(turnOf(proposed)).toEqual({ who: 'hanbaek', what: '계약 체결 적기' });
    expect(turnOf(contracted)).toEqual({ who: 'hanbaek', what: '사업자 접수 적기' });
    expect(turnOf(handed)).toEqual({ who: 'hanbaek', what: '발전사업허가일 적기' });
    expect(turnOf({ ...handed, permitAt: TODAY })).toEqual({ who: 'hanbaek', what: '계통 접수일(한전) 적기' });
  });

  it('차례의 자리 — 머리말의 「차례」가 내려갈 줄 (2026-12-10 · 체크리스트는 답이 빈 첫 항목)', () => {
    expect(turnAnchorOf(site())).toBe(ROW_ID.assign);
    expect(turnAnchorOf(assigned)).toBe(ROW_ID.schedule);
    expect(turnAnchorOf(scheduled)).toBe(ROW_ID.result);
    expect(turnAnchorOf(surveyed)).toBe(ROW_ID.propose);
    expect(turnAnchorOf(proposed)).toBe(ROW_ID.contract);
    expect(turnAnchorOf(contracted)).toBe(ROW_ID.handover);
    expect(turnAnchorOf(handed)).toBe(buildRowId('permitAt'));
    expect(turnAnchorOf({ ...handed, permitAt: TODAY })).toBe(buildRowId('gridAt'));
    const consult = CHECK_ITEMS.filter((i) => i.group === 'consult');
    expect(turnAnchorOf(site({ ...assigned, checklist: {} }))).toBe(checkRowId(consult[0].key));
    // 앞 항목에 답했으면 그다음 빈 항목
    const firstOnly = { [consult[0].key]: FULL[consult[0].key] };
    expect(turnAnchorOf(site({ ...assigned, checklist: firstOnly }))).toBe(checkRowId(consult[1].key));
    expect(turnAnchorOf(site({ ...surveyed, checklist: CONSULT }))).toBe(checkRowId(CHECK_ITEMS.find((i) => i.group === 'survey')!.key));
    expect(turnAnchorOf({ ...surveyed, surveyResult: '설치 불가' })).toBeNull();
  });

  it('끝난 · 멈춘 현장은 차례가 없다', () => {
    expect(turnOf({ ...surveyed, surveyResult: '설치 불가' })).toBeNull();
    expect(turnOf({ ...proposed, failedAt: TODAY, failReason: '사유' })).toBeNull();
    const done = BUILD_STEPS.reduce<ProgressSite>((s, step) => ({ ...s, [step.key]: TODAY }), handed);
    expect(turnOf(done)).toBeNull();
  });

  it('내 차례 — 한백 관리자는 한백의 차례만, 협력사는 제 쪽의 차례만, 열람 전용은 없다', () => {
    const admin = { role: 'admin' as const, org: null };
    const owner = { role: 'sales' as const, org: '가협력사' };
    const surveyor = { role: 'cons' as const, org: '나협력사' };
    const viewer = { role: 'viewer' as const, org: null };
    expect(isMyTurn(admin, site())).toBe(true);
    expect(isMyTurn(owner, site())).toBe(false);
    expect(isMyTurn(surveyor, assigned)).toBe(true);
    expect(isMyTurn(admin, assigned)).toBe(false);
    // 계약 체결 · 시공 날짜는 한백의 차례 — 담당 협력사의 차례로 칠하지 않는다
    expect(isMyTurn(admin, proposed)).toBe(true);
    expect(isMyTurn(owner, proposed)).toBe(false);
    expect(isMyTurn(surveyor, proposed)).toBe(false);
    expect(isMyTurn(admin, handed)).toBe(true);
    expect(isMyTurn(owner, handed)).toBe(false);
    expect(isMyTurn(viewer, site())).toBe(false);
  });
});

describe('손은 쪽마다다', () => {
  const s = { org: '가협력사', surveyOrg: '나협력사' };
  const admin = { role: 'admin' as const, org: null };
  const owner = { role: 'salesCons' as const, org: '가협력사' };
  const surveyor = { role: 'cons' as const, org: '나협력사' };
  const stranger = { role: 'cons' as const, org: '다협력사' };
  const viewer = { role: 'viewer' as const, org: null };

  it('맡은 쪽 — 한백 관리자는 둘 다, 협력사는 소속으로', () => {
    expect(sidesOf(admin, s)).toEqual({ admin: true, owner: true, surveyor: true });
    expect(sidesOf(owner, s)).toEqual({ admin: false, owner: true, surveyor: false });
    expect(sidesOf(surveyor, s)).toEqual({ admin: false, owner: false, surveyor: true });
    expect(sidesOf(stranger, s)).toEqual({ admin: false, owner: false, surveyor: false });
    // 실사 협력사가 비었으면 소속 없는 계정이 실사 쪽이 되지 않는다
    expect(sidesOf({ role: 'cons', org: null }, { org: '가협력사', surveyOrg: null }).surveyor).toBe(false);
  });

  it('배정 · 제안 · 계약 · 실패 · 사업자 접수 · 시공 날짜는 한백만 · 실사 일정 · 결과는 실사 협력사(2026-12-07 「일단 한백이 적는거로」)', () => {
    for (const a of ['assign', 'propose', 'contract', 'fail', 'handover', 'build'] as const) {
      expect([canAct(admin, s, a), canAct(owner, s, a), canAct(surveyor, s, a)]).toEqual([true, false, false]);
    }
    for (const a of ['schedule', 'result'] as const) {
      expect([canAct(admin, s, a), canAct(owner, s, a), canAct(surveyor, s, a)]).toEqual([true, false, true]);
    }
    // 보류 — 담당 협력사(영업을 이어가는 쪽)와 한백 관리자 (2026-12-16)
    expect([canAct(admin, s, 'hold'), canAct(owner, s, 'hold'), canAct(surveyor, s, 'hold')]).toEqual([true, true, false]);
    for (const a of ['assign', 'schedule', 'result', 'propose', 'contract', 'fail', 'handover', 'build', 'hold'] as const) {
      expect(canAct(viewer, s, a)).toBe(false);
      expect(canAct(stranger, s, a)).toBe(false);
    }
  });

  it('파일 자리 — 실사보고서는 실사 쪽, 나머지는 담당 쪽 · 자리 없는 옛 파일은 상담 첨부', () => {
    expect(slotSide('survey')).toBe('surveyor');
    expect(slotSide('consult')).toBe('owner');
    expect(slotSide('contract')).toBe('owner');
    expect(slotSide('build')).toBe('owner');
    expect(fileSlotOf(undefined)).toBe('consult');
    expect(fileSlotOf('contract')).toBe('contract');
    expect(fileSlotOf('../etc')).toBe('consult');
  });
});

describe('일은 차례대로만 적힌다 (progressPatch)', () => {
  it('배정 — 바꾸면 잡힌 실사일이 걷히고, 같은 협력사면 바꿀 것이 없다 · 결과 뒤에는 못 바꾼다', () => {
    expect(progressPatch(site(), { action: 'assign', org: '나협력사' }, TODAY)).toEqual({ surveyOrg: '나협력사', surveyDate: null });
    expect(progressPatch(scheduled, { action: 'assign', org: '나협력사' }, TODAY)).toEqual({});
    expect(progressPatch(scheduled, { action: 'assign', org: '다협력사' }, TODAY)).toEqual({ surveyOrg: '다협력사', surveyDate: null });
    expect(progressPatch(scheduled, { action: 'assign', org: null }, TODAY)).toEqual({ surveyOrg: null, surveyDate: null });
    expect(() => progressPatch(surveyed, { action: 'assign', org: '다협력사' }, TODAY)).toThrow('결과를 먼저 무릅니다');
  });

  it('실사일 — 배정 뒤에만 · 앞날도 된다(잡는 날) · 무르기', () => {
    expect(() => progressPatch(site(), { action: 'schedule', date: '2026-12-10' }, TODAY)).toThrow('배정 전');
    expect(progressPatch(assigned, { action: 'schedule', date: '2026-12-20' }, TODAY)).toEqual({ surveyDate: '2026-12-20' });
    expect(progressPatch(scheduled, { action: 'schedule', date: null }, TODAY)).toEqual({ surveyDate: null });
    expect(() => progressPatch(assigned, { action: 'schedule', date: '2026-02-30' }, TODAY)).toThrow('날짜');
    expect(() => progressPatch(surveyed, { action: 'schedule', date: '2026-12-20' }, TODAY)).toThrow('결과를 먼저 무릅니다');
  });

  it('실사 결과 — 실사일 뒤에만 · 조건부 · 불가는 글이 필수 · 불가는 용량을 안 받는다 · 고쳐도 올린 날은 처음 그대로', () => {
    expect(() => progressPatch(assigned, { action: 'result', result: '설치 가능', kw: 10 }, TODAY)).toThrow('실사일을 잡기 전');
    expect(progressPatch(scheduled, { action: 'result', result: '설치 가능', kw: '1,200.44' as unknown as number }, TODAY)).toEqual({
      surveyedAt: TODAY, surveyResult: '설치 가능', surveyKw: 1200.4, surveyNote: null,
    });
    expect(() => progressPatch(scheduled, { action: 'result', result: '설치 가능', kw: null }, TODAY)).toThrow('실사 용량');
    expect(() => progressPatch(scheduled, { action: 'result', result: '조건부 가능', kw: 50 }, TODAY)).toThrow('조건');
    expect(() => progressPatch(scheduled, { action: 'result', result: '설치 불가' }, TODAY)).toThrow('사유');
    expect(progressPatch(scheduled, { action: 'result', result: '설치 불가', kw: 99, note: '지붕 노후' }, TODAY)).toEqual({
      surveyedAt: TODAY, surveyResult: '설치 불가', surveyKw: null, surveyNote: '지붕 노후',
    });
    expect(progressPatch(surveyed, { action: 'result', result: '조건부 가능', kw: 80, note: '방수 보강' }, '2026-12-09').surveyedAt).toBe('2026-12-05');
    expect(progressPatch(surveyed, { action: 'result', result: null }, TODAY)).toEqual({
      surveyedAt: null, surveyResult: null, surveyKw: null, surveyNote: null,
    });
  });

  it('실사 결과는 제안 · 계약 실패 뒤 잠긴다', () => {
    expect(() => progressPatch(proposed, { action: 'result', result: null }, TODAY)).toThrow('제안을 먼저 무릅니다');
    expect(() => progressPatch({ ...surveyed, failedAt: TODAY, failReason: '사유' }, { action: 'result', result: null }, TODAY)).toThrow('다시 진행');
  });

  it('제안 — 실사 완료 뒤 · 설치 불가는 안 된다 · 상품 목록의 것만 · 날짜를 안 주면 오늘', () => {
    expect(() => progressPatch(scheduled, { action: 'propose', partner: PICK.company, product: PICK.label }, TODAY)).toThrow('실사 완료 전');
    expect(() =>
      progressPatch({ ...surveyed, surveyResult: '설치 불가' }, { action: 'propose', partner: PICK.company, product: PICK.label }, TODAY),
    ).toThrow('설치 불가');
    expect(() => progressPatch(surveyed, { action: 'propose', partner: PICK.company, product: '없는 상품' }, TODAY)).toThrow('사업자 · 상품');
    expect(progressPatch(surveyed, { action: 'propose', partner: PICK.company, product: PICK.label }, TODAY)).toEqual({
      partner: PICK.company, product: PICK.label, proposedAt: TODAY,
    });
    expect(() => progressPatch(surveyed, { action: 'propose', partner: PICK.company, product: PICK.label, date: '2026-12-08' }, TODAY)).toThrow('오늘');
    // 무르기는 제안일만 — 사업자 · 상품은 진행 플랫폼(상담 때 적은 값)이라 남는다
    expect(progressPatch(proposed, { action: 'propose', partner: null }, TODAY)).toEqual({ proposedAt: null });
    expect(progressPatch(surveyed, { action: 'propose', partner: null }, TODAY)).toEqual({});
    expect(() => progressPatch(contracted, { action: 'propose', partner: null }, TODAY)).toThrow('먼저 무릅니다');
  });

  it('계약 체결 — 제안 뒤 · 계약 용량 필수 · 사업자 접수 뒤에는 못 무른다', () => {
    expect(() => progressPatch(surveyed, { action: 'contract', date: TODAY, kw: 90 }, TODAY)).toThrow('제안 전');
    expect(() => progressPatch(proposed, { action: 'contract', date: TODAY }, TODAY)).toThrow('계약 용량');
    expect(progressPatch(proposed, { action: 'contract', date: TODAY, kw: 90 }, TODAY)).toEqual({ contractedAt: TODAY, contractKw: 90 });
    expect(progressPatch(contracted, { action: 'contract', date: null }, TODAY)).toEqual({ contractedAt: null, contractKw: null });
    expect(() => progressPatch(handed, { action: 'contract', date: null }, TODAY)).toThrow('사업자 접수를 먼저');
  });

  it('계약 실패 — 실사 완료부터 사업자 접수 전까지 · 사유 필수 · 「다시 진행」이 무른다', () => {
    expect(() => progressPatch(scheduled, { action: 'fail', reason: '사유' }, TODAY)).toThrow('실사 완료부터');
    expect(() => progressPatch(surveyed, { action: 'fail', reason: '  ' }, TODAY)).toThrow('사유');
    expect(progressPatch(surveyed, { action: 'fail', reason: '고객 변심' }, TODAY)).toEqual({ failedAt: TODAY, failReason: '고객 변심' });
    expect(progressPatch(contracted, { action: 'fail', reason: '사업자 반려' }, TODAY)).toEqual({ failedAt: TODAY, failReason: '사업자 반려' });
    expect(() => progressPatch(handed, { action: 'fail', reason: '사유' }, TODAY)).toThrow('사업자 접수 뒤');
    const failed = { ...contracted, failedAt: TODAY, failReason: '사업자 반려' };
    expect(progressPatch(failed, { action: 'fail', reason: null }, TODAY)).toEqual({ failedAt: null, failReason: null });
    expect(progressPatch(contracted, { action: 'fail', reason: null }, TODAY)).toEqual({});
    // 닫힌 동안은 계약 · 사업자 접수를 못 적는다
    expect(() => progressPatch(failed, { action: 'contract', date: TODAY, kw: 10 }, TODAY)).toThrow('다시 진행');
    expect(() => progressPatch(failed, { action: 'handover', date: TODAY }, TODAY)).toThrow('다시 진행');
  });

  it('사업자 접수 — 계약 체결 뒤 · 발전사업허가가 적힌 채 못 무른다', () => {
    expect(() => progressPatch(proposed, { action: 'handover', date: TODAY }, TODAY)).toThrow('계약 체결 전');
    expect(progressPatch(contracted, { action: 'handover', date: TODAY }, TODAY)).toEqual({ handedAt: TODAY });
    expect(progressPatch(handed, { action: 'handover', date: null }, TODAY)).toEqual({ handedAt: null });
    expect(() => progressPatch({ ...handed, permitAt: TODAY }, { action: 'handover', date: null }, TODAY)).toThrow('발전사업허가일');
  });

  it('시공 날짜 — 앞 칸 없이 못 적고, 뒤 칸이 적힌 채 못 지운다', () => {
    expect(() => progressPatch(contracted, { action: 'build', key: 'permitAt', date: TODAY }, TODAY)).toThrow('사업자 접수일 전');
    expect(progressPatch(handed, { action: 'build', key: 'permitAt', date: TODAY }, TODAY)).toEqual({ permitAt: TODAY });
    expect(() => progressPatch(handed, { action: 'build', key: 'gridAt', date: TODAY }, TODAY)).toThrow('발전사업허가일 전');
    const permitted = apply(handed, { permitAt: TODAY, gridAt: TODAY });
    expect(() => progressPatch(permitted, { action: 'build', key: 'permitAt', date: null }, TODAY)).toThrow('계통 접수일(한전)');
    expect(progressPatch(permitted, { action: 'build', key: 'gridAt', date: null }, TODAY)).toEqual({ gridAt: null });
    expect(() => progressPatch(handed, { action: 'build', key: 'permitAt', date: '2027-01-01' }, TODAY)).toThrow('오늘');
  });
});

describe('보류 — 오래 쉬는 영업을 진행 중에서 내린다 (2026-12-16)', () => {
  const held = { ...proposed, heldAt: '2026-12-06', holdUntil: '2026-12-20', holdReason: '이사회 뒤 결정' };

  it('재접촉일(내일부터) · 사유가 있어야 건다 — 영업 중 칸만', () => {
    expect(progressPatch(proposed, { action: 'hold', until: '2026-12-20', reason: '이사회 뒤 결정' }, TODAY)).toEqual({
      heldAt: TODAY,
      holdUntil: '2026-12-20',
      holdReason: '이사회 뒤 결정',
    });
    expect(() => progressPatch(proposed, { action: 'hold', until: TODAY, reason: '사유' }, TODAY)).toThrow('내일부터');
    expect(() => progressPatch(proposed, { action: 'hold', until: '2026-12-06', reason: '사유' }, TODAY)).toThrow();
    expect(() => progressPatch(proposed, { action: 'hold', until: '2026-12-20', reason: '  ' }, TODAY)).toThrow('사유');
    expect(() => progressPatch(proposed, { action: 'hold', until: '2026-12-20', reason: 'x'.repeat(1001) }, TODAY)).toThrow();
    expect(() => progressPatch(contracted, { action: 'hold', until: '2026-12-20', reason: '사유' }, TODAY)).toThrow();
    expect(() => progressPatch(handed, { action: 'hold', until: '2026-12-20', reason: '사유' }, TODAY)).toThrow();
    expect(() => progressPatch(apply(surveyed, { surveyResult: '설치 불가' }), { action: 'hold', until: '2026-12-20', reason: '사유' }, TODAY)).toThrow();
    // 상담부터 건다 — 아직 배정 전이어도
    expect(progressPatch(site(), { action: 'hold', until: '2026-12-20', reason: '고객 부재' }, TODAY).heldAt).toBe(TODAY);
  });

  it('고쳐도 건 날은 처음 그대로 · 「다시 진행」(until null)이 셋을 비운다 · 안 걸린 현장의 풀기는 바꿀 것이 없다', () => {
    expect(progressPatch(held, { action: 'hold', until: '2027-01-05', reason: '새 사유' }, TODAY)).toEqual({
      heldAt: '2026-12-06',
      holdUntil: '2027-01-05',
      holdReason: '새 사유',
    });
    expect(progressPatch(held, { action: 'hold', until: null }, TODAY)).toEqual({ heldAt: null, holdUntil: null, holdReason: null });
    expect(progressPatch(proposed, { action: 'hold', until: null }, TODAY)).toEqual({});
  });

  it('일이 적히면 보류는 저절로 풀린다 — 무르는 일은 안 푼다', () => {
    const s = apply(assigned, { heldAt: '2026-12-06', holdUntil: '2026-12-20', holdReason: '고객 부재' });
    expect(progressPatch(s, { action: 'schedule', date: '2026-12-12' }, TODAY)).toMatchObject({ surveyDate: '2026-12-12', heldAt: null, holdUntil: null, holdReason: null });
    expect(progressPatch(held, { action: 'contract', date: TODAY, kw: 90 }, TODAY)).toMatchObject({ contractedAt: TODAY, heldAt: null });
    // 배정 취소(무르기)는 보류를 그대로 둔다
    expect(progressPatch(s, { action: 'assign', org: null }, TODAY)).not.toHaveProperty('heldAt');
  });

  it('보류는 칸이 아니다 — 단계는 그대로, 영업 중 칸에서만 보류다', () => {
    expect(stageOf(held)).toBe('제안');
    expect(isHeld(held)).toBe(true);
    expect(isHeld(proposed)).toBe(false);
    expect(isHeld(apply(contracted, { heldAt: '2026-12-06', holdUntil: '2026-12-20', holdReason: '옛' }))).toBe(false);
  });

  it('차례 — 재접촉일 전에는 아무의 차례도 아니고, 그날부터 담당 협력사가 「재접촉하기」', () => {
    expect(turnOf(held, '2026-12-19')).toBeNull();
    expect(turnAnchorOf(held, '2026-12-19')).toBeNull();
    expect(holdDue(held, '2026-12-19')).toBe(false);
    expect(holdDue(held, '2026-12-20')).toBe(true);
    expect(turnOf(held, '2026-12-20')).toEqual({ who: 'owner', what: '재접촉하기' });
    expect(turnAnchorOf(held, '2026-12-21')).toBe(ROW_ID.hold);
    const owner = { role: 'sales' as const, org: '가협력사' };
    const admin = { role: 'admin' as const, org: null };
    expect(isMyTurn(owner, held, '2026-12-20')).toBe(true);
    expect(isMyTurn(admin, held, '2026-12-20')).toBe(false);
    expect(isMyTurn(admin, held, '2026-12-19')).toBe(false);
  });

  it('받은 본문 · 감사 이름', () => {
    expect(actionOf({ action: 'hold', until: '2026-12-20', reason: '사유' })).toEqual({ action: 'hold', until: '2026-12-20', reason: '사유' });
    expect(actionOf({ action: 'hold', until: '' })).toEqual({ action: 'hold', until: null, reason: null });
    expect(actionLabel({ action: 'hold', until: '2026-12-20', reason: '사유' })).toBe('보류');
    expect(actionLabel({ action: 'hold', until: null })).toBe('보류 풀기');
  });
});

describe('받은 본문 → 일', () => {
  it('모르는 일 · 모르는 시공 칸은 던진다', () => {
    expect(() => actionOf({ action: 'drop' })).toThrow('무슨 일');
    expect(() => actionOf(null)).toThrow('무슨 일');
    expect(() => actionOf({ action: 'build', key: 'paidAt', date: TODAY })).toThrow('시공 칸');
  });

  it('빈 값 · 빈 글자는 null(무르기)', () => {
    expect(actionOf({ action: 'assign', org: '' })).toEqual({ action: 'assign', org: null });
    expect(actionOf({ action: 'schedule' })).toEqual({ action: 'schedule', date: null });
    expect(actionOf({ action: 'contract', date: TODAY, kw: 12 })).toEqual({ action: 'contract', date: TODAY, kw: 12 });
    expect(actionOf({ action: 'handover', date: TODAY, kw: 12 })).toEqual({ action: 'handover', date: TODAY });
    expect(actionOf({ action: 'build', key: 'gridAt', date: '' })).toEqual({ action: 'build', key: 'gridAt', date: null });
  });

  it('감사 기록의 일 이름 — 무른 것은 「취소」 · 「지움」 · 「다시 진행」', () => {
    expect(actionLabel({ action: 'assign', org: '나협력사' })).toBe('실사 협력사 배정');
    expect(actionLabel({ action: 'assign', org: null })).toBe('실사 협력사 지정 취소');
    expect(actionLabel({ action: 'fail', reason: null })).toBe('다시 진행');
    expect(actionLabel({ action: 'build', key: 'operatingAt', date: TODAY })).toBe('상업운전 개시일');
    expect(actionLabel({ action: 'build', key: 'operatingAt', date: null })).toBe('상업운전 개시일 지움');
  });
});

describe('체크리스트 — 그 형태에 서는 항목에 다 답해야 제안한다 (2026-12-10 · 2026-12-11 실사 일곱)', () => {
  const bare = site({ ...surveyed, checklist: {} });
  const consultOnly = site({
    ...surveyed,
    checklist: Object.fromEntries(Object.entries(FULL).filter(([k]) => CHECK_ITEMS.find((i) => i.key === k)!.group === 'consult')),
  });

  it('실사 완료의 차례는 답이 빈 쪽 — 상담(담당 협력사)이 먼저, 그다음 실사(실사 협력사), 다 차면 한백의 제안', () => {
    expect(turnOf(bare)).toEqual({ who: 'owner', what: '상담 체크리스트 12개 채우기' });
    expect(turnOf(consultOnly)).toEqual({ who: 'surveyor', what: '실사 체크리스트 7개 채우기' });
    // 지상형은 지붕 다섯이 없다 — 실사는 전기 둘
    expect(turnOf({ ...consultOnly, kind: 'ground' })).toEqual({ who: 'surveyor', what: '실사 체크리스트 2개 채우기' });
    expect(turnOf(surveyed)).toEqual({ who: 'hanbaek', what: '제안 적기' });
  });

  it('실사 전에 서류부터 — 상담이 남았으면 실사 협력사가 정해진 뒤 일정 · 결과보다 담당 협력사가 먼저 (2026-12-10 밤 「막지 않음 · 차례만」)', () => {
    // 배정 전에는 한백의 배정 — 담당 협력사는 그 사이에도 적는다
    expect(turnOf(site({ checklist: {} }))).toEqual({ who: 'hanbaek', what: '실사 협력사 배정' });
    expect(turnOf(site({ ...assigned, checklist: {} }))).toEqual({ who: 'owner', what: '상담 체크리스트 12개 채우기' });
    expect(turnOf(site({ ...scheduled, checklist: {} }))).toEqual({ who: 'owner', what: '상담 체크리스트 12개 채우기' });
    // 실사 항목(지붕 · 전기)은 현장에서 — 실사 전의 차례를 잡지 않는다
    expect(turnOf(site({ ...scheduled, checklist: CONSULT }))).toEqual({ who: 'surveyor', what: '실사 결과 올리기' });
    // 막지는 않는다 — 상담이 비어도 일정 · 결과를 적는다
    expect(progressPatch(site({ ...assigned, checklist: {} }), { action: 'schedule', date: '2026-12-12' }, TODAY)).toMatchObject({ surveyDate: '2026-12-12' });
    expect(progressPatch(site({ ...scheduled, checklist: {} }), { action: 'result', result: '설치 가능', kw: 50, note: null }, '2026-12-10')).toMatchObject({ surveyResult: '설치 가능' });
    expect(isMyTurn({ role: 'sales', org: '가협력사' }, bare)).toBe(true);
    expect(isMyTurn({ role: 'admin', org: null }, bare)).toBe(false);
  });

  it('처음 제안은 막고 남은 수를 말한다 · 이미 제안한 현장의 다시 제안(사업자 바꾸기)은 막지 않는다', () => {
    expect(() => progressPatch(bare, { action: 'propose', partner: PICK.company, product: PICK.label }, TODAY)).toThrow('체크리스트 19개 남음');
    expect(() => progressPatch(consultOnly, { action: 'propose', partner: PICK.company, product: PICK.label }, TODAY)).toThrow('체크리스트 7개 남음');
    expect(() => progressPatch({ ...consultOnly, kind: 'ground' }, { action: 'propose', partner: PICK.company, product: PICK.label }, TODAY)).toThrow(
      '체크리스트 2개 남음',
    );
    // 지상형은 지붕 다섯 없이 찬다
    const groundFull = Object.fromEntries(Object.entries(FULL).filter(([k]) => !CHECK_ITEMS.find((i) => i.key === k)!.kinds));
    expect(progressPatch(site({ ...surveyed, kind: 'ground', checklist: groundFull }), { action: 'propose', partner: PICK.company, product: PICK.label }, TODAY)).toMatchObject({
      proposedAt: TODAY,
    });
    // 체크리스트 전에 제안한 현장 — 사업자를 바꾸느라 막히지 않는다 · 무르기도 그대로
    const old = site({ ...bare, partner: PICK.company, product: PICK.label, proposedAt: '2026-12-06' });
    const [, OTHER] = PROPOSAL_PRODUCTS;
    expect(progressPatch(old, { action: 'propose', partner: OTHER.company, product: OTHER.label }, TODAY)).toMatchObject({ partner: OTHER.company });
    expect(progressPatch(old, { action: 'propose', partner: null }, TODAY)).toEqual({ proposedAt: null });
  });

  it('계약 자리의 이름은 「계약 서류」 — 계약서와 같이 내는 증빙도 거기 올린다(저장값은 contract 그대로)', () => {
    expect(FILE_SLOT_LABEL.contract).toBe('계약 서류');
  });
});

describe('진행 플랫폼 — 상담 때 적고 제안이 이어받는다 (2026-12-07)', () => {
  it('제안 전에는 상담 칸에서 고치고, 제안 뒤에는 제안에서만 — 그 까닭을 말한다', () => {
    const planned = site({ ...surveyed, partner: PICK.company, product: PICK.label });
    expect(platformLock(site())).toBeNull();
    expect(platformLock(planned)).toBeNull();
    expect(platformLock(proposed)).toBe('제안 뒤 — 제안에서 고침');
    expect(platformLock(contracted)).toBe('제안 뒤 — 제안에서 고침');
  });

  it('제안은 상담 때 적은 플랫폼을 바꿀 수 있다 — 고른 것이 현장의 플랫폼이 된다', () => {
    const [, OTHER] = PROPOSAL_PRODUCTS;
    const planned = { ...surveyed, partner: PICK.company, product: PICK.label };
    expect(progressPatch(planned, { action: 'propose', partner: OTHER.company, product: OTHER.label }, TODAY)).toEqual({
      partner: OTHER.company, product: OTHER.label, proposedAt: TODAY,
    });
  });
});

describe('값 다듬기', () => {
  it('날짜 — 없는 날 · 모양이 틀린 날을 막고, 한 일의 날은 오늘 뒤일 수 없다', () => {
    expect(cleanDay(' 2026-12-07 ', '계약일', TODAY)).toBe('2026-12-07');
    expect(() => cleanDay('2026-13-01', '계약일', TODAY)).toThrow('날짜');
    expect(() => cleanDay('2026-12-7', '계약일', TODAY)).toThrow('날짜');
    expect(() => cleanDay('2026-12-08', '계약일', TODAY)).toThrow('오늘');
    expect(cleanDay('2026-12-08', '실사일', TODAY, { future: true })).toBe('2026-12-08');
  });

  it('용량 — 0 보다 크고 소수 한 자리 · 쉼표 글자도 받는다', () => {
    expect(cleanKw(99.94, '계약 용량')).toBe(99.9);
    expect(cleanKw('1,000', '계약 용량')).toBe(1000);
    expect(() => cleanKw(0, '계약 용량')).toThrow('0 보다 큰');
    expect(() => cleanKw('abc', '계약 용량')).toThrow('0 보다 큰');
    expect(() => cleanKw(2_000_000, '계약 용량')).toThrow('너무 큽니다');
  });
});

describe('끝난 구간 — 현장 상세가 한 줄로 접는다 (doneOf · 2026-12-10)', () => {
  const consultOnly: Checklist = Object.fromEntries(Object.entries(FULL).filter(([k]) => CHECK_ITEMS.find((i) => i.key === k)?.group === 'consult'));
  it('① 상담 — 실사 협력사가 배정되고 상담 체크리스트가 다 찼을 때', () => {
    expect(doneOf(site()).consult).toBe(false);
    expect(doneOf(site({ checklist: consultOnly })).consult).toBe(false); // 아직 상담 칸(배정 전)
    expect(doneOf(apply(assigned, { checklist: {} })).consult).toBe(false); // 체크리스트가 남았다 — 그 구간에 할 일이 있다
    expect(doneOf(apply(assigned, { checklist: consultOnly })).consult).toBe(true);
  });
  it('② 실사 — 결과가 서고 실사 체크리스트가 다 찼을 때(설치 불가도 같다)', () => {
    expect(doneOf(scheduled).survey).toBe(false);
    expect(doneOf(apply(surveyed, { checklist: consultOnly })).survey).toBe(false);
    expect(doneOf(surveyed).survey).toBe(true);
    expect(doneOf(apply(surveyed, { surveyResult: '설치 불가' })).survey).toBe(true);
  });
  it('③ 계약은 사업자 접수, ④ 시공은 상업운전', () => {
    expect(doneOf(contracted)).toMatchObject({ consult: true, survey: true, contract: false, build: false });
    expect(doneOf(handed)).toMatchObject({ contract: true, build: false });
    expect(doneOf(apply(handed, { permitAt: '2026-12-07', operatingAt: '2026-12-07' })).build).toBe(true);
  });
});
