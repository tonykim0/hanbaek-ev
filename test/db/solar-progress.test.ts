/**
 * 태양광 현장의 진행 — 실사관리 · 시공관리의 문(2026-12-16 계약관리를 실사관리에 합쳤다 · 보류) (2026-12-07 한백 「부지검토에 올린 곳들을 현장관리에 바로 넣을 수 있도록 ·
 * 실사관리 / 계약관리 / 시공관리로 나눠줘」 · 「한백이 실사 협력사 배정」).
 *
 * 부지 검토에서 바로 넣기(같은 부지는 한 번만) · 일마다 맡은 쪽(한백 · 실사 협력사 · 담당 협력사) · 실사 협력사가 그 현장을 보는가 ·
 * 파일 자리마다의 손 · 실사 협력사가 배정된 뒤의 지우기 · 진행 플랫폼 · 예상 용량(상담 때 적고 제안이 이어받는다 — 같은 날 「실사관리에서
 * 용량이랑 어디 플랫폼으로 진행하는지 적어줘야 할거같은데」). 판정 자체(차례 · 칸)는 test/solar/progress.test.ts 가 본다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { POST } from '@/app/api/solar/sites/route';
import { DELETE, PATCH as EDIT } from '@/app/api/solar/sites/[id]/route';
import { PATCH as PROGRESS } from '@/app/api/solar/sites/[id]/progress/route';
import { PATCH as CHECK } from '@/app/api/solar/sites/[id]/checklist/route';
import { SITE_NOT_FOUND, solarSiteStore } from '@/lib/data/solar-sites';
import { today } from '@/lib/date';
import { getDb } from '@/lib/db/client';
import { auditLog, solarSites, users } from '@/lib/db/schema';
import { CHECK_ITEMS, type Checklist } from '@/lib/solar/checklist';
import { PROPOSAL_PRODUCTS, stageOf, type FileSlot } from '@/lib/solar/progress';
import { actorOf, call, RUN, signIn, USERS, viewerOf } from './kit';

const made: string[] = [];
// 시험마다 다른 주소 — 같은 부지 검사가 다른 시험의 현장과 엮이지 않게(실행 표지 + 번호)
let seq = 0;
const addressOf = () => `시험시 시험구 시험동 ${RUN}-${++seq}`;
const review = { verdict: '적합', because: [], capacityKw: 120.4, basis: 'AI 지붕 배치 · 패널 200장', areaM2: 900, grid: '여유 있음', checkedAt: new Date().toISOString() };

async function quickAdd(user: (typeof USERS)[keyof typeof USERS], address: string, over: Record<string, unknown> = {}) {
  await signIn(user);
  const r = await call(POST, { body: { name: `시험 태양광 ${RUN}`, address, kind: 'roof', review, ...over } });
  if (r.status === 200 && !r.json?.existing) made.push(String(r.json?.id));
  return r;
}

async function step(user: (typeof USERS)[keyof typeof USERS], id: string, body: Record<string, unknown>) {
  await signIn(user);
  return call(PROGRESS, { method: 'PATCH', body, params: { id } });
}

async function check(user: (typeof USERS)[keyof typeof USERS], id: string, body: Record<string, unknown>) {
  await signIn(user);
  return call(CHECK, { method: 'PATCH', body, params: { id } });
}

/** 체크리스트에 다 답한 모습(지붕형 — 항목 전부) — 처음 제안은 이것이 차야 한다(2026-12-10). 길(라우트)을 보는 시험이 아닌 곳은 DB 에 바로 넣는다 */
const FULL: Checklist = Object.fromEntries(
  CHECK_ITEMS.map((i) => [i.key, { answer: i.options[0].label, note: i.options[0].note ? '메모' : null, by: 'test', at: today() }]),
);
const fillChecklist = (id: string) => getDb().update(solarSites).set({ checklist: FULL }).where(eq(solarSites.id, id));

/** 며칠 뒤(실사 예정일은 앞날이다) — YYYY-MM-DD 그대로 하루씩 */
const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const setSolar = (id: string, on: boolean) => getDb().update(users).set({ solar: on }).where(eq(users.id, id));
const stage = async (id: string) => stageOf((await solarSiteStore.get(id, viewerOf(USERS.admin)))!);

beforeAll(async () => {
  // 담당은 에코일렉, 실사 협력사는 네이비인프라 — 둘 다 태양광 참여여야 고르고 손을 쓴다
  await setSolar('ecoelec', true);
  await setSolar('navy', true);
});

afterAll(async () => {
  await setSolar('navy', false);
  if (made.length) await getDb().delete(solarSites).where(inArray(solarSites.id, made));
});

describe('부지 검토에서 바로 넣기', () => {
  it('그때의 검토 모습이 같이 남고, 같은 부지를 또 넣으면 새로 만들지 않고 그 현장을 알려 준다', async () => {
    const address = addressOf();
    const first = await quickAdd(USERS.admin, address, { org: '에코일렉' });
    expect(first.status).toBe(200);
    const id = String(first.json?.id);
    const site = await solarSiteStore.get(id, viewerOf(USERS.ecoelec));
    expect(site?.review).toMatchObject({ verdict: '적합', capacityKw: 120.4, grid: '여유 있음' });
    expect(site && stageOf(site)).toBe('상담');

    const again = await quickAdd(USERS.admin, address, { org: '에코일렉' });
    expect(again.json).toMatchObject({ id, existing: true });
    // 담당 협력사가 같은 부지를 넣어도 — 볼 수 있는 현장이라 그 현장으로
    expect((await quickAdd(USERS.ecoelec, address)).json).toMatchObject({ id, existing: true });
    // 상담 접수 폼(검토 없이)은 같은 주소라도 새로 넣는다 — 같은 주소의 다른 건물을 사람이 따로 적는 길
    const form = await quickAdd(USERS.ecoelec, address, { review: undefined });
    expect(form.json?.existing).toBeUndefined();
    expect(form.json?.id).not.toBe(id);
    const logs = await getDb().select().from(auditLog).where(and(eq(auditLog.action, `태양광 ${id}`), eq(auditLog.field, '부지 검토에서 넣음')));
    expect(logs.length).toBe(1);
  });

  it('두 창에서 같이 넣어도 현장은 하나다 — 주소 · 형태마다 잠그고 본다', async () => {
    const address = addressOf();
    await signIn(USERS.ecoelec);
    const [a, b] = await Promise.all([
      call(POST, { body: { name: `시험 태양광 ${RUN}`, address, kind: 'roof', review } }),
      call(POST, { body: { name: `시험 태양광 ${RUN}`, address, kind: 'roof', review } }),
    ]);
    for (const r of [a, b]) if (r.status === 200 && !r.json?.existing) made.push(String(r.json?.id));
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.json?.id).toBe(b.json?.id);
    expect([a.json?.existing, b.json?.existing].filter(Boolean).length).toBe(1);
  });

  it('남의 부지는 견주지 않는다 — 있다는 것을 알리지 않고 제 현장으로 넣는다 · 끝난 현장은 다시 넣는다', async () => {
    const address = addressOf();
    const eco = String((await quickAdd(USERS.ecoelec, address)).json?.id);
    const navy = await quickAdd(USERS.navy, address);
    expect(navy.status).toBe(200);
    expect(navy.json?.existing).toBeUndefined();
    expect(navy.json?.id).not.toBe(eco);

    // 설치 불가로 끝난 현장 — 같은 부지를 다시 넣으면 새 현장이다
    await getDb()
      .update(solarSites)
      .set({ surveyOrg: '네이비인프라', surveyDate: today(), surveyedAt: today(), surveyResult: '설치 불가', surveyNote: '지붕 노후' })
      .where(eq(solarSites.id, eco));
    const renewed = await quickAdd(USERS.ecoelec, address);
    expect(renewed.json?.existing).toBeUndefined();
    expect(renewed.json?.id).not.toBe(eco);
  });
});

describe('진행 — 일마다 맡은 쪽', () => {
  it('배정 → 실사 → 제안 → 계약 → 사업자 접수 → 시공, 쪽이 아니면 그 쪽의 말로 막는다', async () => {
    const id = String((await quickAdd(USERS.ecoelec, addressOf())).json?.id);
    const [P] = PROPOSAL_PRODUCTS;

    // 배정은 한백만 — 실사 협력사가 될 소속은 태양광 참여 협력사
    expect((await step(USERS.ecoelec, id, { action: 'assign', org: '네이비인프라' })).json?.error).toBe('한백만 하는 일입니다.');
    const off = await step(USERS.admin, id, { action: 'assign', org: '대상전력' });
    expect([off.status, String(off.json?.error)]).toEqual([422, expect.stringContaining('태양광 참여 협력사가 아닙니다')]);
    expect((await step(USERS.admin, id, { action: 'assign', org: '네이비인프라' })).status).toBe(200);

    // 실사 협력사가 그 현장을 본다(목록 · 한 곳)
    expect((await solarSiteStore.list(viewerOf(USERS.navy))).map((s) => s.id)).toContain(id);
    expect((await solarSiteStore.get(id, viewerOf(USERS.navy)))?.surveyOrg).toBe('네이비인프라');

    // 실사 일정 · 결과는 실사 협력사(담당 협력사는 못 한다)
    expect((await step(USERS.ecoelec, id, { action: 'schedule', date: addDays(today(), 3) })).json?.error).toBe('실사 협력사가 하는 일입니다.');
    expect((await step(USERS.navy, id, { action: 'schedule', date: addDays(today(), 3) })).status).toBe(200);
    expect(await stage(id)).toBe('실사 예정');
    expect((await step(USERS.navy, id, { action: 'result', result: '조건부 가능', kw: 88.8, note: '방수 보강' })).status).toBe(200);
    expect(await stage(id)).toBe('실사 완료');

    // 제안 · 계약 · 실패 · 사업자 접수 · 시공 날짜는 한백만(계약 · 실패 · 시공 날짜는 2026-12-07 「일단 한백이 적는거로」) — 담당 ·
    // 실사 협력사 모두 「한백만 하는 일」로 막는다
    expect((await step(USERS.ecoelec, id, { action: 'propose', partner: P.company, product: P.label })).json?.error).toBe('한백만 하는 일입니다.');
    // 체크리스트(지붕형 19개)에 다 답해야 제안한다(2026-12-10 · 12-11 실사 일곱) — 상담은 담당 협력사, 실사는 실사 협력사가 적는다
    const early = await step(USERS.admin, id, { action: 'propose', partner: P.company, product: P.label });
    expect([early.status, String(early.json?.error)]).toEqual([422, expect.stringContaining('체크리스트 19개 남음')]);
    for (const item of CHECK_ITEMS) {
      const [mine, other] = item.group === 'consult' ? [USERS.ecoelec, USERS.navy] : [USERS.navy, USERS.ecoelec];
      const body = { key: item.key, answer: item.options[0].label, note: item.options[0].note ? '메모' : null };
      expect((await check(other, id, body)).json?.error).toBe(item.group === 'consult' ? '담당 협력사가 하는 일입니다.' : '실사 협력사가 하는 일입니다.');
      expect((await check(mine, id, body)).status).toBe(200);
    }
    // 결과도 체크리스트도 다 찼다 — 실사관리의 「제안 대기」(2026-12-11 · 칸이 제안 단추와 같은 판정을 본다)
    expect(await stage(id)).toBe('제안 대기');
    expect((await step(USERS.admin, id, { action: 'propose', partner: P.company, product: P.label })).status).toBe(200);
    for (const user of [USERS.ecoelec, USERS.navy]) {
      expect((await step(user, id, { action: 'contract', date: today(), kw: 85 })).json?.error).toBe('한백만 하는 일입니다.');
      expect((await step(user, id, { action: 'fail', reason: '고객 변심' })).json?.error).toBe('한백만 하는 일입니다.');
    }
    expect((await step(USERS.admin, id, { action: 'contract', date: today(), kw: 85 })).status).toBe(200);
    expect((await step(USERS.ecoelec, id, { action: 'handover', date: today() })).json?.error).toBe('한백만 하는 일입니다.');
    expect((await step(USERS.admin, id, { action: 'handover', date: today() })).status).toBe(200);
    expect(await stage(id)).toBe('사업자 접수');
    for (const user of [USERS.ecoelec, USERS.navy]) {
      expect((await step(user, id, { action: 'build', key: 'permitAt', date: today() })).json?.error).toBe('한백만 하는 일입니다.');
    }
    expect((await step(USERS.admin, id, { action: 'build', key: 'permitAt', date: today() })).status).toBe(200);
    expect(await stage(id)).toBe('발전사업허가');

    // 차례가 아닌 일은 그 까닭으로(422) — 실사 결과는 제안 뒤 잠긴다
    const locked = await step(USERS.navy, id, { action: 'result', result: null });
    expect([locked.status, String(locked.json?.error)]).toEqual([422, expect.stringContaining('제안을 먼저 무릅니다')]);

    // 일마다 감사 기록
    const fields = (await getDb().select().from(auditLog).where(eq(auditLog.action, `태양광 ${id}`))).map((l) => l.field);
    expect(fields).toEqual(expect.arrayContaining(['실사 협력사 배정', '실사일', '실사 결과', '체크리스트 · 집합건물', '제안', '계약 체결', '사업자 접수', '발전사업허가일']));
    // 사업자 접수 뒤에는 체크리스트가 잠긴다(한백도)
    const sealed = await check(USERS.admin, id, { key: 'drawing', answer: '없음' });
    expect([sealed.status, String(sealed.json?.error)]).toEqual([422, expect.stringContaining('사업자 접수를 먼저 무릅니다')]);
  });

  it('열람 전용은 403 · 남의 현장은 「찾지 못했습니다」 · 모르는 일은 400 · 참여를 끄면 실사 협력사도 손을 못 쓴다', async () => {
    const id = String((await quickAdd(USERS.ecoelec, addressOf())).json?.id);
    expect((await step(USERS.viewer, id, { action: 'assign', org: '네이비인프라' })).status).toBe(403);
    // 배정 전의 네이비인프라는 이 현장과 상관없는 참여 협력사다 — 있는지도 안 알린다
    const stranger = await step(USERS.navy, id, { action: 'schedule', date: today() });
    expect([stranger.status, stranger.json?.error]).toEqual([422, SITE_NOT_FOUND]);
    // 참여하지 않는 협력사는 현장을 찾기도 전에 막힌다
    expect((await step(USERS.daesang, id, { action: 'schedule', date: today() })).status).toBe(422);
    expect((await step(USERS.admin, id, { action: 'drop' })).status).toBe(400);

    expect((await step(USERS.admin, id, { action: 'assign', org: '네이비인프라' })).status).toBe(200);
    await setSolar('navy', false);
    try {
      const r = await step(USERS.navy, id, { action: 'schedule', date: today() });
      expect([r.status, String(r.json?.error)]).toEqual([422, expect.stringContaining('태양광에 참여하는 계정만')]);
    } finally {
      await setSolar('navy', true);
    }
  });

  it('실사 협력사를 바꾸면 잡힌 실사일이 걷히고, 앞 협력사는 그 현장을 더 못 본다', async () => {
    const id = String((await quickAdd(USERS.ecoelec, addressOf())).json?.id);
    expect((await step(USERS.admin, id, { action: 'assign', org: '네이비인프라' })).status).toBe(200);
    expect((await step(USERS.navy, id, { action: 'schedule', date: addDays(today(), 2) })).status).toBe(200);
    expect((await step(USERS.admin, id, { action: 'assign', org: '에코일렉' })).status).toBe(200);
    const site = await solarSiteStore.get(id, viewerOf(USERS.admin));
    expect([site?.surveyOrg, site?.surveyDate]).toEqual(['에코일렉', null]);
    expect(await solarSiteStore.get(id, viewerOf(USERS.navy))).toBeNull();
  });
});

describe('보류 — 담당 협력사 · 한백이 건다 (2026-12-16)', () => {
  it('재접촉일 · 사유로 걸고, 실사 협력사 · 열람 전용은 못 걸고, 일이 적히면 풀리고, 「다시 진행」이 무른다 · 감사 기록', async () => {
    const id = String((await quickAdd(USERS.ecoelec, addressOf())).json?.id);
    expect((await step(USERS.admin, id, { action: 'assign', org: '네이비인프라' })).status).toBe(200);
    const until = addDays(today(), 10);
    // 실사 협력사의 일이 아니다 — 영업을 이어가는 쪽(담당 협력사)
    const surveyor = await step(USERS.navy, id, { action: 'hold', until, reason: '고객 출장' });
    expect([surveyor.status, String(surveyor.json?.error)]).toEqual([422, expect.stringContaining('담당 협력사')]);
    expect((await step(USERS.viewer, id, { action: 'hold', until, reason: '고객 출장' })).status).toBe(403);
    // 오늘은 재접촉일이 아니다 · 사유 없이는 못 건다
    expect((await step(USERS.ecoelec, id, { action: 'hold', until: today(), reason: '고객 출장' })).status).toBe(422);
    expect((await step(USERS.ecoelec, id, { action: 'hold', until })).status).toBe(422);

    expect((await step(USERS.ecoelec, id, { action: 'hold', until, reason: '고객 출장' })).status).toBe(200);
    let site = (await solarSiteStore.get(id, viewerOf(USERS.admin)))!;
    expect([site.heldAt, site.holdUntil, site.holdReason, stageOf(site)]).toEqual([today(), until, '고객 출장', '상담']);
    const [audit] = await getDb()
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, `태양광 ${id}`), eq(auditLog.field, '보류')));
    expect(audit?.newValue).toContain('고객 출장');

    // 실사 협력사가 실사일을 잡으면 다시 움직인 것 — 보류가 저절로 풀린다
    expect((await step(USERS.navy, id, { action: 'schedule', date: addDays(today(), 3) })).status).toBe(200);
    site = (await solarSiteStore.get(id, viewerOf(USERS.admin)))!;
    expect([site.heldAt, site.holdUntil, site.holdReason]).toEqual([null, null, null]);

    // 다시 걸고 한백이 「다시 진행」
    expect((await step(USERS.ecoelec, id, { action: 'hold', until, reason: '이사회 뒤' })).status).toBe(200);
    expect((await step(USERS.admin, id, { action: 'hold', until: null })).status).toBe(200);
    site = (await solarSiteStore.get(id, viewerOf(USERS.admin)))!;
    expect(site.heldAt).toBeNull();
  });
});

describe('지우기 · 파일 — 실사 협력사가 붙은 뒤', () => {
  const fileOf = (id: string, n: number, slot?: FileSlot) => ({
    url: `https://x.public.blob.vercel-storage.com/solar-sites/${id}/p${n}.pdf`,
    name: `서류${n}.pdf`,
    size: 1000,
    at: new Date().toISOString(),
    by: 'test',
    ...(slot ? { slot } : {}),
  });

  it('담당 협력사는 실사 협력사 배정 전에만 지운다 — 그 뒤는 한백만', async () => {
    const id = String((await quickAdd(USERS.ecoelec, addressOf())).json?.id);
    expect((await step(USERS.admin, id, { action: 'assign', org: '네이비인프라' })).status).toBe(200);
    await signIn(USERS.ecoelec);
    const refused = await call(DELETE, { method: 'DELETE', params: { id } });
    expect([refused.status, String(refused.json?.error)]).toEqual([422, expect.stringContaining('한백만 지웁니다')]);
    await signIn(USERS.navy);
    expect((await call(DELETE, { method: 'DELETE', params: { id } })).status).toBe(422);
    await signIn(USERS.admin);
    expect((await call(DELETE, { method: 'DELETE', params: { id } })).status).toBe(200);
    made.splice(made.indexOf(id), 1);
  });

  it('실사보고서는 실사 협력사, 나머지 자리는 담당 협력사가 올리고 뺀다', async () => {
    const id = String((await quickAdd(USERS.ecoelec, addressOf())).json?.id);
    expect((await step(USERS.admin, id, { action: 'assign', org: '네이비인프라' })).status).toBe(200);
    const eco = actorOf(USERS.ecoelec);
    const navy = actorOf(USERS.navy);

    await solarSiteStore.attachFile(id, fileOf(id, 1, 'survey'), navy);
    await expect(solarSiteStore.attachFile(id, fileOf(id, 2, 'survey'), eco)).rejects.toThrow('실사 협력사가 하는 일입니다.');
    await expect(solarSiteStore.attachFile(id, fileOf(id, 3), navy)).rejects.toThrow('담당 협력사가 하는 일입니다.');
    await expect(solarSiteStore.attachFile(id, fileOf(id, 4, 'contract'), navy)).rejects.toThrow('담당 협력사가 하는 일입니다.');
    await solarSiteStore.attachFile(id, fileOf(id, 5, 'contract'), eco);
    await expect(solarSiteStore.assertEditable(id, navy, 'build')).rejects.toThrow('담당 협력사가 하는 일입니다.');
    await solarSiteStore.assertEditable(id, navy, 'survey');

    const files = (await solarSiteStore.get(id, viewerOf(USERS.navy)))?.files ?? [];
    expect(files.map((f) => [f.name, f.slot])).toEqual([['서류1.pdf', 'survey'], ['서류5.pdf', 'contract']]);
    await expect(solarSiteStore.removeFile(id, fileOf(id, 1).url, eco)).rejects.toThrow('실사 협력사가 하는 일입니다.');
    await solarSiteStore.removeFile(id, fileOf(id, 1).url, navy);

    const fields = (await getDb().select().from(auditLog).where(eq(auditLog.action, `태양광 ${id}`))).map((l) => l.field);
    expect(fields).toEqual(expect.arrayContaining(['실사보고서 올림', '계약 서류 올림', '실사보고서 뺌']));
  });
});

describe('진행 플랫폼 · 예상 용량 — 상담 때 적고 제안이 이어받는다', () => {
  const [P, Q] = PROPOSAL_PRODUCTS;
  const edit = async (user: (typeof USERS)[keyof typeof USERS], id: string, body: Record<string, unknown>) => {
    await signIn(user);
    return call(EDIT, { method: 'PATCH', body, params: { id } });
  };
  const get = async (id: string) => (await solarSiteStore.get(id, viewerOf(USERS.admin)))!;

  it('부지 검토에서 넣으면 예상 용량이 그때의 설치 가능 용량 · 적은 값이 앞선다 · 비워도 접수 · 틀린 값은 그 칸의 말로', async () => {
    const quick = String((await quickAdd(USERS.ecoelec, addressOf(), { partner: P.company, product: P.label })).json?.id);
    expect(await get(quick)).toMatchObject({ expectedKw: 120.4, partner: P.company, product: P.label });
    const typed = String((await quickAdd(USERS.ecoelec, addressOf(), { expectedKw: 77 })).json?.id);
    expect((await get(typed)).expectedKw).toBe(77);
    // 상담 접수 폼(검토 없이) — 적은 대로, 비우면 미정
    const form = String((await quickAdd(USERS.ecoelec, addressOf(), { review: undefined, expectedKw: '88.8' })).json?.id);
    expect(await get(form)).toMatchObject({ expectedKw: 88.8, partner: null, product: null });
    const empty = String((await quickAdd(USERS.ecoelec, addressOf(), { review: undefined })).json?.id);
    expect(await get(empty)).toMatchObject({ expectedKw: null, partner: null, product: null });

    const bad = await quickAdd(USERS.ecoelec, addressOf(), { review: undefined, partner: P.company, product: '없는 상품' });
    expect([bad.status, String(bad.json?.error)]).toEqual([422, expect.stringContaining('진행 플랫폼')]);
    const half = await quickAdd(USERS.ecoelec, addressOf(), { review: undefined, partner: P.company });
    expect([half.status, String(half.json?.error)]).toEqual([422, expect.stringContaining('진행 플랫폼')]);
    const badKw = await quickAdd(USERS.ecoelec, addressOf(), { review: undefined, expectedKw: '-3' });
    expect([badKw.status, String(badKw.json?.error)]).toEqual([422, expect.stringContaining('예상 용량')]);

    const [log] = await getDb().select().from(auditLog).where(and(eq(auditLog.action, `태양광 ${quick}`), eq(auditLog.field, '부지 검토에서 넣음')));
    expect(log?.newValue).toContain(`${P.company} · ${P.label}`);
    expect(log?.newValue).toContain('예상 120.4kW');
  });

  it('제안 전에는 담당 협력사 · 한백이 고치고, 제안은 이어받아 바꾸고, 제안 뒤에는 상담 칸에서 못 바꾼다 · 무르면 플랫폼은 남는다', async () => {
    const id = String((await quickAdd(USERS.ecoelec, addressOf())).json?.id);
    expect((await edit(USERS.ecoelec, id, { partner: P.company, product: P.label, expectedKw: '100' })).status).toBe(200);
    expect(await get(id)).toMatchObject({ partner: P.company, product: P.label, expectedKw: 100 });

    // 실사 협력사는 상담 칸을 못 고친다(담당 협력사의 일)
    expect((await step(USERS.admin, id, { action: 'assign', org: '네이비인프라' })).status).toBe(200);
    expect((await edit(USERS.navy, id, { partner: Q.company, product: Q.label })).json?.error).toBe('담당 협력사가 하는 일입니다.');
    expect((await step(USERS.navy, id, { action: 'schedule', date: addDays(today(), 1) })).status).toBe(200);
    expect((await step(USERS.navy, id, { action: 'result', result: '설치 가능', kw: 98 })).status).toBe(200);
    await fillChecklist(id);

    // 제안 — 한백이 상담 때 적은 것을 바꿔 제안하면 그것이 현장의 플랫폼이다
    expect((await step(USERS.admin, id, { action: 'propose', partner: Q.company, product: Q.label })).status).toBe(200);
    expect(await get(id)).toMatchObject({ partner: Q.company, product: Q.label });

    // 제안 뒤 — 상담 칸에서 플랫폼을 바꾸면 막는다(한백도) · 같은 값 · 플랫폼을 안 건드린 고치기는 된다
    for (const user of [USERS.ecoelec, USERS.admin]) {
      const r = await edit(user, id, { partner: P.company, product: P.label });
      expect([r.status, String(r.json?.error)]).toEqual([422, expect.stringContaining('제안에서 고칩니다')]);
    }
    expect((await edit(USERS.ecoelec, id, { partner: Q.company, product: Q.label })).status).toBe(200);
    expect((await edit(USERS.ecoelec, id, { customer: '제안 뒤 고객', expectedKw: '' })).status).toBe(200);
    expect(await get(id)).toMatchObject({ customer: '제안 뒤 고객', expectedKw: null, partner: Q.company, product: Q.label });

    // 제안 무르기 — 제안일만 걷히고 플랫폼은 남는다 · 그러면 다시 상담 칸에서 고친다(비우기까지)
    expect((await step(USERS.admin, id, { action: 'propose', partner: null })).status).toBe(200);
    expect(await get(id)).toMatchObject({ proposedAt: null, partner: Q.company, product: Q.label });
    expect((await edit(USERS.ecoelec, id, { partner: null, product: null })).status).toBe(200);
    expect(await get(id)).toMatchObject({ partner: null, product: null });

    const logs = await getDb().select().from(auditLog).where(eq(auditLog.action, `태양광 ${id}`));
    expect(logs.map((l) => l.field)).toEqual(expect.arrayContaining(['진행 플랫폼', '예상 용량', '제안', '제안 취소']));
    expect(logs.filter((l) => l.field === '진행 플랫폼').map((l) => [l.oldValue, l.newValue])).toEqual(
      expect.arrayContaining([[null, `${P.company} · ${P.label}`], [`${Q.company} · ${Q.label}`, null]]),
    );
  });
});

describe('체크리스트 — 답 하나씩 · 제안 뒤 · 손 (2026-12-10)', () => {
  it('메모가 필요한 답은 메모와 같이 · 제안 전에는 지우고 제안 뒤에는 다른 답으로만 · 열람 전용 403 · 모르는 항목 400 · 남의 현장은 없다', async () => {
    const id = String((await quickAdd(USERS.ecoelec, addressOf())).json?.id);
    // 배정 전에도 담당 협력사는 상담 항목을 적는다 — 체크리스트는 배정을 막지 않는다
    const half = await check(USERS.ecoelec, id, { key: 'encumbrance', answer: '있음' });
    expect([half.status, String(half.json?.error)]).toEqual([422, expect.stringContaining('무엇이 있는지')]);
    expect((await check(USERS.ecoelec, id, { key: 'encumbrance', answer: '있음', note: '근저당 1건' })).status).toBe(200);
    expect((await solarSiteStore.get(id, viewerOf(USERS.ecoelec)))?.checklist.encumbrance).toMatchObject({ answer: '있음', note: '근저당 1건', by: 'ecoelec' });
    expect((await check(USERS.ecoelec, id, { key: 'encumbrance', answer: null })).status).toBe(200);
    expect((await solarSiteStore.get(id, viewerOf(USERS.ecoelec)))?.checklist.encumbrance).toBeUndefined();

    expect((await check(USERS.viewer, id, { key: 'roof', answer: '양호' })).status).toBe(403);
    expect((await check(USERS.admin, id, { key: 'nope', answer: '양호' })).status).toBe(400);
    // 배정 전의 네이비인프라는 이 현장을 모른다
    expect((await check(USERS.navy, id, { key: 'roof', answer: '양호' })).json?.error).toBe(SITE_NOT_FOUND);

    // 실사 완료 → 다 채우고 제안 → 지우기는 막히고 다른 답으로는 고친다
    expect((await step(USERS.admin, id, { action: 'assign', org: '네이비인프라' })).status).toBe(200);
    expect((await step(USERS.navy, id, { action: 'schedule', date: addDays(today(), 1) })).status).toBe(200);
    expect((await step(USERS.navy, id, { action: 'result', result: '설치 가능', kw: 50 })).status).toBe(200);
    await fillChecklist(id);
    const [P] = PROPOSAL_PRODUCTS;
    expect((await step(USERS.admin, id, { action: 'propose', partner: P.company, product: P.label })).status).toBe(200);
    const clear = await check(USERS.ecoelec, id, { key: 'decision', answer: null });
    expect([clear.status, String(clear.json?.error)]).toEqual([422, expect.stringContaining('제안 뒤에는 답을 지울 수 없습니다')]);
    expect((await check(USERS.ecoelec, id, { key: 'decision', answer: '진행 중', note: '관리단 집회 예정' })).status).toBe(200);

    const logs = await getDb().select().from(auditLog).where(and(eq(auditLog.action, `태양광 ${id}`), eq(auditLog.field, '체크리스트 · 의사결정 (이사회 · 관리단 · 주무관청)')));
    expect(logs.map((l) => [l.oldValue, l.newValue])).toEqual([['필요 없음', '진행 중 · 관리단 집회 예정']]);
  });

  it('지상형에는 지붕 항목이 없다 — 적으면 422, 전기 항목은 적힌다 (2026-12-11 실사 일곱)', async () => {
    const id = String((await quickAdd(USERS.ecoelec, addressOf(), { kind: 'ground' })).json?.id);
    expect((await step(USERS.admin, id, { action: 'assign', org: '네이비인프라' })).status).toBe(200);
    const roof = await check(USERS.navy, id, { key: 'roofType', answer: '철근콘크리트' });
    expect([roof.status, String(roof.json?.error)]).toEqual([422, expect.stringContaining('지상형 현장에는 없는 항목')]);
    expect((await check(USERS.navy, id, { key: 'grid', answer: '전주 신설 필요', note: '정문 앞 40m' })).status).toBe(200);
    expect((await solarSiteStore.get(id, viewerOf(USERS.navy)))?.checklist.grid).toMatchObject({ answer: '전주 신설 필요', note: '정문 앞 40m', by: 'navy' });
  });
});
