/**
 * 데이터 접근 추상화 계층 — SYSTEM_ARCHITECTURE §0-1.
 *
 *   [화면] → [이 인터페이스] → [구현: 파일 · Postgres]
 *
 * 화면과 비즈니스 로직은 이 인터페이스만 부른다. 그 뒤가 무엇인지 몰라야 한다.
 *
 * 원칙 둘:
 *  1. dual-write 금지. 한 필드를 두 곳에 동시에 쓰지 않는다.
 *     (협력사 접수는 포털→노션, 한백 관리는 콘솔→Postgres 로 갈라 둔다. 정본이 하나여야 한다.)
 *  2. 권한은 화면이 아니라 이 계층에서 건다. 협력사에게는 자기 현장만 나가야지,
 *     전부 보내놓고 화면에서 가리면 안 된다.
 */
import type { Biz } from '@/lib/biz';
import type { DocCheck, DraftPlan } from '@/lib/site-mail';
import type { RetouchLog } from '@/lib/retouch/types';
import type { ConsultDup } from '@/lib/consult-dup';
import type { AgitHookInfo, AgitKind, AgitPostRecord } from '@/lib/agit/post';
import type { AgitFeeInput } from '@/lib/agit/fee';
import type { AgitPassthruInput } from '@/lib/agit/passthru';
import type { AgitCookie } from '@/lib/agit/session';
import type {
  AgentDetail, AgentFile, AgentMail, AgentMemos, AgentMessage, AgentMessageMeta, AgentMessageRole, AgentSummary, AgentTeam, AgentUsage, MailAccountInfo, MemoScope, TeamMemberLog,
} from '@/types/agents';
import type {
  NoteScope,
  Court, DocStatus, HoldState, IntakeDraft, LineAxes, NewPayoutEntry, NewPricingRule, PayoutKind, PayoutRow, PreInstall, PricingRule,
  ChargerModel, RecvPreset,
  PayoutPlanRow, ProcessInfo, ProcessStatus, ProjectDetail, ProjectSummary, Settlement, SettlementRule, SettlementSummary, BatchFinal, TaxInvoice,
  Notice, NoticeFile, ReviewEvent, ProjectFactsPatch, LineFactsPatch, ProjectAxesPatch, NewContractLine,
  NoteNotification, NoticeMessage, DocFile, FilledFacts,
} from '@/types/project';
import type { Actor, Viewer } from '@/lib/auth/types';
import type { DraftFull, DraftSummary, PhotoRef } from '@/lib/survey/draft-shape';
import type { PreInstallCheck } from '@/lib/preinstall-check';
import type { ParkingCheck } from '@/lib/parking-check';
import type { Role } from '@/lib/roles';

/** 알림을 받는 사람 — 세고 읽는 쪽(세션의 id·구분·소속) */
export interface Recipient { id: string; role: Role; org: string | null }

/** 현장 양식 메일에 붙이는 현장 서류 한 장 — 그때의 칸 파일(크기 · 형식은 Blob 에 물어 적는다) */
export interface SiteDocFile {
  name: string;
  url: string;
  size: number;
  contentType: string | null;
  /** 붙이기 전에 본 결과(lib/hec-approval — 현대엔지니어링 설치승인서) · 맞으면 없다 */
  checks?: DocCheck[];
}

/** 현장 양식 메일을 둔 결과 (siteMail · lib/site-mail planSiteDraft) — 쓰거나 그대로 둔 초안 · 적은 할 일 · 남긴 말 · 보낸 알림 수 */
export interface SiteMailResult {
  plan: DraftPlan;
  mail: AgentMail | null;
  taskId: string | null;
  messageId: string | null;
  alarmed: number;
}

export type { Actor };

export interface ProjectRepository {
  /**
   * 현장 목록 — 담당·정체일 기준으로 정렬된다.
   * viewer 를 받는 이유: 권한을 데이터 계층에서 걸기 때문이다.
   */
  listProjects(viewer: Viewer): Promise<ProjectSummary[]>;
  /** 현장 하나의 접수·시공·정산 전체. 권한 밖이면 null. */
  getProject(id: string, viewer: Viewer): Promise<ProjectDetail | null>;

  /**
   * 정산관리 목록. [한백 전용]
   *
   * listProjects 와 따로 두는 이유: 이쪽에는 계획액·수금액이 들어 있다.
   * 같은 경로로 내보내면서 화면에서 가리는 방식은 쓰지 않는다 — 협력사 브라우저에
   * 실려 나간 적이 있다. 관리자가 아니면 빈 목록을 돌려준다.
   */
  listSettlements(viewer: Viewer): Promise<SettlementSummary[]>;

  /**
   * 지급 내역 — 송금 대상으로 확정한 지급만. 어느 현장의 어떤 명목이 누구에게 얼마·언제.
   *
   * listSettlements 와 따로 두는 이유: 이쪽은 협력사도 본다. 그래서 마진·기성이 없고,
   * 자기가 받는 쪽 줄만 나간다(영업만 맡은 회사에게 시공비 줄을 주지 않는다).
   * 화면에서 가리는 방식은 쓰지 않는다 — 여기서 안 만든다.
   */
  listPayouts(viewer: Viewer): Promise<PayoutRow[]>;

  /**
   * 협력사 지급관리(/payouts) 화면이 받는 것 — 지급 계획과 확정 내역을 ★한 번의 읽기로★.
   *
   * ★왜 전용 조회인가★
   * 예전에는 화면이 두 길로 갈려 있었다. 한백은 `listSettlements` 로 전 현장을 읽고
   * 이어서 `listPayouts` 로 같은 현장을 또 읽었고(같은 데이터 두 번), 협력사는
   * `listProjects` 뒤에 현장마다 `getProject` 를 불렀다(N+1). 그 화면이 실제로 죽었다 —
   * 300초 런타임 타임아웃(2026-08-21). 현장 하나를 한 번 읽어 계획과 내역을 같이
   * 조립하면 두 길이 하나가 되고, 협력사에게 마진·기성을 안 주는 것은 저장소가 지운다.
   *
   * 계획(plans)은 보는 사람 몫만 나온다 — 영업만 맡은 회사에게 시공비 줄을 주지 않는다.
   */
  listPayoutOverview(viewer: Viewer): Promise<{
    plans: PayoutPlanRow[];
    history: PayoutRow[];
  }>;

  /**
   * 할 일 조립이 보는 것 — 현장·지급 내역·기성을 ★한 번의 읽기로★.
   *
   * ★왜 전용 조회인가★ 할 일(lib/todos)은 화면을 옮길 때마다 불린다(상단 바의 배지).
   * 예전에는 `listProjects` 와 `listPayouts` 를 나란히 불러 같은 현장을 두 번 읽었고,
   * 여기에 기성까지 붙이면 세 번이 된다 — 지급관리 화면이 그 방식으로 죽은 적이 있다
   * (300초 타임아웃, 2026-08-21). 현장을 한 번 읽어 셋을 같이 조립한다.
   *
   * 기성(settlements)은 한백 전용이라 협력사에게는 빈 목록이다 — 금액을 읽어 보내고
   * 화면에서 가리는 방식은 쓰지 않는다(listSettlements 와 같은 규칙).
   * 누가 무엇을 할 일로 받는지는 이 계층이 아니라 할 일 규칙이 정한다.
   */
  listTodoSources(viewer: Viewer): Promise<{
    projects: ProjectSummary[];
    history: PayoutRow[];
    settlements: SettlementSummary[];
  }>;

  /**
   * 접수 — 협력사가 콘솔에서 현장을 만든다.
   * 영업사·시공사는 접수한 사람의 소속으로 채운다(자기 현장이 되도록).
   */
  createProject(draft: IntakeDraft, actor: Actor): Promise<string>;

  /**
   * 서류 검수. [한백 전용]
   *
   * 검수는 예외를 걸러내는 방식이다 — 제출된 서류는 기본이 통과이고, 문제 있는 것만 반려한다.
   * 그래서 실제로 쓰이는 값은 'rejected'(반려)와 'uploaded'(반려 해제)다.
   * 'approved'는 「내가 직접 확인했다」는 표시로 남겨 둔다 — 통과 판정에는 영향이 없다.
   *
   * 반려는 사유가 필수다. 사유 없는 반려는 협력사가 무엇을 고쳐야 할지 알 수 없다.
   *
   * ★미제출 칸도 반려할 수 있다★ (한백 지시 2026-09-03) — 행이 없으면 만든다.
   * 'none' 은 그 반려의 취소다(파일 없는 반려 → 미제출로 되돌림). 파일이 있는 칸은
   * none 이 될 수 없다.
   */
  setDocumentStatus(
    input: {
      projectId: string;
      kind: string;
      status: DocStatus;
      reason?: string | null;
    },
    actor: Actor
  ): Promise<void>;

  /**
   * 진행현황을 한 줄 남긴다.
   *
   * 한백과 그 현장의 협력사 둘 다 쓸 수 있다 — 특이사항은 양쪽에서 나온다.
   */
  addNote(input: { projectId: string; body: string; scope: NoteScope }, actor: Actor): Promise<void>;

  /**
   * 자기가 남긴 진행현황을 고친다.
   *
   * ★자기가 쓴 것만이다.★ 남의 글을 고칠 수 있으면 기록이 아니라 편집물이 된다.
   * 판정 기준은 글에 적힌 이름(소속)이다 — 사람 이름을 안 남기므로 그것이 유일한 기준이다.
   *
   * 고친 흔적(editedAt)을 남긴다. 조용히 바뀌면 읽는 사람이 옛 내용을 기억하고 있을 때
   * 무엇이 맞는지 알 수 없다.
   */
  editNote(
    input: { projectId: string; noteId: string; body: string },
    actor: Actor
  ): Promise<void>;

  /**
   * 자기가 남긴 진행현황을 지운다 (한백 지시 2026-08-30).
   *
   * ★예전에는 지우는 길을 두지 않았다.★ 기록이니 남겨야 한다는 판단이었는데, 실제로는
   * 잘못 눌러 남긴 빈 줄과 딴 현장에 적은 글이 영영 남았다 — 고치기로는 지울 수 없다
   * (빈 내용은 저장이 막힌다).
   *
   * ★자기가 쓴 것만이다★ — 고치기와 같은 잣대다. 남의 글을 지울 수 있으면 기록이 아니라
   * 편집물이 된다. 한백도 남의 글은 못 지운다.
   *
   * ★지운 글은 감사기록에 통째로 남는다★ — 화면에서 사라지는 것과 없던 일이 되는 것은
   * 다르다(지급 기록 삭제와 같은 판단).
   */
  deleteNote(input: { projectId: string; noteId: string }, actor: Actor): Promise<void>;

  /**
   * 서류 한 칸을 지운다. [한백 전용]
   *
   * ★반려와 다른 일이다.★ 반려는 「이 서류를 고쳐 오라」이고, 삭제는 「이 칸에 이 서류가
   * 있을 자리가 아니다」다 — ZIP 자동분류가 엉뚱한 칸에 넣었을 때가 그렇다.
   * 칸을 통째로 비우는 것은 한백만 한다.
   *
   * 지운 파일 주소들을 돌려준다 — 한 칸에 여러 장이 붙을 수 있다(migrations/0021).
   * 파일 자체를 지우는 것은 부르는 쪽(라우트)이 한다: 저장소 계층이 Blob 을 직접 만지면
   * 파일 저장소·DB 저장소 두 곳에 같은 코드가 생긴다. filled 는 그 장들이 현장 정보에 넣었던 값이다(lib/fact-read-run
   * scheduleFactUndo 가 걷는다).
   */
  deleteDocument(
    input: { projectId: string; kind: string },
    actor: Actor
  ): Promise<{ blobUrls: string[]; filled: FilledFacts[] }>;

  /**
   * 그 칸의 파일 한 장을 뺀다. [그 현장의 협력사 · 한백]
   *
   * ★올리는 쪽이 지울 수 있어야 한다.★ 한 칸에 파일이 쌓이게 되면서(migrations/0021)
   * 잘못 올린 파일을 다시 올려 덮는 길이 없어졌다 — 그 자리가 여기다. 칸을 비우는 것과
   * 다르다: 칸의 상태(반려 사유 등)는 그대로 두고 파일 한 장만 뺀다.
   *
   * 마지막 한 장을 빼면 그 칸은 미제출로 돌아간다 — 파일 없는 「제출됨」을 만들지 않는다.
   * filled 는 그 장이 현장 정보에 넣었던 값이다(deleteDocument 와 같다).
   */
  deleteDocumentFile(
    input: { projectId: string; kind: string; url: string },
    actor: Actor
  ): Promise<{ blobUrl: string | null; filled: FilledFacts | null }>;

  /**
   * 파일 한 장에 판독이 읽은 사실을 단다 — 지금은 계약서의 운영사 직인(cpoSeal, lib/cpo-seal). [시스템 · 한백]
   *
   * 서류의 상태·담당은 건드리지 않는다 — 읽은 것을 적을 뿐이다(제목·열람용과 같은 결). 그사이 그 파일이 빠졌으면
   * 아무것도 안 한다(false). 올리기와 같은 칸 잠금을 잡는다 — 겹친 업로드의 새 파일을 덮지 않게.
   */
  setDocFileFacts(
    input: { projectId: string; kind: string; url: string; facts: Pick<DocFile, 'cpoSeal' | 'filled'> },
    actor: Actor
  ): Promise<boolean>;

  /**
   * 기설치 이력 엑셀 ↔ 증빙 대조 결과를 남긴다. [한백 전용]
   *
   * 현장마다 마지막 하나 — 다시 대조하면 덮는다. 대조 자체(엑셀 읽기·증빙 판독·판정)는
   * 라우트가 하고 여기는 저장만 한다. 결과는 getProject 의 preinstallCheck 로 읽힌다.
   */
  savePreInstallCheck(projectId: string, check: PreInstallCheck, actor: Actor): Promise<void>;

  /**
   * 대조 결과를 「확인함」으로 넘긴다 · 되돌린다. [한백 전용]
   *
   * 짚을 것·개별 검토가 남은 결과도 한백이 보고 넘기면 계약 확인이 열린다(한백 지시 2026-10-07).
   * checkedAt 은 화면이 본 결과의 대조 시각 — 그사이 다시 대조됐으면 거절한다.
   */
  acceptPreInstallCheck(projectId: string, checkedAt: string, accept: boolean, actor: Actor): Promise<void>;

  /**
   * 기설치 대조 없이 넘긴다 · 무른다. [한백 전용]
   *
   * 대조 전 · 서류 바뀜처럼 볼 결과가 없어도 계약 확인을 연다(한백 2026-11-26 「force 버튼」). 결과가 아니라 현장에
   * 붙어 다시 대조해도 그대로다 — getProject 의 project.preCheckSkipped 로 읽힌다. 보조사업이 아닌 현장은 거절한다.
   */
  skipPreInstallCheck(projectId: string, skip: boolean, actor: Actor): Promise<void>;

  /**
   * 건축물대장 대조 결과를 남긴다 — 주차면(건축물대장·K-apt·공문 = 결과서 = 신청서 · 열람용) · 신청서 도로명 주소. [한백 전용]
   * 현장마다 마지막 하나. 대조 자체는 lib/parking-run 이 하고 여기는 저장만 한다. getProject 의 parkingCheck 로 읽힌다.
   */
  saveParkingCheck(projectId: string, check: ParkingCheck, actor: Actor): Promise<void>;

  /** 건축물대장 대조 결과를 「확인함」으로 넘긴다 · 되돌린다. [한백 전용] — 기설치 대조의 확인함과 같은 꼴 */
  acceptParkingCheck(projectId: string, checkedAt: string, accept: boolean, actor: Actor): Promise<void>;

  /**
   * 건축물대장 대조 없이 넘긴다 · 무른다. [한백 전용]
   *
   * 기설치 대조의 skipPreInstallCheck 와 같은 꼴(한백 2026-11-30 「건축물대장 대조에서 없이 넘어갈수있도록 해줘. 나만」) —
   * 결과가 아니라 현장에 붙어 다시 대조해도 그대로다. getProject 의 project.parkingCheckSkipped 로 읽힌다. 이관 현장(서류가
   * 콘솔 밖 — 대조하지 않는다)은 거절한다.
   */
  skipParkingCheck(projectId: string, skip: boolean, actor: Actor): Promise<void>;

  /**
   * 영업사·시공사를 고친다. [한백 전용]
   *
   * ★이 문자열은 표시용이 아니라 접근 키다.★ 협력사가 자기 현장을 보는 판정이
   * `org === salesOrg || org === gcOrg` 문자열 일치라서, 한 글자 다르면 그 협력사에게
   * 그 현장이 영구히 안 보인다. 한백이 대신 접수할 때 손으로 적는 값이므로 고칠 길이 있어야 한다.
   *
   * 이름은 저장소에서 다듬는다(normalizeOrg) — 붙여넣기로 들어온 NBSP·전각공백이 눈에
   * 안 보이는 채로 소유권을 갈라놓는 일이 실제로 생긴다.
   */
  /**
   * 현장을 설명하는 값을 고친다. [한백 전용]
   *
   * ★접수는 사람이 아니라 판독이 채운다★ — 계약서 스캔을 AI 가 읽어 열두 칸을 미리
   * 넣는다(lib/intake-auto). 잘 맞지만 틀릴 때가 있고, 틀린 채로 굳으면 고칠 자리가
   * 없었다(한백 지적 2026-09-10 — HB-2026-164 의 계약대수가 732 대로 들어왔다.
   * 그 현장 주차면수가 728 면이라 그 근처 숫자를 대수로 읽은 것이다).
   *
   * 여기서 고치는 것은 ★현장을 설명하는 값★뿐이다 — 돈도 흐름도 안 건드린다.
   * 다음 넷은 일부러 뺐다(2026-09-10):
   *   운영사·사업구분 — 흐름(stepsOf)·서류 규칙·양식을 통째로 바꾼다. 공정이 도는
   *     현장의 사업구분을 갈면 지금 서 있는 칸이 그 흐름에 없을 수 있다.
   *   수전방식·교체유형 — 단가 케이스를 고르는 ★축★이고, 현장과 라인 두 곳에 값이 있다.
   *     한쪽만 고치면 갈린다.
   * 넷은 지금도 접수를 다시 받거나 DB 로 고친다 — 제대로 하려면 흐름 재판정이 함께 와야 한다.
   */
  setProjectFacts(projectId: string, patch: ProjectFactsPatch, actor: Actor): Promise<void>;

  /**
   * 단가·흐름의 ★축★을 고친다 — 운영사·사업구분·수전방식. [한백 전용]
   *
   * 값을 바로잡는 것은 같은데 파급이 다르다(한백 지시 2026-09-10 — 「여기도 수정하게끔
   * 해줘」). 그래서 설명하는 값(setProjectFacts)과 문을 갈랐고, 이 문에만 셋이 붙는다.
   *
   *  ① ★잠금★ — 셋 다 단가 케이스를 고르는 축이라 금액이 따라 움직인다. 지급조건이
   *     확정된 현장에서는 거절한다(assertTermsOpen — 대수·단가 지정과 같은 문).
   *  ② ★흐름 검사★ — 사업구분은 지나는 칸을 바꾼다(stepsOf: 기설치 연동은 「충전기 발주」·
   *     「충전기 수령」을 안 지난다). 지금 서 있는 칸이 새 흐름에 없으면 그 현장은 갈 곳
   *     없는 자리에 멈춘다 — 그래서 거절하고, 어느 칸이 문제인지 말한다.
   *  ③ ★단가 해제★ — 축이 움직이면 붙어 있던 케이스가 이 현장과 안 맞는다. 라인의 단가
   *     지정을 푼다(연수를 고칠 때와 같은 이유). 화면이 「단가 미지정」으로 세운다.
   *
   * 수전방식은 현장과 라인 두 곳에 같은 값이 산다 — ★양쪽을 함께 쓴다.★ 한쪽만 고치면
   * 단가 매칭(라인)과 화면(현장)이 갈린다. 교체유형도 운영사가 바뀌면 다시 눕힌다
   * (normalizeRepl — 안 가르는 운영사의 「신규위치」는 제자리교체다).
   */
  setProjectAxes(projectId: string, patch: ProjectAxesPatch, actor: Actor): Promise<void>;

  /**
   * 계약 라인을 새로 단다. [한백 전용]
   *
   * ★접수가 대수 없이 통과하기 때문에 필요하다★ — checkDraft 는 대수가 없으면 막지 않고
   * 「현장 상세에서 채웁니다」로 넘긴다(계약접수 칸은 처음 모으는 자리다). 그 약속을
   * 지키는 자리가 없어서, 라인 0개인 현장은 대수를 영영 못 넣었다(한백 지적 2026-09-17).
   *
   * 대수가 없으면 단가도 못 붙고 기성·지급 계획도 서지 않는다 — 그 현장은 돈 쪽이 통째로
   * 멈춘다. 잠금은 대수를 고칠 때와 같다(assertTermsOpen).
   */
  addContractLine(projectId: string, input: NewContractLine, actor: Actor): Promise<string>;

  /**
   * 계약 라인을 뗀다. [한백 전용]
   *
   * 다는 자리를 만들면 무르는 자리도 만든다(화면 규칙 7). 단가가 붙어 있으면 거절한다 —
   * 그 라인으로 계획이 이미 섰다는 뜻이라, 떼는 것이 아니라 단가를 먼저 푸는 일이다.
   * 마지막 한 줄도 뗄 수 있다: 대수를 잘못 넣은 현장은 0 개로 돌아가 다시 넣는다.
   */
  deleteContractLine(lineId: string, actor: Actor): Promise<void>;

  /**
   * 계약 라인의 대수·연수를 고친다. [한백 전용]
   *
   * ★대수는 돈이다★ — 지급·기성 계획이 전부 「단가 × 대수」다. 그래서 지급조건이
   * 확정된 현장에서는 거절한다(assertTermsOpen — 단가 지정과 같은 문). 확정을 풀면
   * 고칠 수 있고, 그 해제는 관리자만 한다(CLAUDE.md 「지급조건은 확정하면 잠긴다」).
   *
   * ★연수를 고치면 단가 지정이 풀린다★ — 연수는 케이스를 고르는 축이라(7년과 10년은
   * 다른 케이스다) 그대로 두면 현장의 축과 케이스가 어긋난 채 금액만 남는다.
   * 대수는 곱하는 수라 축이 아니다 — 케이스를 그대로 둔다.
   */
  setLineFacts(lineId: string, patch: LineFactsPatch, actor: Actor): Promise<void>;

  setOrgs(
    projectId: string,
    patch: { salesOrg?: string | null; gcOrg?: string | null },
    actor: Actor
  ): Promise<void>;

  /**
   * 담당를 넘긴다. [한백 전용]
   * 「접수 완료 처리」가 하는 일이 이것이다 — 단계(stage)는 서류·단가에서 유도되므로
   * 따로 저장하지 않는다. 여기서 움직이는 것은 누가 다음에 손을 대야 하는가뿐이다.
   */
  setCourt(projectId: string, court: Court, actor: Actor): Promise<void>;

  /**
   * 현장을 멈추거나(계약중단) 다시 돌린다(null). [한백 전용]
   *
   * 세울 때는 사유가 필수다 — 왜 멈췄는지 없으면 몇 달 뒤 아무도 모른다(반려와 같은 규칙).
   * 지우지 않는다 — 계약이 무산돼도 현장은 보드 끝 칸에 기록으로 남는다.
   * 재개하면 정체일을 다시 센다(lastProgressAt) — 멈춰 있던 날을 정체로 세면 억울하다.
   */
  setHold(
    projectId: string,
    hold: { state: HoldState; note: string } | null,
    actor: Actor
  ): Promise<void>;

  /**
   * 현장명을 고친다. [한백 전용]
   * 접수 때 협력사가 적는 값이라 오타가 흔한데 고칠 길이 없었다(화면 규칙 7).
   */
  setProjectName(projectId: string, name: string, actor: Actor): Promise<void>;

  /**
   * 현장을 삭제한다. [한백 전용]
   *
   * 잘못 만든 현장(중복 접수·시험 입력)을 지우는 자리다 — 계약이 무산된 현장은
   * 지우지 않고 계약중단(setHold)으로 세운다, 그건 기록이다.
   * 서류·공정·정산·메모가 함께 지워진다(FK cascade). 감사기록은 남는다(FK 없음).
   *
   * ★파일(Blob)은 지우지 않는다★ (2026-08-29). Blob 에는 버전도 휴지통도 시점 복구도
   * 없고 삭제가 영구다 — 현장 하나를 잘못 지르는 것으로 계약서·준공서류가 영영 사라지면
   * 안 된다. DB 는 덤프로 되살아나므로 파일만 남아 있으면 그 덤프가 곧 복구가 된다.
   * 주인을 잃은 파일 목록은 감사기록에 남는다(action: 삭제 현장의 파일 보관) — 정말
   * 지울 때 그 줄이 목록이 된다. 돌려주는 것은 그렇게 남긴 파일 수다.
   */
  deleteProject(projectId: string, actor: Actor): Promise<{ keptFiles: number }>;

  /**
   * 계약 확인. [한백 전용]
   *
   * 협력사가 낸 것을 한백이 훑어보고 누르는 자리다. 이것이 있어야 계약이 넘어간다
   * (lib/stage.ts) — 서류가 다 차고 단가가 붙어도 사람이 확인하기 전에는 계약접수에 남는다.
   *
   * 조건이 안 맞으면 거절한다. 필수 서류가 비었거나 반려가 남아 있거나 단가가 없는 계약을
   * 확인해 버리면, 그 뒤로는 무엇이 확인된 것인지 알 수 없어진다.
   *
   * 확인과 함께 담당가 시공사로 넘어간다 — 계약이 끝났다는 것은 다음 손이 시공사라는 뜻이다.
   */
  confirmContract(projectId: string, confirmed: boolean, actor: Actor): Promise<void>;

  /**
   * 누락 서류 보완요청 · 그 취소. [한백]
   *
   * 검토에 올라온 계약에 필수 서류가 여러 칸 비어 있을 때, 그 칸들을 한 번에 반려로
   * 세워 계약보완으로 내린다(한백 지시 2026-08-25). 예전에는 길이 없었다 — 서류 한 장의
   * 반려는 올라온 파일에만 걸리고(setDocumentStatus 가 미제출을 거절한다), 안 낸 서류는
   * 반려할 대상이 없어서 「서류가 없는데 검토 칸에 서 있는 계약」을 되돌릴 수 없었다.
   *
   * 파일을 요구하지 않는 대신 ★파일이 없는 칸만★ 겨냥한다. 올라온 서류의 문제는
   * 그 칸의 반려가 다룬다 — 두 길이 같은 칸을 건드리면 사유가 서로를 지운다.
   *
   * ask=false 는 되돌리기다 — 파일 없이 반려로 서 있는 칸을 미제출로 되돌린다.
   * 잘못 눌렀을 때 길이 없으면 DB 를 직접 만져야 한다(화면 규칙 7).
   */
  askMissingDocs(
    projectId: string,
    ask: boolean,
    reason: string | null,
    actor: Actor
  ): Promise<{ kinds: string[] }>;

  /**
   * 계약서 접수 선언 — 협력사가 「다 냈다」고 누른다(그 현장의 협력사와 한백).
   *
   * 이것이 계약접수와 계약검토를 가른다(lib/board.ts). 필수 서류 칸이 차는 것만으로
   * 넘기지 않는 이유: 협력사가 아직 고치는 중인 것이 한백의 검토 칸에 서면, 한백은
   * 무엇이 검토를 기다리는 것인지 알 수 없다(한백 지시 2026-08-24).
   *
   * 필수 서류가 덜 찼으면 거절한다 — 낼 것이 남았는데 「다 냈다」고 할 수는 없다.
   * 되돌릴 수 있다(submitted=false) — 잘못 눌렀을 때 길이 없으면 안 된다.
   */
  submitContract(projectId: string, submitted: boolean, actor: Actor): Promise<void>;

  /**
   * 계약 라인에 단가 케이스를 붙인다. [한백 전용]
   * 케이스는 불변이라 값을 복사하지 않고 참조만 남긴다 — 지급액은 조회할 때 계산된다.
   *
   * ★현장의 정산 규칙이 케이스의 기성을 따라간다★ (2026-12-23) — 규칙이 비었으면 채우고, 지금 규칙이 옛 케이스의 기성
   * 그대로면 새 케이스의 기성으로 바꾼다(손으로 고른 규칙 · 라인들의 기성이 갈리는 현장은 그대로 · lib/settlement
   * followedSettlementRule). 따라가야 하는데 기성을 청구 · 수금한 현장이면 거절한다.
   */
  setLinePricing(lineId: string, pricingRuleId: string | null, actor: Actor): Promise<void>;

  /**
   * 모든 계약 라인의 단가 판정 축. [한백 전용]
   *
   * 막힌 라인(활성 케이스가 하나도 안 맞는 라인)을 세는 데 쓴다 — 금액은 없다.
   * 협력사 화면에는 이 조회가 필요 없다.
   */
  listLineAxes(actor: Actor): Promise<LineAxes[]>;

  /**
   * 단가 케이스 전부. [한백 전용]
   *
   * 영업단가·시공단가·마진이 들어 있다. 협력사에게 넘기면 화면에서 가려도 브라우저에
   * 원본이 남으므로 여기서 막는다(redactForViewer 와 같은 이유).
   */
  listPricingRules(actor: Actor): Promise<PricingRule[]>;

  /**
   * 단가 케이스를 추가한다. [한백 전용]
   *
   * ★고치는 길은 두지 않는다.★ 케이스는 불변이다 — 계약 라인이 값을 복사하지 않고 이것을
   * 참조하므로, 금액을 고치면 이미 지정된 현장의 지급액이 소급해서 바뀐다. 조건이나 금액이
   * 달라지면 새 케이스를 만들고 옛 것을 중지한다.
   *
   * 기성은 규칙 id 가 아니라 단계(settlementSteps)로 받는다 — 같은 모양의 규칙이 이미
   * 있으면 그것을 붙이고, 없으면 만든다. 그래서 규칙도 케이스처럼 불변으로 쌓인다.
   */
  addPricingRule(input: NewPricingRule, actor: Actor): Promise<string>;

  /**
   * 케이스를 통째로 고친다 — ★아직 어느 계약 라인도 참조하지 않을 때만★. [한백 전용]
   *
   * 참조된 케이스의 금액을 고치면 이미 지정된 현장의 지급액·기성이 소급해서 바뀐다 —
   * 그건 수정이 아니라 사고다. 그래서 참조가 하나라도 있으면 거절하고, 그때는 화면이
   * 전 값을 프리필한 개정(새 케이스 + 옛 것 중지)으로 이끈다. 잘못 넣은 값을 라인에
   * 붙이기 전에 바로잡는 것이 이 길이다. id 는 그대로 둔다.
   */
  updatePricingRule(id: string, input: NewPricingRule, actor: Actor): Promise<void>;

  /**
   * 정산 규칙 전부. [한백 전용]
   *
   * 단가 케이스가 단계로 정의한 기성 모양이 여기 쌓인다 — 케이스 화면이 차수·금액을
   * 그리고, 현장 상세의 규칙 고르기가 이름을 쓴다. 단계에서 기성 금액이 유도되므로
   * 협력사에게 넘기지 않는다(단가 케이스와 같은 이유).
   */
  listSettlementRules(actor: Actor): Promise<SettlementRule[]>;

  /**
   * 충전기 모델 목록 — 현장에서 고를 후보다.
   *
   * 금액이 없어 협력사도 본다(시공사가 자기 현장의 모델을 고른다). 내린 모델(active=false)도
   * 돌려준다 — 옛 현장이 그것을 참조하고 있어서 빼면 이름이 안 보인다. 화면이 고를 수 있는
   * 것만 거른다.
   */
  listChargerModels(): Promise<ChargerModel[]>;

  /** 모델 등록 [한백 전용] — 이름이 겹치면 거절한다(오타로 같은 모델이 둘이 되는 것을 막는다) */
  addChargerModel(input: { name: string; maker?: string | null; note?: string | null }, actor: Actor): Promise<string>;

  /** 그 협력사의 자주 쓰는 수령지 [한백 · 그 협력사] — 먼저 저장한 것이 위 */
  listRecvPresets(org: string, actor: Actor): Promise<RecvPreset[]>;

  /** 자주 쓰는 수령지 저장 [한백 관리자 · 그 협력사] — 같은 주소·담당자·연락처면 새로 만들지 않는다 */
  addRecvPreset(input: Omit<RecvPreset, 'id'>, actor: Actor): Promise<string>;

  /** 자주 쓰는 수령지 빼기 [한백 관리자 · 그 협력사] — 현장에 이미 적힌 값은 그대로 남는다 */
  removeRecvPreset(id: string, actor: Actor): Promise<void>;

  /**
   * 서류 문구 수정으로 PDF 를 받았다는 기록 [한백 관리자] (store/retouch) — audit_log 한 줄.
   * 파일은 남기지 않는다. 직인사용동의로 고쳐 낸 서류의 근거다.
   */
  logRetouch(entry: RetouchLog, actor: Actor): Promise<void>;

  /*
   * 에이전트 — 한백의 일을 나눠 맡는 AI 담당 (store/agents · migrations/0109) [한백 관리자].
   * 업무 정의 · 할 일 · 오간 말만 남긴다. 에이전트가 보는 현장·지급·기성은 lib/agents/scope 가 그때그때 읽는다.
   */
  /** 담당 일곱 — 업무 정의 수 · 열린 할 일 · 마지막 말 */
  /** 그 사업의 담당만 — 빼면 전기차 */
  listAgents(actor: Actor, biz?: Biz): Promise<AgentSummary[]>;
  /** 사용량 — 이번 달 · 지난달 담당별 답 수 · 비용 어림, 이번 달 토큰(답마다 남긴 meta 를 달로 묶는다) */
  /** 그 사업의 담당이 한 답만 — 빼면 전기차 */
  agentUsage(actor: Actor, biz?: Biz): Promise<AgentUsage>;
  /** 담당 하나 — 업무 정의 · 할 일 · 최근 대화(넘긴 파일 포함) · 주간 기록. week(그 주 월요일)를 주면 그 주의 말과 일 */
  getAgent(id: string, actor: Actor, opts?: { week?: string | null }): Promise<AgentDetail>;
  /** 업무 정의 넣기 · 고치기(id 가 있으면) — id 를 돌려준다 */
  /** byAgent 면 담당이 대화 중에 한백이 시켜서 고친 것 — 감사기록에 꼬리가 붙는다(주간 기록의 「에이전트가 적음」) */
  saveAgentDuty(input: { agentId: string; id?: string; title: string; body: string; byAgent?: boolean }, actor: Actor): Promise<string>;
  deleteAgentDuty(input: { agentId: string; id: string; byAgent?: boolean }, actor: Actor): Promise<{ title: string }>;
  /*
   * 팀 (store/agent-team · migrations/0120) — 팀장(전략·기획)이 세운 목표 · 방향을 실무자 모두가 읽고, 팀장은 실무자가 한백과
   * 나눈 것을 읽는다(한백 2026-11-04 「상호보완구조」).
   */
  /** 사업 하나의 팀 — 팀장 · 실무자 · 목표 · 방향 */
  agentTeam(actor: Actor, biz: Biz): Promise<AgentTeam>;
  /** 목표 · 방향 넣기 · 고치기(id 가 있으면) — 팀장의 것만. byAgent 면 적은 쪽에 팀장 이름(대화 중 팀장의 도구) */
  saveAgentDirection(
    input: { leadId: string; id?: string | null; title: string; body: string; byAgent?: boolean },
    actor: Actor
  ): Promise<{ id: string; title: string }>;
  deleteAgentDirection(input: { leadId: string; id: string; byAgent?: boolean }, actor: Actor): Promise<{ title: string }>;
  /** 실무자가 한백과 나눈 것 — 최근 days 일, 실무자마다 말 perMember 개까지. memberId 면 그 실무자 하나만 */
  agentTeamLog(
    actor: Actor, biz: Biz, opts: { days: number; perMember: number; memberId?: string; exclude?: string }
  ): Promise<TeamMemberLog[]>;
  /** 팀원에게 말을 남긴다(tell_teammate) — 받은 담당의 대화에 「팀원」의 말로. 같은 사업만. 받은 담당을 돌려준다 */
  tellAgent(input: { fromId: string; toId: string; body: string }, actor: Actor): Promise<{ id: string; name: string }>;
  /*
   * 담당의 기억 (store/agent-memory · migrations/0122) — 부를 때 읽는 것은 최근 대화와 메모뿐, 원문 · 지난 파일은 찾을 때만
   * (한백 2026-11-05 「비용을 줄이면서 장기기억으로 두면서 그때그때 꺼내 쓸 수 있는 방법」).
   */
  /** 최근 대화 — 시작이 20개씩 움직이는 20~39개, 오래된 것부터(넘긴 파일 포함) */
  agentRecent(id: string, actor: Actor): Promise<AgentMessage[]>;
  /**
   * 답 차례를 잡는다 — 이 담당에게 도는 답이 없을 때만(표지가 비었거나 REPLY_CLAIM_SECONDS 보다 오래됨). 잡으면 놓을 때 쓸 표지,
   * 이미 답하는 중이면 null. 같은 지시에 답이 동시에 두 번 돌면 모델 값이 두 번 들고 답이 둘 선다(2026-11-05 루모라 · migrations/0125)
   */
  claimAgentReply(agentId: string, actor: Actor): Promise<string | null>;
  /** 잡은 표지를 놓는다 — 그 표지 그대로일 때만(오래돼 남이 가져간 표지는 건드리지 않는다) */
  releaseAgentReply(agentId: string, claim: string, actor: Actor): Promise<void>;
  /** 대화 원문 찾기 — 낱말 모두(글 · 쓴 사람 · 파일 이름) · 날짜. 최근 것부터 limit 개와 맞은 전체 수 */
  searchAgentMessages(
    id: string, actor: Actor, q: { terms: string[]; from: string | null; to: string | null }, limit?: number
  ): Promise<{ hits: AgentMessage[]; total: number }>;
  /** 이 담당에게 넘긴 파일 하나 — 아니면 null */
  agentFileOf(agentId: string, fileId: string, actor: Actor): Promise<AgentFile | null>;
  /** 담당 하나가 읽는 메모 — 자기 메모 · 그 사업의 팀 공용 메모 */
  agentMemos(actor: Actor, agentId: string): Promise<AgentMemos>;
  /** 메모 넣기(id 없이) · 고치기(id) · 덧붙이기(append). byAgent 면 적은 쪽에 담당 이름 */
  saveAgentMemo(
    input: {
      agentId: string; scope: MemoScope; id?: string | null; title?: string; body?: string; append?: boolean; byAgent?: boolean;
    },
    actor: Actor
  ): Promise<{ id: string; title: string }>;
  deleteAgentMemo(input: { agentId: string; scope: MemoScope; id: string; byAgent?: boolean }, actor: Actor): Promise<{ title: string }>;
  /** 할 일 적기 — byAgent 면 적은 쪽에 에이전트 이름이 남는다(대화 중 에이전트의 도구) */
  addAgentTask(
    input: { agentId: string; title: string; note?: string | null; due?: string | null; projectId?: string | null; byAgent?: boolean },
    actor: Actor
  ): Promise<{ id: string; title: string }>;
  /** 끝냄 · 되살림 — 이미 그 상태면 아무것도 안 한다 */
  setAgentTaskDone(input: { agentId: string; id: string; done: boolean; byAgent?: boolean }, actor: Actor): Promise<{ title: string }>;
  deleteAgentTask(input: { agentId: string; id: string }, actor: Actor): Promise<void>;
  /**
   * 말 남기기 — user(지시) · note(기록만)는 actor 이름으로, agent 는 에이전트 이름으로.
   * files 는 라우트가 우리 Blob 에 있는지 확인한 것만 넘긴다(agent-files/<담당>/ 아래) — 파일만 넘기면 글은 비어도 된다
   */
  addAgentMessage(
    input: {
      agentId: string; role: AgentMessageRole; body: string; meta?: AgentMessageMeta | null;
      files?: Array<{ name: string; pathname: string; url: string; size: number; contentType: string | null }>;
    },
    actor: Actor
  ): Promise<AgentMessage>;
  /**
   * 담당의 정기 알림 — 할 일 · 대화 한 줄(자동) · 한백 관리자 알림을 한 트랜잭션으로(lib/agents/remind-run · 정산 담당의 열린구매 상신).
   * ★열쇠마다 한 번★ — 같은 열쇠로 다시 불리면 아무것도 안 하고 created false(크론이 하루에 두 번 돌아도 · 할 일을 지웠어도).
   */
  agentRemind(
    input: {
      agentId: string; key: string;
      task: { title: string; note: string | null; due: string | null };
      say: string;
      alarm: { title: string; body: string };
      /** 대화의 그 줄에 다는 고리 — 「거래명세서 보기 →」 */
      link?: { href: string; label: string };
    },
    actor: Actor
  ): Promise<{ created: boolean; taskId: string | null; messageId: string | null; alarmed: number }>;

  /*
   * 에이전트 메일 (store/agent-mail · migrations/0111) [한백 관리자] — 담당이 초안을 올리고 ★한백이 승인해야 나간다★.
   * 보내는 계정은 콘솔에 연결한 한백의 다음(카카오) 메일 하나다(lib/agents/smtp — 메일 주소 + 카카오 앱 비밀번호).
   * 앱 비밀번호는 잠가 두고, 보낼 때만 mailCredential 이 푼다.
   */
  /**
   * 콘솔이 메일을 보내는 계정 — 없으면 null. 비밀번호는 싣지 않는다. 그 사업의 보내는 메일(빼면 전기차) — agentId 가 제 메일을 쥐는 담당
   * (시공비 정산 담당 · lib/agents/settle-desk mailBox)이면 그 담당의 것. 연결 · 끊기도 같다
   */
  getMailAccount(actor: Actor, biz?: Biz, agentId?: string): Promise<MailAccountInfo | null>;
  /** 메일 연결 — 라우트가 로그인을 해 본 뒤에 부른다. 앱 비밀번호를 잠가 둔다(한 줄이다 — 다시 연결하면 갈아 끼운다) */
  saveMailAccount(input: { email: string; secret: string; server: string; biz?: Biz; agentId?: string }, actor: Actor): Promise<MailAccountInfo>;
  /** 연결 끊기 — 없었으면 null */
  deleteMailAccount(actor: Actor, biz?: Biz, agentId?: string): Promise<{ email: string } | null>;
  /*
   * 아지트 열린구매 글 (store/agit · migrations/0126 · 0130) — 결제일 × 구분마다 한 글을 거래명세서로 짓고(lib/agit/post) 정산 담당이 초안을
   * 올리면 한백이 승인해 ★콘솔이 한백의 아지트 계정으로★ 올린다(lib/agit/publish). 그 로그인(쿠키)은 잠가 두고 올릴 때만 agitSessionFor 가
   * 푼다. 모두 관리자(에이전트 화면이 관리자만이다).
   */
  /**
   * 아지트 연결 · 요청 담당 — 아무것도 없으면 연결 전 · 담당 0명. 로그인 쿠키는 싣지 않는다. ★정산 담당마다 한 줄★(lib/agents/settle-desk —
   * agentId 를 빼면 영업비 및 기타 · 정산 담당이 아니면 던진다). 아래 연결 · 끊기 · 쓰기도 같다
   */
  getAgitHook(actor: Actor, agentId?: string): Promise<AgitHookInfo>;
  /**
   * 아지트 계정 연결 — 라우트가 서버 브라우저로 로그인해 본 뒤에 그 쿠키를 잠가 둔다(한 줄 — 다시 연결하면 갈아 끼우고 담당자는 남는다).
   * 비밀번호는 오지 않는다
   */
  saveAgitSession(input: { login: string; cookies: AgitCookie[]; agentId?: string }, actor: Actor): Promise<AgitHookInfo>;
  /** 요청 담당자 — 아지트 ID 를 쉼표 · 띄어쓰기로(빈 글이면 비운다). 연결 전에도 넣는다. ID 가 틀리면 사람 말로 던진다 */
  saveAgitAssignees(input: { assignees: string; agentId?: string }, actor: Actor): Promise<AgitHookInfo>;
  /**
   * 위탁운영수수료를 받는 플러그링크의 계좌(lib/agit/fee — 그 글의 엑셀에 적는다) — 은행 · 계좌 · 예금주. null 이면 지운다. 틀리면 사람 말로
   * 던진다. 감사기록에는 계좌 끝 넉 자리만. ★화면 · API 가 없다★ — 고정값이라 Claude Code 의 스크립트만 부른다(한백 2026-11-11)
   */
  saveAgitFeePayee(input: { bank?: unknown; account?: unknown; holder?: unknown } | null, actor: Actor): Promise<AgitHookInfo>;
  /** 끊기 — 로그인만 비운다(요청 담당은 남는다). 연결한 적이 없으면 false */
  deleteAgitSession(actor: Actor, agentId?: string): Promise<boolean>;
  /**
   * 올릴 때만 — 풀어 둔 로그인 쿠키(at = 연결한 때 · 아래 둘이 그 연결인지 견준다). 연결 전 · 풀림 · 풀 수 없으면 사람 말로 던진다.
   * agentId 는 그 글을 맡은 정산 담당(lib/agents/settle-desk deskOfAgitKind)
   */
  agitSessionFor(actor: Actor, agentId?: string): Promise<{ cookies: AgitCookie[]; login: string; at: Date }>;
  /** 올린 뒤 — 아지트가 바꿔 준 쿠키를 이어 쥔다(그사이 다시 연결했으면 덮지 않는다) */
  touchAgitSession(input: { cookies: AgitCookie[]; at: Date; agentId?: string }, actor: Actor): Promise<void>;
  /** 올리다가 아지트가 로그인 화면으로 보냈다 — 쿠키를 버리고 까닭을 남긴다(카드 · 연결 줄이 「다시 연결」을 말한다) */
  expireAgitSession(input: { why: string; at: Date; agentId?: string }, actor: Actor): Promise<void>;
  /** 그 대화의 말들 밑에 선 글 — 만든 차례 */
  listAgitPosts(actor: Actor, messageIds: string[]): Promise<AgitPostRecord[]>;
  /** 글 한 줄 — 없으면 null */
  getAgitPost(actor: Actor, id: string): Promise<AgitPostRecord | null>;
  /**
   * 그 결제일 · 구분의 아직 안 올린 글(초안 · 못 올림 · 올리는 중) — 없으면 null. 다시 지을 때 모양(긴급 · 보통)을 그대로 두려고 읽는다.
   * 글은 결제일 × 구분(영업비 · 시공비)마다 하나다
   */
  openAgitPost(actor: Actor, payDate: string, kind: AgitKind): Promise<AgitPostRecord | null>;
  /**
   * 그 결제일의 아직 안 올린 글 전부 — 구분마다 하나씩, 영업비 · 시공비 · 위탁운영수수료 차례. Claude Code 가 올릴 글을 찾는다
   * (GET /api/agit/posts?payDate=)
   */
  openAgitPosts(actor: Actor, payDate: string): Promise<AgitPostRecord[]>;
  /** 그 결제일에 이미 올린 지급의 구분(영업비 · 시공비) — 영업비 먼저. 위탁운영수수료는 세지 않는다(상신 할 일과 따로다) */
  postedAgitKinds(actor: Actor, payDate: string): Promise<PayoutKind[]>;
  /**
   * 정산 담당이 부를 때 읽는 글 — 결제일이 fromDay 이후인 글과 아직 안 올린 글(초안 · 못 올림 · 올리는 중) 전부. 결제일 · 구분(영업비 먼저) 차례,
   * 같은 자리는 새 것 먼저 · 40줄까지. 담당이 지난 대화의 금액 · 상태를 지금 것으로 알지 않게(lib/agents/brief)
   */
  recentAgitPosts(actor: Actor, fromDay: string): Promise<AgitPostRecord[]>;
  /**
   * 초안 — 그 결제일 · 구분의 열린 초안(초안 · 못 올림)이 있으면 지금 글로 고치고(messageId 를 주면 그 말 밑으로 옮긴다), 없으면 새로.
   * urgent 는 그 글의 긴급사유(null 이면 보통 글) — body 를 지은 모양과 같아야 한다(lib/agit/post agitPostOf 가 돌려준 urgent).
   * 올리는 중이면 · 이미 올린 결제일 · 구분인데 again 이 아니면 사람 말로 던진다. plan: create 새로 · refresh 고침 · keep 같은 글.
   * 위탁운영수수료 글은 fee(세금계산서에서 읽은 재료 — lib/agit/fee), 패스스루 글은 passthru(한백사업내역리스트에서 읽은 재료 — lib/agit/passthru)를
   * 같이 준다 — 승인 때 그것으로 다시 짓는다
   */
  draftAgitPost(
    input: {
      payDate: string; kind: AgitKind; body: string; total: number; batches: number; again: boolean; messageId: string | null;
      urgent: string | null; fee?: AgitFeeInput | null; passthru?: AgitPassthruInput | null;
    },
    actor: Actor
  ): Promise<{ post: AgitPostRecord; plan: 'create' | 'refresh' | 'keep' }>;
  /** 초안을 그 말 밑으로 — 담당의 답이 남은 뒤(답 라우트) */
  linkAgitPosts(input: { ids: string[]; messageId: string }, actor: Actor): Promise<void>;
  /**
   * 올리기 첫 걸음(한백의 승인) — 결제일 · 구분 잠금 안에서 그 초안을 「올리는 중」으로 세우고 지금 글 · 담당자를 적는다. 초안 · 못 올림이
   * 아니면 · 같은 결제일을 올리는 중이면 던진다
   */
  claimAgitPost(
    input: { id: string; body: string; total: number; batches: number; assignees: string[]; urgent: string | null },
    actor: Actor
  ): Promise<AgitPostRecord>;
  /**
   * 올리기 끝 — 결과를 적는다. 올렸으면 그 글을 맡은 정산 담당의 대화에 한 줄 · 그 담당이 맡은 구분 중 그 결제일에 안 올린 글이 없으면 그 담당의
   * 상신 할 일을 끝낸다 · body 가 오면 올린 글(엑셀 캡처 · zip 주소가 든 것)로 바꿔 둔다
   */
  finishAgitPost(
    input: {
      id: string; result: { ok: true; agitId?: string; agitUrl?: string } | { ok: false; error: string }; body?: string;
      /** 그 결제일에 나가는 구분 — 다 올라갔을 때만 상신 할 일을 끝낸다. 빼면 이 글의 구분 하나 */
      kinds?: PayoutKind[];
    },
    actor: Actor
  ): Promise<AgitPostRecord>;
  /** 보낼 때만 — 풀어 둔 앱 비밀번호와 주소. 연결이 없거나 풀 수 없으면 사람 말로 던진다. 그 담당의 메일(제 메일을 쥐는 담당) · 아니면 그 사업의 메일 */
  mailCredential(actor: Actor, agentId: string): Promise<{ email: string; secret: string }>;
  /** 메일 초안 올리기 — 에이전트가 대화 중에(lib/agents/brain draft_mail). 붙일 파일은 그 담당에게 넘긴 파일만 */
  addAgentMail(
    input: {
      agentId: string; to: unknown; cc?: unknown; subject: string; body: string; fileIds?: string[];
      /** 콘솔이 묶어 올린 현장 서류 zip(lib/agents/bundle-run) — 이 담당의 agent-files/<담당>/bundles/ 자리만 */
      docFiles?: Array<{ name: string; url: string; size: number; contentType: string | null }>;
    },
    actor: Actor
  ): Promise<{ id: string; subject: string }>;
  /** 여러 현장의 한 서류 칸 — 묶어 메일에 붙일 때. 준 차례대로, 현장마다 그 칸의 파일 */
  siteDocFiles(
    actor: Actor, input: { projectIds: string[]; table: 'contract' | 'process'; kind: string }
  ): Promise<Array<{ projectId: string; mgmtNo: string | null; name: string; cpo: string | null; files: Array<{ name: string; url: string }> }>>;
  /** 초안을 그것을 쓴 답에 잇는다 — 답은 초안보다 나중에 남는다 */
  linkAgentMails(input: { agentId: string; ids: string[]; messageId: string }, actor: Actor): Promise<void>;
  /** 초안 고치기 — 승인 대기 · 보내지 못함만 */
  editAgentMail(
    input: { agentId: string; id: string; to: unknown; cc?: unknown; subject: string; body: string },
    actor: Actor
  ): Promise<AgentMail>;
  /** 버리기 · 되살리기 */
  setAgentMailDiscarded(input: { agentId: string; id: string; discarded: boolean }, actor: Actor): Promise<AgentMail>;
  /** 보내기 전에 그 줄을 「보내는 중」으로 잡는다 — 같은 메일을 둘이 잡지 못한다 */
  claimAgentMail(input: { agentId: string; id: string }, actor: Actor): Promise<AgentMail>;
  /** 예약 보내기 — day(YYYY-MM-DD)면 그날 오전 9시대에 나가게, null 이면 예약을 거둔다(lib/agents/mail-schedule · migrations/0123) */
  scheduleAgentMail(input: { agentId: string; id: string; day: string | null }, actor: Actor): Promise<AgentMail>;
  /** 때가 된 예약 — 크론이 하나씩 보낸다 */
  dueAgentMails(actor: Actor, now: Date): Promise<Array<{ agentId: string; id: string; scheduledBy: string | null }>>;
  /**
   * 현장 양식 메일 (lib/site-mail — 나이스 계약서 초안 · 현대엔지니어링 설치승인서) [한백 관리자 · 자동].
   * 지금 서류로 쓴 초안(letter — 붙일 서류가 없으면 null)을 그 양식(kind)의 담당 초안으로 둔다: 같은 초안이 있으면 그대로 · 다르면
   * 버리고 새로 · 같은 서류로 보냈으면 저절로 돌 때는 그만. 받는 사람은 버린 초안 또는 같은 양식으로 마지막에 보낸 메일의 것.
   * intake(계약서 접수 때 저절로)면 할 일 · 대화 한 줄(auto) · 서류가 없을 때 한백 관리자 알림까지. 아니면(한백의 요청) 서류가
   * 없을 때 사람 말로 던진다.
   */
  siteMail(
    input: {
      kind: string; projectId: string;
      letter: { subject: string; body: string; docFiles: SiteDocFile[] } | null;
      intake: { empty: string[] } | null;
      /** 붙일 서류가 맞지 않아도(DocCheck block) 쓴다 — 한백이 까닭을 듣고 그대로 쓰라고 했을 때만(lib/site-mail planSiteDraft) */
      force?: boolean;
    },
    actor: Actor
  ): Promise<SiteMailResult>;
  /** 그 현장의 그 양식 메일 — 오래된 것이 앞 [한백 관리자] */
  projectMails(projectId: string, kind: string, actor: Actor): Promise<AgentMail[]>;
  /** 사전현장컨설팅 결과서 「6. 중복설치」를 읽은 것을 현장에 남긴다(lib/consult-dup-run) [한백 관리자 · 자동 대조] */
  saveConsultDup(projectId: string, value: ConsultDup, actor: Actor): Promise<void>;
  /**
   * 보낸 뒤 닫는다 — 보냄(감사기록 · 주간 기록 · 그 담당의 대화에 한 줄) 또는 보내지 못함(다시 보낼 수 있다).
   * scheduled 는 예약 보내기(크론)가 부른 것 — 대화의 말이 「예약한 메일」이 되고, 못 보낸 것도 대화에 남는다(lib/agents/mail-say)
   */
  finishAgentMail(
    input: {
      agentId: string; id: string;
      result: { ok: true; from: string; ref: string } | { ok: false; error: string };
      scheduled?: boolean;
    },
    actor: Actor
  ): Promise<AgentMail>;

  /** 실사보고서 임시 저장본 — 그 계정의 것만, 최근이 위 [본인] (store/survey-drafts) */
  listSurveyDrafts(cpo: string, actor: Actor): Promise<DraftSummary[]>;
  /** 저장본 하나(값까지) [본인] — 남의 것은 「없다」 */
  getSurveyDraft(id: string, actor: Actor): Promise<DraftFull>;
  /** 빈 저장본 — 사진을 올릴 자리(id)가 먼저 있어야 한다 [본인] */
  createSurveyDraft(input: { cpo: string; title: string }, actor: Actor): Promise<string>;
  /** 값 저장 — 사진 자리는 라우트가 확인해 넘긴다. 빠진 사진 자리를 돌려준다(라우트가 지운다) [본인] */
  saveSurveyDraft(id: string, input: { title: string; data: unknown; base?: string }, actor: Actor): Promise<{ removed: PhotoRef[]; updatedAt: string }>;
  /** 저장본 지우기 — 사진은 라우트가 폴더째 지운다 [본인] */
  deleteSurveyDraft(id: string, actor: Actor): Promise<void>;

  /** 내 알림 — 진행현황 글·서류 반려·보완요청이 나에게 온 것, 최신이 위. 협력사는 지금 볼 수 있는 현장의 것만 */
  listNotifications(me: Recipient, limit?: number, biz?: Biz): Promise<NoteNotification[]>;
  /** 내가 안 읽은 알림 수 — 상단 바 배지. 사업마다 센다(없으면 전기차) */
  countUnreadNotifications(me: Recipient, biz?: Biz): Promise<number>;
  /**
   * 알림을 읽었다고 찍는다 — 범위: 알림 하나 · 현장 하나(갈래까지) · 공지 하나 · 담당 하나(그 담당의 정기 알림) ·
   * 태양광 현장 하나(그 현장의 글 알림) · 없으면 전부.
   * 찍은 수를 돌려준다. ★열람 전용도 부른다★ — 제 읽음 표시다(공지와 같다). 대행 중에는 라우트가 부르지 않는다.
   */
  markNotificationsRead(
    userId: string,
    where?: { id?: string; projectId?: string; noticeId?: string; agentId?: string; solarSiteId?: string; scope?: NoteScope; biz?: Biz }
  ): Promise<number>;
  /** 내가 안 읽은 공지 메시지 id — 공지 화면의 「새 글」·「새 메시지 N」 */
  unreadNoticeMessages(userId: string): Promise<string[]>;

  /**
   * 공지의 메모 — 모두가 보는 한 줄기(migrations/0095). 로그인한 전부가 받는다. mine 은 me.id 로 가린다.
   * 그 사업의 공지에 붙은 메모만(migrations/0116 — 안 주면 전기차).
   */
  listNoticeMessages(me: Recipient, biz?: Biz): Promise<NoticeMessage[]>;
  /**
   * 공지에 메모를 남긴다 [협력사 · 한백 관리자] — 그 공지의 사업을 보는 한백 관리자와 협력사 모두에게 그 사업의 알림이
   * 간다(쓴 사람 빼고, 같은 트랜잭션). 태양광 공지에는 태양광을 보는 계정만 남긴다. 새 메모 id 를 돌려준다.
   */
  addNoticeMessage(input: { noticeId: string; body: string }, actor: Actor): Promise<string>;
  /** 내가 남긴 메모를 지운다 — 남의 것은 못 지운다. 그 메모의 알림도 같이 지워진다 */
  deleteNoticeMessage(id: string, actor: Actor): Promise<void>;
  /** 이 현장에서 내가 안 읽은 것 — 글 id(현장 상세의 「새 글」)와 알림이 남은 갈래(그 탭을 열면 읽음) */
  unreadOnProject(userId: string, projectId: string): Promise<{ noteIds: string[]; scopes: NoteScope[] }>;

  /** 그 사업의 공지 목록 — 최신이 위. 로그인한 누구나 본다(열람 전용 포함). 안 주면 전기차(migrations/0116) */
  listNotices(biz?: Biz): Promise<Notice[]>;

  /** 내가 아직 안 읽은 그 사업의 공지 수 — 그 사업의 공지 화면을 연 시각보다 뒤의 것. 안 주면 전기차 */
  countUnreadNotices(userId: string, biz?: Biz): Promise<number>;

  /**
   * 그 사업의 공지를 읽었다고 표시한다 — 그 사업의 공지 화면을 열 때 부른다. 안 주면 전기차.
   * ★열람 전용도 부른다★ — 사업 데이터가 아니라 제 읽음 시각 한 칸이다.
   */
  markNoticesRead(userId: string, biz?: Biz): Promise<void>;

  /** 공지 작성·수정 [한백 전용] — id 가 있으면 수정(작성 시각 · 사업은 그대로). 새 공지의 사업은 biz(안 주면 전기차) */
  saveNotice(input: { id?: string; title: string; body: string; biz?: Biz }, actor: Actor): Promise<string>;

  /** 공지 삭제 [한백 전용] — 붙은 파일 주소를 돌려준다(부르는 쪽이 Blob 을 지운다) */
  deleteNotice(id: string, actor: Actor): Promise<string[]>;

  /**
   * 공지에 파일을 붙인다 [한백 전용] — 쌓인다(갈아치우지 않는다).
   * 같은 이름이 또 오면 그대로 둘 다 남긴다 — 무엇을 지울지는 사람이 정한다.
   */
  attachNoticeFile(id: string, file: NoticeFile, actor: Actor): Promise<void>;

  /** 공지에서 파일 한 장을 뺀다 [한백 전용] — 뺀 주소를 돌려준다(부르는 쪽이 Blob 을 지운다) */
  removeNoticeFile(id: string, url: string, actor: Actor): Promise<string>;

  /**
   * 케이스의 적용 시작·비고를 고친다. [한백 전용]
   *
   * 금액·축은 여기서도 못 고친다 — 라인이 참조하므로 소급 변경이 된다. 적용 시작과 비고는
   * 지급액 계산에 안 쓰여 안전하고, 시드가 「2026년 하반기」처럼 대략만 아는 값을 넣는
   * 일이 실제로 있어 고치는 자리가 있어야 한다(화면 규칙 7).
   * 적용 시작을 옮기면 다른 케이스와 같은 칸·같은 시작이 될 수 있어 중복 검사를 다시 한다.
   */
  setPricingRuleMeta(
    id: string,
    patch: { startDate?: string; note?: string | null },
    actor: Actor
  ): Promise<void>;

  /**
   * 케이스를 쓰거나 그만 쓴다. [한백 전용]
   *
   * 지우지 않는다 — 이미 이 케이스를 참조하는 계약 라인이 있으면 지급액을 계산할 수 없게 된다.
   * 중지하면 새로 지정할 수는 없고, 이미 붙은 것은 그대로 계산된다.
   */
  setPricingRuleActive(id: string, active: boolean, actor: Actor): Promise<void>;

  /**
   * 케이스를 지운다. [한백 전용] ★참조가 하나라도 있으면 거절한다★ — 지우면 그 현장의
   * 지급액을 계산할 수 없게 된다. 참조된 케이스의 길은 개정·중지다.
   * 잘못 만든 케이스를 걷는 자리다 (한백 지시 2026-09-04 — 2027 시험 입력이 그랬다).
   */
  deletePricingRule(id: string, actor: Actor): Promise<void>;

  /** 지급 비고 저장. [한백 전용] 넘긴 필드만 바뀐다. */
  /**
   * 지급 정보(비고)를 저장한다. [한백 전용]
   * `expect` 를 주면 ★내가 본 값★과 지금 값이 같을 때만 쓴다 — 다르면 다른 사람이 먼저 고친 것이라 거절한다
   * (감사 M32: 비고는 전체 문자열 덮어쓰기라 동시 편집이 상대 메모를 소리 없이 지웠다).
   */
  setPayment(projectId: string, patch: PaymentPatch, actor: Actor, expect?: PaymentPatch): Promise<void>;

  /**
   * 현장의 정산 규칙을 적용하거나 바꾼다. [한백 전용]
   *
   * 단가 케이스를 지정하면 케이스의 기성이 따라오지만(setLinePricing — 규칙이 비었거나 옛 케이스의 기성 그대로일 때),
   * 제안이 틀린 현장 · 제안값이 없는 케이스의 현장 · 라인들의 기성이 갈리는 현장은 여기로 고친다 — 넣는 자리를 만들면
   * 고치는 자리도 만든다. 이것이 없어서 DB 를 직접 만져야 했다. 여기서 고른 규칙은 케이스를 바꿔도 덮이지 않는다.
   *
   * null 은 미지정으로 되돌린다 — 기성 단계·금액 계산이 멈춘다.
   */
  /**
   * 지급조건 확정 — 단가 케이스와 정산 규칙을 잠근다. [한백 전용]
   *
   * ★왜 잠그는가★ 그 둘이 계획·잔액·기성·마진을 전부 정한다. 중간에 누가 갈아 끼우면
   * 이미 나간 지급과 앞으로 받을 기성이 같이 뒤틀린다(한백 지시 2026-08-28).
   *
   * 지급이 나가면 자동으로 확정된다(runPayoutBatch·addPayoutEntry) — 돈이 움직인 뒤의
   * 변경이 가장 위험하기 때문이다. 덜 된 조건은 굳히지 않는다: 단가가 안 붙은 라인이
   * 있거나 정산 규칙이 없으면 확정을 거절한다.
   *
   * false 는 해제다 — 확정 뒤에 진짜 오류가 드러나는 일이 있어 되돌릴 길을 둔다.
   */
  setPayoutTermsConfirmed(projectId: string, confirmed: boolean, actor: Actor): Promise<void>;

  setSettlementRule(projectId: string, ruleId: string | null, actor: Actor): Promise<void>;
  /**
   * 전기안전점검수수료 — 금액과 수금일 (한백 2026-09-06).
   *
   * ★두 사실이라 부분 갱신을 받는다★ — 금액을 먼저 적고 나중에 수금일을 찍는 순서가
   * 실제 흐름이다. 준 키만 고친다(undefined 는 「안 건드림」, null 은 「지운다」).
   * 받는 운영사가 아니면 거절한다 — 판정 정본은 lib/settlement 의 safetyFeeApplies.
   */
  setSafetyFee(
    projectId: string,
    patch: { amount?: number | null; claimedAt?: string | null; collectedAt?: string | null },
    actor: Actor
  ): Promise<void>;

  /**
   * 운영사가 통보한 준공마감일. [한백 전용]
   *
   * 공정에서 유도할 수 없어 따로 받는다 — 대부분 운영사의 마지막 기성(잔액) 트리거라,
   * 이 값이 없으면 그 차수가 영원히 「대기」로 남는다. null 은 통보 취소다.
   */
  setCpoCloseDate(projectId: string, date: string | null, actor: Actor): Promise<void>;

  /**
   * 기성 차수의 수금 기록. [한백 전용]
   *
   * ★날짜와 금액은 한 사실이다★ — 「받았다」는 날짜로 표시하고, 받은 금액이 계획액과
   * 다르면 그 금액을 같이 적는다(협의로 턴키단가와 다르게 받는 현장이 있다).
   * amount 가 null 이면 계획액대로 받은 것이다. value 가 null 이면 수금을 되돌린다.
   *
   * ★청구한 차수만 받을 수 있다★ (한백 결정 2026-11-02) — 저장소가 막는다(lib/settlement stepCollectBlock).
   */
  setSettlementCollected(
    projectId: string,
    no: 1 | 2 | 3,
    value: { at: string; amount: number | null } | null,
    actor: Actor
  ): Promise<void>;

  /**
   * 기성 한 차수의 청구일. [한백 전용] (한백 지시 2026-11-02)
   *
   * 한백은 운영사에 기성을 청구한다 — 조건이 찬 달의 다음 달 1일부터 적을 수 있다
   * (lib/settlement stepClaimBlock). null 은 청구 취소다 — 수금된 차수는 수금을 먼저 되돌린다.
   */
  setSettlementClaimed(projectId: string, no: 1 | 2 | 3, at: string | null, actor: Actor): Promise<void>;

  /**
   * 청구 기록 한꺼번에 — 기성관리 표에서 체크한 차수·점검수수료를 청구일 하나로. [한백 전용]
   * 전부 되거나 전부 안 된다. 이미 청구한 것은 거절한다(날 고치기는 setSettlementClaimed).
   */
  claimReceivables(
    items: Array<{ projectId: string; part: 1 | 2 | 3 | 'fee' }>,
    at: string,
    actor: Actor
  ): Promise<{ count: number; total: number }>;

  /**
   * 회차 지급 확정 — 지금 지급할 회차(1차/2차)를 모아서 한 지급일로 기록한다. [한백 전용]
   *
   * ★금액은 받지 않는다.★ 1차 = 지급할 총액(계획+조정)의 70%, 2차 = 잔액으로 정해져
   * 있으므로 저장소가 계산해 넣는다(payoutStepsOf) — 수기 입력을 열어두면 유도값과
   * 어긋난 금액이 남는다. 회차별 업무 조건도 저장소가 다시 검사한다: 영업비 1차=계약완료,
   * 영업비 2차=준공완료, 시공비 1차=설치완료, 시공비 2차=준공완료. 영업비 지급조건 서류,
   * 단가와 송금 대상도 모두 갖춰져야 한다.
   *
   * 「8월 영업비를 한꺼번에」가 이 호출 하나다: 항목 여러 개, 지급일 하나. 이 동작은
   * 실제 이체가 아니라 송금 대상·금액·일자를 확정해 원장에 남기는 일이다. 전부 되거나 전부
   * 안 된다 — 반쯤 확정된 배치는 어디까지 처리됐는지 알 수 없다.
   */
  runPayoutBatch(
    items: Array<{ projectId: string; kind: PayoutKind }>,
    at: string,
    actor: Actor
  ): Promise<{ count: number; total: number }>;

  /**
   * 지급 원장에 예외 한 건을 넣는다. [한백 전용]
   *
   * 조정(자재비·추가공사비·차감·재정산)과 회수만 — 회차 금액(1차·2차)은 정해져 있어
   * 여기로 못 들어온다(runPayoutBatch 가 계산해 넣는다). 검사는 checkPayoutEntry.
   */
  addPayoutEntry(projectId: string, input: NewPayoutEntry, actor: Actor): Promise<string>;

  /**
   * 원장에 여러 줄을 ★한 사실로★ 넣는다 — 전부 들어가거나 하나도 안 들어간다. [한백 전용]
   *
   * ★왜 필요한가★ 추가공사비는 영업비에서 빼서 시공비로 넘긴다(한백 지시 2026-08-29) —
   * 한 사실이 두 줄이다. 두 번 따로 부르면 뒤가 실패했을 때 영업비만 깎인 현장이 남고,
   * 화면에는 그 이유가 안 보인다. 한 트랜잭션에서 같이 쓴다.
   */
  addPayoutEntries(projectId: string, inputs: NewPayoutEntry[], actor: Actor): Promise<string[]>;

  /**
   * 배치의 지급일을 옮긴다. [한백 전용]
   *
   * 배치 = 그 지급일에 그 지급처로 나간 그 구분(영업비/시공비)의 지급 줄 전부 —
   * 영업·시공은 계산서를 따로 끊으므로 배치도 구분으로 갈린다(한백 확인 2026-08-24). 세금계산서가
   * (지급처 × 지급일) 키로 붙어 있으므로 같은 트랜잭션에서 함께 옮긴다 —
   * 따로 옮기면 첨부가 옛 날짜에 고아로 남는다.
   */
  movePayoutBatch(
    org: string, kind: PayoutKind, from: string, to: string, actor: Actor
  ): Promise<{ moved: number }>;

  /**
 * 세금계산서 목록 — 한백은 전부, ★협력사는 자기 지급처 것만★ (2026-08-30).
 * 배치 상태는 listBatchFinals 가 따로 준다.
 */
  listTaxInvoices(actor: Actor): Promise<TaxInvoice[]>;

  /**
   * 배치 최종 확정·해제. [한백 전용]
   *
   * 세금계산서와 무관하다(한백 확인 2026-08-24) — 계산서는 보관용 첨부일 뿐이고
   * 확정은 한백이 배치를 잠그는 행위다. 확정되면 항목 빼기·지급일 변경·취소가
   * 해제 후에만 된다(화면 규칙 7번). 계산서 첨부·교체·삭제는 잠기지 않는다.
   */
  finalizeBatch(org: string, kind: PayoutKind, payDate: string, undo: boolean, actor: Actor): Promise<void>;

  /** 확정된 배치 목록 — 가확정/확정 배지의 정본. 협력사는 자기 지급처 것만 받는다. */
  listBatchFinals(actor: Actor): Promise<BatchFinal[]>;

  /**
   * 배치 가확정 취소 — 그 배치의 지급 줄 전부를 원장에서 지운다. [한백 전용]
   * 회차들은 지급 가능으로 돌아가 지급관리 표에서 다시 체크할 수 있다.
   * 확정됐거나 계산서가 붙어 있으면 거부한다(해제·삭제부터). 전부 되거나 전부 안 된다.
   */
  cancelPayoutBatch(
    org: string, kind: PayoutKind, payDate: string, actor: Actor
  ): Promise<{ canceled: number }>;

  /**
   * 세금계산서 저장 — 배치 하나에 한 장(같은 배치에 다시 올리면 교체).
   * [한백 · 그 지급처의 협력사 — 자기 배치가 확정되기 전까지]
   * 금액(공급가액·세액·합계)은 AI 판독이 검산을 통과했을 때만 실려 온다.
   */
  saveTaxInvoice(
    // finalizedAt 은 못 넣는다 — 새 첨부는 늘 가확정으로 시작하고, 확정은 finalizeBatch 뿐이다
    input: Omit<TaxInvoice, 'id' | 'uploadedAt' | 'finalizedAt'>,
    actor: Actor
  ): Promise<{ id: string; replacedBlobUrl: string | null }>;

  /** 세금계산서 금액 고치기 — 판독이 틀렸거나 못 읽은 것을 사람이 적는다. [한백 전용] */
  updateTaxInvoice(
    id: string,
    patch: { supplyAmount: number | null; taxAmount: number | null; totalAmount: number | null },
    actor: Actor
  ): Promise<void>;

  /**
   * 세금계산서 삭제 — 지운 파일 주소를 돌려준다(라우트가 Blob 도 지운다).
   * [한백 · 그 지급처의 협력사 — 붙일 수 있는 사람이 뺄 수도 있다]
   */
  deleteTaxInvoice(id: string, actor: Actor): Promise<{ blobUrl: string }>;

  /**
   * 지급 원장에서 한 건을 지운다. [한백 전용]
   *
   * 고치기는 없다 — 금액·날짜를 반쯤 고친 흔적이 남는 것보다, 지우고 다시 넣는 것이
   * 감사 로그에 온전히 남는다. 지운 값은 로그에 적힌다.
   */
  deletePayoutEntry(projectId: string, entryId: string, actor: Actor): Promise<void>;

  /**
   * 공정 진행현황을 옮긴다. [한백 전용] 보드에서 카드를 끌어다 놓는 것이 이것이다.
   *
   * 자유롭게 못 바꾼다. 넘어가는 조건은 lib/process.ts 의 STATUS_GATES 한 곳에 있고,
   * 저장소가 그 조건을 다시 확인한다 — 화면에서만 막으면 「설치완료인데 설치완료 사진이
   * 없는 현장」이 생기고, 그때 무엇이 진짜인지 알 방법이 없어진다.
   *
   * 계약이 끝나지 않은 현장은 옮길 수 없다. 상세의 시공 탭이 잠기는 것과 같은 규칙이다.
   */
  setProcessStatus(projectId: string, status: ProcessStatus, actor: Actor): Promise<void>;

  /**
   * 환경부 보조금 신청 대기번호. [한백 전용]
   * 접수 뒤에 나오는 값이라 협력사 접수 폼에는 없다 — 한백이 콘솔에서 채운다.
   */
  setEnvQueueNo(projectId: string, value: string | null, actor: Actor): Promise<void>;

  /**
   * 환경부 사업연도. [한백 전용]
   * 접수 연도가 기본값으로 들어가고, 이월 현장(작년 사업이 올해 접수)만 고친다.
   */
  setBizYear(projectId: string, year: number | null, actor: Actor): Promise<void>;

  /**
   * 공정 마일스톤 날짜·메모. [한백 · 그 현장의 시공사] 넘긴 필드만 바뀐다.
   *
   * 날짜는 조건이지 전이가 아니다 — 운영사 시공승인일을 넣으면 「충전기 발주」로 넘길 수
   * 있게 되지만, 넘기는 것은 사람이 한다. 날짜 입력이 곧 단계 이동이면 잘못 적은 하루가
   * 현장을 다음 단계로 밀어버린다.
   *
   * 시공사가 직접 적는다 — 착공·설치완료는 현장이 아는 값이라, 잠겨 있으면 전화·카톡으로
   * 받아 한백이 대신 적게 된다. 예외만 한백 전용이다(lib/process.ts
   * HANBAEK_ONLY_PROCESS_FIELDS): 환경부 승인일 · 충전기 발주일·출고일 · 계약서 제출.
   * 판정은 assertProcessWrite 한 곳이다.
   */
  updateProcess(projectId: string, patch: ProcessPatch, actor: Actor): Promise<void>;

  /**
   * 서류 올리기·다시 올리기. [그 현장의 협력사 · 한백]
   *
   * 반려된 서류를 다시 올리면 반려가 풀린다 — 그래야 계약 단계가 한 바퀴 돈다.
   * 반려만 표시하고 고칠 길을 안 주면 협력사는 화면을 보고도 아무것도 할 수 없다.
   */
  /**
   * 검수가 오간 자취 — 반려하고 다시 올린 왕복. [그 현장의 협력사 · 한백]
   *
   * audit_log 를 읽기만 한다. 새 표를 만들지 않는 이유: 이미 남고 있는 것을 두 번 적으면
   * 두 기록이 갈린다(dual-write). 없던 것은 기록이 아니라 ★읽는 길★이었다.
   */
  listReviewHistory(projectId: string, viewer: Viewer): Promise<ReviewEvent[]>;

  uploadDocument(
    input: {
      projectId: string; kind: string; filename: string; blobUrl: string;
      /** 판독기가 읽은 문서 제목 — 접수 ZIP 에서 온 파일에만 있다 (DocFile.title) */
      title?: string | null;
      /** 휴대폰 사진으로 보이는 근거 — 없으면 스캔본으로 본다 (DocFile.photo) */
      photo?: string[] | null;
      /** 건축물대장의 용도 — 「열람용」이면 제출용이 아니다 (DocFile.stamp) */
      stamp?: string | null;
    },
    actor: Actor
  ): Promise<void>;
}

/**
 * 공정 화면이 저장하는 것. 넘기지 않은 필드는 건드리지 않는다.
 * 상태(status)는 여기 없다 — 조건을 확인해야 하므로 setProcessStatus 로만 움직인다.
 */
export type ProcessPatch = Partial<
  Pick<
    ProcessInfo,
    | 'envApprovalDate' | 'cpoSubmitDate' | 'cpoApprovalDate' | 'chargerOrderDate' | 'chargerShipDate'
    | 'chargerRecvDate' | 'startPlanDate' | 'startActualDate' | 'installDoneDate'
    | 'installedSpots' | 'installedUnits'
    | 'commDoneDate' | 'openDate' | 'memo'
    | 'notifyDate' | 'notifyCertDate' | 'preStartSubmitDate' | 'foundationDate' | 'chargerInstallDate'
    | 'elecApplyDate' | 'safetyCheckDate' | 'kepcoLineDate' | 'meterDate' | 'useInspectApplyDate'
    | 'chargerQty' | 'modemQty' | 'chargerOrderQty' | 'modemOrderQty' | 'chargerModelId'
    | 'recvAddr' | 'recvName' | 'recvPhone'
    | 'notifyDoneAt' | 'notifySkippedAt' | 'notifyRequiredAt' | 'chargerDoneAt' | 'installConfirmedAt'
    | 'openDoneAt' | 'completionSubmitAt'
  >
>;

/** 지급 화면이 저장하는 것. 넘기지 않은 필드는 건드리지 않는다. */
export type PaymentPatch = Partial<Pick<Settlement, 'payNote'>>;

/*
 * 정산 쪽(준공마감 지정·기성 수금 체크)은 뒤로 미뤄 둔다 — 영업이 도는 것이 먼저다.
 */
