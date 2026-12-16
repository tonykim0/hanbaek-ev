/**
 * 태양광 파이프라인의 셈 · 진행 표의 줄 (2026-12-14 잠재물량 · 표 → 2026-12-16 영업 파이프라인 — 사용자 「실사관리 페이지를 사실상 파이프라인
 * 관리로 보고싶어 · 영업 파이프라인이 지속되고 이걸 클로징 하는게 목적」).
 * 현장 하나의 용량은 계약 → 실사 → 예상 중 가장 뒤에 정해진 것 · 용량이 없는 현장은 합에 넣지 않고 따로 센다. 실사관리 띠는 영업 중(상담 ~
 * 제안 · 보류 빼고) · 계약 체결(계약일 — 올해 · 이번 달) · 챙길 것(확인일 지남 · 30일 넘게 조용 · 재접촉일 지남), 칸 안은 다음 확인 → 조용한
 * 차례. 보드 카드 · 칸 머리 · 표 · 띠가 같은 셈을 본다. 값은 지어낸 것이다.
 */
import { describe, expect, it } from 'vitest';
import {
  buildBandOf, followOf, followOrder, kwSumOf, salesBandOf, SHOW_STAGES, showOf, siteKwOf, sumKw, touchOf, type Follow,
} from '@/lib/solar/pipeline';
import { CHECK_ITEMS, type Checklist } from '@/lib/solar/checklist';
import { EMPTY_PROGRESS, PROPOSAL_PRODUCTS, stageOf } from '@/lib/solar/progress';
import type { SolarSite } from '@/lib/solar/sites';
import { capacityOf } from '@/components/solar/progress-labels';
import { siteRowsOf } from '@/components/solar/site-rows';

const [PICK] = PROPOSAL_PRODUCTS;
const SHOW_OPEN = SHOW_STAGES.open;
const FULL: Checklist = Object.fromEntries(
  CHECK_ITEMS.map((i) => [i.key, { answer: i.options[0].label, note: i.options[0].note ? '메모' : null, by: 'test', at: '2026-12-05' }]),
);

let seq = 0;
const site = (p: Partial<SolarSite> = {}): SolarSite => ({
  ...EMPTY_PROGRESS,
  id: `SL-2026-${String(++seq).padStart(3, '0')}`,
  name: `가나 공장 ${seq}`,
  address: '어느 도 어느 시 가나동 1',
  kind: 'roof',
  customer: null,
  phone: null,
  org: '가협력사',
  createdBy: 'test',
  createdAt: '2026-12-01T03:00:00.000Z',
  updatedAt: null,
  files: [],
  review: null,
  expectedKw: null,
  ...p,
});

// 각 칸에 선 모습 — 상담부터 상업운전까지
const consult = site({ expectedKw: 100 });
const scheduled = site({ surveyOrg: '나협력사', surveyDate: '2026-12-10', expectedKw: 80 });
const ready = site({ surveyOrg: '나협력사', surveyDate: '2026-12-03', surveyedAt: '2026-12-04', surveyResult: '설치 가능', surveyKw: 95.5, expectedKw: 120, checklist: FULL });
const contracted = site({ ...ready, id: 'SL-2026-901', partner: PICK.company, product: PICK.label, proposedAt: '2026-12-05', contractedAt: '2026-12-06', contractKw: 90 });
const building = site({ ...contracted, id: 'SL-2026-902', handedAt: '2026-12-07', permitAt: '2026-12-08' });
const refused = site({ surveyOrg: '나협력사', surveyDate: '2026-12-03', surveyedAt: '2026-12-04', surveyResult: '설치 불가', surveyNote: '지붕 낡음', expectedKw: 300 });
const failed = site({ ...ready, id: 'SL-2026-903', failedAt: '2026-12-06', failReason: '고객 거절' });
const operating = site({ ...building, id: 'SL-2026-904', gridAt: '2026-12-08', startAt: '2026-12-09', installedAt: '2026-12-10', inspectedAt: '2026-12-11', operatingAt: '2026-12-12' });
const unknownKw = site();
const proposed = site({ ...ready, id: 'SL-2026-905', partner: PICK.company, product: PICK.label, proposedAt: '2026-12-05', expectedKw: 50, surveyKw: null });
const held = site({ ...proposed, id: 'SL-2026-906', heldAt: '2026-12-06', holdUntil: '2027-03-02', holdReason: '내년 이사회 뒤' });
const heldDue = site({ ...held, id: 'SL-2026-907', holdUntil: '2026-12-15' });

const DAY = '2026-12-15';
/** 소식 · 다음 확인이 없는 기본 — 접수일만(테스트마다 덮는다) */
const follow0 = (s: SolarSite, due: string | null = null, note: string | null = null): Follow => followOf(s, due, note);
const followsOf = (list: SolarSite[], over: Record<string, Follow> = {}) => ({ ...Object.fromEntries(list.map((s) => [s.id, follow0(s)])), ...over });

describe('현장 하나의 용량 — 가장 뒤에 정해진 것', () => {
  it('계약 → 실사 → 예상 차례', () => {
    expect(siteKwOf(consult)).toEqual({ kw: 100, basis: '예상' });
    expect(siteKwOf(ready)).toEqual({ kw: 95.5, basis: '실사' });
    expect(siteKwOf(contracted)).toEqual({ kw: 90, basis: '계약' });
    expect(siteKwOf(unknownKw)).toBeNull();
  });
  it('보드 카드의 한 줄도 같은 차례다', () => {
    expect(capacityOf(contracted)).toBe('계약 90 kW');
    expect(capacityOf(ready)).toBe('실사 95.5 kW');
    expect(capacityOf(unknownKw)).toBeNull();
  });
});

describe('용량 합', () => {
  it('용량이 없는 현장은 0 으로 더하지 않고 따로 센다', () => {
    expect(sumKw([100, null, 50])).toEqual({ kw: 150, count: 3, unknown: 1 });
    expect(sumKw([])).toEqual({ kw: 0, count: 0, unknown: 0 });
  });
  it('소수를 더한 꼬리를 0.1kW 로 자른다', () => {
    expect(sumKw([0.1, 0.2]).kw).toBe(0.3);
    expect(kwSumOf([site({ expectedKw: 98.7 }), site({ surveyKw: 1.4 })]).kw).toBe(100.1);
  });
});

describe('실사관리의 갈래 — 진행 중 · 보류 · 닫힘', () => {
  it('진행 중은 상담 ~ 계약 체결, 닫힘은 설치 불가 · 계약 실패, 시공관리의 현장은 갈래가 없다', () => {
    expect([consult, scheduled, ready, proposed, contracted].map(showOf)).toEqual(['open', 'open', 'open', 'open', 'open']);
    expect([refused, failed].map(showOf)).toEqual(['closed', 'closed']);
    expect([building, operating].map(showOf)).toEqual([null, null]);
  });
  it('보류는 단계를 안 바꾼다 — 제 칸 그대로 보류 갈래에 선다', () => {
    expect(stageOf(held)).toBe('제안');
    expect(showOf(held)).toBe('hold');
  });
  it('영업 중 칸이 아닌 현장의 옛 보류 표시는 없는 것이다', () => {
    expect(showOf(site({ ...contracted, heldAt: '2026-12-06', holdUntil: '2027-01-01', holdReason: '옛' }))).toBe('open');
  });
});

describe('소식 · 다음 확인', () => {
  it('마지막 소식 — 접수 · 현장을 고친 때 · 진행현황 글 중 가장 늦은 날(한국 날짜)', () => {
    expect(followOf(consult, null, null).touch).toBe('2026-12-01');
    expect(followOf({ ...consult, updatedAt: '2026-12-09T16:00:00.000Z' }, null, '2026-12-05').touch).toBe('2026-12-10');
    expect(followOf(consult, null, '2026-12-12').touch).toBe('2026-12-12');
  });
  it('다음 확인 — 진행 중은 지금 상황의 확인할 날, 보류는 재접촉일', () => {
    expect(followOf(consult, '2026-12-20', null).due).toBe('2026-12-20');
    expect(followOf(held, '2026-12-20', null).due).toBe('2027-03-02');
  });
  it('30일 넘게 조용하면 노랑', () => {
    expect(touchOf('2026-12-15', DAY)).toEqual({ label: '오늘', quiet: false });
    expect(touchOf('2026-11-16', DAY)).toEqual({ label: '29일 전', quiet: false });
    expect(touchOf('2026-11-15', DAY)).toEqual({ label: '30일 전', quiet: true });
  });
  it('칸 안의 차례 — 다음 확인이 이른 것(지난 것 먼저) → 그 날이 없으면 오래 조용한 것', () => {
    const list: Follow[] = [
      { due: null, touch: '2026-12-10' },
      { due: '2026-12-20', touch: '2026-12-14' },
      { due: null, touch: '2026-11-01' },
      { due: '2026-12-10', touch: '2026-12-14' },
    ];
    expect([...list].sort(followOrder)).toEqual([list[3], list[1], list[2], list[0]]);
  });
});

describe('실사관리 띠', () => {
  const all = [consult, scheduled, ready, proposed, contracted, building, refused, failed, operating, unknownKw, held, heldDue];
  it('영업 중 — 상담 ~ 제안(보류 · 계약 체결 빼고) · 보류는 따로', () => {
    const band = salesBandOf(all, followsOf(all), DAY);
    // 100(예상) + 80(예상) + 95.5(실사) + 50(예상) · unknownKw
    expect(band.sales).toEqual({ kw: 325.5, count: 5, unknown: 1 });
    expect(band.held).toEqual({ kw: 100, count: 2, unknown: 0 });
    expect(band.shows).toEqual({ open: 6, hold: 2, closed: 2 });
  });
  it('계약 체결 — 계약일로, 시공으로 넘어간 현장도 · 계약 실패로 닫힌 현장은 빼고', () => {
    const band = salesBandOf(all, followsOf(all), DAY);
    expect(band.wonYear).toEqual({ kw: 270, count: 3, unknown: 0 });
    expect(band.wonMonth).toEqual(band.wonYear);
    const nextYear = salesBandOf(all, followsOf(all), '2027-01-05');
    expect(nextYear.wonYear.count).toBe(0);
  });
  it('챙길 것 — 확인일 지남 · 30일 넘게 조용(진행 중만) · 재접촉일 지남(오늘 포함)', () => {
    const band = salesBandOf(
      all,
      followsOf(all, {
        [consult.id]: { due: '2026-12-14', touch: '2026-12-14' },
        [scheduled.id]: { due: '2026-12-15', touch: '2026-12-14' },
        [ready.id]: { due: null, touch: '2026-11-01' },
        [refused.id]: { due: '2026-12-01', touch: '2026-10-01' },
        [held.id]: follow0(held),
        [heldDue.id]: follow0(heldDue),
      }),
      DAY,
    );
    expect(band.late).toBe(1);
    // ready 만(11-01 — 44일) · 나머지 진행 중은 12-01 접수(14일)라 조용하지 않다 · 닫힌 refused 는 세지 않는다
    expect(band.quiet).toBe(1);
    expect(band.holdDue).toBe(1);
  });
});

describe('시공관리 띠', () => {
  it('시공 중 — 사업자 접수 ~ 사용전검사 · 상업운전은 올해 · 모두', () => {
    const band = buildBandOf([consult, contracted, building, operating], DAY);
    expect(band.building).toEqual({ kw: 90, count: 1, unknown: 0 });
    expect(band.runYear).toEqual({ kw: 90, count: 1, unknown: 0 });
    expect(band.runAll).toEqual({ kw: 90, count: 1, unknown: 0 });
    expect(buildBandOf([operating], '2027-02-01').runYear.count).toBe(0);
  });
});

describe('진행 표의 줄', () => {
  const all = [consult, scheduled, ready, contracted, building, refused, failed, operating, unknownKw];
  const open = all.filter((s) => showOf(s) === 'open');
  const rows = siteRowsOf(SHOW_OPEN, open, {}, followsOf(open), { role: 'admin', org: null });

  it('넘긴 칸 · 현장만 — 진행 중 갈래는 상담 ~ 계약 체결', () => {
    expect(rows.map((r) => r.id).sort()).toEqual([consult, scheduled, ready, contracted, unknownKw].map((s) => s.id).sort());
    expect(rows.find((r) => r.id === ready.id)?.stageIdx).toBe(3);
    expect(rows.find((r) => r.id === contracted.id)?.stageIdx).toBe(5);
  });
  it('용량과 그 근거 · 미정은 비운다', () => {
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId[ready.id]).toMatchObject({ kw: 95.5, basis: '실사' });
    expect(byId[unknownKw.id]).toMatchObject({ kw: null, basis: null, platform: null });
  });
  it('체크리스트 셈은 실사일이 잡힌 뒤부터 실사도 · 끝 칸은 셈도 꼬리표도 소식도 없다', () => {
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId[consult.id].checks?.map((c) => c.name)).toEqual(['상담']);
    expect(byId[scheduled.id].checks?.map((c) => c.name)).toEqual(['상담', '실사']);
    const closed = [refused, failed];
    const [row] = siteRowsOf(['설치 불가', '계약 실패'], [refused], {}, followsOf(closed), { role: 'admin', org: null });
    expect(row).toMatchObject({ ended: true, checks: null, flags: [], touch: null });
  });
  it('다음 확인 — 지금 상황의 확인할 날이 지나면 「지남」', () => {
    const now = { siteId: consult.id, author: '한백', body: '고객 회신 대기', at: '2026-12-01 10:00', due: '2026-12-02' };
    const [row] = siteRowsOf(SHOW_OPEN, [consult], { [consult.id]: now }, { [consult.id]: follow0(consult, now.due) }, { role: 'admin', org: null });
    expect(row.now).toMatchObject({ body: '고객 회신 대기' });
    expect(row.follow.due).toBe('2026-12-02');
    expect(row.dueState).toBe('late');
  });
  it('보류 줄 — 재접촉일이 다음 확인이고 사유가 실린다', () => {
    const [row] = siteRowsOf(['상담', '실사 예정', '실사 완료', '제안 대기', '제안'], [held], {}, { [held.id]: follow0(held) }, { role: 'admin', org: null });
    expect(row.hold).toEqual({ reason: '내년 이사회 뒤' });
    expect(row.follow.due).toBe('2027-03-02');
  });
});
