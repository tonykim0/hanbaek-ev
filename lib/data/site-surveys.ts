/**
 * 실사 저장소 — 요청 · 시공팀 지정 · 일정 · 결과 · 계약 체결 · 실패 · 접수 연결 · 파일 · 공사 단가 (migrations/0145, 2026-12-01).
 *
 * 판정은 lib/site-survey 한 곳이다(화면이 단추를 세우는 판정과 같다). 쓰기는 모두 그 실사 줄을 잠그고(for update) 잠근 줄로
 * 판정한다 — 영업사가 「계약 체결」을 누르는 사이에 시공팀이 결과를 고치는 경합에서, 늦은 쪽은 바뀐 줄을 보고 막힌다.
 * 감사기록은 현장 칸을 비우고 action 에 「실사 SV-…」(접수로 이은 때만 그 현장 칸에도 한 줄).
 *
 * ★보낸 소속은 쓰지 않는다★ — 요청한 영업사는 요청한 계정의 소속이다(한백 관리자만 고른다). 접수의 규칙과 같다.
 * 열람 전용의 쓰기는 쓰기 껍데기가 먼저 막는다.
 */
import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { getDb, hasDatabase } from '@/lib/db/client';
import { writeAudit } from '@/lib/db/audit';
import { dbSlot } from './db-slot';
import { siteSurveys, surveyCostRules, users } from '@/lib/db/schema';
import { isHanbaek, normalizeOrg, type Role } from '@/lib/roles';
import { isDay } from '@/lib/fact-read';
import { today } from '@/lib/date';
import type { Actor, Viewer } from '@/lib/auth/types';
import type { BizType, CpoName, PowerType } from '@/types/project';
import {
  canAssignGc, canContract, canEditRequest, canFail, canIntake, canRecord, canReopen, canRemove, canRequest, canSchedule, canSee,
  canUncontract, cleanRequest, cleanResult, EMPTY_EXISTING, isResurvey, onSalesSide, resultBlocker, stageOf, surveyFilePrefix, surveyIdOf,
  SURVEY_LIMITS, surveyTodoOf, type Existing, type RequestInput, type SiteSurvey, type SurveyFile, type SurveyResult,
} from '@/lib/site-survey';
import { cleanCostRules, costRulesOf, linesTotal, type CostRules } from '@/lib/site-survey-costs';

/** 남의 실사 · 없는 실사 — 같은 말로 답한다(있는지도 안 알린다) */
export const SURVEY_NOT_FOUND = '그 실사를 찾지 못했습니다.';
const NO_DB = '실사 저장소(DB)가 연결되지 않았습니다.';
/** 공사 단가 — 공통 한 줄 */
const COST_RULES_ID = 'default';
/**
 * 시공사마다 따로 정한 공사 단가의 줄 — id 가 「gc:<소속>」(한백 2026-12-01 「공사단가는 시공사별로 따로 기준을 갖고 갈 수 있나」).
 * ★소속 이름이 열쇠다★ — 협력사 상호가 바뀌면 계정 소속 · 현장 영업사 · 시공사 · 실사 영업사 · 시공팀과 같이 이 id 도 바꾼다.
 */
const GC_RULES_PREFIX = 'gc:';
const gcRulesId = (org: string) => `${GC_RULES_PREFIX}${org}`;

/** 저장한 공사 단가 한 벌 — 단가와 마지막 저장(때 · 계정) */
export interface SavedCostRules {
  rules: CostRules;
  at: string | null;
  by: string | null;
}

type Row = typeof siteSurveys.$inferSelect;
type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

const iso = (d: Date | null) => (d ? d.toISOString() : null);

function surveyOf(r: Row): SiteSurvey {
  const ex = (r.existing ?? {}) as Partial<Existing>;
  const n = (v: unknown) => (typeof v === 'number' ? v : null);
  return {
    id: r.id,
    name: r.name,
    address: r.address,
    addressDetail: r.addressDetail,
    parking: r.parking,
    existing: { ...EMPTY_EXISTING, fast: n(ex.fast), slow: n(ex.slow), billing: n(ex.billing) },
    cpo: r.cpo as CpoName | null,
    bizType: r.bizType as BizType | null,
    qty: r.qty,
    contactName: r.contactName,
    contactPhone: r.contactPhone,
    request: r.request,
    salesOrg: r.salesOrg,
    gcOrg: r.gcOrg,
    requestedBy: r.requestedBy,
    requestedAt: r.requestedAt.toISOString(),
    surveyDate: r.surveyDate,
    scheduledAt: iso(r.scheduledAt),
    surveyedAt: iso(r.surveyedAt),
    surveyedBy: r.surveyedBy,
    result: r.result as SurveyResult | null,
    powerType: r.powerType as PowerType | null,
    extraWork: r.extraWork,
    extraLines: r.extraLines ?? [],
    materialLines: r.materialLines ?? [],
    files: r.files ?? [],
    contractedAt: iso(r.contractedAt),
    failedAt: iso(r.failedAt),
    failReason: r.failReason,
    reopenedAt: iso(r.reopenedAt),
    projectId: r.projectId,
    updatedAt: iso(r.updatedAt),
  };
}

/** 그 구분의 계정이 있는 소속 — 쓰는 중인 계정만(계정설정에서 바뀌는 값이라 지금 값으로 읽는다) */
async function orgsOf(roles: readonly Role[]): Promise<string[]> {
  const rows = await getDb()
    .selectDistinct({ org: users.org })
    .from(users)
    .where(and(eq(users.active, true), isNotNull(users.org), inArray(users.role, [...roles])));
  return rows.map((r) => r.org!).filter((o) => o.trim()).sort((a, b) => a.localeCompare(b, 'ko'));
}

/** 그 실사 줄을 잠그고 읽는다 — 못 보는 실사는 없는 것과 같은 말로 */
async function lockSurvey(tx: Tx, id: string, actor: Actor): Promise<SiteSurvey> {
  const [row] = await tx.select().from(siteSurveys).where(eq(siteSurveys.id, id)).limit(1).for('update');
  if (!row) throw new Error(SURVEY_NOT_FOUND);
  const s = surveyOf(row);
  if (!canSee(actor, s)) throw new Error(SURVEY_NOT_FOUND);
  return s;
}

const audit = (tx: Tx, id: string, actor: Actor, field: string, oldValue?: string | null, newValue?: string | null) =>
  writeAudit(tx, { projectId: null, actor, action: `실사 ${id}`, field, oldValue: oldValue ?? null, newValue: newValue ?? null });

/** 결과 한 줄 — 감사기록 · 알림에 같은 말 */
const resultLine = (s: Pick<SiteSurvey, 'result' | 'powerType' | 'extraWork' | 'extraLines' | 'materialLines'>) =>
  s.result
    ? [
        s.result,
        s.powerType,
        s.extraWork?.trim() || null,
        s.extraLines.length ? `추가공사비 ${linesTotal(s.extraLines).toLocaleString('ko-KR')}원` : null,
        s.materialLines.length ? `자재비 ${linesTotal(s.materialLines).toLocaleString('ko-KR')}원` : null,
      ].filter(Boolean).join(' · ')
    : null;

const REQUEST_FIELD: Record<keyof RequestInput, string> = {
  name: '현장명', address: '주소', addressDetail: '상세 주소', parking: '주차면 수', existing: '기설치', cpo: '운영사', bizType: '사업구분',
  qty: '설치 희망 대수', contactName: '현장 담당자', contactPhone: '연락처', request: '요청 메모',
};
/** 감사기록의 값 — 기설치는 「급속 0 · 완속 4 · 과금형 2」 */
const shown = (v: unknown): string | null => {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'object') {
    const e = v as Partial<Existing>;
    return `급속 ${e.fast ?? '—'} · 완속 ${e.slow ?? '—'} · 과금형 ${e.billing ?? '—'}`;
  }
  return String(v);
};

/** 「지금은 요청을 고칠 수 없습니다」 — what 은 「…ㄹ」까지 적는다(「고칠」 · 「취소할」) */
const NOT_YET = (what: string) => new Error(`지금은 ${what} 수 없습니다 — 화면을 새로 고쳐 지금 단계를 확인해 주세요.`);

export const siteSurveyStore = {
  async list(viewer: Viewer): Promise<SiteSurvey[]> {
    if (!hasDatabase()) return [];
    const db = getDb();
    if (isHanbaek(viewer.role)) return (await db.select().from(siteSurveys).orderBy(desc(siteSurveys.requestedAt))).map(surveyOf);
    if (!viewer.org) return [];
    const rows = await db
      .select()
      .from(siteSurveys)
      .where(or(eq(siteSurveys.salesOrg, viewer.org), eq(siteSurveys.gcOrg, viewer.org)))
      .orderBy(desc(siteSurveys.requestedAt));
    return rows.map(surveyOf);
  },

  async get(id: string, viewer: Viewer): Promise<SiteSurvey | null> {
    if (!hasDatabase()) return null;
    const [row] = await getDb().select().from(siteSurveys).where(eq(siteSurveys.id, id)).limit(1);
    if (!row) return null;
    const s = surveyOf(row);
    return canSee(viewer, s) ? s : null;
  },

  /**
   * 이 계정의 차례인 실사 — 사이드바 「실사관리」의 수 · 할 일(lib/todos). 한백의 눈은 한백의 차례(시공팀 지정 — 2026-12-02 「다른방법으로
   * 진행」), 협력사는 제 소속 쪽의 차례(2026-12-07 「내 차례 수」). 판정은 lib/site-survey surveyTodoOf 한 곳이다(보드 카드와 같은 turnOf ·
   * 현장 할 일과 같은 turnIsMine). 쿼리는 그 앞에서 닫히지 않고 볼 수 있는 열린 실사(접수 · 실패 전)로만 좁힌다 — 남의 실사를 세지 않는다.
   * 오래 기다린 것이 앞.
   */
  async turns(viewer: Viewer): Promise<SiteSurvey[]> {
    if (!hasDatabase()) return [];
    const open = and(isNull(siteSurveys.projectId), isNull(siteSurveys.failedAt));
    const org = viewer.org;
    const seen = isHanbaek(viewer.role) ? open : org ? and(open, or(eq(siteSurveys.salesOrg, org), eq(siteSurveys.gcOrg, org))) : null;
    if (!seen) return [];
    const rows = await dbSlot(() => getDb().select().from(siteSurveys).where(seen).orderBy(asc(siteSurveys.requestedAt)));
    return rows.map(surveyOf).filter((s) => surveyTodoOf(viewer, s) !== null);
  },

  /** 그 현장을 낳은 실사 — 현장 상세의 「실사 SV-… →」 고리. 현장을 보는 사람만 부른다(부르는 쪽이 본다) */
  async ofProject(projectId: string): Promise<{ id: string } | null> {
    if (!hasDatabase()) return null;
    const [row] = await getDb().select({ id: siteSurveys.id }).from(siteSurveys).where(eq(siteSurveys.projectId, projectId)).limit(1);
    return row ?? null;
  },

  /** 시공팀으로 고를 수 있는 소속 — 시공 · 턴키 계정이 있는 협력사 */
  gcOrgs: () => (hasDatabase() ? orgsOf(['cons', 'salesCons']) : Promise.resolve([])),
  /** 영업사로 고를 수 있는 소속 — 한백 관리자가 대신 요청할 때. 영업 계정이 있는 소속만(턴키는 요청이 없다 — lib/site-survey canRequest) */
  salesOrgs: () => (hasDatabase() ? orgsOf(['sales']) : Promise.resolve([])),

  /**
   * 실사 요청 — 영업사는 제 소속이 영업사(보낸 salesOrg 는 안 본다)이고 ★시공팀 없이 들어온다★ — 한백이 배정한다
   * (2026-12-02 · 보낸 gcOrg 는 안 본다). 턴키는 요청하지 않는다(canRequest). 한백 관리자는 영업사를 고르고 시공팀은 골라도 비워도 된다.
   */
  async create(raw: unknown, actor: Actor): Promise<SiteSurvey> {
    if (!hasDatabase()) throw new Error(NO_DB);
    if (!canRequest(actor.role)) throw new Error('실사는 영업사가 요청합니다.');
    const input = cleanRequest(raw);
    const sent = (raw && typeof raw === 'object' ? raw : {}) as { salesOrg?: unknown; gcOrg?: unknown };
    let salesOrg: string | null;
    let gcOrg: string | null;
    if (actor.role === 'admin') {
      salesOrg = normalizeOrg(typeof sent.salesOrg === 'string' ? sent.salesOrg : null);
      if (!salesOrg) throw new Error('영업사를 골라 주세요.');
      if (!(await orgsOf(['sales'])).includes(salesOrg)) throw new Error(`${salesOrg} 은(는) 영업 계정이 있는 협력사가 아닙니다.`);
      gcOrg = normalizeOrg(typeof sent.gcOrg === 'string' ? sent.gcOrg : null);
      if (gcOrg && !(await orgsOf(['cons', 'salesCons'])).includes(gcOrg)) throw new Error(`${gcOrg} 은(는) 시공 계정이 있는 협력사가 아닙니다.`);
    } else {
      salesOrg = actor.org;
      if (!salesOrg) throw new Error('소속이 없는 계정은 실사를 요청할 수 없습니다.');
      // 시공팀은 한백이 배정한다(lib/site-survey canAssignGc) — 영업사가 보내도 안 본다
      gcOrg = null;
    }
    const db = getDb();
    return db.transaction(async (tx) => {
      const [{ n }] = await tx.execute<{ n: string }>(sql`select nextval('site_surveys_seq') as n`);
      const id = surveyIdOf(Number(today().slice(0, 4)), Number(n));
      const [row] = await tx
        .insert(siteSurveys)
        .values({ id, ...input, salesOrg, gcOrg, requestedBy: actor.id })
        .returning();
      await audit(tx, id, actor, '실사 요청', null, `${input.name} · ${input.address} · 영업사 ${salesOrg}${gcOrg ? ` · 시공팀 ${gcOrg}` : ''}`);
      return surveyOf(row);
    });
  },

  /** 요청 고치기 — 보낸 칸을 지금 값에 얹어 같은 규칙(cleanRequest)으로 본다 */
  async updateRequest(id: string, raw: unknown, actor: Actor): Promise<void> {
    if (!hasDatabase()) throw new Error(NO_DB);
    await getDb().transaction(async (tx) => {
      const s = await lockSurvey(tx, id, actor);
      if (!canEditRequest(actor, s)) throw NOT_YET('요청을 고칠');
      const patch = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
      const next = cleanRequest({ ...s, ...patch, existing: { ...s.existing, ...((patch.existing as object) ?? {}) } });
      const changed = (Object.keys(REQUEST_FIELD) as (keyof RequestInput)[]).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(s[k]));
      if (!changed.length) return;
      await tx.update(siteSurveys).set({ ...next, updatedAt: new Date() }).where(eq(siteSurveys.id, id));
      for (const k of changed) await audit(tx, id, actor, REQUEST_FIELD[k], shown(s[k]), shown(next[k]));
    });
  },

  /**
   * 시공팀 배정 · 바꾸기 · 비우기 — 한백 관리자만, 결과 전(lib/site-survey canAssignGc).
   * 일정이 잡힌 뒤에 시공팀을 바꾸면 일정도 걷는다(새 시공팀이 잡는다).
   */
  async assignGc(id: string, raw: unknown, actor: Actor): Promise<void> {
    if (!hasDatabase()) throw new Error(NO_DB);
    const org = normalizeOrg(typeof raw === 'string' ? raw : null);
    if (org && !(await orgsOf(['cons', 'salesCons'])).includes(org)) throw new Error(`${org} 은(는) 시공 계정이 있는 협력사가 아닙니다.`);
    await getDb().transaction(async (tx) => {
      const s = await lockSurvey(tx, id, actor);
      if (!canAssignGc(actor, s)) throw NOT_YET('시공팀을 바꿀');
      if (org === s.gcOrg) return;
      const dropDate = !!s.surveyDate;
      await tx
        .update(siteSurveys)
        .set({ gcOrg: org, ...(dropDate ? { surveyDate: null, scheduledAt: null, scheduledBy: null } : {}), updatedAt: new Date() })
        .where(eq(siteSurveys.id, id));
      await audit(tx, id, actor, '시공팀', s.gcOrg, org);
      if (dropDate) await audit(tx, id, actor, '실사일', s.surveyDate, null);
    });
  },

  /**
   * 실사 일정 — 시공팀, 결과 전. 실사 거부를 받은 실사에 잡으면 ★재실사★다: 거부 결과를 걷고 실사 예정으로 돌아간다
   * (거부 사유는 감사기록에 남고, 붙은 파일은 그대로다).
   */
  async schedule(id: string, raw: unknown, actor: Actor): Promise<void> {
    if (!hasDatabase()) throw new Error(NO_DB);
    const date = typeof raw === 'string' ? raw.trim() : '';
    if (!isDay(date)) throw new Error('실사일을 날짜로 골라 주세요.');
    await getDb().transaction(async (tx) => {
      const s = await lockSurvey(tx, id, actor);
      if (!canSchedule(actor, s)) throw NOT_YET('실사 일정을 잡을');
      const resurvey = isResurvey(s);
      if (date === s.surveyDate && !resurvey) return;
      await tx
        .update(siteSurveys)
        .set({
          surveyDate: date,
          scheduledAt: new Date(),
          scheduledBy: actor.id,
          ...(resurvey
            ? { surveyedAt: null, surveyedBy: null, result: null, powerType: null, extraWork: null, extraLines: [], materialLines: [] }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(siteSurveys.id, id));
      if (resurvey) await audit(tx, id, actor, '실사 결과', resultLine(s), '재실사');
      await audit(tx, id, actor, resurvey ? '재실사일' : '실사일', s.surveyDate, date);
    });
  },

  /** 실사 결과 올리기 · 고치기 — 시공팀, 일정 뒤 · 계약 체결 전. 막는 것은 화면의 단추와 같은 resultBlocker */
  async record(id: string, raw: unknown, actor: Actor): Promise<void> {
    if (!hasDatabase()) throw new Error(NO_DB);
    const d = cleanResult(raw);
    await getDb().transaction(async (tx) => {
      const s = await lockSurvey(tx, id, actor);
      if (!canRecord(actor, s)) throw NOT_YET('실사 결과를 올릴');
      const block = resultBlocker(d, s.files.length);
      if (block) throw new Error(block.replace(/ — 완료 불가$/, ''));
      const next = { result: d.result, powerType: d.powerType, extraWork: d.extraWork || null, extraLines: d.extraLines, materialLines: d.materialLines };
      const same = JSON.stringify(next) === JSON.stringify({ result: s.result, powerType: s.powerType, extraWork: s.extraWork, extraLines: s.extraLines, materialLines: s.materialLines });
      if (same && s.surveyedAt) return;
      await tx
        .update(siteSurveys)
        .set({ ...next, surveyedAt: s.surveyedAt ? new Date(s.surveyedAt) : new Date(), surveyedBy: actor.id, updatedAt: new Date() })
        .where(eq(siteSurveys.id, id));
      await audit(tx, id, actor, s.surveyedAt ? '실사 결과 고침' : '실사 결과', resultLine(s), resultLine({ ...s, ...next }));
    });
  },

  /** 계약 체결 알리기 — 영업사, 실사 완료(설치 가능 · 조건부 가능) */
  async contract(id: string, actor: Actor): Promise<void> {
    if (!hasDatabase()) throw new Error(NO_DB);
    await getDb().transaction(async (tx) => {
      const s = await lockSurvey(tx, id, actor);
      if (!canContract(actor, s)) throw NOT_YET('계약 체결을 알릴');
      await tx.update(siteSurveys).set({ contractedAt: new Date(), contractedBy: actor.id, updatedAt: new Date() }).where(eq(siteSurveys.id, id));
      await audit(tx, id, actor, '계약 체결', null, s.result);
    });
  },

  /** 체결 취소 — 영업사, 접수 전. 실사 완료로 돌아간다(시공팀이 결과를 다시 고칠 수 있다) */
  async uncontract(id: string, actor: Actor): Promise<void> {
    if (!hasDatabase()) throw new Error(NO_DB);
    await getDb().transaction(async (tx) => {
      const s = await lockSurvey(tx, id, actor);
      if (!canUncontract(actor, s)) throw NOT_YET('체결을 취소할');
      await tx.update(siteSurveys).set({ contractedAt: null, contractedBy: null, updatedAt: new Date() }).where(eq(siteSurveys.id, id));
      await audit(tx, id, actor, '계약 체결 취소', s.contractedAt, null);
    });
  },

  /** 계약 실패로 닫기 — 영업사, 사유 필수 */
  async fail(id: string, raw: unknown, actor: Actor): Promise<void> {
    if (!hasDatabase()) throw new Error(NO_DB);
    const reason = typeof raw === 'string' ? raw.normalize('NFC').trim().slice(0, SURVEY_LIMITS.reason) : '';
    if (!reason) throw new Error('실패 사유를 적어 주세요.');
    await getDb().transaction(async (tx) => {
      const s = await lockSurvey(tx, id, actor);
      if (!canFail(actor, s)) throw NOT_YET('계약 실패로 닫을');
      await tx.update(siteSurveys).set({ failedAt: new Date(), failedBy: actor.id, failReason: reason, updatedAt: new Date() }).where(eq(siteSurveys.id, id));
      await audit(tx, id, actor, '계약 실패', stageOf(s), reason);
    });
  },

  /** 다시 진행 — 영업사, 계약 실패로 닫힌 실사. 닫기 전 단계로 돌아간다 */
  async reopen(id: string, actor: Actor): Promise<void> {
    if (!hasDatabase()) throw new Error(NO_DB);
    await getDb().transaction(async (tx) => {
      const s = await lockSurvey(tx, id, actor);
      if (!canReopen(actor, s)) throw NOT_YET('다시 진행할');
      await tx.update(siteSurveys).set({ failedAt: null, failedBy: null, failReason: null, reopenedAt: new Date(), updatedAt: new Date() }).where(eq(siteSurveys.id, id));
      await audit(tx, id, actor, '다시 진행', s.failReason, null);
    });
  },

  /** 지우기 — 붙은 파일의 주소를 돌려준다(라우트가 기록을 지운 뒤에 Blob 을 걷는다) */
  async remove(id: string, actor: Actor): Promise<string[]> {
    if (!hasDatabase()) throw new Error(NO_DB);
    return getDb().transaction(async (tx) => {
      const s = await lockSurvey(tx, id, actor);
      if (!canRemove(actor, s)) throw new Error(actor.role === 'admin' ? '접수된 실사는 지울 수 없습니다.' : '실사 일정이 잡힌 뒤에는 한백만 지웁니다.');
      await tx.delete(siteSurveys).where(eq(siteSurveys.id, id));
      await audit(tx, id, actor, '삭제', `${s.name} · ${s.address}`, null);
      return s.files.map((f) => f.url);
    });
  },

  /* ── 파일(실사보고서 · 사진) — 결과를 올리는 문과 같다 ── */

  async assertFilesEditable(id: string, actor: Actor): Promise<void> {
    if (!hasDatabase()) throw new Error(NO_DB);
    const s = await siteSurveyStore.get(id, actor);
    if (!s) throw new Error(SURVEY_NOT_FOUND);
    if (!canRecord(actor, s)) throw NOT_YET('실사보고서를 올릴');
  },

  /**
   * 파일 붙이기 — ★한 줄 update★(files || [새 장]). 읽고-고치고-쓰기면 동시에 올린 두 장 중 하나가 사라진다(전기차 감사 M10).
   * 같은 주소가 이미 있으면 다시 안 붙인다(재시도).
   */
  async attachFile(id: string, file: SurveyFile, actor: Actor): Promise<{ already: boolean }> {
    if (!hasDatabase()) throw new Error(NO_DB);
    if (!new URL(file.url).pathname.replace(/^\//, '').startsWith(surveyFilePrefix(id))) throw new Error('파일 자리가 이 실사가 아닙니다.');
    return getDb().transaction(async (tx) => {
      const s = await lockSurvey(tx, id, actor);
      if (!canRecord(actor, s)) throw NOT_YET('실사보고서를 올릴');
      const hit = await tx
        .update(siteSurveys)
        .set({ files: sql`${siteSurveys.files} || ${JSON.stringify([file])}::jsonb`, updatedAt: new Date() })
        .where(sql`${siteSurveys.id} = ${id} and not (${siteSurveys.files} @> ${JSON.stringify([{ url: file.url }])}::jsonb)`)
        .returning({ id: siteSurveys.id });
      if (hit.length === 0) return { already: true };
      await audit(tx, id, actor, '파일 올림', null, file.name);
      return { already: false };
    });
  },

  /**
   * 파일 한 장 빼기 — 기록에서 먼저 뺀다(라우트가 그 뒤에 Blob 을 걷는다). 조건부 가능의 마지막 실사보고서는 못 뺀다 —
   * 빼면 「실사보고서 0장」인 조건부 가능이 남는다(결과를 먼저 바꾼다).
   */
  async removeFile(id: string, url: string, actor: Actor): Promise<SurveyFile> {
    if (!hasDatabase()) throw new Error(NO_DB);
    return getDb().transaction(async (tx) => {
      const s = await lockSurvey(tx, id, actor);
      if (!canRecord(actor, s)) throw NOT_YET('실사보고서를 뺄');
      const gone = s.files.find((f) => f.url === url);
      if (!gone) throw new Error('그 파일이 이 실사에 없습니다.');
      if (s.surveyedAt && s.result === '조건부 가능' && s.files.length === 1) throw new Error('조건부 가능의 마지막 실사보고서는 뺄 수 없습니다 — 새 보고서를 먼저 올려 주세요.');
      await tx
        .update(siteSurveys)
        .set({
          files: sql`coalesce((select jsonb_agg(f) from jsonb_array_elements(${siteSurveys.files}) f where f->>'url' <> ${url}), '[]'::jsonb)`,
          updatedAt: new Date(),
        })
        .where(eq(siteSurveys.id, id));
      await audit(tx, id, actor, '파일 뺌', gone.name, null);
      return gone;
    });
  },

  /* ── 접수로 잇기 — pg-store createProject 가 같은 트랜잭션에서 부른다 ── */

  /**
   * 접수할 실사를 잠그고 본다 — 영업사 쪽 · 계약 체결 · 아직 안 이은 실사만. 현장의 영업사 · 시공팀을 돌려준다
   * (영업사는 그 실사를 요청한 소속, 시공팀은 실사를 본 소속 — 보낸 값이 아니라 실사에 적힌 값이다).
   */
  async claimForIntake(tx: Tx, id: string, actor: Actor): Promise<{ salesOrg: string; gcOrg: string | null }> {
    const s = await lockSurvey(tx, id, actor);
    if (s.projectId) throw new Error(`이 실사는 이미 접수했습니다 — ${s.projectId}`);
    if (!onSalesSide(actor, s)) throw new Error('실사를 요청한 영업사가 접수합니다.');
    if (!canIntake(actor, s)) throw new Error('계약 체결을 알린 실사만 접수로 이어집니다.');
    return { salesOrg: s.salesOrg, gcOrg: s.gcOrg };
  },

  /** 접수로 생긴 현장을 그 실사에 적는다 — claimForIntake 로 잠근 같은 트랜잭션 안에서 */
  async linkProject(tx: Tx, id: string, projectId: string, actor: Actor): Promise<void> {
    await tx.update(siteSurveys).set({ projectId, updatedAt: new Date() }).where(eq(siteSurveys.id, id));
    await audit(tx, id, actor, '계약 접수', null, projectId);
    await writeAudit(tx, { projectId, actor, action: '접수', field: '실사', newValue: id });
  },

  /* ── 공사 단가 ── */

  /**
   * 그 시공팀이 쓰는 공사 단가 — 그 시공사가 따로 정한 것이 있으면 그것, 없으면 공통(시공팀을 아직 안 정했어도 공통).
   * 실사 결과의 「＋ 품목 더하기」가 이 값으로 줄을 채운다.
   */
  async costRulesFor(gcOrg: string | null): Promise<CostRules> {
    if (!hasDatabase()) return costRulesOf(null);
    const ids = gcOrg ? [gcRulesId(gcOrg), COST_RULES_ID] : [COST_RULES_ID];
    const rows = await getDb().select().from(surveyCostRules).where(inArray(surveyCostRules.id, ids));
    const own = gcOrg ? rows.find((r) => r.id === gcRulesId(gcOrg)) : undefined;
    return costRulesOf((own ?? rows.find((r) => r.id === COST_RULES_ID))?.rules ?? null);
  },

  /**
   * 공사 단가 화면 — 공통 · 시공사마다 따로 정한 것 · 시공사 목록.
   * 목록은 시공 계정이 있는 소속에 따로 정한 줄이 남은 소속(계정이 다 멈춘 곳 — 지울 수 있게)을 더한 것이다.
   */
  async costRulesBoard(): Promise<{ common: SavedCostRules; own: Record<string, SavedCostRules>; gcOrgs: string[] }> {
    const none: SavedCostRules = { rules: costRulesOf(null), at: null, by: null };
    if (!hasDatabase()) return { common: none, own: {}, gcOrgs: [] };
    const rows = await getDb().select().from(surveyCostRules);
    const saved = (r: (typeof rows)[number]): SavedCostRules => ({ rules: costRulesOf(r.rules), at: iso(r.updatedAt), by: r.updatedBy ?? null });
    const common = rows.find((r) => r.id === COST_RULES_ID);
    const own: Record<string, SavedCostRules> = {};
    for (const r of rows) if (r.id.startsWith(GC_RULES_PREFIX)) own[r.id.slice(GC_RULES_PREFIX.length)] = saved(r);
    const gcOrgs = [...new Set([...(await orgsOf(['cons', 'salesCons'])), ...Object.keys(own)])].sort((a, b) => a.localeCompare(b, 'ko'));
    return { common: common ? saved(common) : none, own, gcOrgs };
  },

  /**
   * 공사 단가 저장 — 한백 관리자(라우트가 adminWrite 로 먼저 막는다). gc 가 없으면 공통, 있으면 그 시공사의 단가.
   * 시공사의 단가는 시공 계정이 있는 소속에만 새로 세운다(이미 있는 줄은 계정이 다 멈춘 소속이어도 고친다).
   * 이미 적힌 실사 결과의 단가는 그대로다 — 줄마다 그때의 단가를 적어 둔다.
   */
  async saveCostRules(raw: unknown, actor: Actor, gc: string | null = null): Promise<void> {
    if (!hasDatabase()) throw new Error(NO_DB);
    if (actor.role !== 'admin') throw new Error('공사 단가는 한백 관리자가 고칩니다.');
    const rules = cleanCostRules(raw);
    const org = normalizeOrg(gc);
    const id = org ? gcRulesId(org) : COST_RULES_ID;
    if (org) {
      const [had] = await getDb().select({ id: surveyCostRules.id }).from(surveyCostRules).where(eq(surveyCostRules.id, id)).limit(1);
      if (!had && !(await orgsOf(['cons', 'salesCons'])).includes(org)) throw new Error(`${org} 은(는) 시공 계정이 있는 협력사가 아닙니다.`);
    }
    await getDb().transaction(async (tx) => {
      await tx
        .insert(surveyCostRules)
        .values({ id, rules, updatedAt: new Date(), updatedBy: actor.id })
        .onConflictDoUpdate({ target: surveyCostRules.id, set: { rules, updatedAt: new Date(), updatedBy: actor.id } });
      // 값은 감사기록에 적지 않는다 — 어느 단가를 고쳤는지만(단가표는 화면에서 본다)
      await writeAudit(tx, { projectId: null, actor, action: '공사 단가', field: '저장', newValue: `${org ?? '공통'} · 품목 ${rules.items.length}` });
    });
  },

  /** 그 시공사가 따로 정한 단가를 걷는다 — 그 뒤로는 공통을 따른다(이미 적힌 실사 결과의 단가는 그대로) */
  async dropCostRules(gc: string | null, actor: Actor): Promise<void> {
    if (!hasDatabase()) throw new Error(NO_DB);
    if (actor.role !== 'admin') throw new Error('공사 단가는 한백 관리자가 고칩니다.');
    const org = normalizeOrg(gc);
    if (!org) throw new Error('공통 단가는 걷을 수 없습니다 — 고쳐 주세요.');
    await getDb().transaction(async (tx) => {
      const gone = await tx.delete(surveyCostRules).where(eq(surveyCostRules.id, gcRulesId(org))).returning({ id: surveyCostRules.id });
      if (!gone.length) throw new Error(`${org} 은(는) 따로 정한 단가가 없습니다 — 이미 공통을 따릅니다.`);
      await writeAudit(tx, { projectId: null, actor, action: '공사 단가', field: '공통으로 되돌림', oldValue: org, newValue: null });
    });
  },
};

