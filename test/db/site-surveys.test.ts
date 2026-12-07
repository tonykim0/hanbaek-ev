/**
 * 실사관리의 문 (2026-12-01 — 「영업자가 실사요청, 시공팀이 일정잡고 결과 올리기. 실사 완료 뒤 계약완료단계로 되고,
 * 계약접수하기로 넘어갈 수 있게」).
 *
 * 누가 요청하나(영업 · 한백 관리자 — ★턴키는 요청이 없다★) · 시공팀은 누구인가(★한백이 배정한다★ — 영업 쪽이 보내도 안 본다 ·
 * 한백이 대신 요청하면 골라도 비워도 된다) · ★사이드바 「실사관리」의 수는 그 계정의 차례다★(한백 시공팀 지정 · 협력사 제 쪽 일) · 공사 단가(공통 · 시공사마다 따로) ·
 * 누가 보나(영업사 · 시공팀 소속만) · 차례마다 누가 하나(일정 · 결과는 시공팀, 체결 · 접수는 영업사) ·
 * ★접수로 이으면 현장의 영업사 · 시공사가 실사의 것이다(보낸 값이 아니다) · 한 실사에서 현장은 하나다★.
 * 업체 이름은 개발 시드 계정의 것, 금액은 지어낸 것이다.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { POST } from '@/app/api/site-surveys/route';
import { DELETE, PATCH } from '@/app/api/site-surveys/[id]/route';
import { GET as TODOS } from '@/app/api/todos/route';
import { POST as FILES } from '@/app/api/site-surveys/[id]/files/route';
import { DELETE as COSTS_DROP, PUT as COSTS } from '@/app/api/survey-costs/route';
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

/** 영업 쪽이 요청하고 한백이 시공팀으로 에코일렉(턴키 · 시드의 시공 계정 소속)을 배정한 실사 */
async function assigned(user: (typeof USERS)[keyof typeof USERS]) {
  const id = String((await create(user)).json?.id);
  expect((await patch(USERS.admin, id, { op: 'gc', org: '에코일렉' })).status).toBe(200);
  return id;
}

/** 접수 검증(checkDraft)을 지나는 본문 — 계약 주체 · 수전방식이 있어야 한다 */
const intake = (over: Partial<IntakeDraft>) =>
  draft({ contractParty: '입주자대표회의', powerType: '한전불입', lines: [{ termYears: 7, qty: 6, powerType: '한전불입', replType: null, memo: null }], ...over });

/** 시험이 건드리는 공사 단가 줄(공통 · 에코일렉) — 시험 전 줄을 두었다가 그대로 되돌린다 */
const COST_IDS = ['default', 'gc:에코일렉'];
let costRowsBefore: (typeof surveyCostRules.$inferSelect)[] | undefined;

afterAll(async () => {
  for (const id of projects) await dropFixture(id).catch(() => undefined);
  if (made.length) await getDb().delete(siteSurveys).where(inArray(siteSurveys.id, made));
  if (costRowsBefore) {
    await getDb().delete(surveyCostRules).where(inArray(surveyCostRules.id, COST_IDS));
    if (costRowsBefore.length) await getDb().insert(surveyCostRules).values(costRowsBefore);
  }
});

describe('실사 요청 — 누가 · 시공팀', () => {
  it('★시공팀은 한백이 배정한다★ — 영업사가 보낸 시공팀 · 영업사는 안 본다 · 배정 전에는 시공 협력사가 못 본다', async () => {
    const r = await create(USERS.navy, { salesOrg: '에코일렉', gcOrg: '에코일렉' });
    expect(r.status).toBe(200);
    const id = String(r.json?.id);
    expect(id).toMatch(/^SV-\d{4}-\d{3,}$/);
    const s = await get(id);
    expect(s).toMatchObject({ salesOrg: '네이비인프라', gcOrg: null, requestedBy: 'navy' });
    expect(stageOf(s!)).toBe('실사 요청');
    expect(await siteSurveyStore.get(id, viewerOf(USERS.ecoelec))).toBeNull();
    // 요청한 영업사도 시공팀을 고르지 못한다
    const pick = await patch(USERS.navy, id, { op: 'gc', org: '에코일렉' });
    expect(pick.status).toBe(422);
    expect(pick.json?.error).toBe('지금은 시공팀을 바꿀 수 없습니다 — 화면을 새로 고쳐 지금 단계를 확인해 주세요.');
    // 한백이 배정하면 그 시공팀이 곧바로 본다 · 시공 계정이 없는 소속은 거절
    expect((await patch(USERS.admin, id, { op: 'gc', org: '네이비인프라' })).status).toBe(422);
    expect((await patch(USERS.admin, id, { op: 'gc', org: '에코일렉' })).status).toBe(200);
    expect((await siteSurveyStore.get(id, viewerOf(USERS.ecoelec)))?.id).toBe(id);
  });

  it('★턴키는 요청이 없다★(422) — 한백이 시공팀으로 배정한 실사를 맡는다', async () => {
    const r = await create(USERS.ecoelec, { gcOrg: '에코일렉' });
    expect(r.status).toBe(422);
    expect(r.json?.error).toBe('실사는 영업사가 요청합니다.');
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
    // 턴키 계정만 있는 소속은 영업사로 못 고른다(턴키는 요청이 없다)
    expect((await create(USERS.admin, { salesOrg: '에코일렉' })).json?.error).toBe('에코일렉 은(는) 영업 계정이 있는 협력사가 아닙니다.');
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
  it('보는 것 — 시공팀이 정해지기 전에는 시공 협력사가 못 본다(있는지도 모른다) · 한백은 시공팀을 비워 둘 수 있다', async () => {
    id = String((await create(USERS.admin, { salesOrg: '네이비인프라', gcOrg: null })).json?.id);
    expect((await get(id))?.gcOrg).toBeNull();
    const r = await patch(USERS.ecoelec, id, { op: 'schedule', date: '2026-12-10' });
    expect(r.status).toBe(422);
    expect(r.json?.error).toBe(SURVEY_NOT_FOUND);
    expect(await siteSurveyStore.get(id, viewerOf(USERS.ecoelec))).toBeNull();
    expect(await siteSurveyStore.get(id, viewerOf(USERS.daesang))).toBeNull();
  });

  it('시공팀 배정 — 한백 관리자만 · 비우고 다시 고른다 · 영업사는 못 한다', async () => {
    expect((await patch(USERS.navy, id, { op: 'gc', org: '에코일렉' })).status).toBe(422);
    expect((await patch(USERS.admin, id, { op: 'gc', org: '에코일렉' })).status).toBe(200);
    expect((await siteSurveyStore.get(id, viewerOf(USERS.ecoelec)))?.gcOrg).toBe('에코일렉');
    expect(await siteSurveyStore.get(id, viewerOf(USERS.daesang))).toBeNull();
    expect((await patch(USERS.navy, id, { op: 'gc', org: null })).status).toBe(422);
    expect((await patch(USERS.admin, id, { op: 'gc', org: null })).status).toBe(200);
    expect((await patch(USERS.admin, id, { op: 'gc', org: '에코일렉' })).status).toBe(200);
  });

  it('일정은 시공팀 — 영업사는 못 잡는다 · 날짜가 아니면 거절', async () => {
    expect((await patch(USERS.navy, id, { op: 'schedule', date: '2026-12-10' })).status).toBe(422);
    expect((await patch(USERS.ecoelec, id, { op: 'schedule', date: '12월 10일' })).json?.error).toBe('실사일을 날짜로 골라 주세요.');
    expect((await patch(USERS.ecoelec, id, { op: 'schedule', date: '2026-12-10' })).status).toBe(200);
    expect(stageOf((await get(id))!)).toBe('실사 예정');
    // 날이 잡힌 뒤에도 영업사는 시공팀을 못 바꾼다(한백은 바꾸고, 그러면 날이 걷힌다)
    expect((await patch(USERS.navy, id, { op: 'gc', org: '에코일렉' })).status).toBe(422);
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
    expect(stageOf((await get(id))!)).toBe('계약 체결 완료');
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

  it('현장을 지우면 실사는 계약 체결 완료로 돌아간다(다시 접수할 수 있다)', async () => {
    const projectId = projects.pop()!;
    await dropFixture(projectId);
    const s = (await get(id))!;
    expect(s.projectId).toBeNull();
    expect(stageOf(s)).toBe('계약 체결 완료');
  });
});

describe('★실사관리의 수는 그 계정의 차례다★ — 한백은 시공팀 지정(2026-12-02) · 협력사는 제 쪽 차례(2026-12-07)', () => {
  type Todo = { id: string; group: string; kind: string; href: string; what: string };
  const todoOf = async (user: (typeof USERS)[keyof typeof USERS], id: string) => {
    await signIn(user);
    const r = await call(TODOS, { method: 'GET' });
    expect(r.status).toBe(200);
    return (r.json?.items as Todo[]).find((t) => t.id === `survey|${id}`) ?? null;
  };
  const turnIds = async (user: (typeof USERS)[keyof typeof USERS]) => (await siteSurveyStore.turns(viewerOf(user))).map((s) => s.id);

  it('요청이 들어오면 「실사 · 시공팀 지정」으로 서고 · 배정하면 빠진다 · 한백 차례는 협력사의 수가 아니다', async () => {
    const id = String((await create(USERS.navy)).json?.id);
    expect(await turnIds(USERS.admin)).toContain(id);
    expect(await turnIds(USERS.navy)).not.toContain(id);

    expect(await todoOf(USERS.admin, id)).toMatchObject({ group: '실사', kind: '시공팀 지정', href: `/site-surveys/${id}` });
    // 열람 전용도 한백의 할 일을 본다(COURTS_OF_ROLE) · 요청한 영업사에게도 한백 차례는 할 일이 아니다
    expect(await todoOf(USERS.viewer, id)).not.toBeNull();
    for (const u of [USERS.navy, USERS.ecoelec, USERS.daesang]) expect(await todoOf(u, id), u.id).toBeNull();

    expect((await patch(USERS.admin, id, { op: 'gc', org: '에코일렉' })).status).toBe(200);
    expect(await turnIds(USERS.admin)).not.toContain(id);
    expect(await todoOf(USERS.admin, id)).toBeNull();
  });

  it('협력사는 제 쪽 차례를 센다 — 시공팀 일정 · 결과 → 영업사 체결 알리기 · 접수하기 · 남의 소속은 세지 않는다', async () => {
    const id = await assigned(USERS.navy);
    // 시공팀(에코일렉 — 턴키 계정) 차례
    expect(await todoOf(USERS.ecoelec, id)).toMatchObject({ group: '실사', kind: '실사 일정 잡기', what: '네이비인프라 요청' });
    for (const u of [USERS.navy, USERS.daesang, USERS.admin]) expect(await todoOf(u, id), u.id).toBeNull();

    expect((await patch(USERS.ecoelec, id, { op: 'schedule', date: '2026-12-11' })).status).toBe(200);
    expect(await todoOf(USERS.ecoelec, id)).toMatchObject({ kind: '실사 결과 올리기', what: '실사 12월 11일(금)' });

    expect((await patch(USERS.ecoelec, id, { op: 'result', result: '설치 가능', powerType: '모자분리' })).status).toBe(200);
    // 영업사(네이비 — 요청한 소속) 차례 · 시공팀의 수에서는 빠진다
    expect(await todoOf(USERS.navy, id)).toMatchObject({ group: '실사', kind: '계약 체결 알리기', what: '에코일렉 · 설치 가능' });
    expect(await todoOf(USERS.ecoelec, id)).toBeNull();
    expect(await turnIds(USERS.navy)).toContain(id);
    expect(await turnIds(USERS.daesang)).not.toContain(id);

    expect((await patch(USERS.navy, id, { op: 'contract' })).status).toBe(200);
    expect(await todoOf(USERS.navy, id)).toMatchObject({ kind: '계약 접수하기' });
    // 계약 실패로 닫으면 누구의 수도 아니다
    expect((await patch(USERS.navy, id, { op: 'fail', reason: '입대의 부결' })).status).toBe(200);
    for (const u of [USERS.navy, USERS.ecoelec, USERS.admin]) expect(await todoOf(u, id), u.id).toBeNull();
  });

  it('닫힌 실사(계약 실패)는 세지 않는다 · 다시 진행하면 다시 선다', async () => {
    const id = String((await create(USERS.navy)).json?.id);
    expect((await patch(USERS.navy, id, { op: 'fail', reason: '입대의 부결' })).status).toBe(200);
    expect(await turnIds(USERS.admin)).not.toContain(id);
    expect((await patch(USERS.navy, id, { op: 'reopen' })).status).toBe(200);
    expect(await turnIds(USERS.admin)).toContain(id);
  });
});

describe('실사 거부 · 계약 실패 · 지우기', () => {
  it('실사 거부 → 재실사 일정이면 결과가 걷히고 실사 예정으로', async () => {
    const id = await assigned(USERS.navy);
    expect((await patch(USERS.ecoelec, id, { op: 'schedule', date: '2026-12-11' })).status).toBe(200);
    expect((await patch(USERS.ecoelec, id, { op: 'result', result: '실사 거부', extraWork: '관리사무소 거부', extraLines: [{ id: 'x', name: '', qty: 0, unit: 0 }] })).status).toBe(200);
    let s = (await get(id))!;
    expect(stageOf(s)).toBe('실사 완료');
    expect(s.extraLines).toEqual([]);
    // 거부된 실사는 요청한 영업사도 체결을 못 알린다
    expect((await patch(USERS.navy, id, { op: 'contract' })).status).toBe(422);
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
    const id = await assigned(USERS.navy);
    expect((await patch(USERS.ecoelec, id, { op: 'schedule', date: '2026-12-12' })).status).toBe(200);
    await signIn(USERS.navy);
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

describe('공사 단가 — 한백 관리자만 · 값은 DB 에만 · 시공사마다 따로', () => {
  it('협력사 · 열람 전용은 못 바꾼다 · 관리자가 저장하면 그 값으로 읽힌다', async () => {
    costRowsBefore = await getDb().select().from(surveyCostRules).where(inArray(surveyCostRules.id, COST_IDS));
    await getDb().delete(surveyCostRules).where(eq(surveyCostRules.id, 'gc:에코일렉'));
    await signIn(USERS.ecoelec);
    expect((await call(COSTS, { method: 'PUT', body: { rules: { freeM: 10 } } })).status).toBe(403);
    await signIn(USERS.viewer);
    expect((await call(COSTS, { method: 'PUT', body: { rules: { freeM: 10 } } })).status).toBe(403);
    await signIn(USERS.admin);
    const r = await call(COSTS, {
      method: 'PUT',
      body: { rules: { freeM: 25, wire: { '25': 11000 }, pipe: {}, items: [{ id: 'panel', kind: 'extra', name: '분전반', per: '개', unit: 650000 }] } },
    });
    expect(r.status).toBe(200);
    const rules = await siteSurveyStore.costRulesFor(null);
    expect(rules.freeM).toBe(25);
    expect(rules.wire).toEqual({ '25': 11000 });
    expect(rules.items.find((x) => x.id === 'panel')?.unit).toBe(650000);
    // 처음부터 있는 품목은 빠지지 않는다(보낸 목록에 없어도 단가 0 으로 선다)
    expect(rules.items.find((x) => x.id === 'stand')?.unit).toBe(0);
    const dup = await call(COSTS, { method: 'PUT', body: { rules: { items: [{ id: 'ci-a', kind: 'extra', name: '분전반', per: '개', unit: 1 }] } } });
    expect(dup.status).toBe(422);
    // 배포 전에 열어 둔 탭은 단가표를 맨 몸으로 보낸다 — 공통으로 저장한다
    expect((await call(COSTS, { method: 'PUT', body: { freeM: 30, wire: { '25': 11000 }, pipe: {}, items: [] } })).status).toBe(200);
    expect((await siteSurveyStore.costRulesFor(null)).freeM).toBe(30);
  });

  it('시공사마다 따로 — 그 시공팀의 실사는 그 단가, 따로 없는 시공사 · 시공팀 미정은 공통', async () => {
    await signIn(USERS.admin);
    expect((await call(COSTS, { method: 'PUT', body: { gc: '네이비인프라', rules: { freeM: 5 } } })).status).toBe(422);
    expect((await call(COSTS, { method: 'PUT', body: { gc: 3, rules: {} } })).status).toBe(400);
    const r = await call(COSTS, { method: 'PUT', body: { gc: '에코일렉', rules: { freeM: 40, wire: { '25': 9000 }, pipe: {}, items: [] } } });
    expect(r.status).toBe(200);
    expect((await siteSurveyStore.costRulesFor('에코일렉')).freeM).toBe(40);
    expect((await siteSurveyStore.costRulesFor('에코일렉')).wire).toEqual({ '25': 9000 });
    expect((await siteSurveyStore.costRulesFor('네이비인프라')).freeM).toBe(30);
    expect((await siteSurveyStore.costRulesFor(null)).freeM).toBe(30);
    const board = await siteSurveyStore.costRulesBoard();
    expect(board.common.rules.freeM).toBe(30);
    expect(board.own['에코일렉']?.rules.freeM).toBe(40);
    expect(board.own['네이비인프라']).toBeUndefined();
    expect(board.gcOrgs).toContain('에코일렉');
    expect(board.gcOrgs).not.toContain('네이비인프라');
  });

  it('공통으로 되돌리기 — 그 뒤로는 공통 · 없는 것을 또 걷으면 거절 · 협력사는 못 한다', async () => {
    await signIn(USERS.ecoelec);
    expect((await call(COSTS_DROP, { method: 'DELETE', body: { gc: '에코일렉' } })).status).toBe(403);
    await signIn(USERS.admin);
    expect((await call(COSTS_DROP, { method: 'DELETE' })).status).toBe(400);
    expect((await call(COSTS_DROP, { method: 'DELETE', body: { gc: '에코일렉' } })).status).toBe(200);
    expect((await siteSurveyStore.costRulesFor('에코일렉')).freeM).toBe(30);
    const again = await call(COSTS_DROP, { method: 'DELETE', body: { gc: '에코일렉' } });
    expect(again.status).toBe(422);
    expect(again.json?.error).toBe('에코일렉 은(는) 따로 정한 단가가 없습니다 — 이미 공통을 따릅니다.');
  });
});
