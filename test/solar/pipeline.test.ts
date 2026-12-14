/**
 * 태양광 잠재물량 · 진행 표의 줄 (2026-12-14 사용자 「실사관리에서 칸반말고 표로도 … 지금 파이프라인에 있는 총 잠재물량 (kW) 도 표시해줘」).
 * 현장 하나의 용량은 계약 → 실사 → 예상 중 가장 뒤에 정해진 것 · 잠재물량은 끝 칸 셋(설치 불가 · 계약 실패 · 상업운전)을 뺀 현장의 합 ·
 * 용량이 없는 현장은 합에 넣지 않고 따로 센다. 보드 카드 · 칸 머리 · 표 · 머리의 잠재물량이 같은 셈을 본다. 값은 지어낸 것이다.
 */
import { describe, expect, it } from 'vitest';
import { kwSumOf, pipelineOf, siteKwOf, sumKw } from '@/lib/solar/pipeline';
import { CHECK_ITEMS, type Checklist } from '@/lib/solar/checklist';
import { EMPTY_PROGRESS, PROPOSAL_PRODUCTS, stageOf } from '@/lib/solar/progress';
import type { SolarSite } from '@/lib/solar/sites';
import { capacityOf } from '@/components/solar/progress-labels';
import { siteRowsOf } from '@/components/solar/site-rows';

const [PICK] = PROPOSAL_PRODUCTS;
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

describe('파이프라인 잠재물량 — 진행 중인 현장만', () => {
  it('끝 칸 셋(설치 불가 · 계약 실패 · 상업운전)은 물량이 아니다', () => {
    expect([refused, failed, operating].map(stageOf)).toEqual(['설치 불가', '계약 실패', '상업운전']);
    expect(pipelineOf([refused, failed, operating])).toEqual({ kw: 0, count: 0, unknown: 0 });
  });
  it('실사 · 계약 · 시공 보드의 진행 중 현장을 다 더한다 — 현장마다 가장 뒤에 정해진 용량으로', () => {
    expect([consult, scheduled, ready, contracted, building].map(stageOf)).toEqual(['상담', '실사 예정', '제안 대기', '계약 체결', '발전사업허가']);
    // 100(예상) + 80(예상) + 95.5(실사 — 예상 120 이 아니라) + 90(계약) + 90(계약)
    expect(pipelineOf([consult, scheduled, ready, contracted, building, refused, failed, operating, unknownKw])).toEqual({
      kw: 455.5,
      count: 6,
      unknown: 1,
    });
  });
});

describe('진행 표의 줄', () => {
  const all = [consult, scheduled, ready, contracted, building, refused, failed, operating, unknownKw];
  const rows = siteRowsOf('survey', all, {}, { role: 'admin', org: null });

  it('그 보드의 칸에 선 현장만 — 실사관리는 상담 · 실사 예정 · 제안 대기 · 설치 불가', () => {
    expect(rows.map((r) => r.id).sort()).toEqual([consult, scheduled, ready, refused, unknownKw].map((s) => s.id).sort());
    expect(rows.find((r) => r.id === ready.id)?.stageIdx).toBe(3);
  });
  it('용량과 그 근거 · 미정은 비운다', () => {
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId[ready.id]).toMatchObject({ kw: 95.5, basis: '실사' });
    expect(byId[unknownKw.id]).toMatchObject({ kw: null, basis: null, platform: null });
  });
  it('체크리스트 셈은 실사일이 잡힌 뒤부터 실사도 · 끝 칸은 셈도 꼬리표도 없다', () => {
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId[consult.id].checks?.map((c) => c.name)).toEqual(['상담']);
    expect(byId[scheduled.id].checks?.map((c) => c.name)).toEqual(['상담', '실사']);
    expect(byId[refused.id]).toMatchObject({ ended: true, checks: null, flags: [], sinceLabel: null });
  });
  it('지금 상황의 확인할 날 — 지나면 「지남」', () => {
    const [row] = siteRowsOf('survey', [consult], { [consult.id]: { siteId: consult.id, author: '한백', body: '고객 회신 대기', at: '2026-12-01 10:00', due: '2026-12-02' } }, {
      role: 'admin',
      org: null,
    });
    expect(row.now).toMatchObject({ body: '고객 회신 대기', due: '2026-12-02', dueState: 'late' });
  });
});
