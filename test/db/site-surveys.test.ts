/**
 * 실사관리의 문 (2026-12-01 — 「영업자가 실사요청, 시공팀이 일정잡고 결과 올리기. 실사 완료 뒤 계약완료단계로 되고,
 * 계약접수하기로 넘어갈 수 있게」).
 *
 * 누가 요청하나(영업 · 턴키 · 한백 관리자) · 시공팀은 누구인가(턴키는 제 소속, 영업만 하는 협력사는 한백이 고른다) ·
 * 누가 보나(영업사 · 시공팀 소속만) · 차례마다 누가 하나(일정 · 결과는 시공팀, 체결 · 접수는 영업사) ·
 * ★접수로 이으면 현장의 영업사 · 시공사가 실사의 것이다(보낸 값이 아니다) · 한 실사에서 현장은 하나다★.
 * 업체 이름은 개발 시드 계정의 것, 금액은 지어낸 것이다.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { POST } from '@/app/api/site-surveys/route';
import { DELETE, PATCH } from '@/app/api/site-surveys/[id]/route';
import { POST as FILES } from '@/app/api/site-surveys/[id]/files/route';
import { PUT as COSTS } from '@/app/api/survey-costs/route';
import { POST as INTAKE } from '@/app/api/projects/route';
import { getRepository } from '@/lib/data';
import { siteSurveyStore, SURVEY_NOT_FOUND } from '@/lib/data/site-surveys';
import { getDb } from '@/lib/db/client';
import { siteSurveys, surveyCostRules } from '@/lib/db/schema';
import { stageOf } from '@/lib/site-survey';
import type { IntakeDraft } from '@/types/project';
import { actorOf, call, draft, dropFixture, RUN, signIn, USERS, viewerOf } from './kit';

const made: string[] = [];
const projects: string[] = [];

const request = (over: Record<string, unknown> = {}) => ({
  name: `[시험 ${RUN}] 실사`,
  address: '서울 중구 세종대로 110',
  parking: 400,
  existing: { fast: 0, slow: 2, billing: 0 },
  cpo: '플러그링크',
  bizType: '환경부',
  qty: 6,
  contactPhone: '010-0000-0000',
  ...over,
});

async function create(user: (typeof USERS)[keyof typeof USERS], over: Record<string, unknown> = {}) {
  await signIn(user);
  const r = await call(POST, { body: request(over) });
  if (r.status === 200) made.push(String(r.json?.id));
  return r;
}

async function patch(user: (typeof USERS)[keyof typeof USERS], id: string, body: Record<string, unknown>) {
  await signIn(user);
  return call(PATCH, { method: 'PATCH', body, params: { id } });
}

const get = (id: string) => siteSurveyStore.get(id, viewerOf(USERS.admin));

/** 접수 검증(checkDraft)을 지나는 본문 — 계약 주체 · 수전방식이 있어야 한다 */
const intake = (over: Partial<IntakeDraft>) =>
  draft({ contractParty: '입주자대표회의', powerType: '한전불입', lines: [{ termYears: 7, qty: 6, powerType: '한전불입', replType: null, memo: null }], ...over });

/** 시험의 공사 단가 줄을 지우지 않도록 — 시험 전 값을 두었다가 되돌린다 */
let costRulesBefore: typeof surveyCostRules.$inferSelect | undefined;

afterAll(async () => {
  for (const id of projects) await dropFixture(id).catch(() => undefined);
  if (made.length) await getDb().delete(siteSurveys).where(inArray(siteSurveys.id, made));
  if (costRulesBefore) {
    await getDb().update(surveyCostRules).set({ rules: costRulesBefore.rules, updatedAt: costRulesBefore.updatedAt, updatedBy: costRulesBefore.updatedBy })
      .where(eq(surveyCostRules.id, costRulesBefore.id));
  }
});

describe('실사 요청 — 누가 · 시공팀', () => {
  it('영업만 하는 협력사가 요청하면 시공팀은 비고 한백의 차례다 — 보낸 영업사 · 시공팀은 안 본다', async () => {
    const r = await create(USERS.navy, { salesOrg: '에코일렉', gcOrg: '대상전력' });
    expect(r.status).toBe(200);
    const id = String(r.json?.id);
    expect(id).toMatch(/^SV-\d{4}-\d{3,}$/);
    const s = await get(id);
    expect(s).toMatchObject({ salesOrg: '네이비인프라', gcOrg: null, requestedBy: 'navy' });
    expect(stageOf(s!)).toBe('실사 요청');
  });

  it('턴키가 요청하면 제 소속이 시공팀이다', async () => {
    const r = await create(USERS.ecoelec);
    expect(r.status).toBe(200);
    expect(await get(String(r.json?.id))).toMatchObject({ salesOrg: '에코일렉', gcOrg: '에코일렉' });
  });

  it('시공만 하는 협력사는 요청 못 한다(422) · 열람 전용은 쓰기가 없다(403) · 빈 칸은 그 말로(422)', async () => {
    expect((await create(USERS.daesang)).status).toBe(422);
    expect((await create(USERS.viewer)).status).toBe(403);
    const r = await create(USERS.navy, { parking: 0 });
    expect(r.status).toBe(422);
    expect(r.json?.error).toBe('주차면 수 미입력');
  });

  it('한백이 대신 요청하면 영업사를 고른다 — 영업 계정이 없는 소속 · 시공 계정이 없는 시공팀은 거절', async () => {
    expect((await create(USERS.admin)).json?.error).toBe('영업사를 골라 주세요.');
    expect((await create(USERS.admin, { salesOrg: '없는협력사' })).status).toBe(422);
    expect((await create(USERS.admin, { salesOrg: '네이비인프라', gcOrg: '네이비인프라' })).status).toBe(422);
    const r = await create(USERS.admin, { salesOrg: '네이비인프라', gcOrg: '에코일렉' });
    expect(r.status).toBe(200);
    expect(await get(String(r.json?.id))).toMatchObject({ salesOrg: '네이비인프라', gcOrg: '에코일렉', requestedBy: 'admin' });
  });
});

describe('실사 요청 → 접수 — 한 실사의 길', () => {
  let id = '';

  /*
   * 시공팀은 에코일렉(턴키 계정)이다 — 개발 DB 에는 시공만 하는 계정(대상전력)의 줄이 없어 시공팀으로 고를 수 없다.
   * 대상전력 쿠키는 「이 실사와 상관없는 협력사」로 쓴다.
   */
  it('보는 것 — 시공팀이 정해지기 전에는 시공 협력사가 못 본다(있는지도 모른다)', async () => {
    id = String((await create(USERS.navy)).json?.id);
    const r = await patch(USERS.ecoelec, id, { op: 'schedule', date: '2026-12-10' });
    expect(r.status).toBe(422);
    expect(r.json?.error).toBe(SURVEY_NOT_FOUND);
    expect(await siteSurveyStore.get(id, viewerOf(USERS.ecoelec))).toBeNull();
    expect(await siteSurveyStore.get(id, viewerOf(USERS.daesang))).toBeNull();
  });

  it('시공팀 지정은 한백 관리자만 — 시공 계정이 없는 소속은 거절', async () => {
    expect((await patch(USERS.navy, id, { op: 'gc', org: '에코일렉' })).status).toBe(422);
    expect((await patch(USERS.admin, id, { op: 'gc', org: '네이비인프라' })).status).toBe(422);
    expect((await patch(USERS.admin, id, { op: 'gc', org: '에코일렉' })).status).toBe(200);
    expect((await siteSurveyStore.get(id, viewerOf(USERS.ecoelec)))?.gcOrg).toBe('에코일렉');
    expect(await siteSurveyStore.get(id, viewerOf(USERS.daesang))).toBeNull();
  });

  it('일정은 시공팀 — 영업사는 못 잡는다 · 날짜가 아니면 거절', async () => {
    expect((await patch(USERS.navy, id, { op: 'schedule', date: '2026-12-10' })).status).toBe(422);
    expect((await patch(USERS.ecoelec, id, { op: 'schedule', date: '12월 10일' })).json?.error).toBe('실사일을 날짜로 골라 주세요.');
    expect((await patch(USERS.ecoelec, id, { op: 'schedule', date: '2026-12-10' })).status).toBe(200);
    expect(stageOf((await get(id))!)).toBe('실사 예정');
  });

  it('결과는 시공팀 — 단가 빈 줄 · 조건부 가능의 실사보고서 0장은 막는다', async () => {
    const lines = [{ id: 'a', name: '분전반', qty: 1, unit: 0 }];
    expect((await patch(USERS.navy, id, { op: 'result', result: '설치 가능', powerType: '모자분리' })).status).toBe(422);
    expect((await patch(USERS.ecoelec, id, { op: 'result', result: '설치 가능', powerType: '모자분리', extraLines: lines })).json?.error)
      .toBe('분전반 단가 미입력');
    expect((await patch(USERS.ecoelec, id, { op: 'result', result: '조건부 가능', powerType: '모자분리', extraWork: '분전반 증설' })).json?.error)
      .toBe('조건부 가능 · 실사보고서 0장');
    const r = await patch(USERS.ecoelec, id, {
      op: 'result',
      result: '설치 가능',
      powerType: '한전불입',
      extraLines: [{ id: 'a', name: '분전반', qty: 1, unit: 700000 }, { id: 'b', name: '배선 초과분', qty: 12.5, unit: 9000, per: 'm' }],
      materialLines: [{ id: 'c', name: '스탠드', qty: 6, unit: 150000 }],
    });
    expect(r.status).toBe(200);
    const s = (await get(id))!;
    expect(stageOf(s)).toBe('실사 완료');
    expect(s).toMatchObject({ result: '설치 가능', powerType: '한전불입', surveyedBy: 'ecoelec' });
    expect(s.extraLines).toHaveLength(2);
    expect(s.materialLines[0]).toMatchObject({ name: '스탠드', qty: 6, unit: 150000 });
  });

  it('파일은 시공팀만 · 그 실사 자리만', async () => {
    // 토큰을 주기 전의 문(라우트의 ?step=token 이 부른다) — 영업사 · 남의 소속은 거절
    await expect(siteSurveyStore.assertFilesEditable(id, actorOf(USERS.navy))).rejects.toThrow();
    await expect(siteSurveyStore.assertFilesEditable(id, actorOf(USERS.daesang))).rejects.toThrow(SURVEY_NOT_FOUND);
    await expect(siteSurveyStore.assertFilesEditable(id, actorOf(USERS.ecoelec))).resolves.toBeUndefined();
    // 붙이기 — 그 실사 자리가 아닌 주소는 400
    await signIn(USERS.ecoelec);
    const other = await call(FILES, { body: { blobUrl: 'https://example.com/site-surveys/SV-2000-001/x.pdf', filename: 'x.pdf' }, params: { id } });
    expect(other.status).toBe(400);
    // 열람 전용은 파일 문에서도 403
    await signIn(USERS.viewer);
    expect((await call(FILES, { body: { blobUrl: 'x' }, params: { id } })).status).toBe(403);
  });

  it('계약 체결은 영업사 — 체결 뒤에는 시공팀이 결과를 못 고친다', async () => {
    expect((await patch(USERS.ecoelec, id, { op: 'contract' })).status).toBe(422);
    expect((await patch(USERS.navy, id, { op: 'contract' })).status).toBe(200);
    expect(stageOf((await get(id))!)).toBe('계약 체결');
    expect((await patch(USERS.ecoelec, id, { op: 'result', result: '설치 불가', extraWork: '부지 없음' })).status).toBe(422);
  });

  it('★접수로 이으면 현장의 영업사 · 시공사는 실사의 것이다★ — 시공팀은 이 실사를 접수하지 못한다', async () => {
    await signIn(USERS.ecoelec);
    const byGc = await call(INTAKE, { body: intake({ surveyId: id }) });
    expect(byGc.status).toBe(422);
    expect(byGc.json?.error).toBe('실사를 요청한 영업사가 접수합니다.');

    await signIn(USERS.navy);
    const r = await call(INTAKE, { body: intake({ surveyId: id, salesOrg: '대상전력', gcOrg: '대상전력' }) });
    expect(r.status).toBe(200);
    const projectId = String(r.json?.id);
    projects.push(projectId);
    const d = (await getRepository().getProject(projectId, viewerOf(USERS.admin)))!;
    expect(d.project.salesOrg).toBe('네이비인프라');
    expect(d.project.gcOrg).toBe('에코일렉');
    const s = (await get(id))!;
    expect(s.projectId).toBe(projectId);
    expect(stageOf(s)).toBe('접수 완료');
    expect(await siteSurveyStore.ofProject(projectId)).toEqual({ id });
  });

  it('한 실사에서 현장은 하나다 — 두 번째 접수는 거절하고 현장도 안 생긴다', async () => {
    const before = (await getRepository().listProjects(viewerOf(USERS.admin))).length;
    await signIn(USERS.navy);
    const r = await call(INTAKE, { body: intake({ surveyId: id }) });
    expect(r.status).toBe(422);
    expect(String(r.json?.error)).toMatch(/^이 실사는 이미 접수했습니다 — HB-/);
    expect((await getRepository().listProjects(viewerOf(USERS.admin))).length).toBe(before);
  });

  it('접수된 실사는 닫힌다 — 체결 취소 · 지우기 거절', async () => {
    expect((await patch(USERS.navy, id, { op: 'uncontract' })).status).toBe(422);
    await signIn(USERS.admin);
    const r = await call(DELETE, { method: 'DELETE', params: { id } });
    expect(r.status).toBe(422);
    expect(r.json?.error).toBe('접수된 실사는 지울 수 없습니다.');
  });

  it('현장을 지우면 실사는 계약 체결로 돌아간다(다시 접수할 수 있다)', async () => {
    const projectId = projects.pop()!;
    await dropFixture(projectId);
    const s = (await get(id))!;
    expect(s.projectId).toBeNull();
    expect(stageOf(s)).toBe('계약 체결');
  });
});

describe('실사 거부 · 계약 실패 · 지우기', () => {
  it('실사 거부 → 재실사 일정이면 결과가 걷히고 실사 예정으로', async () => {
    const id = String((await create(USERS.ecoelec)).json?.id);
    expect((await patch(USERS.ecoelec, id, { op: 'schedule', date: '2026-12-11' })).status).toBe(200);
    expect((await patch(USERS.ecoelec, id, { op: 'result', result: '실사 거부', extraWork: '관리사무소 거부', extraLines: [{ id: 'x', name: '', qty: 0, unit: 0 }] })).status).toBe(200);
    let s = (await get(id))!;
    expect(stageOf(s)).toBe('실사 완료');
    expect(s.extraLines).toEqual([]);
    expect((await patch(USERS.ecoelec, id, { op: 'contract' })).status).toBe(422);
    expect((await patch(USERS.ecoelec, id, { op: 'schedule', date: '2026-12-18' })).status).toBe(200);
    s = (await get(id))!;
    expect(stageOf(s)).toBe('실사 예정');
    expect(s.result).toBeNull();
  });

  it('계약 실패는 사유가 있어야 닫히고 · 다시 진행하면 그 단계로', async () => {
    const id = String((await create(USERS.navy)).json?.id);
    expect((await patch(USERS.navy, id, { op: 'fail', reason: ' ' })).json?.error).toBe('실패 사유를 적어 주세요.');
    expect((await patch(USERS.navy, id, { op: 'fail', reason: '입대의 부결' })).status).toBe(200);
    expect(stageOf((await get(id))!)).toBe('계약 실패');
    expect((await patch(USERS.navy, id, { op: 'reopen' })).status).toBe(200);
    expect(stageOf((await get(id))!)).toBe('실사 요청');
  });

  it('요청한 영업사는 일정 전까지만 지운다 · 한백은 접수 전까지', async () => {
    const id = String((await create(USERS.ecoelec)).json?.id);
    expect((await patch(USERS.ecoelec, id, { op: 'schedule', date: '2026-12-12' })).status).toBe(200);
    await signIn(USERS.ecoelec);
    expect((await call(DELETE, { method: 'DELETE', params: { id } })).json?.error).toBe('실사 일정이 잡힌 뒤에는 한백만 지웁니다.');
    await signIn(USERS.admin);
    expect((await call(DELETE, { method: 'DELETE', params: { id } })).status).toBe(200);
    expect(await get(id)).toBeNull();
  });

  it('모르는 일(op)은 400', async () => {
    const id = made[0];
    expect((await patch(USERS.admin, id, { op: 'jump' })).status).toBe(400);
  });
});

describe('공사 단가 — 한백 관리자만 · 값은 DB 에만', () => {
  it('협력사 · 열람 전용은 못 바꾼다 · 관리자가 저장하면 그 값으로 읽힌다', async () => {
    [costRulesBefore] = await getDb().select().from(surveyCostRules).where(eq(surveyCostRules.id, 'default')).limit(1);
    await signIn(USERS.ecoelec);
    expect((await call(COSTS, { method: 'PUT', body: { freeM: 10 } })).status).toBe(403);
    await signIn(USERS.viewer);
    expect((await call(COSTS, { method: 'PUT', body: { freeM: 10 } })).status).toBe(403);
    await signIn(USERS.admin);
    const r = await call(COSTS, {
      method: 'PUT',
      body: { freeM: 25, wire: { '25': 11000 }, pipe: {}, items: [{ id: 'panel', kind: 'extra', name: '분전반', per: '개', unit: 650000 }] },
    });
    expect(r.status).toBe(200);
    const rules = await siteSurveyStore.costRules();
    expect(rules.freeM).toBe(25);
    expect(rules.wire).toEqual({ '25': 11000 });
    expect(rules.items.find((x) => x.id === 'panel')?.unit).toBe(650000);
    // 처음부터 있는 품목은 빠지지 않는다(보낸 목록에 없어도 단가 0 으로 선다)
    expect(rules.items.find((x) => x.id === 'stand')?.unit).toBe(0);
    const dup = await call(COSTS, { method: 'PUT', body: { items: [{ id: 'ci-a', kind: 'extra', name: '분전반', per: '개', unit: 1 }] } });
    expect(dup.status).toBe(422);
    if (!costRulesBefore) await getDb().delete(surveyCostRules).where(eq(surveyCostRules.id, 'default'));
  });
});
