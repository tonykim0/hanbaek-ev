'use client';

/**
 * 현장 상세 — 계약 · 시공 · 정산이 탭으로 들어간다.
 *
 * 머리말(SiteHeader)은 탭과 무관하게 항상 보인다. 탭으로 나누면 「지금 어디에 있고 무엇이
 * 막혀 있나」가 눈에서 사라지기 때문에, 어느 탭에 있든 단계·담당·걸림돌은 계속 보인다.
 *
 * 단계 이름은 보드와 같은 말을 쓴다(lib/board). 같은 현장을 두 이름으로 부르면 「계약보완인데
 * 여기서는 진행 중이라고 나온다」는 물음이 생긴다.
 *
 * ★탭마다 파일이 갈려 있다.★ 한 파일에 2천 줄로 있었는데, 정산 한 줄을 고치려고 열면
 * 서류·공정·메모가 같이 딸려 왔다. 탭은 서로를 모른다 — 여기가 무엇을 넘겨주는지만 안다.
 */
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { BatchFinal, ContractState, NoteScope, ProjectDetail, SettlementRuleChoice } from '@/types/project';
import {
  bizChoicesOf, bizFactLabel, CPO_NAMES, INSTALL_LOCS, POWER_TYPES, subsidized, TERM_YEARS,
} from '@/types/project';
import { isPassThroughSite, safetyFeeApplies } from '@/lib/settlement';
import { useAction } from '@/lib/use-action';
import { DatePicker } from '@/components/DatePicker';
import { Badge, Btn, Confirm, EditValue, Empty, Err, FIELD, Tag, type Tone, Val } from '@/components/ui';
import { buildDocContext, evaluateDocs, processDocsFor, PROCESS_DOCS, submittedOnOf } from '@/lib/doc-rules';
import { BAND_TONE, bandOfColumn, boardColumnOf, columnLabelOf, phaseOfProject } from '@/lib/board';
import type { BoardBand, BoardColumn } from '@/lib/board';
import { APPROVED_STATUS, gateContextOf, statusIndex, type ProcessEdit } from '@/lib/process';
import { shownProcessDocs } from './construction/milestones';
import type { Visibility } from '@/lib/roles';
import type { RuleOptions } from '@/lib/pricing-match';
import { ConstructionTab } from './ConstructionTab';
import { StopControl } from './StopControl';
import { Fact } from './parts';
import { IntakeTab, SiteFacts } from './IntakeTab';
import { EditableFact } from './EditableFact';
import { ProgressLog } from './ProgressLog';

/*
 * 탭이 곧 진행현황의 갈래다 (한백 지시 2026-09-17) — 두 말을 한 자리에서 짝지어 둔다.
 * 탭 이름과 갈래 이름이 따로 놀면 「시공 탭에서 남긴 글이 계약에 서는」 일이 생긴다.
 */
const NOTE_SCOPE_OF_TAB = { intake: '계약', construction: '시공', receivable: '기성' } as const;
import { ReceivableTab, SettlementTab } from './SettlementTab';
import type { NiceMailState } from './NiceSubmit';
import { elapsedLabel } from '@/lib/date';

/** settlement = 협력사 지급(주소가 이미 퍼져 있어 키는 안 바꾼다) · receivable = 기성(한백만) */
export type TabKey = 'intake' | 'construction' | 'settlement' | 'receivable';

export default function ProjectDetailView({
  detail,
  vis,
  canReview,
  canSeeReceivable,
  canSeePay = true,
  noteAuthor,
  unread = { noteIds: [], scopes: [] },
  knownOrgs,
  ruleOptions,
  settlementRuleChoices,
  batchFinals,
  initialTab,
  processEdit,
  canSubmit,
  canEditDocs,
  canFillEmpty = false,
  niceMail = null,
  surveyId = null,
}: {
  detail: ProjectDetail;
  /** 세션에서 계산된 가시성. 화면에서 고를 수 있는 값이 아니다. */
  vis: Visibility;
  /** 검수·담당를 움직일 수 있는가 (한백만) */
  canReview: boolean;
  /** 운영사 기성관리 탭을 보는가 — 한백의 눈(관리자·열람 전용). 검수(canReview)는 손이라 여기 쓰지 않는다 (감사 M29) */
  canSeeReceivable: boolean;
  /**
   * 협력사 정산관리 탭을 보는가 — 「정산 안 보기」 계정(users.hide_pay)만 false 다(lib/roles seesPay). 그 계정은 금액을 하나도
   * 안 받으므로 탭째 없다 — 빈 탭을 두면 「정산이 없는 현장」으로 읽힌다.
   */
  canSeePay?: boolean;
  /** 진행현황을 남길 때 붙는 이름 (한백 · 협력사 이름) */
  noteAuthor: string;
  /**
   * 내가 아직 안 읽은 것 — 진행현황 글(「새 글」로 보인다)과 알림이 남은 갈래(반려·보완요청 포함). 그 탭을 열면
   * 그 갈래의 알림이 읽음으로 찍힌다.
   */
  unread?: { noteIds: string[]; scopes: NoteScope[] };
  /** 이미 쓰이고 있는 업체 이름 — 영업사·시공사를 고칠 때 골라 넣는다 */
  knownOrgs: string[];
  /**
   * 라인별 단가 후보. 서버에서 계산해 넘긴다 —
   * 원가·마진이 들어 있어서 협력사 브라우저로 보내면 안 된다. 한백이 아니면 null.
   */
  ruleOptions: RuleOptions | null;
  /** 정산 규칙 후보 — 이름에 기성 모양이 들어 있어 한백이 아니면 null (단가 후보와 같은 이유) */
  settlementRuleChoices: SettlementRuleChoice[] | null;
  /** 배치 최종확정 목록 — 회차가 「가확정인가 지급완료인가」를 가른다(lib/payout-board) */
  batchFinals: BatchFinal[];
  /**
   * URL(?tab=)로 열 탭 — 기성·지급 화면이 「정산 탭에서 지정해야 합니다」라고 말하므로,
   * 거기서 오는 링크는 그 탭을 바로 연다. 없으면 단계가 정한다.
   */
  initialTab: TabKey | null;
  /** 공정 입력 권한 — 한백 전부(all) · 그 현장의 시공사(partner) · 보기만(none) */
  processEdit: ProcessEdit;
  /** 「계약서 접수하기」를 누를 수 있는가 — 내는 쪽(협력사·한백), 열람 전용은 아니다 */
  canSubmit: boolean;
  /**
   * 계약 서류를 올리고 뺄 수 있는가 — 운영사에 낸 뒤로 협력사는 못 바꾼다.
   * 접수하기(canSubmit)와 가르는 이유: 그 단추는 확인 전에만 서고, 이쪽은 낼 때까지 산다.
   */
  canEditDocs: boolean;
  /** 빈 칸에는 올릴 수 있는가 — 잠긴 뒤의 예외(IntakeTab 의 같은 이름 주석 참조) */
  canFillEmpty?: boolean;
  /** 나이스인프라 현장 · 한백 관리자에게만 — 계약서 초안 메일(components/project/NiceSubmit) */
  niceMail?: NiceMailState | null;
  /** 실사관리에서 이어 낸 현장이면 그 실사(볼 수 있을 때만) — 머리말에 「실사 SV-… →」 (2026-12-01) */
  surveyId?: string | null;
}) {
  /*
   * 주소에 탭이 없으면 국면이 정한다 — stage 를 그대로 쓰지 않는다.
   *
   * 계약완료·계약서 제출·기후부 승인은 stage 가 construction 이지만 ★계약 국면★이다
   * (보드에서도 계약 페이지의 칸이다, BAND_OF_STATUS). stage 로 탭을 정하면 운영사
   * 제출을 기다리는 현장을 눌렀을 때 시공 탭이 열려서, 아직 아무 일도 없는 공정
   * 스테퍼를 본다(한백 지적 2026-08-24). 판정은 보드와 같은 함수를 쓴다.
   */
  const phaseTab: TabKey =
    phaseOfProject({ stage: detail.stage, status: detail.process.status }) === '계약'
      ? 'intake'
      : detail.stage;
  // 정산 국면이어도 정산 탭이 없는 계정(정산 안 보기)은 시공 탭에 선다
  const byPhase: TabKey = phaseTab === 'settlement' && !canSeePay ? 'construction' : phaseTab;

  // 잠긴 시공 탭은 URL 로도 못 연다 — 화면에서 못 누르는 것은 주소로도 안 된다.
  // 기성 탭도 같다 — 한백이 아니면 탭이 없으므로 주소로도 안 열린다.
  const [tab, setTab] = useState<TabKey>(() => {
    if (!initialTab) return byPhase;
    if (initialTab === 'construction' && detail.stage === 'intake') return byPhase;
    if (initialTab === 'receivable' && !canSeeReceivable) return byPhase;
    if (initialTab === 'settlement' && !canSeePay) return byPhase;
    return initialTab;
  });
  /**
   * 탭을 주소에 남긴다 — 새로고침해도, 링크를 보내도 보던 탭이 열린다.
   * replaceState 라 서버를 다시 부르지 않고 뒤로가기 이력도 안 쌓인다(ProjectsView 와 같은 방식).
   */
  const changeTab = (next: TabKey) => {
    setTab(next);
    const p = new URLSearchParams(window.location.search);
    p.set('tab', next);
    window.history.replaceState(null, '', `?${p.toString()}`);
  };

  const { project, lines, documents, process, settlement } = detail;

  const docCtx = useMemo(
    () =>
      buildDocContext({
        cpo: project.cpo,
        contractParty: project.contractParty,
        bldgType: project.bldgType,
        projectPowerType: project.powerType,
        linePowerTypes: lines.map((l) => l.powerType),
        preInstall: project.preInstall,
        bizType: project.bizType,
        submittedOn: submittedOnOf(project),
      }),
    [project, lines]
  );

  const evaluated = useMemo(() => evaluateDocs(docCtx), [docCtx]);
  const byKind = useMemo(() => new Map(documents.map((d) => [d.kind, d])), [documents]);

  /*
   * 계약 판정은 서버가 이미 했다(lib/stage.ts contractStateOf → detail.contract).
   * 여기서 다시 세지 않는다 — 예전에는 이 자리에서 required.every(...) 로 또 셌고,
   * 조건을 하나 바꿀 때(반려를 필수 여부와 무관하게 보기로 한 것) 화면과 저장소가 갈렸다.
   */
  const contract = detail.contract;

  /*
   * ★공정 서류는 검수가 없다 — 제출이 곧 통과다.★ (2026-08-29 흐름 워크스루)
   * 'approved' 만 세고 있어서, 콘솔에서 올린 서류는 배지에 영영 안 잡혔다(0/14).
   * 같은 화면의 「전체 다운로드 (6)」과 두 말을 했다. 게이트도 uploaded 를 통과로 본다
   * (lib/process docApproved) — 세는 자리만 갈려 있었다.
   */
  /*
   * ★분모는 이 현장이 실제로 받는 서류다★ — 전체 목록으로 세면 조건부 서류가 늘 분모에
   * 들어가 그 현장은 N/N 에 영영 못 닿는다. 전기안전관리자 선임신고증명서(한전불입만)가
   * 이미 그랬고, 전기안전점검수수료 영수증(받는 운영사만)을 더하면서 플러그링크·에버온
   * 현장의 분모가 또 하나 늘었다 — 그 현장에는 낼 수 없는 칸이다.
   * 조건 판정은 doc-rules 한 곳이 한다(processDocsFor).
   */
  /*
   * ★분모는 화면이 실제로 그리는 서류다★ (2026-09-08 검증) — 전에는 PROCESS_DOCS
   * 전체에서 조건만 걸렀는데, 그리는 것은 그보다 좁다: 옛 「준공서류」 칸은 이미 올린
   * 현장에만 그려지고, 그 사업구분이 안 지나는 칸의 상자는 아예 안 그려진다.
   * 아무도 안 쓴 옛 칸 하나 때문에 159건 전부가 N/N 에 못 닿고 있었다.
   * 세는 곳과 그리는 곳을 한 함수로 묶었다(shownProcessDocs).
   */
  const processTake = shownProcessDocs(process, gateContextOf(detail.project));
  const processDone = processTake.filter((d) =>
    process.docs.find((x) => x.kind === d.key && (x.status === 'uploaded' || x.status === 'approved'))
  ).length;
  // 기성 차수는 한백 전용 묶음에 있다 — 협력사 응답에는 admin 키가 아예 없다
  const steps = detail.admin?.steps ?? [];
  /*
   * ★점검수수료도 한 칸으로 센다★ (한백 2026-09-06 「맨 마지막에 수금 이외 추가적인
   * 수금단계로 카운트해」). 안 세면 차수 셋을 다 받고 수수료가 미수인 현장이 「3/3」으로
   * 다 받은 것처럼 뜬다 — 그 현장의 미수금은 45만이다.
   */
  const feeStage = safetyFeeApplies(detail.project.cpo) && detail.admin?.safetyFee != null;
  const settlementOpen = steps.filter((s) => s.state !== 'na').length + (feeStage ? 1 : 0);
  const settlementDone = steps.filter((s) => s.state === 'collected').length
    + (feeStage && detail.admin?.safetyFeeCollectedAt != null ? 1 : 0);

  /*
   * 계약이 끝나기 전에는 시공 탭을 잠근다.
   *
   * 서류가 덜 찼거나 단가가 없는데 시공 일정을 넣기 시작하면, 계약이 깨졌을 때
   * 지워야 할 것이 공정에까지 퍼진다. 단계는 유도값이라 조건이 채워지면 저절로 열린다.
   *
   * 정산은 잠그지 않는다 — 단가 케이스를 지급 화면에서 붙이는데, 그게 계약 완료의 조건이라
   * 여기까지 잠그면 계약을 끝낼 방법이 없어진다.
   */
  const constructionLocked = detail.stage === 'intake';

  const tabs: TabDef[] = [
    { key: 'intake', label: '계약', count: `${contract.satisfied}/${contract.requiredTotal}`, locked: false },
    {
      key: 'construction',
      label: '시공',
      count: `${processDone}/${processTake.length}`,
      locked: constructionLocked,
      /*
       * ★잠긴 까닭을 이름에 적는다★ (2026-12-03 사용자 — 흐린 「시공 🔒」만으로는 왜 못 여는지 안 읽혔다). 이 탭을 여는 것은
       * 계약 확인이다(stage 가 intake 를 벗어나는 일) — 그것을 막는 서류·단가는 손을 얹으면 보이는 쪽지(why)다.
       */
      opensAt: '계약 확인 후',
      why: !contract.docsFilled
        ? '필수 서류 미충족'
        : !contract.allPriced
          ? '단가 미지정'
          : undefined,
    },
    ...(canSeePay
      ? [{
          key: 'settlement' as TabKey,
          label: '협력사 정산관리',
          count: '',
          locked: false,
        }]
      : []),
    // 기성은 한백만 — 운영사에게서 받는 돈이라 협력사에게는 탭 자체가 없다
    ...(canSeeReceivable
      ? [{
          key: 'receivable' as TabKey,
          label: '운영사 기성관리',
          count: `${settlementDone}/${settlementOpen}`,
          locked: false,
        }]
      : []),
  ];

  /* 보드에서 이 현장이 서는 칸 — 머리말과 고정 띠가 같은 값을 본다 */
  const column = boardColumnOf({
    stage: detail.stage,
    status: process.status,
    holdState: project.holdState,
    rejectedDocs: contract.rejected,
    docsFilled: contract.docsFilled,
    submitted: project.contractSubmittedAt !== null,
    fixAsked: project.contractFixAskedAt !== null,
  });
  const band = bandOfColumn(column);

  /*
   * 큰 현장명이 상단 바 밑으로 사라졌는가 — 그때만 고정 띠를 세운다.
   *
   * 스크롤 위치를 세지 않고 이름 자체를 지켜본다: 창 크기·사이드바·대행 띠에 따라
   * 이름이 사라지는 지점이 달라지는데, 픽셀로 못 박으면 그때마다 어긋난다.
   * rootMargin 위쪽을 상단 바(48px)만큼 밀어 그 바 뒤로 들어가는 순간을 경계로 삼는다.
   */
  const titleRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    const el = titleRef.current;
    // 옛 브라우저에는 없다 — 없으면 띠가 안 뜰 뿐 화면은 그대로 돈다
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([entry]) => setPinned(!entry.isIntersecting),
      { rootMargin: '-48px 0px 0px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div className="flex flex-col gap-5">
      {/*
        * 스크롤을 내려도 현장명과 탭은 남는다 (한백 2026-08-27).
        *
        * 이 화면은 아래로 길다 — 서류·공정·기성을 훑다 보면 「어느 현장을 보고 있나」가
        * 눈에서 사라지고, 다른 탭으로 넘어가려면 맨 위까지 되올라가야 했다.
        *
        * ★같은 값이 한 화면에 두 번 서지 않는다★(화면 규칙 5) — 큰 이름과 탭 줄이 화면
        * 밖으로 나간 뒤에야 이 띠가 뜬다. 탭은 아래 줄과 ★같은 부품★이다(TabStrip):
        * 두 벌로 그리면 잠김·건수·고른 표시가 두 곳에서 갈린다.
        *
        * 붙박이라 자리를 밀지 않는다 — 뜰 때 본문이 덜컥 내려가면 읽던 줄을 놓친다.
        * 위·왼쪽 자리는 껍데기가 물려준 값을 쓴다(--console-top/left).
        */}
      {pinned && (
        <div
          /* 자리는 클래스가 아니라 여기서 준다 — 껍데기가 물려주는 변수라 Tailwind 가 값을 모른다 */
          style={{ top: 'var(--console-top, 3rem)', left: 'var(--console-left, 0px)' }}
          className="fixed right-0 z-10 border-b border-slate-200/80 bg-canvas/95 backdrop-blur transition-[left] duration-150 print:hidden"
        >
          <div className="flex min-w-0 items-center gap-2.5 px-5 pt-2 sm:px-7">
            <Badge tone={BAND_TONE[band]}>{columnLabelOf(column)}</Badge>
            <span className="truncate text-lead font-black text-slate-900">{project.name}</span>
          </div>
          <TabStrip tabs={tabs} current={tab} onPick={changeTab} className="px-3" />
        </div>
      )}

      <SiteHeader
        detail={detail}
        contract={contract}
        canReview={canReview}
        knownOrgs={knownOrgs}
        processEdit={processEdit}
        column={column}
        band={band}
        titleRef={titleRef}
        surveyId={surveyId}
      />

      <div className="overflow-hidden rounded-panel border border-slate-200 bg-white">
        <TabStrip tabs={tabs} current={tab} onPick={changeTab} className="border-b border-slate-100 px-3 pt-3" />

        <div className="p-5 sm:p-6">
          {/*
            ★진행현황은 탭의 것이고, 자리는 탭 바로 밑이다★ (한백 지시 2026-09-17
            「계약과 시공으로 나눠서 각 탭 마다 설정하고」 · 「위치는 탭 바로 밑에」).

            머리말 아래 한 자리에 다 쌓일 때는 계약 때 오간 말과 시공 중의 사정이 한 줄기로
            섞였다. 본문 끝에 두었더니 이번에는 서류·날짜 칸을 다 지나야 보였다 — 그 현장이
            지금 어떤 사정인지가 서류를 보기 ★전에★ 읽혀야 한다.

            ★기성 탭도 자기 갈래를 갖는다★ (한백 지시 2026-09-18). 그 갈래는 한백만 보고
            한백만 쓴다 — 협력사 응답에서 빠지고(redactForViewer) 쓰는 문도 닫혀 있다.
            협력사 정산관리 탭은 이 자리를 안 쓴다: 거기는 원래 있던 지급 메모가 맡는다
            (SettlementTab 의 PayNoteBox — 제목을 바꿔 탭 맨 위로 올렸다).
            거르는 것도 갈래를 정하는 것도 이 자리 하나다 — 탭이 곧 갈래다.
          */}
          {/*
            ★계약 탭은 현장 정보가 그보다 위다★ (2026-12-03 사용자 「계약페이지에서 현장정보는 위로 올리는게 어때?」) —
            그 아파트가 어떤 곳이고 누구에게 연락하는지가 오간 말보다 먼저 읽혀야 한다. 값 일곱 칸 두 줄이라 진행현황을
            밀어내지 않는다. 다른 탭은 그대로 진행현황이 맨 위다.
          */}
          {tab === 'intake' && (
            <div className="mb-6 min-w-0 border-b border-slate-100 pb-5">
              <SiteFacts
                project={project}
                projectId={project.id}
                canEdit={canReview}
                lines={lines}
                termsLocked={project.payoutTermsConfirmedAt !== null}
              />
            </div>
          )}
          {(tab === 'intake' || tab === 'construction' || tab === 'receivable') && (
            <div className="mb-6 min-w-0 border-b border-slate-100 pb-5">
              <ProgressLog
                // 탭마다 새로 선다 — 그 갈래의 「새 글」을 처음 연 때 기준으로 잡는다
                key={tab}
                projectId={project.id}
                notes={detail.notes.filter((n) => n.scope === NOTE_SCOPE_OF_TAB[tab])}
                author={noteAuthor}
                scope={NOTE_SCOPE_OF_TAB[tab]}
                fresh={unread.noteIds}
                unread={unread.scopes.includes(NOTE_SCOPE_OF_TAB[tab])}
                /*
                 * 계약서 접수와 같은 잣대다 — 쓰는 사람인가(열람 전용 제외).
                 * 기성 갈래는 그 위에 한백만이라는 문이 하나 더 있다(api notes · addNote).
                 */
                canPost={canSubmit && (tab !== 'receivable' || canReview)}
              />
            </div>
          )}

          {tab === 'intake' && (
            <IntakeTab
              knownOrgs={knownOrgs}
              project={project}
              evaluated={evaluated}
              byKind={byKind}
              contract={contract}
              projectId={project.id}
              siteName={project.name}
              canReview={canReview}
              canSubmit={canSubmit}
              canEditDocs={canEditDocs}
              canFillEmpty={canFillEmpty}
              status={process.status}
              process={process}
              lines={lines}
              preinstallCheck={detail.preinstallCheck ?? null}
              parkingCheck={detail.parkingCheck ?? null}
              niceMail={niceMail}
            />
          )}
          {tab === 'construction' && <ConstructionTab detail={detail} edit={processEdit} />}
          {tab === 'settlement' && (
            <SettlementTab
              detail={detail}
              vis={vis}
              canReview={canReview}
              ruleOptions={ruleOptions}
              batchFinals={batchFinals}
            />
          )}
          {tab === 'receivable' && canReview && (
            <ReceivableTab
              detail={detail}
              canReview={canReview}
              settlementRuleChoices={settlementRuleChoices}
            />
          )}

        </div>
      </div>
    </div>
  );
}

// ── 머리말 ──────────────────────────────────────────────────────
/**
 * 이 현장이 무엇이고 지금 어디에 있는가.
 *
 * ★단계는 보드와 같은 말을 쓴다.★ 예전에는 여기가 「계약·시공·정산 / 완료·진행 중·대기」
 * 였는데, 그것은 바로 아래 탭이 이미 하는 말이고, 정작 보드에서 부르는 이름
 * (계약보완·충전기 발주·준공서류 접수/검토…)과 달라서 같은 현장을 두 이름으로 부르게 됐다.
 *
 * 걸림돌은 여기 모은다. 무엇이 이 현장을 세우고 있는지는 탭을 열기 전에 보여야 한다.
 */
/**
 * 머리말 사실의 격자 — 네 묶음이 전부 같은 열을 쓴다.
 *
 * 한 묶음마다 열 수를 따로 주면(4칸 묶음은 4열, 5칸 묶음은 5열) 위아래 값이 어긋나서
 * 격자로 만든 뜻이 없어진다. 다섯 열로 서면 사업연도·사업구분이, 운영사·계약대수가
 * 같은 열에 선다 — 네 칸짜리 묶음의 마지막 열은 비워 둔다.
 *
 * ★열 너비를 못으로 박는다 (한백 2026-08-27).★ 1fr 로 두면 열이 패널 폭을 나눠 갖는데,
 * 「2026」·「3대」처럼 짧은 값이 200px 칸 왼쪽에 하나씩 떨어져 서서 사실 사이가 휑했다.
 * 9rem 으로 묶으면 값들이 왼쪽에 모여 서고, 남는 폭은 오른쪽에 한 번만 남는다.
 * 좁은 화면만 1fr 두 열이다 — 거기서는 나눠 갖는 것이 맞다.
 *
 * 값이 없어 칸이 빠지면(Fact 는 null 이면 자리를 비운다) 뒤 칸이 한 칸씩 당겨진다.
 * 접수 직후처럼 사업구분·계약연수가 아직 없는 현장에서 그렇다.
 */
interface TabDef {
  key: TabKey;
  label: string;
  count: string;
  locked: boolean;
  /** 언제 열리나 — 잠긴 탭의 이름 뒤에 선다(화면 규칙 3) */
  opensAt?: string;
  /** 왜 아직 못 여나 — 손을 얹으면 보이는 쪽지 */
  why?: string;
}

/**
 * 탭 줄 — 카드 머리와 고정 띠가 ★같은 부품★을 쓴다 (2026-08-27).
 *
 * 스크롤을 내리면 카드 머리의 탭 줄이 화면 밖으로 나가서, 다른 탭으로 넘어가려면 맨
 * 위까지 되올라가야 했다. 고정 띠에 같은 줄을 얹어 그 왕복을 없앤다.
 *
 * 두 벌로 그리지 않는다 — 잠김·건수·고른 표시가 두 곳에서 갈리면 「위에서는 잠겼는데
 * 아래서는 눌린다」가 된다. 다른 것은 바깥 여백뿐이라 그것만 받는다.
 */
function TabStrip({
  tabs, current, onPick, className = '',
}: {
  tabs: TabDef[];
  current: TabKey;
  onPick: (k: TabKey) => void;
  className?: string;
}) {
  return (
    /* 좁은 화면에서는 탭이 접히지 않고 옆으로 흐른다 — 접히면 띠 높이가 들쭉날쭉해진다 */
    <div
      className={`flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}
      role="tablist"
    >
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={current === t.key}
          disabled={t.locked}
          title={t.locked ? `계약 확인 후 열립니다${t.why ? ` — ${t.why}` : ''}` : undefined}
          onClick={() => !t.locked && onPick(t.key)}
          className={`-mb-px shrink-0 whitespace-nowrap rounded-t-ctl border-b-2 px-4 py-2.5 text-lead font-bold transition ${
            t.locked
              ? 'cursor-not-allowed border-transparent text-slate-500'
              : current === t.key
                ? 'border-brand-600 text-brand-800'
                : 'border-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-600'
          }`}
        >
          {t.label}
          {t.locked ? (
            /* 흐린 글자 + 자물쇠였다 — 글자가 slate-300 이라 안 읽히고, 왜 잠겼는지는 말하지 않았다 */
            <span className="ml-1.5 text-small font-semibold">— {t.opensAt ?? '잠김'}</span>
          ) : t.count ? (
            <span className="ml-1.5 text-tiny font-semibold tabular-nums text-slate-500">
              {t.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

const FACT_GRID =
  'grid grid-cols-2 gap-x-4 gap-y-3 text-base'
  + ' sm:grid-cols-[repeat(4,minmax(0,9rem))] lg:grid-cols-[repeat(5,minmax(0,9rem))]'
  /* 2줄이 여섯 칸이다(계약일이 들었다, 2026-10-08) — 넓은 화면에서는 한 줄에 선다 */
  + ' xl:grid-cols-[repeat(6,minmax(0,9rem))]';

function SiteHeader({
  detail, contract, canReview, knownOrgs, processEdit, column, band, titleRef, surveyId,
}: {
  detail: ProjectDetail;
  contract: ContractState;
  /** 한백인가 — 협력사에게는 한백이 할 일을 걸림돌로 보여주지 않는다 */
  canReview: boolean;
  /** 이미 쓰이고 있는 업체 이름 — 영업사·시공사를 고칠 때 골라 넣는다 */
  knownOrgs: string[];
  processEdit: ProcessEdit;
  /*
   * 보드에서 이 현장이 서는 칸 — 부모가 세어 넘긴다. 고정 띠도 같은 값을 쓰는데,
   * 두 곳에서 각자 세면 같은 현장이 두 칸으로 보일 자리가 생긴다.
   */
  column: BoardColumn;
  band: BoardBand;
  /** 큰 이름이 화면 밖으로 나갔는지 부모가 지켜본다(고정 띠) — 여기서는 자리만 내준다 */
  titleRef: RefObject<HTMLDivElement>;
  /** 이 현장을 낳은 실사 — 실사관리에서 이어 낸 접수(볼 수 있을 때만) */
  surveyId: string | null;
}) {
  const { project, lines, process } = detail;
  const qty = lines.reduce((s, l) => s + l.qty, 0);
  const terms = [...new Set(lines.map((l) => l.termYears))];
  /* 라인이 하나뿐이면 머리말에서 곧장 고친다 — 합계와 그 라인이 같은 값이다 */
  const soleLine = lines.length === 1 ? lines[0] : null;
  /*
   * 축·대수는 돈이 굳으면 잠긴다(저장소 assertTermsOpen). 화면에서도 단추를 안 낸다 —
   * 눌러 보고 나서 거절당하는 것보다, 못 누르는 것이 먼저 보이는 편이 낫다.
   */
  const termsLocked = project.payoutTermsConfirmedAt !== null;
  const canEditAxes = canReview && !termsLocked;
  const canEditLines = canReview && !termsLocked;
  /*
   * ★왜 못 고치는지를 그 자리에 적는다★ (한백 지적 2026-09-14). 단추가 그냥 없으면
   * 고장으로 읽힌다 — 실제로 「이 항목들 수정 가능하게 해줘」로 왔다. 푸는 자리는 이미
   * 있다(정산 탭의 「확정 해제」). 한백에게만 적는다 — 협력사에게 「수정」이 없는 것은
   * 잠금이 아니라 권한이고, 되돌릴 길이 없는 것에는 이 쪽지를 주지 않는다.
   */
  const lockNote = canReview && termsLocked ? '지급조건 확정 — 정산 탭에서 해제' : undefined;


  /** 이 현장을 지금 세우고 있는 것 */
  const blockers: Array<{ label: string; tone: Tone }> = [];
  if (project.holdState) {
    blockers.push({
      label: `${project.holdState}${project.holdNote ? ` — ${project.holdNote}` : ''}`,
      tone: 'hold',
    });
  }
  if (contract.rejected > 0) {
    blockers.push({ label: `반려 ${contract.rejected}건`, tone: 'stop' });
  }
  /*
   * ★받은 것을 그대로 내려주는 현장이라는 사실★ (한백 지시 2026-09-23 「화두 현장들에는
   * 패스스루라고 표시를 해줘」).
   *
   * 세우는 것이 아니라 ★가장 먼저 알아야 하는 성질★이라 여기 선다. 이것을 모르면 지급
   * 화면의 「회차 미정」도, 정산 현황에서 이 현장이 마진에 없는 것도 고장으로 읽힌다.
   * 조용한 꼬리표다 — 잘못이 아니라 그렇게 하기로 한 것이다(화면 규칙 12).
   */
  if (isPassThroughSite(project)) {
    blockers.push({ label: '패스스루 — 받은 만큼 내려줌', tone: 'mute' });
  }
  /*
   * 「필수 서류 미충족」은 서류 옆으로 옮겼다(한백 지시 2026-08-25) — 머리말에서는
   * 무슨 서류가 모자란지 알 수 없고, 그것을 보려면 어차피 서류 구역까지 내려간다.
   * 여기 남는 것은 서류 구역이 답할 수 없는 것들이다(계약중단·반려·멈춘 날수).
   */
  // 단가 미지정은 머리말에 안 띄운다(한백 확인) — 정산 탭의 지정 자리가 그 말을 한다
  /*
   * ★「N일째 미해결」은 상세에 없다★ (한백 지시 2026-08-25 — 머리말에서 진행현황 머리로
   * 옮겼다가 아예 걷었다).
   *
   * 상세는 한 현장을 붙잡고 일하는 화면이라 「며칠 됐나」로 할 일이 갈리지 않는다. 그 값이
   * 쓰이는 곳은 138건에서 어느 것부터 볼지 고르는 자리다 — 보드 카드(14일부터)와 표의
   * 정체일 칸이 그 말을 하고, 정렬도 그것으로 한다(byStalled).
   */

  return (
    <div className="rounded-panel border border-slate-200 bg-white p-5 sm:p-6">
      {/*
        * 위는 현장의 사실, 아래가 진행현황 및 메모다. 한때 좌우 2열이었는데(오른쪽이 노는
        * 화면 때문) 승인 흐름과 메모가 좌우로 떨어져 「승인일 적고 메모 남기는」 동선이
        * 끊겼다 — 진행현황을 승인일 줄 아래로 내렸다(한백 지시 2026-08-23).
        * 뒤로가기·차례 칩은 걷어냈다 — 목록은 사이드바로 가고, 차례는 보드 카드가 민다.
        */}
      <div className="min-w-0">
      {/*
        * 단계를 이름 위에 둔다. 오른쪽 끝에 있으면 이름을 읽고 눈을 옮겨야 보이는데,
        * 이 화면에서 가장 먼저 알아야 하는 것이 「지금 어느 칸에 있나」다.
        */}
      <div className="flex flex-wrap items-center gap-2">
        {/* 이 화면에서 가장 먼저 읽는 값이라 큰 배지다 — 크기도 부품이 쥔다 */}
        <span title="보드에서 이 현장이 서는 칸">
          <Badge tone={BAND_TONE[band]} size="lg">{columnLabelOf(column)}</Badge>
        </span>
        {/* 실사관리에서 이어 낸 현장 — 실사 결과(추가공사비 · 자재비 · 실사보고서)로 가는 길 */}
        {surveyId && (
          <Link
            href={`/site-surveys/${surveyId}`}
            className="text-small font-semibold text-brand-800 underline decoration-brand-300 underline-offset-2"
          >
            실사 {surveyId} →
          </Link>
        )}
        {/* 멈춤·재개는 한백만 — 여는 자리는 글자만이고 사유를 적어야 확정된다 */}
        {canReview && <StopControl projectId={project.id} held={project.holdState} />}
        {/* 삭제는 반대쪽 끝 — 자주 누르는 것과 붙여 두지 않는다(화면 규칙 8) */}
        {canReview && <DeleteProject projectId={project.id} name={project.name} />}
      </div>
      {/*
        * ★멈춘 사정은 현장명 옆에 붙는다★ (한백 지시 2026-08-30). 아래 승인 흐름 밑에
        * 떨어져 있어서, 이름을 읽고 정보 네 줄을 지나야 「반려 2건」이 보였다 — 그것이
        * 이 현장에서 가장 먼저 알아야 하는 말인데 가장 늦게 읽혔다.
        */}
      <div ref={titleRef} className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <NameTitle projectId={project.id} name={project.name} canEdit={canReview} />
        {/*
          * 현장관리번호 — 표 보기의 현장 칸과 같은 자리 · 같은 값이다(이름 바로 뒤 · 이관 현장은 노션 번호, ProjectTable).
          * 계약 탭 현장 정보의 「사업·계약」 묶음에만 있던 것을 그 묶음을 걷으며 올렸다(2026-12-03).
          */}
        <span className="text-small tabular-nums text-slate-500" title="현장관리번호">{project.mgmtNo ?? project.id}</span>
        {blockers.map((b) => (
          <Tag key={b.label} tone={b.tone}>{b.label}</Tag>
        ))}
      </div>
      <AddrLine projectId={project.id} addr={project.addr} canEdit={canReview} />

      {/*
        * 네 줄로 나눈다 (한백 확인 2026-08-21).
        *
        *   1줄 — 누구의 일인가: 사업연도 · 운영사 · 영업사 · 시공사 · 사업구분
        *   2줄 — 계약의 뼈대: 계약대수 · 계약연수 · 수전방식 · 설치위치 · 계약일 · 계약접수일
        *   (계약일은 계약서에 적힌 날, 계약접수일은 받은 날이라 나란히 둔다 — 한백 지시 2026-10-08)
        *   (사업구분을 1줄로 올렸다 — 설치위치가 들며 2줄이 여섯 칸이 되어 계약접수일이
        *    혼자 셋째 줄로 밀렸다. 한 줄 다섯 칸이 넓은 화면의 격자다. 한백 지시 2026-09-30)
        *   3·4줄 — 승인 흐름 (ApprovalFacts): 계약서 제출 / 대기번호 · 환경부 승인일
        *
        * ★구성은 그대로 두고 읽히는 꼴만 고쳤다 (2026-08-27).★ 전에는 네 줄이 다
        * flex-wrap 이었는데, 줄 안 간격(gap-y-1.5)과 줄 사이 간격(mt-2)이 거의 같아서
        * 창이 좁거나 업체 이름이 길어 한 줄이 접히는 순간 네 묶음이 한 덩어리로 뭉쳤다.
        * 지금은 넷 다 같은 격자(FACT_GRID)를 쓴다 — 값이 열에 서고, 묶음 사이는 여백이,
        * 승인 흐름 앞은 얇은 선이 가른다(화면 규칙 1: 여백 → 얇은 선 → 배경 → 테두리).
        *
        * 나머지 현장 정보는 계약 탭의 「현장 정보」에 있다.
        */}
      <dl className={`mt-4 ${FACT_GRID}`}>
        {/* 접수 연도가 기본값 — 이월 현장(작년 사업이 올해 접수)만 고친다 */}
        <EditableFact
          label="사업연도"
          value={project.bizYear === null ? null : String(project.bizYear)}
          canEdit={canReview}
          url={`/api/projects/${project.id}/biz-year`}
          field="value"
          method="POST"
          empty="미지정"
          placeholder="2026"
        />
        {/*
          * ★축은 잠기면 못 고친다★ — 운영사·사업구분·수전방식은 단가 케이스를 고르는
          * 축이라, 지급조건이 확정된 현장에서는 단추를 안 낸다. 못 하는 일은 눌리지 않게
          * 한다(화면 규칙 3·저장소도 같은 판정을 본다).
          */}
        <EditableFact
          label="운영사"
          value={project.cpo}
          canEdit={canEditAxes}
          lockNote={lockNote}
          url={`/api/projects/${project.id}/axes`}
          field="cpo"
          suggestions={[...CPO_NAMES]}
        />
        <EditableFact
          label="영업사"
          value={project.salesOrg}
          canEdit={canReview}
          url={`/api/projects/${project.id}/orgs`}
          field="salesOrg"
          empty="미지정"
          placeholder="비우면 어느 업체도 아닌 현장"
          suggestions={knownOrgs}
        />
        <EditableFact
          label="시공사"
          value={project.gcOrg}
          canEdit={canReview}
          url={`/api/projects/${project.id}/orgs`}
          field="gcOrg"
          empty="미지정"
          placeholder="비우면 어느 업체도 아닌 현장"
          suggestions={knownOrgs}
        />
        {/*
          * 사업구분을 바꾸면 교체유형도 따라간다(저장소 setProjectAxes · types/project replOfBiz) — SK · 에버온은 자체투자의
          * 단가가 제자리교체 · 신규위치로 갈려 후보가 그 둘이다(그냥 「자체투자」는 저장소가 거절한다)
          */}
        <EditableFact
          label="사업구분"
          value={bizFactLabel(project.cpo, project.bizType, project.replType)}
          canEdit={canEditAxes}
          lockNote={lockNote}
          url={`/api/projects/${project.id}/axes`}
          field="bizType"
          empty="미지정"
          suggestions={bizChoicesOf(project.cpo)}
        />
      </dl>

      <dl className={`mt-5 ${FACT_GRID}`}>
        {/*
          * ★대수·연수는 라인의 값이다★ — 여기 보이는 것은 합계이고 연수는 모아 놓은
          * 것이다. 라인이 하나면 그 라인을 곧장 고친다(162 건 중 160 건). 둘 이상이면
          * 어느 라인인지 말할 수 없으니 고치는 자리를 계약 탭 한 곳으로 보낸다.
          */}
        {soleLine ? (
          <>
            <EditableFact
              label="계약대수"
              value={`${qty}대`}
              editValue={String(soleLine.qty)}
              numeric
              canEdit={canEditLines}
              lockNote={lockNote}
              url={`/api/projects/${project.id}/lines/${soleLine.id}`}
              field="qty"
            />
            <EditableFact
              label="계약연수"
              value={`${soleLine.termYears}년`}
              editValue={String(soleLine.termYears)}
              numeric
              canEdit={canEditLines}
              lockNote={lockNote}
              url={`/api/projects/${project.id}/lines/${soleLine.id}`}
              field="termYears"
              suggestions={TERM_YEARS.map(String)}
            />
          </>
        ) : (
          <>
            {/*
              * ★0 대는 「미지정」이다★ (한백 지적 2026-09-22 「계약대수 0대 (라인 0)로
              * 들어왔는데 이건 대체 뭐야?」). 접수는 대수를 안 적어도 통과하므로
              * (lib/intake-validate — 계약접수 칸은 처음 모으는 자리다) 라인이 0 개인
              * 현장이 실제로 들어온다. 그때 「0대 (라인 0)」이라 적으면 ★세었고 0★으로
              * 읽힌다 — 안 적은 것과 0 은 다른 말이다(화면 규칙 10). 넣는 자리는 계약 탭이다.
              *
              * 여럿일 때 「묶음」이라 부른다 — 계약 탭의 그 이름과 같아야 한 곳만 익힌다.
              */}
            <Fact
              label="계약대수"
              value={lines.length === 0 ? null : `${qty}대 (묶음 ${lines.length})`}
              empty="miss"
            />
            <Fact
              label="계약연수"
              value={terms.length ? `${terms.join('·')}년` : null}
              empty="miss"
            />
          </>
        )}
        <EditableFact
          label="수전방식"
          value={project.powerType}
          canEdit={canEditAxes}
          lockNote={lockNote}
          url={`/api/projects/${project.id}/axes`}
          field="powerType"
          empty="미지정"
          suggestions={[...POWER_TYPES]}
        />
        {/*
          * 설치위치 (한백 지시 2026-09-30) — 결과서의 실내,지하 / 실외,노상. 단가 축이
          * 아니라 설명하는 값이라 잠기지 않는다(facts 문).
          */}
        <EditableFact
          label="설치위치"
          value={project.installLoc}
          canEdit={canReview}
          url={`/api/projects/${project.id}/facts`}
          field="installLoc"
          empty="미지정"
          suggestions={[...INSTALL_LOCS]}
        />
        {/*
          * ★계약서상 계약일★ (한백 지시 2026-10-08 「이 섹션에 계약서상 계약일도 적어줘」) — 서명란 위의 날짜를 판독이
          * 읽어 넣는다(접수 · 계약서 칸, lib/fact-read). 못 읽었거나 옛 현장이면 미지정 — 한백이 여기서 적는다.
          */}
        <EditableFact
          label="계약일"
          value={project.contractDate}
          canEdit={canReview}
          url={`/api/projects/${project.id}/facts`}
          field="contractDate"
          empty="미지정"
          date
        />
        <EditableFact
          label="계약접수일"
          value={project.createdAt}
          canEdit={canReview}
          url={`/api/projects/${project.id}/facts`}
          field="createdAt"
          date
        />
      </dl>

      <ApprovalFacts
        projectId={project.id}
        process={process}
        edit={processEdit}
        envQueueNo={project.envQueueNo}
        isSelfInvest={!subsidized(project.bizType)}
        canReview={canReview}
      />

      </div>

      {/*
        ★진행현황은 여기 없다★ (한백 지시 2026-09-17 「최상위에 있는건 제거하자」).
        계약 탭·시공 탭이 각자 자기 갈래를 갖는다 — 세우는 자리는 탭 본문 끝 한 곳이다.
      */}
    </div>
  );
}

/**
 * 승인 흐름 두 줄 — 머리말 3·4줄이다 (한백 확인 2026-08-21, 2026-08-27 개정).
 *
 *   3줄: 계약서 제출   (한백만 본다 — 협력사는 몰라도 되는 값이라 줄을 안 그린다)
 *   4줄: 환경부 대기번호 · 환경부 승인일
 *
 * ★승인 날짜는 한 칸이다 (한백 2026-08-27).★ 전에는 「환경부 승인일」과 「운영사 시공승인일」
 * 두 칸이었는데, 한백은 그 둘을 같은 날로 본다 — 프로덕션 76건에서 둘 다 적힌 두 건이
 * 날짜가 같았고, 다른 건은 한 건도 없었다. 두 칸이면 같은 날을 두 번 적어야 하고
 * (화면 규칙 5), 한 쪽만 적힌 현장은 「승인이 났나 안 났나」가 갈린다.
 *
 * 남는 칸은 envApprovalDate 다 — 기성 「환경부 승인」 트리거의 근거이고 한백 전용이다.
 * 「충전기 발주」 조건도 이 날짜를 본다(lib/process). cpoApprovalDate 는 DB 에 남아 있지만
 * 더는 읽지도 쓰지도 않는다: 마이그레이션이 배포보다 먼저 돌아서, 지우면 아직 바뀌기 전
 * 배포가 그 칸을 찾다 터진다(promo_extend_deduct 와 같은 이유).
 *
 * 제출 여부는 적는 자리가 아니다 — 보드에서 넘길 때 찍히고 여기는 읽기만 한다.
 */
function ApprovalFacts({
  projectId, process, edit, envQueueNo, isSelfInvest, canReview,
}: {
  projectId: string;
  process: ProjectDetail['process'];
  edit: ProcessEdit;
  envQueueNo: string | null;
  /** 자체투자는 환경부 보조금을 받지 않는다 — 받을 대기번호가 없다 */
  isSelfInvest: boolean;
  canReview: boolean;
}) {
  const { busyKey, error, run } = useAction();
  const save = (field: string, value: string | null) =>
    void run({
      url: `/api/projects/${projectId}/process`,
      body: { [field]: value },
      fail: '저장하지 못했습니다.',
      key: field,
    });

  // 낸 것은 그 칸에 들어섰다는 뜻이다 — 날짜는 언제 냈는지일 뿐 여부가 아니다
  const cpoSubmitted = statusIndex(process.status) >= statusIndex('계약서 제출');
  /*
   * ★되돌리는 자리를 그 사실 옆에 둔다★ (한백 지적 2026-08-31 「계약확인 완료 후
   * 운영사제출로 넘어가면 다시 계약확인 완료로 못 돌아가네」).
   *
   * 넘기는 것은 보드에서 하고 이 칸은 결과만 적고 있었다 — 그래서 잘못 넘긴 현장을
   * 상세에서 되돌릴 길이 없었다. 보드 카드에 되돌리기가 있지만 회색 밑줄 글자라
   * 찾기 어렵고, 무엇보다 사실이 적힌 자리에 되돌리는 자리가 있어야 한다(화면 규칙 7).
   *
   * ★그 칸에 서 있을 때만 준다.★ 이미 지나가서 착공·설치완료에 있는 현장에 「제출 취소」를
   * 두면 한 번 눌러 공정을 여러 칸 되돌리는 꼴이다 — 그것은 보드에서 한 칸씩 한다.
   */
  const canUndoSubmit = edit === 'all' && process.status === '계약서 제출';
  /*
   * ★승인 취소★ (한백 지시 2026-11-17 「승인일 잘못 입력해서 승인나지 않았는데 취소해야할 경우가 있어」).
   *
   * 승인일을 지우는 것이 곧 취소다 — 「기후부 승인」에 서 있던 현장은 「계약서 제출」로 돌아가고, 나간 승인 알림을 걷는다
   * (store/process followApproval · store/notifications retractApproval). 달력의 「지우기」로도 되지만 그 자리는
   * 「수정」 안이라, 무르는 일이 어디 있는지 보이지 않았다 — 사실 옆에 되돌리는 자리를 둔다(화면 규칙 7).
   *
   * ★행위신고 뒤로 간 현장에는 안 준다★ — 저장소가 거절한다(단계를 먼저 되돌려야 한다). 「제출 취소」와 같은 까닭이다:
   * 지나간 현장에 두면 한 번 눌러 여러 칸을 무르는 단추가 된다. 자체투자는 승인일 칸이 「해당없음」이라 자리가 없다.
   */
  const canCancelApproval =
    edit === 'all' && !isSelfInvest && Boolean(process.envApprovalDate)
    && statusIndex(process.status) <= statusIndex(APPROVED_STATUS);
  const [cancelling, setCancelling] = useState(false);

  return (
    /*
     * 승인 흐름은 얇은 선으로 가른다 (2026-08-27). 위는 굳은 사실이고 여기는 기다리는
     * 값이다 — 「아직 안 왔다(—)」가 대부분이고, 오면 그 자리에서 적는다. 같은 모양으로
     * 이어 붙여 두면 「미제출」·「—」가 운영사·대수와 같은 무게로 읽혀 눈이 안 멈춘다.
     * 상자를 하나 더 두르지 않는다 — 층을 나눌 때는 약한 것부터다(화면 규칙 1).
     */
    <div className="mt-5 border-t border-slate-100 pt-4">
      {/*
        * 적는 자리가 아니라 보는 자리다 — 보드에서 「계약서 제출 로 넘기기」를
        * 누르면 저장소가 옮기면서 찍고(pg-store setProcessStatus), 여기는 그 결과만 읽는다.
        * 체크칸이던 동안은 같은 사실을 두 번 말해야 했다: 여기서 체크해야 보드에 단추가
        * 뜨고, 그걸 또 눌러야 옮겨졌다(화면 규칙 5, 한백 지시 2026-08-25).
        *
        * ★여부는 단계가 말하고, 날짜는 곁들인다.★ 그 칸을 건너뛰어 지나간 현장(옛 데이터·
        * 스테퍼 점프)은 날짜가 없어도 제출된 것이다 — 날짜로만 판정하면 착공한 현장이
        * 「미제출」로 보인다.
        *
        * 제 줄을 통째로 쓴다 (한백 2026-08-27) — 라벨이 길어 옆 칸을 밀고, 이것만
        * 여부이고 나머지는 값이다.
        */}
    {/*
      * ★셋이 한 줄이다★ (한백 지시 2026-08-30). 제출 여부만 제 줄을 통째로 쓰고 있었는데
      * (2026-08-27 판단: 라벨이 길고 이것만 여부라서), 그 아래 두 칸과 떨어져 있으니
      * 승인 흐름이 두 층으로 보였다. 셋 다 「운영사에 내고 → 번호 받고 → 승인 났나」의
      * 한 흐름이라 같은 줄에 선다.
      */}
    <dl className={FACT_GRID}>
      {edit === 'all' && (
        <div className="min-w-0">
          <dt className="text-tiny font-bold tracking-[0.04em] text-slate-500">계약서 제출</dt>
          <dd className={`mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-1 break-keep font-bold ${cpoSubmitted ? 'text-slate-800' : 'text-amber-700'}`}>
            <span>
              {cpoSubmitted
                ? process.cpoSubmitDate ? `제출됨 · ${process.cpoSubmitDate}` : '제출됨'
                : '미제출'}
            </span>
            {canUndoSubmit && (
              <Btn
                kind="quiet"
                size="sm"
                busy={busyKey === 'status'}
                busyLabel="되돌리는 중…"
                onClick={() => void run({
                  url: `/api/projects/${projectId}/status`,
                  body: { status: '계약완료' },
                  fail: '되돌리지 못했습니다.',
                  key: 'status',
                })}
              >
                제출 취소
              </Btn>
            )}
          </dd>
        </div>
      )}
      <EditableFact
        label="기후부 대기번호"
        value={envQueueNo}
        canEdit={canReview}
        url={`/api/projects/${projectId}/env-queue`}
        field="value"
        method="POST"
        empty="미지정"
        placeholder="2026-595"
        na={isSelfInvest}
      />
      {/*
        * 「기후부 승인일」 한 칸 — 운영사 시공승인도 같은 날로 본다(한백 2026-08-27).
        * 이름은 한백이 이 날짜를 부르는 말 그대로다 — 줄여 적으면 현장에서 쓰는 말과 화면이 갈린다.
        * 2026-11-17 까지 「환경부 승인일」 · 「환경부 대기번호」였다(한백 「기후부로 바꿔」 — 승인일 · 대기번호 · 알림 · 기성 차수의
        * 이름을 바꿨다. 사업구분의 값 「환경부」와 서류 이름의 「(환경부)」는 저장값과 묶여 있어 그대로다).
        */}
      <DateFact
        label="기후부 승인일"
        value={process.envApprovalDate}
        canEdit={edit === 'all'}
        busy={busyKey === 'envApprovalDate'}
        onSave={(v) => save('envApprovalDate', v)}
        /* 승인이 난 뒤 얼마나 지났나 — 발주가 안 나간 채 몇 주가 흐르는 일이 있다 */
        elapsed
        hint="「기후부 승인」 단계와 그 기성 차수가 이 날짜로 열립니다"
        undo={canCancelApproval ? { label: '승인 취소', onClick: () => setCancelling(true) } : undefined}
        /*
         * 자체투자·연동에는 환경부 승인이 없다 (한백 2026-08-28) — 대기번호와 같은 자리다.
         * 빈 칸으로 두면 「아직 안 왔다(—)」로 읽혀 기다리게 된다. 「충전기 발주」 조건에서도
         * 빠진다(lib/process GateContext) — 화면과 게이트가 같은 판정을 봐야 한다.
         */
        na={isSelfInvest}
      />
      {/* 실패 문구는 누른 칸 옆이 아니라 그 줄 끝이다 — 격자 한 칸에 들어가면 잘린다 */}
      {/* 되묻는 창이 떠 있으면 그 창이 까닭을 적는다 — 같은 말을 두 자리에 두지 않는다 */}
      <Err className="col-span-full self-center">{cancelling ? null : error}</Err>
    </dl>
      {/*
        * 되묻고 무른다 — 단계가 돌아가고 협력사에게 「승인 취소」가 간다. 「수정」 바로 옆이라 스치는 클릭에 나가면 안 된다.
        * 못 무르는 까닭(이미 청구한 기성 등)은 저장소가 말하고 이 창에 그대로 뜬다.
        */}
      <Confirm
        open={cancelling}
        title="기후부 승인을 취소할까요?"
        detail={`승인일 ${process.envApprovalDate ?? ''} 을 지웁니다.${
          process.status === APPROVED_STATUS ? ' 현장은 「계약서 제출」 단계로 돌아갑니다.' : ''
        } 승인 알림을 이미 읽은 사람에게는 취소 알림이 갑니다.`}
        confirmLabel="승인 취소"
        busy={busyKey === 'envApprovalDate'}
        busyLabel="취소하는 중…"
        error={error}
        onConfirm={() => void run({
          url: `/api/projects/${projectId}/process`,
          body: { envApprovalDate: null },
          fail: '승인을 취소하지 못했습니다.',
          key: 'envApprovalDate',
        }).then((ok) => { if (ok) setCancelling(false); })}
        onCancel={() => setCancelling(false)}
      />
    </div>
  );
}

/** 머리말의 날짜 사실 — 평소엔 글자, 고칠 때만 달력(화면 규칙 4). EditableFact 의 날짜판. */
function DateFact({
  label, value, canEdit, busy, onSave, hint, na = false, elapsed = false, undo,
}: {
  label: string;
  value: string | null;
  canEdit: boolean;
  busy: boolean;
  onSave: (v: string | null) => void;
  hint?: string;
  /** 그 사실을 무르는 자리 — 값 옆에 선다(기후부 승인 취소). 주는 쪽이 설 수 있을 때만 준다 */
  undo?: { label: string; onClick: () => void };
  /**
   * 그날부터 며칠 지났는지 같이 적는가 (한백 지시 2026-09-02).
   *
   * ★기다림이 얼마나 길어졌는지를 날짜만으로는 못 읽는다★ — 「2026-07-14」를 보고 오늘과
   * 빼는 일을 사람이 하고 있었다. 승인일이 그렇다: 승인이 난 뒤 발주가 안 나간 채 몇 주가
   * 지났는지가 이 화면에서 답해야 할 물음이다.
   *
   * 모든 날짜에 붙이지 않는다 — 지난 날이 뜻을 갖는 칸에만 켠다. 「언제 냈나」처럼 사실을
   * 적어 두는 칸에 붙으면 숫자만 늘고 읽을 것이 는다.
   */
  elapsed?: boolean;
  /**
   * 이 현장에는 해당없는 날짜인가 — 칸을 없애지 않는다(화면 규칙 6·10).
   * 「빠뜨린 것」과 「원래 없는 것」은 다른 말이고, 칸이 사라지면 둘이 같아 보인다.
   * 고치는 자리는 주지 않는다 — 못 하는 일은 눌리지 않게.
   */
  na?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  /*
   * 경과일 — ★제목 옆이다★ (한백 지적 2026-09-02 「수정 버튼이 내려갔어」).
   *
   * 값 줄에 끼웠더니 그 줄이 셋이 되어(날짜 · 경과 · 수정) 좁은 칸에서 「수정」이 다음
   * 줄로 밀렸다(2026-12-03 부터 「수정」 칩은 없고 값을 누른다 — 제목 옆 자리는 그대로). 제목 줄은 낱말 하나뿐이라 자리가 남고, 「환경부 승인일 83일 경과」로
   * 붙어 읽혀 무엇을 센 것인지도 그대로 말한다.
   *
   * ★붉게 적는다★ — 이 숫자는 「얼마나 밀렸나」를 말하는 자리라 회색으로 두면 날짜의
   * 곁말로 읽히고 만다. 배경이 아니라 글자만 붉다: 짙은 빨강 배경은 되돌릴 수 없는 것을
   * 확정할 때만 쓴다(화면 규칙 12).
   * 오늘이면 「오늘」이다 — 「0일 경과」는 셀 것이 없는데 센 말이라 어색하다.
   */
  const since = elapsed && value ? elapsedLabel(value) : null;
  const head = (
    <dt className="flex flex-wrap items-baseline gap-1.5 text-tiny font-bold tracking-[0.04em] text-slate-500">
      {label}
      {since && <span className="tabular-nums text-red-700">{since}</span>}
    </dt>
  );

  if (na) {
    return (
      <div className="min-w-0" title={hint}>
        {head}
        <dd className="mt-0.5"><Empty kind="na" /></dd>
      </div>
    );
  }

  const open = editing && canEdit;
  return (
    // 달력이 열리면 격자의 한 칸으로는 좁다 — 그때만 한 줄을 쓴다(EditableFact 와 같다)
    <div className={`min-w-0 ${open ? 'col-span-full' : ''}`} title={hint}>
      {head}
      {open ? (
        <dd className="mt-0.5 flex flex-wrap items-center gap-1.5">
          <DatePicker
            ariaLabel={label}
            value={value}
            disabled={busy}
            onChange={(v) => {
              onSave(v);
              setEditing(false);
            }}
          />
          <Btn size="sm" kind="quiet" disabled={busy} onClick={() => setEditing(false)}>취소</Btn>
        </dd>
      ) : (
        <dd className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
          {/* 승인일은 기다리는 값이다 — 비어 있음은 「아직 올 때가 아님」(—) */}
          {canEdit ? (
            <EditValue label={label} empty={!value} hint={hint} onClick={() => setEditing(true)}>
              {value ? <Val value={value} /> : <Empty kind="wait" />}
            </EditValue>
          ) : value ? <Val value={value} /> : <Empty kind="wait" />}
          {undo && <Btn size="sm" kind="quiet" disabled={busy} onClick={undo.onClick}>{undo.label}</Btn>}
        </dd>
      )}
    </div>
  );
}

/**
 * 현장명 — 평소엔 제목 글자, 이름을 눌러야 입력칸(화면 규칙 4). [한백 전용 동작]
 * 접수 때 협력사가 적는 값이라 오타가 흔한데 고칠 길이 없었다(규칙 7).
 */
/**
 * 이름 밑의 주소 줄 — 평소엔 글자, 고칠 때만 입력칸 (화면 규칙 4).
 *
 * ★주소는 표시용이 아니다★ — 현장명 앞의 지역이 여기서 나오고(lib/region), 기설치
 * 충전기 이력 조회도 이 문자열로 한다(PreInstall). 판독이 잘못 읽으면 그 둘이 같이
 * 틀리는데 고칠 자리가 없었다(한백 지적 2026-09-10).
 *
 * ★비어 있어도 줄이 선다★ — 예전에는 주소가 없으면 줄 자체가 사라져서, 없는 것인지
 * 아직 안 넣은 것인지 구별이 안 되고 넣을 자리도 없었다(화면 규칙 6).
 *
 * ★이름은 따라 고치지 않는다★ — 주소를 바로잡아도 이미 붙은 「경북 포항」은 그대로 둔다.
 * 한백이 고친 이름이 정본이고(setProjectName), 이름 줄에 고치는 자리가 따로 있다.
 */
function AddrLine({
  projectId, addr, canEdit,
}: {
  projectId: string;
  addr: string | null;
  canEdit: boolean;
}) {
  const { busy, error, run } = useAction();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(addr ?? '');

  const save = async () => {
    const ok = await run({
      url: `/api/projects/${projectId}/facts`,
      body: { addr: draft.trim() || null },
      fail: '주소를 바꾸지 못했습니다.',
    });
    if (ok) setEditing(false);
  };

  if (!editing) {
    if (!addr && !canEdit) return null;
    return (
      <p className="mt-1 flex flex-wrap items-baseline gap-1.5 text-base text-slate-500">
        {canEdit ? (
          <EditValue label="주소" empty={!addr} onClick={() => { setDraft(addr ?? ''); setEditing(true); }}>
            {addr ?? '주소 미지정'}
          </EditValue>
        ) : addr}
      </p>
    );
  }

  return (
    <div className="mt-1 flex flex-wrap items-center gap-2">
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        autoFocus
        placeholder="경상북도 포항시 북구 우미길 90"
        onKeyDown={(e) => {
          if (e.key === 'Enter') void save();
          if (e.key === 'Escape') setEditing(false);
        }}
        className={`${FIELD} max-w-[420px]`}
      />
      <Btn size="sm" busy={busy} busyLabel="저장 중…" onClick={() => void save()}>저장</Btn>
      <Btn size="sm" kind="quiet" disabled={busy} onClick={() => setEditing(false)}>취소</Btn>
      <Err>{error}</Err>
    </div>
  );
}

function NameTitle({
  projectId, name, canEdit,
}: {
  projectId: string;
  name: string;
  canEdit: boolean;
}) {
  const { busy, error, run } = useAction();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);

  if (!editing) {
    return (
      <div className="mt-2 flex flex-wrap items-baseline gap-2">
        <h1 className="text-h1 font-black text-slate-900">
          {canEdit ? (
            <EditValue label="현장명" onClick={() => { setDraft(name); setEditing(true); }}>{name}</EditValue>
          ) : name}
        </h1>
      </div>
    );
  }

  const save = async () => {
    const ok = await run({
      url: `/api/projects/${projectId}/name`,
      body: { value: draft },
      fail: '현장명을 바꾸지 못했습니다.',
    });
    if (ok) setEditing(false);
  };

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        autoFocus
        onKeyDown={(e) => {
          if (e.key === 'Enter') void save();
          if (e.key === 'Escape') setEditing(false);
        }}
        className={`${FIELD} max-w-[420px] text-lead font-bold`}
      />
      <Btn size="sm" busy={busy} busyLabel="저장 중…" disabled={!draft.trim()} onClick={() => void save()}>
        저장
      </Btn>
      <Btn size="sm" kind="quiet" disabled={busy} onClick={() => setEditing(false)}>
        취소
      </Btn>
      <Err>{error}</Err>
    </div>
  );
}

/**
 * 현장 삭제 — 잘못 만든 현장(중복 접수·시험 입력)을 지운다. [한백 전용 동작]
 *
 * 계약이 무산된 현장은 지우지 않고 계약중단으로 세운다 — 그건 기록이다.
 * 여는 자리는 글자만이고, 확정만 빨강이다(화면 규칙 12). 지우면 목록으로 돌아간다.
 */
function DeleteProject({ projectId, name }: { projectId: string; name: string }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [confirming, setConfirming] = useState(false);

  const remove = async () => {
    const ok = await run({
      url: `/api/projects/${projectId}`,
      method: 'DELETE',
      fail: '삭제하지 못했습니다.',
    });
    if (ok) {
      router.push('/projects');
      // push 만으로는 방금 본 보드가 라우터 캐시에서 그대로 나와 지운 카드가 남는다
      router.refresh();
    }
  };

  return (
    <span className="ml-auto">
      <Btn size="sm" kind="undo" onClick={() => setConfirming(true)}>
        삭제
      </Btn>

      <Confirm
        open={confirming}
        title={`「${name}」 현장을 삭제하시겠습니까?`}
        detail="서류·공정·정산·메모가 함께 지워지고 되돌릴 수 없습니다. 올린 파일 자체는 저장소에 남습니다."
        /* 잘못 누르는 것을 막는 말 — 대신 무엇을 해야 하는지 적는다 */
        hint={<>삭제는 잘못 만든 현장(중복 접수·시험 입력)을 지우는 자리입니다. 계약이 무산된 현장은 삭제하지 말고 <b>「계약중단」</b>으로 세워 기록을 남기세요.</>}
        confirmLabel="예, 삭제합니다"
        busy={busy}
        busyLabel="삭제 중…"
        error={error}
        onConfirm={() => void remove()}
        onCancel={() => setConfirming(false)}
      />
    </span>
  );
}
