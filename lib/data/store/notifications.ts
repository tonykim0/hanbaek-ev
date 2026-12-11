/**
 * 알림 — 진행현황 글 · 서류 반려 · 누락 서류 보완요청 · 환경부 대기번호·승인이 그 현장의 사람들에게 간다
 * (한백 지시 2026-10-05·06·12).
 * 누구에게 갈지는 lib/notify.ts 가 정한다(그 현장의 기록을 같이 쓰는 사람 모두, 쓴 사람만 빼고).
 *
 * ★남길 때 받는 사람마다 한 줄을 펼쳐 넣는다★ — 글은 addNote, 반려는 setDocumentStatus, 보완요청은 askMissingDocs,
 * 대기번호는 setEnvQueueNo, 환경부 승인은 updateProcess 의 트랜잭션 안에서(일과 알림이 같이 남거나 같이 안 남는다). 읽음은 그 줄의 read_at.
 * 화면 셋이 읽는다: 상단 바의 안 읽은 수 · 알림 목록(/notifications) · 현장 상세(「새 글」과 그 탭의 읽음).
 *
 * ★반려를 풀면 아직 안 읽은 반려 알림을 거둔다★ — 반려 취소·해제·다시 올리기. 풀린 반려를 알리면 거짓말이다.
 * 읽은 것은 둔다(이미 본 기록이다). 보완요청 취소도 같다.
 *
 * ★협력사는 지금 볼 수 있는 현장의 알림만 센다★ — 현장의 영업사·시공사가 바뀌면 옛 알림이 갈 데 없는 링크가
 * 된다. 한백(관리자)은 전 현장을 본다.
 * 읽음 찍기는 사업 데이터의 쓰기가 아니다 — 열람 전용도 제 것을 찍는다(공지 읽음과 같다). 대행 중에는 찍지
 * 않는다(라우트가 거른다 — 관리자가 들여다본 것은 협력사가 읽은 것이 아니다).
 *
 * ★사업으로 가른다★ (2026-11-03, migrations/0107) — 현장의 알림은 전기차다. 공지 메모 알림은 그 공지의 사업이다(2026-11-04,
 * migrations/0116 — 공지도 사업마다 따로다). 목록 · 배지는 사업 하나씩 본다(전기차 /notifications · 태양광 /solar/notifications).
 */
import { and, desc, eq, inArray, isNotNull, isNull, ne, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { agents, noticeMessages, notices, notifications, projectNotes, projects, solarSiteNotes, solarSites, users } from '@/lib/db/schema';
import { stampOf } from '@/lib/date';
import { isHanbaek } from '@/lib/roles';
import { noteAudience, siteNoteAudience } from '@/lib/notify';
import { isNoteScope, isSourceNotice, type NoteNotification, type NoteScope, type NotificationKind } from '@/types/project';
import type { Biz } from '@/lib/biz';
import type { ProjectRepository } from '../repository';
import type { TxLike } from './shared';

/**
 * 협력사는 지금 볼 수 있는 것만 — 현장 알림은 그 현장의 협력사일 때. 공지 메모 알림은 늘(모두가 보는 줄기다).
 * 한백은 전부. 공지 메모는 현장이 없다(migrations/0094) — 그래서 projects 를 왼쪽 조인으로 붙인다.
 */
const accessible = (me: { role: Parameters<typeof isHanbaek>[0]; org: string | null }): SQL | undefined =>
  isHanbaek(me.role) ? undefined : or(
    and(isNotNull(notifications.projectId), or(eq(projects.salesOrg, me.org ?? ''), eq(projects.gcOrg, me.org ?? ''))),
    // 공지 메모는 모두가 보는 한 줄기다(migrations/0095) — 제 앞으로 온 알림이면 볼 수 있다
    isNotNull(notifications.noticeId),
    // 태양광 현장의 글(migrations/0150) — 지금도 그 현장의 담당이거나 실사 협력사일 때(배정이 바뀌면 옛 알림이 갈 데 없는 링크가 된다)
    and(isNotNull(notifications.solarSiteId), or(eq(solarSites.org, me.org ?? ''), eq(solarSites.surveyOrg, me.org ?? ''))),
  );

/** 받는 사람 — 그 갈래의 기록을 같이 쓰는 계정 모두, 쓴 사람(actorId)·멈춘 계정은 빼고 */
async function recipientsOf(tx: TxLike, input: {
  scope: NoteScope; actorId: string; salesOrg: string | null; gcOrg: string | null;
}): Promise<string[]> {
  const to = noteAudience(input);
  const sides: SQL[] = [];
  if (to.hanbaek) sides.push(eq(users.role, 'admin'));
  if (to.orgs.length) sides.push(inArray(users.org, to.orgs));
  if (sides.length === 0) return [];
  const rows = await tx.select({ id: users.id }).from(users)
    .where(and(or(...sides), eq(users.active, true), ne(users.id, input.actorId)));
  return rows.map((r) => r.id);
}

async function insertFor(tx: TxLike, userIds: string[], row: {
  projectId: string; kind: NotificationKind; scope: NoteScope;
  noteId?: string; docKind?: string | null; title?: string | null; body?: string | null;
}): Promise<number> {
  if (userIds.length === 0) return 0;
  await tx.insert(notifications).values(userIds.map((userId) => ({
    id: crypto.randomUUID(), userId, ...row, biz: 'ev',   // 전기차 현장의 일이다
  })));
  return userIds.length;
}

/** 진행현황 글 하나를 펼친다 — addNote 의 트랜잭션 안에서 */
export async function fanOutNote(tx: TxLike, input: {
  noteId: string; projectId: string; scope: NoteScope; actorId: string;
  salesOrg: string | null; gcOrg: string | null;
}): Promise<number> {
  return insertFor(tx, await recipientsOf(tx, input), {
    projectId: input.projectId, kind: 'note', scope: input.scope, noteId: input.noteId,
  });
}

/** 현장 하나의 받는 사람 — 그 현장의 영업사·시공사를 읽어 recipientsOf 에 넘긴다 */
async function projectRecipients(tx: TxLike, projectId: string, scope: NoteScope, actorId: string): Promise<string[]> {
  const [p] = await tx.select({ salesOrg: projects.salesOrg, gcOrg: projects.gcOrg })
    .from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!p) return [];
  return recipientsOf(tx, { scope, actorId, salesOrg: p.salesOrg, gcOrg: p.gcOrg });
}

/**
 * 반려·보완요청을 펼친다 — 그 일의 트랜잭션 안에서. 같은 서류의 안 읽은 반려 알림은 먼저 거둔다(사유를 고쳐
 * 다시 반려하면 알림이 둘 서지 않게 — 새 사유 하나만).
 */
export async function notifyReview(tx: TxLike, input: {
  projectId: string; kind: 'reject' | 'ask'; scope: NoteScope; actorId: string;
  docKind: string | null; title: string; body: string;
}): Promise<number> {
  await retractReview(tx, { projectId: input.projectId, kind: input.kind, docKind: input.docKind });
  return insertFor(tx, await projectRecipients(tx, input.projectId, input.scope, input.actorId), {
    projectId: input.projectId, kind: input.kind, scope: input.scope,
    docKind: input.docKind, title: input.title, body: input.body,
  });
}

/**
 * 환경부 대기번호·승인을 펼친다 — 그 값을 적는 트랜잭션 안에서(setEnvQueueNo · updateProcess), 빈 칸에서 값이 될 때.
 * ★현장마다 갈래별로 한 번이다★ — 지웠다 다시 넣어도 또 가지 않는다(한백 「처음 넣으면」). 받는 사람은 시공 탭 글과 같다.
 *
 * ★승인은 「살아 있는 승인 알림」이 있을 때만 건너뛴다★ (2026-11-17) — 승인 취소(retractApproval)가 승인 알림을 다 걷으므로,
 * 잘못 넣었다 지운 뒤의 진짜 승인은 다시 간다. 그때 아직 안 읽은 「승인 취소」는 거둔다 — 승인이 난 지금은 지난 말이다.
 */
export async function notifyMilestone(tx: TxLike, input: {
  projectId: string; kind: 'approval' | 'queue'; actorId: string; title: string; body: string;
}): Promise<number> {
  const [sent] = await tx.select({ id: notifications.id }).from(notifications)
    .where(and(eq(notifications.projectId, input.projectId), eq(notifications.kind, input.kind))).limit(1);
  if (sent) return 0;
  if (input.kind === 'approval') {
    await tx.delete(notifications).where(and(
      eq(notifications.projectId, input.projectId), eq(notifications.kind, 'approvalCancel'), isNull(notifications.readAt),
    ));
  }
  return insertFor(tx, await projectRecipients(tx, input.projectId, '시공', input.actorId), {
    projectId: input.projectId, kind: input.kind, scope: '시공', title: input.title, body: input.body,
  });
}

/**
 * 승인 취소 — 잘못 넣은 환경부 승인일을 지울 때, updateProcess 의 트랜잭션 안에서 (한백 지시 2026-11-17
 * 「승인일 잘못 입력해서 승인나지 않았는데 취소해야할 경우가 있어」).
 *
 * 그 현장의 승인 알림을 ★다 걷는다★ — 안 읽은 것은 그냥 거두고(없던 일을 알리면 거짓말이다 — 반려를 거두는 것과 같다),
 * 이미 읽은 사람에게는 그 자리에 「승인 취소」 한 줄을 준다: 승인이 난 줄 알고 있는 사람이다. 지운 본인은 뺀다.
 * 승인 알림이 남지 않으므로 진짜 승인이 나면 알림이 다시 간다(notifyMilestone).
 */
export async function retractApproval(tx: TxLike, input: {
  projectId: string; actorId: string; title: string; body: string;
}): Promise<number> {
  const gone = await tx.delete(notifications)
    .where(and(eq(notifications.projectId, input.projectId), eq(notifications.kind, 'approval')))
    .returning({ userId: notifications.userId, readAt: notifications.readAt });
  const readers = [...new Set(gone.filter((r) => r.readAt !== null && r.userId !== input.actorId).map((r) => r.userId))];
  /* 같은 현장에서 취소가 두 번이면(넣고 지우기를 되풀이) 안 읽은 앞 취소는 거둔다 — 같은 말이 둘 서지 않게 */
  await tx.delete(notifications).where(and(
    eq(notifications.projectId, input.projectId), eq(notifications.kind, 'approvalCancel'), isNull(notifications.readAt),
  ));
  return insertFor(tx, readers, {
    projectId: input.projectId, kind: 'approvalCancel', scope: '시공', title: input.title, body: input.body,
  });
}

/**
 * 공지 메모 하나를 펼친다 — addNoticeMessage 의 트랜잭션 안에서 (migrations/0094 · 0095).
 * 한백 관리자와 협력사 계정 모두 — 쓴 사람·멈춘 계정은 빼고. 공지 메모는 모두가 보는 한 줄기라 받는 사람도 모두다.
 * 열람 전용은 받지 않는다(진행현황과 같다 — 글을 남기는 자리에 서지 않는다).
 *
 * ★그 공지의 사업으로 간다★ (migrations/0116 — 공지가 사업마다 따로가 됐다). 태양광 공지의 메모는 태양광을 보는 계정 —
 * 한백 관리자와 태양광 참여를 켠 협력사(lib/biz seesSolar) — 에게만, 태양광 알림(/solar/notifications)으로 선다.
 */
export async function fanOutNoticeMessage(tx: TxLike, input: {
  msgId: string; noticeId: string; actorId: string; biz: Biz;
}): Promise<number> {
  const rows = await tx.select({ id: users.id }).from(users)
    .where(and(
      ne(users.role, 'viewer'), eq(users.active, true), ne(users.id, input.actorId),
      input.biz === 'solar' ? or(eq(users.role, 'admin'), eq(users.solar, true)) : undefined,
    ));
  if (rows.length === 0) return 0;
  await tx.insert(notifications).values(rows.map((r) => ({
    id: crypto.randomUUID(), userId: r.id, kind: 'notice', noticeId: input.noticeId, noticeMsgId: input.msgId, biz: input.biz,
  })));
  return rows.length;
}

/**
 * 에이전트 담당이 못 한 일을 한백 관리자에게 — 접수된 현장의 양식 메일에 붙일 서류가 없을 때(store/agent-mail siteMail · lib/site-mail,
 * 한백 2026-11-04 「없어서 못보낸다고 알람을 줘야하고」). 그 일을 하는 트랜잭션 안에서 부른다.
 * 한백 관리자만 받는다 — 협력사의 일이 아니고(서류를 받아 다시 요청하는 것은 한백이다), 열람 전용은 글을 남기는 자리에 서지 않는다.
 * 누르면 그 현장의 계약 탭이다(서류 칸이 거기 있다). docKind 는 그 서류 칸 — 메일을 쓰게 되면 retractAgentAlarm 이 거둔다.
 */
export async function notifyAgentAlarm(tx: TxLike, input: {
  projectId: string; docKind: string; title: string; body: string;
}): Promise<number> {
  const rows = await tx.select({ id: users.id }).from(users).where(and(eq(users.role, 'admin'), eq(users.active, true)));
  return insertFor(tx, rows.map((r) => r.id), {
    projectId: input.projectId, kind: 'agent', scope: '계약', docKind: input.docKind, title: input.title, body: input.body,
  });
}

/** 서류가 채워져 메일을 쓰게 되면 「없어서 못 보냄」의 안 읽은 알림을 거둔다 — 풀린 일을 알리면 거짓말이다(반려를 거두는 것과 같다) */
export async function retractAgentAlarm(tx: TxLike, input: { projectId: string; docKind: string }): Promise<void> {
  await tx.delete(notifications).where(and(
    eq(notifications.projectId, input.projectId), eq(notifications.kind, 'agent'),
    eq(notifications.docKind, input.docKind), isNull(notifications.readAt),
  ));
}

/**
 * 담당의 정기 알림을 한백 관리자에게 — 정산 담당의 열린구매 상신(store/agents agentRemind · lib/agents/open-purchase, 한백 지시 2026-11-04
 * 「나한테 알림 줘야함」). 그 일을 남기는 트랜잭션 안에서 부른다. 받는 사람은 담당이 못 한 일(notifyAgentAlarm)과 같다 — 한백 관리자만.
 * 현장이 없다 — 누르면 그 담당과의 대화고(agent_id), 그 대화를 열면 읽힌다. 전기차의 일이다(정산 담당은 전기차 사이드바에 선다).
 */
export async function notifyAgentRemind(tx: TxLike, input: { agentId: string; title: string; body: string }): Promise<number> {
  const rows = await tx.select({ id: users.id }).from(users).where(and(eq(users.role, 'admin'), eq(users.active, true)));
  if (rows.length === 0) return 0;
  await tx.insert(notifications).values(rows.map((r) => ({
    id: crypto.randomUUID(), userId: r.id, kind: 'remind', agentId: input.agentId, title: input.title, body: input.body, biz: 'ev',
  })));
  return rows.length;
}

/**
 * 바깥 자료의 상태가 바뀌었다 — 한전 여유용량 조회가 돌아오거나 끊김(lib/data/source-health · 매일 아침 크론 app/api/cron/kepco, 한백
 * 2026-12-07 「한전 503은 매일 다시 시도해보고」). 상태를 적는 트랜잭션 안에서 부른다. 받는 사람은 한백 관리자 — 그 칸을 쓰는 제안서가
 * 한백의 눈만이다(사업자 자료). 태양광 알림이다. 현장 · 공지 · 담당이 없다 — 누르면 제안서 생성이고 누를 때 읽힌다(NotificationList).
 */
export async function notifySourceHealth(tx: TxLike, input: { kind: 'kepcoUp' | 'kepcoDown'; title: string; body: string }): Promise<number> {
  const rows = await tx.select({ id: users.id }).from(users).where(and(eq(users.role, 'admin'), eq(users.active, true)));
  if (rows.length === 0) return 0;
  await tx.insert(notifications).values(rows.map((r) => ({
    id: crypto.randomUUID(), userId: r.id, kind: input.kind, title: input.title, body: input.body, biz: 'solar',
  })));
  return rows.length;
}

/**
 * 태양광 현장의 진행현황 글 하나를 펼친다 — 글을 남기는 트랜잭션 안에서(lib/data/solar-site-notes · migrations/0150). 받는 사람은
 * lib/notify siteNoteAudience: 한백 관리자 전부 + 그 현장의 담당 · 실사 협력사 계정 중 ★태양광 참여를 켠 것★(끈 계정은 태양광 화면을 못
 * 연다), 쓴 사람 · 멈춘 계정은 빼고. 열람 전용은 받지 않는다(전기차와 같다). 태양광 알림이다.
 */
export async function fanOutSiteNote(tx: TxLike, input: {
  noteId: string; siteId: string; actorId: string; org: string | null; surveyOrg: string | null;
}): Promise<number> {
  const to = siteNoteAudience(input);
  const sides: SQL[] = [];
  if (to.hanbaek) sides.push(eq(users.role, 'admin'));
  // 협력사 쪽 — 그 소속의 계정 중 태양광 참여를 켠 것(열람 전용은 소속이 없어 여기 안 든다)
  if (to.orgs.length) sides.push(and(inArray(users.org, to.orgs), eq(users.solar, true))!);
  if (sides.length === 0) return 0;
  const rows = await tx.select({ id: users.id }).from(users)
    .where(and(or(...sides), eq(users.active, true), ne(users.id, input.actorId)));
  if (rows.length === 0) return 0;
  await tx.insert(notifications).values(rows.map((r) => ({
    id: crypto.randomUUID(), userId: r.id, kind: 'siteNote', solarSiteId: input.siteId, solarNoteId: input.noteId, biz: 'solar',
  })));
  return rows.length;
}

/** 풀린 반려·취소된 보완요청의 안 읽은 알림을 거둔다 — docKind 를 주면 그 서류 것만 */
export async function retractReview(tx: TxLike, input: {
  projectId: string; kind: 'reject' | 'ask'; docKind?: string | null;
}): Promise<void> {
  const conds: SQL[] = [
    eq(notifications.projectId, input.projectId), eq(notifications.kind, input.kind), isNull(notifications.readAt),
  ];
  if (input.docKind) conds.push(eq(notifications.docKind, input.docKind));
  await tx.delete(notifications).where(and(...conds));
}

/** 파일만 붙인 글의 알림 줄 — 「첨부파일 2개 · 고지서.pdf 외」 */
const filesLine = (files: readonly { name: string }[] | null): string =>
  files?.length ? `첨부파일 ${files.length}개 · ${files[0].name}${files.length > 1 ? ' 외' : ''}` : '';

const KINDS: NotificationKind[] = ['note', 'reject', 'ask', 'notice', 'approval', 'approvalCancel', 'queue', 'agent', 'remind', 'kepcoUp', 'kepcoDown', 'siteNote'];

export const notificationStore: Pick<
  ProjectRepository,
  'listNotifications' | 'countUnreadNotifications' | 'markNotificationsRead' | 'unreadOnProject' | 'unreadNoticeMessages'
> = {
  async listNotifications(me, limit = 100, biz: Biz = 'ev'): Promise<NoteNotification[]> {
    const rows = await getDb()
      .select({
        id: notifications.id, kind: notifications.kind, projectId: notifications.projectId, noteId: notifications.noteId,
        scope: notifications.scope, title: notifications.title, ownBody: notifications.body,
        createdAt: notifications.createdAt, readAt: notifications.readAt,
        projectName: projects.name,
        noteAuthor: projectNotes.author, noteBody: projectNotes.body, noteScope: projectNotes.scope,
        noticeId: notifications.noticeId, noticeTitle: notices.title,
        msgAuthor: noticeMessages.author, msgBody: noticeMessages.body,
        agentId: notifications.agentId, agentName: agents.name,
        siteId: notifications.solarSiteId, siteName: solarSites.name,
        siteNoteAuthor: solarSiteNotes.author, siteNoteBody: solarSiteNotes.body, siteNoteFiles: solarSiteNotes.files,
      })
      .from(notifications)
      .leftJoin(projects, eq(projects.id, notifications.projectId))
      .leftJoin(projectNotes, eq(projectNotes.id, notifications.noteId))
      .leftJoin(notices, eq(notices.id, notifications.noticeId))
      .leftJoin(noticeMessages, eq(noticeMessages.id, notifications.noticeMsgId))
      .leftJoin(agents, eq(agents.id, notifications.agentId))
      .leftJoin(solarSites, eq(solarSites.id, notifications.solarSiteId))
      .leftJoin(solarSiteNotes, eq(solarSiteNotes.id, notifications.solarNoteId))
      .where(and(eq(notifications.userId, me.id), eq(notifications.biz, biz), accessible(me)))
      .orderBy(desc(notifications.createdAt))
      .limit(limit);
    return rows.map((r) => {
      const kind = (KINDS as string[]).includes(r.kind) ? (r.kind as NotificationKind) : 'note';
      const scope = r.scope ?? r.noteScope;
      return {
        id: r.id,
        kind,
        projectId: r.projectId,
        projectName: r.projectName,
        noticeId: r.noticeId,
        noticeTitle: r.noticeTitle,
        agentId: r.agentId,
        agentName: r.agentName,
        siteId: r.siteId,
        siteName: r.siteName,
        noteId: r.noteId,
        title: r.title,
        // 공지 메모 · 담당의 정기 알림 · 바깥 자료의 상태 · 태양광 현장의 글은 서는 탭이 없다
        scope: kind === 'notice' || kind === 'remind' || kind === 'siteNote' || isSourceNotice(kind) ? null : isNoteScope(scope) ? scope : '시공',
        // 반려·보완요청·환경부 대기번호·승인은 한백만 한다 · 공지 메시지는 그 글을 쓴 쪽 · 담당이 못 한 일 · 정기 알림은 AI 담당 ·
        // 바깥 자료의 상태는 매일 아침의 자동 확인 · 태양광 현장의 글은 그 글을 쓴 쪽(글이 정본이다)
        author: kind === 'note' ? r.noteAuthor ?? '' : kind === 'siteNote' ? r.siteNoteAuthor ?? '' : kind === 'notice' ? r.msgAuthor ?? ''
          : kind === 'agent' || kind === 'remind' ? 'AI 담당' : isSourceNotice(kind) ? '자동 확인' : '한백',
        // 파일만 붙인 태양광 글(2026-12-11)은 글이 비어 있다 — 붙인 파일로 말한다
        body: (kind === 'note' ? r.noteBody : kind === 'siteNote' ? r.siteNoteBody || filesLine(r.siteNoteFiles) : kind === 'notice' ? r.msgBody : r.ownBody) ?? '',
        at: stampOf(r.createdAt),
        read: r.readAt !== null,
      };
    });
  },

  async countUnreadNotifications(me, biz: Biz = 'ev'): Promise<number> {
    const [row] = await getDb()
      .select({ n: sql<number>`count(*)::int` })
      .from(notifications)
      .leftJoin(projects, eq(projects.id, notifications.projectId))
      .leftJoin(noticeMessages, eq(noticeMessages.id, notifications.noticeMsgId))
      // 태양광 현장의 글 — 협력사는 지금도 그 현장의 담당 · 실사 협력사일 때만 센다(accessible)
      .leftJoin(solarSites, eq(solarSites.id, notifications.solarSiteId))
      .where(and(eq(notifications.userId, me.id), eq(notifications.biz, biz), isNull(notifications.readAt), accessible(me)));
    return row?.n ?? 0;
  },

  /** 내가 안 읽은 공지 메시지 — 공지 화면이 그 메시지에 「새 글」, 그 공지에 「새 메시지 N」을 단다 */
  async unreadNoticeMessages(userId): Promise<string[]> {
    const rows = await getDb()
      .select({ msgId: notifications.noticeMsgId })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNotNull(notifications.noticeMsgId), isNull(notifications.readAt)));
    return [...new Set(rows.flatMap((r) => (r.msgId ? [r.msgId] : [])))];
  },

  /**
   * 읽음 — 범위를 주면 그것만: 현장 하나(그 갈래만 — 계약 탭을 열었다고 시공 탭의 새 글이 읽힌 것은 아니다) ·
   * 공지 하나(그 공지를 펼치면) · 알림 하나. 범위가 없으면 내 것 전부(「모두 읽음」).
   */
  async markNotificationsRead(userId, where = {}): Promise<number> {
    const conds: SQL[] = [eq(notifications.userId, userId), isNull(notifications.readAt)];
    if (where.id) conds.push(eq(notifications.id, where.id));
    if (where.projectId) conds.push(eq(notifications.projectId, where.projectId));
    if (where.noticeId) conds.push(eq(notifications.noticeId, where.noticeId));
    // 담당 하나 — 그 담당과의 대화를 열면 그 담당의 정기 알림이 읽힌다
    if (where.agentId) conds.push(eq(notifications.agentId, where.agentId));
    // 태양광 현장 하나 — 그 현장 상세를 열면 그 현장의 글 알림이 읽힌다(갈래가 없다)
    if (where.solarSiteId) conds.push(eq(notifications.solarSiteId, where.solarSiteId));
    if (where.scope) conds.push(eq(notifications.scope, where.scope));
    // 「모두 읽음」은 그 사업의 것만 — 전기차 알림 화면에서 누른 것이 태양광 알림을 읽은 것은 아니다
    if (where.biz) conds.push(eq(notifications.biz, where.biz));
    const done = await getDb().update(notifications).set({ readAt: new Date() }).where(and(...conds))
      .returning({ id: notifications.id });
    return done.length;
  },

  /** 이 현장에서 내가 아직 안 읽은 것 — 글(「새 글」 표시)과 알림이 남은 갈래(그 탭을 열면 읽음) */
  async unreadOnProject(userId, projectId): Promise<{ noteIds: string[]; scopes: NoteScope[] }> {
    const rows = await getDb()
      .select({ noteId: notifications.noteId, scope: notifications.scope })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.projectId, projectId), isNull(notifications.readAt)));
    return {
      noteIds: [...new Set(rows.flatMap((r) => (r.noteId ? [r.noteId] : [])))],
      scopes: [...new Set(rows.flatMap((r) => (isNoteScope(r.scope) ? [r.scope] : [])))],
    };
  },
};
