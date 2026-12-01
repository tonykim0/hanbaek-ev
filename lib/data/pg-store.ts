/**
 * Postgres 저장소 (Supabase + Drizzle).
 *
 * 파일 저장소가 못 하던 것 두 가지를 여기서 해결한다.
 *   1. 동시 쓰기 — 파일은 두 요청이 같은 스냅샷을 읽고 각자 써서 나중 것이 이겼다.
 *   2. 배포 환경 쓰기 — Vercel 파일시스템은 읽기 전용이다.
 *
 * 조립(단계 판정·정산 계산)은 여기서 하지 않는다. 행을 ProjectRecord 로 모아
 * lib/data/assemble.ts 의 toDetail 에 넘긴다 — 파일 저장소와 같은 답이 나오도록.
 *
 * 조회는 현장 수와 무관하게 쿼리 5~6번이다. 현장마다 관련 행을 따로 읽는 N+1 을 피하려고
 * id 목록으로 한 번에 긁어와 메모리에서 묶는다.
 */
import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { isDay } from '@/lib/fact-read';
import { getDb } from '@/lib/db/client';
import { writeAudit } from '@/lib/db/audit';
import { queueNotice } from '@/lib/notify';
import { allSlots } from './db-slot';
import { dayOf, stampOf, today } from '@/lib/date';
import {
  chargerModels, contractLines, documents, payoutEntries, pricingRules, processDocuments, processes,
  auditLog, batchFinals, projectNotes, projects, settlementRules, settlements, taxInvoices,
} from '@/lib/db/schema';
import type {
  BizType, BuildingType, ChargerModel, ContractLine, ContractParty, Court, CpoName, DocFile, DocStatus,
  IntakeDraft, LineAxes, NewPayoutEntry, PayoutCategory, PayoutEntry, PayoutKind, PayoutRow,
  PowerType, PreInstall, PricingRule, ProcessInfo, ProcessStatus, Project, PromoExtendOption, PromoStep,
  ProjectDetail, ProjectDocument, ProjectSummary, ReplType, Settlement, SettlementRule,
  BatchFinal, SettlementStepRule, SettlementSummary, TaxInvoice,
} from '@/types/project';
import {
  BUILDING_TYPES, CONTRACT_PARTIES, INSTALL_LOCS, isNoteScope, normalizeRepl, NOTE_MAX, PROCESS_STATUSES, subsidized,
  TERM_YEARS,
} from '@/types/project';
import type { Viewer } from '@/lib/auth/types';
import type { ProjectFactsPatch } from '@/types/project';
import { canAccessProject, canWrite, effectiveVisibility, isHanbaek, normalizeOrg } from '@/lib/roles';
import { withRegionPrefix } from '@/lib/region';
import { needsPreInstallCheck, PROCESS_DOCS } from '@/lib/doc-rules';
import {
  asProcessStatus, assertProcessWrite, canEnter, CHECK_ADVANCES, COURT_AFTER_STATUS,
  gateContextOf, statusIndex,
} from '@/lib/process';
import type { Actor, PaymentPatch, ProcessPatch, ProjectRepository } from './repository';
/*
 * 구현을 도메인별로 가르는 중이다(doc/REFACTOR_PLAN_3.md 2-1) — 인터페이스는 그대로고
 * 부르는 쪽도 그대로다. 여기서는 조각을 펼쳐 담기만 한다.
 */
import { batchStore } from './store/batches';
import { contractStore } from './store/contract';
import { processStore } from './store/process';
import { docStore } from './store/docs';
import { payoutStore } from './store/payouts';
import { pricingStore } from './store/pricing';
import { recvPresetStore } from './store/recv-presets';
import { retouchStore } from './store/retouch';
import { agentStore } from './store/agents';
import { agentTeamStore } from './store/agent-team';
import { agentMemoryStore } from './store/agent-memory';
import { agentMailStore } from './store/agent-mail';
import { agitStore } from './store/agit';
import { consultDupStore } from './store/consult-dup';
import { surveyDraftStore } from './store/survey-drafts';
import { noticeStore } from './store/notices';
import { fanOutNote, notificationStore, notifyMilestone } from './store/notifications';
import { loadPreInstallCheck, preinstallCheckStore } from './store/preinstall-check';
import { loadParkingCheck, parkingCheckStore } from './store/parking-check';
import { noticeMessageStore } from './store/notice-messages';
import { siteSurveyStore } from './site-surveys';
import {
  accessWhere, assertAdmin, assertHanbaek, mergeDocs, PROCESS_DOC_KEYS, recordsOf,
  resolveSettlementRule, ruleMap, rowToRule, rowToSettle, settleMap, toCollected, toLine,
  toPayoutEntry, toProcess, toProject, toSettlementRaw,
} from './store/shared';
import type {
  DocRow, LineRow, ProcDocRow, ProcRow, ProjectRow, SettlementRow,
} from './store/shared';
import { checkPricingRule, duplicateOf, normalizePricingRule, pricingRuleId } from '@/lib/pricing-match';
import {
  checkPayoutEntry, entryTypeOf, payoutPrerequisiteBlockersOf, payoutReleaseOf, payoutSideOf,
  payoutStepsOf, settlementRuleIdOf, settlementRuleNameOf, settlementStepsKeyOf,
} from '@/lib/settlement';
import {
  ALL_DOC_KEYS, byStalled, contractStateFor, isProcessDocKind, missingRequiredDocs,
  payoutPlansOf, payoutRowsOf, redactForViewer,
  payoutMilestonesFor, settlementSummaryOf,
  summaryOf, toDetail, type ProjectRecord, type RuleMap, type SettleMap,
} from './assemble';

/** 트랜잭션 핸들. db 와 같은 질의 인터페이스를 갖는다. */
type TxLike = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

/**
 * 현재 최대 순번. 반드시 번호 배정 락을 잡은 트랜잭션 안에서 부른다.
 *
 * 문자열 max 를 쓰면 안 된다 — 사전순이라 999 를 넘기는 순간
 * 'HB-2026-999' > 'HB-2026-1000' 이 되어 번호가 되감긴다.
 * 마지막 대시 뒤를 정수로 바꿔서 비교한다.
 */
async function maxSeqIn(tx: TxLike): Promise<number> {
  const [row] = await tx
    .select({
      maxSeq: sql<number | null>`max(nullif(split_part(${projects.id}, '-', 3), '')::int)`,
    })
    .from(projects);

  /*
   * 집계 쿼리는 표가 비어 있어도 한 줄(NULL)을 돌려준다.
   * 그래서 행이 아예 없다는 것은 「표가 비었다」가 아니라 「쿼리가 제대로 돌지 않았다」는 뜻이다.
   * 이걸 0 으로 떨어뜨리면 이미 057 이 있는데 001 을 발급하는 사고가 난다 — 실제로 겪었다.
   */
  if (!row) throw new Error('현장 번호를 읽지 못했습니다. 다시 시도해주세요.');

  /*
   * ★지운 현장의 번호도 센다★ — 지금 있는 현장만 세면 맨 끝 현장을 지운 뒤의 접수가 그 번호를 다시 받는다. 두 현장의
   * 감사 기록이 한 번호에 섞이고, 파일 자리(projects/<번호>/)도 겹친다(HB-2026-282 — 한백이 지운 3분 뒤 같은
   * 협력사의 새 접수가 282 를 다시 받았다, 2026-10-29). 한 번이라도 쓰인 번호는 audit_log 에 남는다(접수가 첫 줄을 쓴다).
   */
  const [gone] = await tx
    .select({ maxSeq: sql<number | null>`max(substring(${auditLog.projectId} from '^HB-2026-([0-9]+)$')::int)` })
    .from(auditLog)
    .where(sql`${auditLog.projectId} like 'HB-2026-%'`);
  return Math.max(row.maxSeq ?? 0, gone?.maxSeq ?? 0);
}





/**
 * 현장 정보 패치를 다듬는다 — 보낸 칸만, 값은 정리해서.
 *
 * 안 보낸 칸은 결과에 없어야 한다(undefined 를 넣으면 drizzle 이 그 칸을 null 로 밀어버린다).
 * 빈 문자열은 null 이다 — 「비웠다」와 「공백 한 칸」이 다른 값이면 화면에서 구별이 안 된다.
 * 고를 값이 정해진 칸(건축물유형·계약주체)은 목록 밖이면 거절한다 — 화면의 후보와 같은 목록이다.
 */
function cleanFacts(patch: ProjectFactsPatch): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const text = (v: string | null | undefined) => (typeof v === 'string' ? v.trim() || null : null);

  if ('addr' in patch) out.addr = text(patch.addr);
  if ('mgr' in patch) out.mgr = text(patch.mgr);
  if ('repName' in patch) out.repName = text(patch.repName);
  if ('contractDate' in patch) {
    const v = text(patch.contractDate);
    if (v && !isDay(v)) throw new Error('계약일은 2026-06-09 꼴로 적어주세요.');
    out.contractDate = v;
  }
  if ('tel' in patch) out.tel = text(patch.tel);
  if ('mail' in patch) out.mail = text(patch.mail);
  if ('note' in patch) out.note = text(patch.note);

  if ('bldgType' in patch) {
    const v = text(patch.bldgType) as ProjectFactsPatch['bldgType'];
    if (v && !(BUILDING_TYPES as readonly string[]).includes(v)) {
      throw new Error(`건축물유형은 ${BUILDING_TYPES.join('·')} 중 하나입니다.`);
    }
    out.bldgType = v;
  }
  if ('installLoc' in patch) {
    const v = text(patch.installLoc) as ProjectFactsPatch['installLoc'];
    if (v && !(INSTALL_LOCS as readonly string[]).includes(v)) {
      throw new Error(`설치위치는 ${INSTALL_LOCS.join(' · ')} 중 하나입니다.`);
    }
    out.installLoc = v;
  }
  if ('contractParty' in patch) {
    const v = text(patch.contractParty) as ProjectFactsPatch['contractParty'];
    if (v && !(CONTRACT_PARTIES as readonly string[]).includes(v)) {
      throw new Error(`계약주체는 ${CONTRACT_PARTIES.join('·')} 중 하나입니다.`);
    }
    out.contractParty = v;
  }
  /*
   * ★계약접수일은 timestamp 칸이다★ — 화면은 「2026-09-10」 꼴로 읽고 쓰는데 DB 는 시각까지
   * 담는다. 글자를 그대로 넣으면 drizzle 이 거절하므로 Date 로 바꿔 넣는다. 이 날짜로
   * 수주 현황의 월과 사업연도가 묶이므로(lib/business-year) 아무 글자나 받지 않는다.
   */
  if ('createdAt' in patch) {
    const v = text(patch.createdAt);
    if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) {
      throw new Error('계약접수일은 2026-09-10 꼴로 넣어주세요.');
    }
    out.createdAt = new Date(`${v}T00:00:00+09:00`);
  }
  if ('parkTotal' in patch) {
    const v = patch.parkTotal;
    if (v !== null && v !== undefined && (!Number.isInteger(v) || v < 0)) {
      throw new Error('총 주차면수는 0 이상의 정수여야 합니다.');
    }
    out.parkTotal = v ?? null;
  }
  return out;
}

/** 감사기록은 글자로 남는다 — null 은 빈 값 그대로 두어 「비웠다」가 보이게 한다 */
function strOf(v: unknown): string | null {
  return v === null || v === undefined ? null : String(v);
}

export const pgRepository: ProjectRepository = {
  // 단가·정산 규칙·충전기 모델은 store/pricing.ts 에 있다 (REFACTOR_PLAN_3 2-1)
  ...pricingStore,
  // 지급 배치·세금계산서는 store/batches.ts 에 있다
  ...batchStore,
  // 지급조건·원장·기성 수금은 store/payouts.ts 에 있다
  ...payoutStore,
  // 서류 올리기·검수·빼기는 store/docs.ts 에 있다
  ...docStore,
  // 계약 선언·확인·보완요청·기설치는 store/contract.ts 에 있다
  ...contractStore,
  // 공정 마일스톤·단계 이동은 store/process.ts 에 있다
  ...processStore,
  // 공지는 store/notices.ts 에 있다
  ...noticeStore,
  // 협력사별 자주 쓰는 수령지는 store/recv-presets.ts 에 있다
  ...recvPresetStore,
  // 실사보고서 임시 저장본은 store/survey-drafts.ts 에 있다
  ...surveyDraftStore,
  // 알림(진행현황 글이 상대방에게 간 것)은 store/notifications.ts 에 있다
  ...notificationStore,
  // 기설치 엑셀 ↔ 증빙 대조 결과는 store/preinstall-check.ts 에 있다
  ...preinstallCheckStore,
  ...parkingCheckStore,
  // 공지의 메시지(협력사 ↔ 한백)는 store/notice-messages.ts 에 있다
  ...noticeMessageStore,
  // 서류 문구 수정의 기록은 store/retouch.ts 에 있다
  ...retouchStore,
  // 에이전트의 업무 정의 · 할 일 · 대화는 store/agents.ts 에 있다
  ...agentStore,
  // 에이전트의 팀(팀장이 세운 목표 · 방향 · 팀장이 읽는 실무자의 기록)은 store/agent-team.ts 에 있다
  ...agentTeamStore,
  ...agentMemoryStore,
  // 에이전트 메일(초안 · 승인 · 보냄 · 현장 메일)과 보내는 메일 계정은 store/agent-mail.ts 에 있다
  ...agentMailStore,
  // 아지트 열린구매 글(웹훅 연결 · 올린 글)은 store/agit.ts 에 있다
  ...agitStore,
  // 사전현장컨설팅 결과서 「6. 중복설치」를 읽은 것은 store/consult-dup.ts 에 있다
  ...consultDupStore,

  async listProjects(viewer: Viewer): Promise<ProjectSummary[]> {
    if (!isHanbaek(viewer.role) && !viewer.org) return [];
    const rows = await getDb().select().from(projects).where(accessWhere(viewer));
    const [records, [rules, settles]] = await Promise.all([
      recordsOf(rows),
      allSlots([() => ruleMap(), () => settleMap()] as const),
    ]);
    return records.map((r) => summaryOf(r, rules, settles)).sort(byStalled);
  },


  async listTodoSources(viewer: Viewer) {
    const rows = await getDb().select().from(projects).where(accessWhere(viewer));
    const [records, [rules, settles]] = await Promise.all([
      recordsOf(rows),
      allSlots([() => ruleMap(), () => settleMap()] as const),
    ]);
    return {
      projects: records.map((r) => summaryOf(r, rules, settles)).sort(byStalled),
      history: records.flatMap((r) => payoutRowsOf(r, viewer, rules, settles)),
      // 한백이 아니면 기성 금액을 조립조차 하지 않는다
      settlements: isHanbaek(viewer.role)
        ? records.map((r) => settlementSummaryOf(r, rules, settles))
        : [],
    };
  },

  async getProject(id: string, viewer: Viewer): Promise<ProjectDetail | null> {
    const rows = await getDb().select().from(projects).where(eq(projects.id, id)).limit(1);
    const row = rows[0];
    // 권한은 여기서도 한 번 더 본다 — id 를 직접 넣어 남의 현장을 열 수 있어서는 안 된다
    if (!row || !canAccessProject(viewer.role, viewer.org, row)) return null;
    const [record] = await recordsOf([row]);
    if (!record) return null;

    /*
     * 진행현황은 상세를 열 때만 읽는다 — 목록·보드는 쓰지 않으므로 recordsOf 에 넣지 않는다.
     * 넣으면 현장 138건을 그릴 때마다 쓰지도 않는 메모를 다 긁어온다.
     */
    const noteRows = await getDb()
      .select()
      .from(projectNotes)
      .where(eq(projectNotes.projectId, id))
      .orderBy(desc(projectNotes.at));
    record.notes = noteRows.map((n) => ({
      id: n.id,
      author: n.author,
      body: n.body,
      /* 옛 줄은 마이그레이션 0077 이 갈라 뒀다 — 못 읽은 값이 오면 시공으로 본다 */
      scope: isNoteScope(n.scope) ? n.scope : '시공',
      at: stampOf(n.at),
      editedAt: n.editedAt ? stampOf(n.editedAt) : null,
    }));

    // 금액을 브라우저로 보내기 전에 지운다 — 화면에서 가리는 것만으로는 소스에 남는다
    const [rules, settles, preinstallCheck, parkingCheck] = await allSlots(
      [() => ruleMap(), () => settleMap(), () => loadPreInstallCheck(id), () => loadParkingCheck(id)] as const
    );
    return {
      ...redactForViewer(
        toDetail(record, rules, settles),
        effectiveVisibility(viewer.role, viewer.org, row, viewer.hidePay)
      ),
      // 금액이 없는 값이라 가리지 않는다 — 협력사가 어긋난 곳을 보고 고친다
      preinstallCheck,
      parkingCheck,
    };
  },



  async createProject(draft: IntakeDraft, actor): Promise<string> {
    const db = getDb();
    const day = today();

    return db.transaction(async (tx) => {
      /*
       * 번호 배정을 직렬화한다.
       *
       * 이 락이 없으면 동시 접수가 같은 max 를 읽어 같은 번호로 달려들고, 하나만 성공한 뒤
       * 나머지가 재시도로 서로를 막는다(실측: 한 요청이 180초). 재시도로 때울 문제가 아니라
       * 겹치지 않게 만드는 게 맞다.
       *
       * ★트랜잭션 스코프 락이어야 한다★ — 커밋·롤백 때 자동으로 풀린다.
       * 세션 스코프(pg_advisory_lock)를 쓰면 Transaction pooler 가 커넥션을 다른 클라이언트에게
       * 넘길 때 락이 따라가서 영구히 잠긴다.
       *
       * 접수는 사람이 하는 동작이라 직렬화해도 처리량 문제가 없다.
       */
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('hb_project_id'))`);

      const id = `HB-2026-${String((await maxSeqIn(tx)) + 1).padStart(3, '0')}`;

      /*
       * ★실사관리에서 이어 낸 접수★ (2026-12-01) — 그 실사를 잠그고(이미 접수했거나 계약 체결 전이면 거절)
       * 영업사 · 시공사를 실사에서 가져온다. 보낸 값을 믿지 않는다 — 실사를 요청한 소속과 실사한 시공팀이 그 현장의 둘이다.
       */
      const surveyId = typeof draft.surveyId === 'string' && draft.surveyId.trim() ? draft.surveyId.trim() : null;
      const fromSurvey = surveyId ? await siteSurveyStore.claimForIntake(tx, surveyId, actor) : null;
      const row = projectRowOf(id, draft, actor, day, fromSurvey);
      await tx.insert(projects).values(row);
      if (surveyId) await siteSurveyStore.linkProject(tx, surveyId, id, actor);
      if (draft.lines.length > 0) await tx.insert(contractLines).values(lineRowsOf(id, draft));
      /*
       * ★접수 메모는 계약 갈래의 첫 진행현황 글이다★ (한백 지시 2026-12-01 「비고 란 … 메모란으로 바꿔주고 올리면
       * 진행현황 및 메모으로 들어가게」). 그전에는 projects.note 에 넣고 현장 정보 밑 한 줄로만 보였다 — 답할 수도,
       * 쓴 쪽이 고칠 수도 없고 한백에게 알림도 안 갔다. 이제 addNote 와 같은 글(쓴 쪽 이름 · 알림)이다.
       * projects.note 는 더 쓰지 않는다(옛 비고는 migrations/0143 이 글로 옮겼다).
       */
      const memo = typeof draft.note === 'string' ? draft.note.trim() : '';
      if (memo) {
        const noteId = crypto.randomUUID();
        await tx.insert(projectNotes).values({
          id: noteId, projectId: id, author: noteAuthorOf(actor), body: memo, scope: '계약',
        });
        await fanOutNote(tx, {
          noteId, projectId: id, scope: '계약', actorId: actor.id, salesOrg: row.salesOrg, gcOrg: row.gcOrg,
        });
      }
      /*
       * 올라온 서류만 행으로 남긴다. 안 올라온 칸은 조회할 때 mergeDocs 가 채운다.
       *
       * ★칸마다 한 줄이다★ — documents 의 기본키가 (project_id, kind) 다. 같은 칸에 여러
       * 장이 와도 행은 하나고, 파일은 그 행의 files 배열에 쌓인다(migrations/0021).
       * 그래서 보낸 목록을 칸으로 접은 뒤에 넣는다.
       *
       * ★실사고 2026-09-17★: 판독이 한 ZIP 에서 「기타」 3장·「실사보고서」 2장을 뽑았는데
       * (그럴 수 있다 — intake-auto 가 일부러 여러 장을 만든다) 파일마다 한 줄을 넣어
       * 기본키가 겹쳤다. 접수가 통째로 500 이 되고 화면에는 「서버에 문제가 생겼습니다」만
       * 떴다 — 열여섯 장을 올려 둔 사람은 무엇이 문제인지 알 길이 없었다.
       *
       * filename 은 첫 장의 것이다(그 칸의 정본은 files 이고 이것은 사본이다). 나머지
       * 장은 바로 뒤 붙이기 단계가 같은 행에 쌓는다(POST /api/projects/[id]/documents).
       */
      const firstOfKind = new Map<string, string>();
      for (const d of draft.documents) {
        if (!firstOfKind.has(d.kind)) firstOfKind.set(d.kind, d.filename);
      }
      if (firstOfKind.size > 0) {
        await tx.insert(documents).values([...firstOfKind].map(([kind, filename]) => ({
          projectId: id,
          kind,
          filename,
          status: 'uploaded', // 검수 대기 — 승인은 한백이 한다
          uploadedBy: actor.name,
          uploadedAt: day,
        })));
      }

      await tx.insert(processes).values({ projectId: id });
      await tx.insert(settlements).values({ projectId: id });

      await writeAudit(tx, { projectId: id, actor, action: '접수', newValue: draft.name });

      return id;
    });
  },


  async addNote(input, actor): Promise<void> {
    const body = input.body.trim();
    if (!body) throw new Error('내용을 입력해주세요.');
    if (body.length > NOTE_MAX) throw new Error(`한 번에 ${NOTE_MAX}자까지 남길 수 있습니다.`);

    const db = getDb();
    await db.transaction(async (tx) => {
      const [project] = await tx
        .select({ id: projects.id, salesOrg: projects.salesOrg, gcOrg: projects.gcOrg })
        .from(projects)
        .where(eq(projects.id, input.projectId))
        .limit(1);
      if (!project) throw new Error('현장을 찾을 수 없습니다.');
      // 남의 현장에는 남길 수 없다. 라우트에서도 보지만 여기서 한 번 더 본다.
      if (!canAccessProject(actor.role, actor.org, project)) {
        throw new Error('이 현장에 남길 권한이 없습니다.');
      }
      /* 기성 갈래는 한백의 것이다 — 라우트와 같은 판정을 여기서도 본다 (2026-09-18) */
      if (input.scope === '기성' && !isHanbaek(actor.role)) {
        throw new Error('기성 진행현황은 한백만 남길 수 있습니다.');
      }

      const noteId = crypto.randomUUID();
      const scope = isNoteScope(input.scope) ? input.scope : '시공';
      await tx.insert(projectNotes).values({
        id: noteId,
        projectId: input.projectId,
        author: noteAuthorOf(actor),
        body,
        /* 어느 탭에서 남겼나 — 라우트가 이미 본 값이지만 저장 직전에 한 번 더 본다 */
        scope,
      });
      /*
       * ★그 현장의 기록을 같이 쓰는 사람 모두에게 알림★ (한백 지시 2026-10-05) — 한백 관리자와 그 현장의 협력사,
       * 쓴 사람만 뺀다. 누구에게 갈지는 lib/notify.ts 한 곳이다. 글과 같은 트랜잭션이다 — 알림만 남거나 글만 남지 않는다.
       */
      await fanOutNote(tx, {
        noteId, projectId: input.projectId, scope, actorId: actor.id,
        salesOrg: project.salesOrg, gcOrg: project.gcOrg,
      });

      /*
       * 진행현황을 남기는 것은 진척이다 — 정체일 기준을 갱신한다.
       * 「14일째 그대로」인 현장에 사정을 적었으면, 멈춘 것이 아니라 알고 있는 상태다.
       */
      await tx
        .update(projects)
        .set({ lastProgressAt: today() })
        .where(eq(projects.id, input.projectId));
    });
  },

  async editNote(input, actor): Promise<void> {
    const body = input.body.trim();
    if (!body) throw new Error('내용을 입력해주세요.');
    if (body.length > NOTE_MAX) throw new Error(`한 번에 ${NOTE_MAX}자까지 남길 수 있습니다.`);

    const db = getDb();
    await db.transaction(async (tx) => {
      const [note] = await tx
        .select()
        .from(projectNotes)
        .where(and(eq(projectNotes.id, input.noteId), eq(projectNotes.projectId, input.projectId)))
        .limit(1);
      if (!note) throw new Error('없는 기록입니다.');

      /*
       * 자기가 쓴 것만 고친다. 사람 이름을 안 남기므로 판정 기준은 글에 적힌 소속이다 —
       * 한백은 한백이 쓴 것, 협력사는 자기 회사가 쓴 것.
       */
      const mine = actor.role === 'admin' ? '한백' : actor.org ?? '협력사';
      if (note.author !== mine) throw new Error('남이 남긴 기록은 고칠 수 없습니다.');
      if (note.body === body) return; // 같은 내용이면 고친 흔적을 남기지 않는다

      await tx
        .update(projectNotes)
        .set({ body, editedAt: new Date() })
        .where(eq(projectNotes.id, input.noteId));
    });
  },

  async deleteNote(input, actor): Promise<void> {
    const db = getDb();
    await db.transaction(async (tx) => {
      const [note] = await tx
        .select()
        .from(projectNotes)
        .where(and(eq(projectNotes.id, input.noteId), eq(projectNotes.projectId, input.projectId)))
        .limit(1);
      if (!note) throw new Error('없는 기록입니다.');

      /* 고치기와 같은 잣대다 — 자기가 쓴 것만. 판정 기준은 글에 적힌 소속이다 */
      const mine = actor.role === 'admin' ? '한백' : actor.org ?? '협력사';
      if (note.author !== mine) throw new Error('남이 남긴 기록은 지울 수 없습니다.');

      await tx.delete(projectNotes).where(eq(projectNotes.id, input.noteId));
      /*
       * ★지운 글을 통째로 남긴다★ — 화면에서 사라지는 것과 없던 일이 되는 것은 다르다.
       * 진행현황은 「무슨 일이 있었나」의 기록이라, 지운 사실 자체가 기록일 때가 있다.
       */
      await writeAudit(tx, {
        projectId: input.projectId, actor, action: '진행현황 삭제',
        /* 언제 남긴 글이었나 — 지운 뒤에는 이 줄이 그 사실의 유일한 자리다 */
        field: stampOf(note.at), oldValue: note.body, newValue: null,
      });
    });
  },





















  async setEnvQueueNo(projectId, value, actor): Promise<void> {
    assertAdmin(actor, '기후부 대기번호 입력');

    const db = getDb();
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ envQueueNo: projects.envQueueNo, bizType: projects.bizType })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      if (!row) throw new Error('현장을 찾을 수 없습니다.');
      /*
       * 자체투자·연동 현장은 환경부 보조금을 받지 않으므로 대기번호가 없다.
       * 화면에서 입력칸을 주지 않지만 여기서도 막는다 — 라우트는 직접 부를 수 있다.
       */
      if (!subsidized(row.bizType as BizType | null) && value !== null) {
        throw new Error(`${row.bizType} 현장은 기후부 대기번호가 없습니다.`);
      }
      if (row.envQueueNo === value) return;

      await tx
        .update(projects)
        .set({ envQueueNo: value, lastProgressAt: today() })
        .where(eq(projects.id, projectId));

      await writeAudit(tx, {
        projectId, actor, action: '기후부 대기번호 변경',
        field: 'envQueueNo', oldValue: row.envQueueNo, newValue: value,
      });

      // 빈 칸에서 번호가 되면 그 현장 사람들에게 알린다 (한백 지시 2026-10-12) — 처음 한 번만(notifyMilestone)
      if (value && !row.envQueueNo) {
        await notifyMilestone(tx, { projectId, kind: 'queue', actorId: actor.id, ...queueNotice(value) });
      }
    });
  },

  async setBizYear(projectId, year, actor): Promise<void> {
    assertAdmin(actor, '사업연도 입력');

    const db = getDb();
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ bizYear: projects.bizYear })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      if (!row) throw new Error('현장을 찾을 수 없습니다.');
      if (row.bizYear === year) return;

      await tx.update(projects).set({ bizYear: year }).where(eq(projects.id, projectId));

      await writeAudit(tx, {
        projectId, actor, action: '사업연도 변경',
        field: 'bizYear',
        oldValue: row.bizYear === null ? null : String(row.bizYear),
        newValue: year === null ? null : String(year),
      });
    });
  },




  async setProjectFacts(projectId, patch, actor): Promise<void> {
    assertAdmin(actor, '현장 정보 수정');
    const next = cleanFacts(patch);
    if (Object.keys(next).length === 0) throw new Error('고칠 값이 없습니다.');

    const db = getDb();
    await db.transaction(async (tx) => {
      const [row] = await tx.select().from(projects).where(eq(projects.id, projectId)).limit(1);
      if (!row) throw new Error('현장을 찾을 수 없습니다.');

      const changed = Object.entries(next).filter(
        ([k, v]) => (row as Record<string, unknown>)[k] !== v
      );
      if (changed.length === 0) return;

      await tx.update(projects).set(next).where(eq(projects.id, projectId));
      /*
       * 칸마다 한 줄씩 남긴다 — 「현장 정보 수정」 한 줄로 뭉치면 무엇이 무엇으로
       * 바뀌었는지 이력에서 못 읽는다. 정체일(lastProgressAt)은 안 건드린다:
       * 값을 바로잡는 것은 현장의 진척이 아니다(setOrgs 와 같은 판단).
       */
      for (const [field, value] of changed) {
        await writeAudit(tx, {
          projectId, actor, action: '현장 정보 수정', field,
          oldValue: strOf((row as Record<string, unknown>)[field]),
          newValue: strOf(value),
        });
      }
    });
  },

  async setOrgs(projectId, patch, actor): Promise<void> {
    assertAdmin(actor, '영업사·시공사 지정');

    const db = getDb();
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ salesOrg: projects.salesOrg, gcOrg: projects.gcOrg })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      if (!row) throw new Error('현장을 찾을 수 없습니다.');

      const next = {
        salesOrg: 'salesOrg' in patch ? normalizeOrg(patch.salesOrg) : row.salesOrg,
        gcOrg: 'gcOrg' in patch ? normalizeOrg(patch.gcOrg) : row.gcOrg,
      };
      if (next.salesOrg === row.salesOrg && next.gcOrg === row.gcOrg) return;

      /*
       * ★돈이 나간 쪽의 지급처는 못 바꾼다★ (감사 M3). 원장에는 지급처가 없고(정본은 현장의 영업사·시공사) 배치는
       * 지급처 × 구분 × 지급일로 묶이는데, 최종 확정·세금계산서는 그때의 이름을 열쇠로 들고 있다. 이름을 바꾸면 이미
       * 확정한 지난 배치가 새 이름의 「확정 누락」으로 되살아나고 붙어 있던 계산서는 옛 이름에 고아로 남았다.
       * 확정·계산서를 새 이름으로 옮기지 않는 것은 그 열쇠를 다른 현장들도 같이 쓰기 때문이다.
       * 영업사는 영업비, 시공사는 시공비의 지급처다 — 바꾸려는 쪽의 줄만 본다.
       */
      for (const [side, kind, label] of [['salesOrg', '영업비', '영업사'], ['gcOrg', '시공비', '시공사']] as const) {
        if (next[side] === row[side]) continue;
        const paid = await tx.select({ at: payoutEntries.at }).from(payoutEntries)
          .where(and(eq(payoutEntries.projectId, projectId), eq(payoutEntries.kind, kind)));
        if (paid.length > 0) {
          const days = [...new Set(paid.map((e) => e.at))].sort().join(' · ');
          throw new Error(
            `${kind} 지급 ${paid.length}건이 「${row[side] ?? '지급처 없음'}」 이름으로 거래명세서에 묶여 있어 ${label}를 바꿀 수 없습니다`
            + ` (지급일 ${days}).`
          );
        }
      }

      await tx.update(projects).set(next).where(eq(projects.id, projectId));

      /*
       * 소유권이 바뀌면 누가 이 현장을 보는지가 바뀐다 — 반드시 남긴다.
       * 정체일 기준은 건드리지 않는다. 소속을 고치는 것은 현장의 진척이 아니다.
       */
      if (next.salesOrg !== row.salesOrg) {
        await writeAudit(tx, {
          projectId, actor, action: '영업사 지정',
          field: 'salesOrg', oldValue: row.salesOrg, newValue: next.salesOrg,
        });
      }
      if (next.gcOrg !== row.gcOrg) {
        await writeAudit(tx, {
          projectId, actor, action: '시공사 지정',
          field: 'gcOrg', oldValue: row.gcOrg, newValue: next.gcOrg,
        });
      }
    });
  },




  async setCourt(projectId, court, actor): Promise<void> {
    assertAdmin(actor, '담당 넘기기');

    const db = getDb();
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ court: projects.court })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      if (!row) throw new Error('현장을 찾을 수 없습니다.');
      if (row.court === court) return;

      await tx
        .update(projects)
        .set({ court, lastProgressAt: today() })
        .where(eq(projects.id, projectId));

      await writeAudit(tx, {
        projectId, actor, action: '담당 변경',
        field: 'court', oldValue: row.court, newValue: court,
      });
    });
  },

  async setHold(projectId, hold, actor): Promise<void> {
    assertAdmin(actor, '현장 멈춤');
    if (hold && !hold.note.trim()) {
      throw new Error('사유를 입력하세요 — 왜 멈췄는지 없으면 나중에 아무도 모릅니다.');
    }

    const db = getDb();
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ holdState: projects.holdState })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      if (!row) throw new Error('현장을 찾을 수 없습니다.');

      await tx
        .update(projects)
        .set({
          holdState: hold?.state ?? null,
          holdNote: hold?.note.trim() ?? null,
          // 재개하면 정체일을 다시 센다 — 멈춰 있던 날을 정체로 세면 억울하다
          ...(hold ? {} : { lastProgressAt: today() }),
        })
        .where(eq(projects.id, projectId));

      await writeAudit(tx, {
        projectId, actor,
        action: hold ? `현장 ${hold.state}` : '현장 재개',
        field: 'holdState',
        oldValue: row.holdState,
        newValue: hold ? `${hold.state} — ${hold.note.trim()}` : null,
      });
    });
  },

  async setProjectName(projectId, name, actor): Promise<void> {
    assertAdmin(actor, '현장명 변경');
    const next = name.trim();
    if (!next) throw new Error('현장명을 입력하세요.');

    const db = getDb();
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ name: projects.name })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      if (!row) throw new Error('현장을 찾을 수 없습니다.');
      if (row.name === next) return;

      await tx.update(projects).set({ name: next }).where(eq(projects.id, projectId));

      await writeAudit(tx, {
        projectId, actor, action: '현장명 변경',
        field: 'name', oldValue: row.name, newValue: next,
      });
    });
  },

  async deleteProject(projectId, actor): Promise<{ keptFiles: number }> {
    assertAdmin(actor, '현장 삭제');

    const db = getDb();
    return db.transaction(async (tx) => {
      const [row] = await tx
        .select({ name: projects.name })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      if (!row) throw new Error('현장을 찾을 수 없습니다.');

      /*
       * ★돈이 오간 현장은 못 지운다★ (한백 지시 2026-09-16 「거래명세서에 한 번 찍히면
       * 이건 삭제 못하게 해줘」).
       *
       * 지급 원장 줄은 현장에 FK 로 매달려 cascade 로 딸려 나간다 — 확정된 배치는 원장에
       * 줄을 더하지도 빼지도 못하게 잠겨 있는데(assertBatchOpen), 현장을 통째로 지우면
       * 그 문을 안 지나고 빠져나갔다.
       *
       * ★실사고 2026-09-16★: 마곡럭스나인오피스텔(HB-2026-124)을 지웠더니 엘앤에스
       * 영업비 2026-08-26 배치가 51,660,000 → 47,740,000 원으로 줄었다. 그 배치는 8/28 에
       * 최종 확정됐고 8/30 에 세금계산서까지 붙어 있었다 — 계산서는 옛 합계 그대로인데
       * 원장만 줄었다. 화면에는 아무 말도 안 떴다.
       *
       * 줄이 하나라도 있으면 거절한다. 「확정된 것만」으로 좁히지 않는다 — 거래명세서는
       * 확정 전에도 그 원장으로 그려지고 인쇄물로 나간다. 지울 수 있어야 하는 현장(중복
       * 접수·시험 입력)에는 애초에 지급 줄이 없다.
       *
       * 막는 것을 그 자리에 적는다(화면 규칙 3) — 몇 건·얼마·어느 배치인지 말해야 한백이
       * 무엇을 먼저 정리할지 안다.
       */
      const paid = await tx
        .select({
          kind: payoutEntries.kind,
          at: payoutEntries.at,
          amount: payoutEntries.amount,
        })
        .from(payoutEntries)
        .where(eq(payoutEntries.projectId, projectId));
      if (paid.length > 0) {
        const won = paid.reduce((n, e) => n + e.amount, 0).toLocaleString('ko-KR');
        const batches = [...new Set(paid.map((e) => `${e.at} ${e.kind}`))].join(' · ');
        throw new Error(
          `지급 원장에 ${paid.length}건(${won}원)이 달려 있어 지울 수 없습니다`
          + ` — 거래명세서에 이미 나간 줄입니다 (${batches}).`
          + ' 원장을 먼저 정리한 뒤에 지우세요.'
        );
      }

      /*
       * 이 현장에 딸린 파일 주소를 먼저 모은다 — cascade 뒤에는 물을 곳이 없다.
       * ★files 배열이 정본이다★ (migrations/0021) — blob_url 은 첫 장의 사본이라, 그것만
       * 보면 두 번째 장부터가 목록에서 빠진다.
       */
      // 한 트랜잭션은 커넥션 하나다 — 두 쿼리를 나란히 던져도 줄 서므로 차례로 읽는다
      const docRows = await tx
        .select({ blobUrl: documents.blobUrl, files: documents.files })
        .from(documents)
        .where(eq(documents.projectId, projectId));
      const procDocRows = await tx
        .select({ blobUrl: processDocuments.blobUrl, files: processDocuments.files })
        .from(processDocuments)
        .where(eq(processDocuments.projectId, projectId));
      const blobUrls = [...new Set(
        [...docRows, ...procDocRows].flatMap((d) => [
          d.blobUrl,
          ...((d.files ?? []) as Array<{ url?: string }>).map((f) => f?.url),
        ])
      )].filter((u): u is string => Boolean(u));

      await tx.delete(projects).where(eq(projects.id, projectId));

      // 감사기록은 FK 가 없어 남는다 — 무엇이 지워졌는지는 여기가 말한다
      await writeAudit(tx, {
        projectId, actor, action: '현장 삭제',
        field: 'name', oldValue: row.name, newValue: null,
      });

      /*
       * ★파일은 지우지 않는다★ (2026-08-29). Vercel Blob 에는 버전도 휴지통도 시점 복구도
       * 없고 삭제는 영구다 — 문서가 스스로 「no native backup system」이라고 적는다.
       * 현장 하나를 잘못 지르는 것으로 계약서·보험증권·준공서류가 영영 사라지면 안 된다.
       * DB 는 덤프로 되살릴 수 있으므로, 파일만 남아 있으면 그 덤프가 곧 복구가 된다.
       *
       * 대신 ★어느 파일이 주인을 잃었는지★ 여기 남긴다. 감사기록은 FK 가 없어 현장이
       * 지워져도 살아남는 유일한 자리다 — 나중에 정말 지울 때 이 줄이 그 목록이 된다.
       */
      if (blobUrls.length > 0) {
        await writeAudit(tx, {
          projectId, actor, action: '삭제 현장의 파일 보관',
          field: `${blobUrls.length}건`,
          oldValue: null, newValue: blobUrls.join('\n'),
        });
      }

      return { keptFiles: blobUrls.length };
    });
  },
};

/** 진행현황 글의 쓴 쪽 — 사람 이름이 아니라 소속을 남긴다(회사마다 계정이 하나라 이름이 늘 같다) */
function noteAuthorOf(actor: Actor): string {
  return actor.role === 'admin' ? '한백' : actor.org ?? '협력사';
}

/**
 * 접수 한 건의 현장 행.
 *
 * ★협력사가 보낸 업체명은 쓰지 않는다★ — 접수자의 소속이 영업사·시공사다. 남의 회사
 * 이름을 넣어 남의 현장을 만들 수 있으면 안 된다. 한백이 대신 접수할 때만 적어 넣는다.
 */
function projectRowOf(
  id: string,
  draft: IntakeDraft,
  actor: Actor,
  day: string,
  fromSurvey: { salesOrg: string; gcOrg: string | null } | null = null,
) {
  const sentGc = actor.role === 'admin' ? normalizeOrg(draft.gcOrg) : actor.org;
  return {
    id,
    mgmtNo: id,
    cpo: draft.cpo,
    // 실사에서 이어 냈으면 실사의 영업사 · 시공팀이다(createProject) — 시공팀이 비었으면(실사 전에 걷힌 경우뿐) 보통 접수와 같게
    salesOrg: fromSurvey ? fromSurvey.salesOrg : actor.role === 'admin' ? normalizeOrg(draft.salesOrg) : actor.org,
    gcOrg: fromSurvey ? (fromSurvey.gcOrg ?? sentGc) : sentGc,
    /*
     * ★지역은 여기서 붙는다★ (한백 지시 2026-09-10 「왜 현장명에 도 + 시 안 붙어?」).
     *
     * 접수 화면에 「앞에 붙이기」 단추가 있지만 그것은 ★권유★였다 — 안 눌러도 접수가
     * 되고 서버는 받은 이름을 그대로 넣었다. 그래서 같은 날 들어온 세 건이 「해원하나로
     * 타운2차」처럼 지역 없이 남았다(162·163·164). 지역이 없으면 162건 중 어느 현장인지
     * 보드·표·정산 어디서도 안 가려진다(lib/region 머리말).
     *
     * 판독(lib/intake-auto)도 같은 함수를 부르는데, 두 번 붙지 않는다 — 이미 들어 있는
     * 말은 그냥 둔다. 화면 없이 부르는 접수 API 도 여기를 지난다(normalizeRepl 과 같은 이유).
     * ★고치는 자리는 막지 않는다★ — 한백이 현장 상세에서 고친 이름은 그대로 산다
     * (setProjectName 은 이 함수를 안 지난다, 화면 규칙 7).
     */
    name: withRegionPrefix(draft.name, draft.addr),
    addr: draft.addr,
    bldgType: draft.bldgType,
    // 모르는 값은 버린다 — 머리말은 세 값 중 하나만 그린다
    installLoc: draft.installLoc && (INSTALL_LOCS as readonly string[]).includes(draft.installLoc)
      ? draft.installLoc : null,
    contractParty: draft.contractParty,
    parkTotal: draft.parkTotal,
    mgr: draft.mgr,
    repName: draft.repName?.trim() || null,
    contractDate: draft.contractDate && isDay(draft.contractDate) ? draft.contractDate : null,
    tel: draft.tel,
    mail: draft.mail,
    preInstall: draft.preInstall,
    preNote: draft.preNote,
    // 접수 때는 아직 조사 전이다 — 판독이 「있음」이라 적어도 사람이 확인해야 한다
    preChecked: false,
    powerType: draft.powerType,
    // 안 가르는 운영사의 신규위치는 눕혀서 넣는다 — 접수 API 는 화면 없이도 부를 수 있다
    replType: normalizeRepl(draft.cpo, draft.replType),
    bizType: draft.bizType,
    // 사업연도는 접수 연도로 시작한다 — 이월 현장만 한백이 고친다
    bizYear: Number(day.slice(0, 4)),
    // 환경부 대기번호는 접수 뒤에 나온다 — 한백이 콘솔에서 채운다
    envQueueNo: null,
    // 메모는 진행현황의 글로 간다(createProject) — 이 칸은 옛 비고의 자리라 더 쓰지 않는다
    note: null,
    // 정산 규칙은 한백이 검수 단계에서 현장별로 적용한다
    settlementRuleId: null,
    settlementAppliedAt: null,
    court: '한백' as const, // 접수하면 담당이 한백으로 넘어간다 (검수 차례)
    lastProgressAt: day,
  };
}

/** 계약 라인들 — 단가 케이스는 한백이 검수 후 지정한다 */
function lineRowsOf(id: string, draft: IntakeDraft) {
  return draft.lines.map((l, i) => ({
    id: `${id}-L${i + 1}`,
    projectId: id,
    termYears: l.termYears,
    qty: l.qty,
    powerType: l.powerType,
    replType: normalizeRepl(draft.cpo, l.replType),
    memo: l.memo,
    pricingRuleId: null,
    pricedAt: null,
  }));
}
