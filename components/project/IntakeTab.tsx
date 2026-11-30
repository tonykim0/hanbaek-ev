'use client';

/**
 * 계약 탭 — 현장정보 · 기설치 · 서류.
 *
 * 서류는 필수·조건부·선택 세 묶음으로 나눈다. 「해당없음」칸도 지우지 않는다 —
 * 빠뜨린 것과 원래 필요 없는 것을 구별해야 한다(lib/doc-rules).
 */
import { useState } from 'react';
import { reviewKindLabel } from '@/lib/review-labels';
import type { ContractState, ProcessStatus, ProjectDetail, ProjectDocument } from '@/types/project';
import { bizLabel, BUILDING_TYPES, CONTRACT_PARTIES, replLabel, TERM_YEARS } from '@/types/project';
import {
  APPROVED_STATUS, canEnter, contractDocsLockedWhy, gateContextOf, nextStatusOf, partnerMayMove, prevStatusOf,
} from '@/lib/process';
import { HANDOFF_STATUSES } from '@/lib/board';
import { evaluateDocs, needsPreInstallCheck, type DocReq } from '@/lib/doc-rules';
import { bundledAsPdf, checkedFilesOf, preCheckBlocker } from '@/lib/preinstall-check';
import { parkingBlocker, parkingFilesOf, registerRejectOf } from '@/lib/parking-check';
import { ParkingCheckBlock } from './ParkingCheck';
import { NiceSubmitInfo, type NiceMailState } from './NiceSubmit';
import { needsCpoSeal } from '@/lib/cpo-seal';
import { DocDelete, DocFileActions, DocUpload, DownloadAll } from '@/components/DocFiles';
import { useAction } from '@/lib/use-action';
import { EditableFact } from './EditableFact';
import { DocReview } from './DocReview';
import { ReviewHistory } from './ReviewHistory';
import { PreInstall } from './PreInstall';
import { docCardTone, docState, RejectReason, ResubmitReason } from './parts';
import { Btn, Err, FIELD, GroupHead, Note, Tag, TEXT } from '@/components/ui';

// ── 계약 탭 ─────────────────────────────────────────────────────
/**
 * 서류를 세 묶음으로 가른다 — 접수 화면(components/IntakeForm)과 같은 말.
 *
 * 색 띠(3px 짧은 줄)는 걷어냈다(한백 지시 2026-08-25). 칸을 색으로 채우게 되면서 그 줄이
 * 같은 말을 한 번 더 하는 자리가 됐고, 5px 짜리 줄로는 애초에 무엇을 가리키는지 읽히지도
 * 않았다 — 묶음을 가르는 것은 여백과 글자다.
 */
const DOC_GROUPS: Array<{ req: DocReq; label: string; note?: string }> = [
  { req: 'm', label: '필수' },
  { req: 'c', label: '조건부', note: '해당되는 현장만' },
  { req: 'o', label: '선택', note: '있으면 함께' },
];

/**
 * 현장 정보 — 접수 때 받은 값을 그대로 보여준다.
 *
 * 예전에는 이 화면 어디에도 없었다. 협력사가 접수 때 적은 건축물유형·주차면수·수전방식·
 * 담당자 연락처·비고가 저장은 되는데 볼 자리가 없어서, 확인하려면 계약서 PDF 를 다시 열어야 했다.
 *
 * 고치는 자리는 아니다 — 값이 틀렸으면 서류가 정본이고, 고치는 일은 따로 만든다.
 */
type FactRow = {
  label: string;
  value: string | null;
  /** 고칠 수 있는 칸이면 — 보낼 칸 이름과, 눌러 넣을 후보 */
  edit?: {
    field: string;
    placeholder?: string;
    suggestions?: readonly string[];
    /** 단위가 붙어 보이는 칸 — 입력칸은 숫자만 연다 (「728면」 → 「728」) */
    editValue?: string;
    numeric?: boolean;
  };
};

function SiteFacts(
  { project, projectId, canEdit, lines, termsLocked }:
  {
    project: ProjectDetail['project']; projectId: string; canEdit: boolean;
    lines: ProjectDetail['lines']; termsLocked: boolean;
  }
) {
  /*
   * 두 묶음으로 가른다.
   *
   * ★아파트에 딸린 값과 계약에 딸린 값은 성질이 다르다.★ 건축물유형·주차면수·계약주체·
   * 현장 담당자는 그 아파트를 설명하고, 사업구분·수전방식·교체유형·대기번호는 이 계약을
   * 설명한다. 한 판에 열두 칸을 늘어놓으면 무엇을 보고 있는지 흐려진다.
   *
   * 기설치는 여기 없다 — 위 「기설치 조사」 구역이 정본이다. 두 곳에 적으면 갈린다.
   * 환경부 대기번호도 여기 없다 — 머리말로 올렸다(한백이 넣고 협력사가 본다).
   * 영업사·시공사도 여기 없다 — 머리말로 올렸다(진행현황 바로 위).
   */
  const apt: FactRow[] = [
    { label: '건축물유형', value: project.bldgType,
      edit: { field: 'bldgType', suggestions: BUILDING_TYPES } },
    /* 값에 「면」을 붙여 보여주고, 고칠 때는 숫자만 받는다 — 서버가 정수만 받는다 */
    { label: '총 주차면수', value: project.parkTotal === null ? null : `${project.parkTotal}면`,
      edit: {
        field: 'parkTotal', placeholder: '728', numeric: true,
        editValue: project.parkTotal === null ? '' : String(project.parkTotal),
      } },
    { label: '계약주체', value: project.contractParty,
      edit: { field: 'contractParty', suggestions: CONTRACT_PARTIES } },
    /* 계약주체의 대표자 — 사업자등록증·고유번호증에서 읽는다(한백 지시 2026-10-08, lib/rep-name) */
    { label: '대표자', value: project.repName, edit: { field: 'repName' } },
    { label: '현장 담당자', value: project.mgr, edit: { field: 'mgr' } },
    { label: '연락처', value: project.tel, edit: { field: 'tel', placeholder: '010-0000-0000' } },
    { label: '이메일', value: project.mail, edit: { field: 'mail' } },
  ];
  const biz: FactRow[] = [
    /*
     * 여기서는 읽기만 한다 — 같은 값을 한 화면에서 두 자리로 고치지 않는다(화면 규칙 5).
     *   현장관리번호 — 접수 번호 그 자체다. 어디서도 안 고친다.
     *   사업구분·수전방식 — ★머리말에서 고친다★ (한백 지시 2026-09-10). 단가 케이스의
     *     축이라 잠금·단가 해제가 붙고, 사업구분은 흐름까지 바꿔서 지금 서 있는 칸이 새
     *     흐름에 있는지도 본다(저장소 setProjectAxes). 그 판정을 한 자리에 모아 두려고
     *     머리말 하나만 고치는 자리를 갖는다.
     *   교체유형 — ★아직 고치는 자리가 없다.★ 같은 축인데 머리말에 안 서 있어서다.
     *     운영사를 고치면 여기도 따라 눕는다(normalizeRepl) — 그것만 자동이다.
     *   계약서 수령일·접수·확인 — 사람이 한 일의 기록이다. 각자 단추가 따로 있다.
     */
    { label: '현장관리번호', value: project.mgmtNo },
    { label: '사업구분', value: bizLabel(project.bizType) },
    { label: '수전방식', value: project.powerType },
    // 안 가르는 운영사는 괄호를 떼고 「자체투자」 — 다른 화면과 같은 함수를 본다(replLabel)
    { label: '교체유형', value: project.replType
      ? replLabel(project.cpo, project.replType)
      : project.bizType ? '라인별로 다름' : null },
    /*
     * 세 날짜가 순서대로 선다 — 계약서를 받은 날 · 협력사가 다 냈다고 누른 날 ·
     * 한백이 확인한 날. 한 칸에 뭉치면 「누가 언제 무엇을 했나」가 사라진다.
     * 이관 현장은 접수일과 확인일이 같은 값이다(노션에는 수령일만 있었다).
     */
    { label: '계약서 수령일', value: project.createdAt },
    /*
     * 보완요청을 받은 계약에서는 이 날짜가 「접수」가 아니라 「재검토 요청」이다
     * (한백 지시 2026-08-25) — 협력사가 누른 단추 이름과 같아야 한다.
     */
    { label: project.contractFixAskedAt ? '재검토 요청' : '계약서 접수', value: project.contractSubmittedAt },
    { label: '계약 확인', value: project.contractConfirmedAt },
  ];

  return (
    <section>
      <h2 className="mb-3 text-h3 font-black text-slate-900">현장 정보</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <FactGroup title="아파트" rows={apt} projectId={projectId} canEdit={canEdit} />
        <FactGroup title="사업·계약" rows={biz} projectId={projectId} canEdit={canEdit} />
      </div>

      {/*
        * ★묶음이 하나면 여기 두지 않는다★ (한백 지시 2026-10-07 「현장정보에 계약대수·계약연수는 없애」) — 상세 머리
        * (DetailView)에 같은 값이 있고 거기서 바로 고친다(같은 값을 두 번 두지 않는다, 화면 규칙 5).
        * 남는 것은 머리가 할 수 없는 일 셋이다: 대수가 아직 없는 현장에 넣기(0 묶음 — 머리는 「넣는 자리는 계약 탭」),
        * 조건이 다른 묶음마다 고치기(2 묶음 이상 — 머리는 합계만 보인다), ★겸용인데 묶음이 하나인 현장에 다른 수전의
        * 묶음 달기★(2026-10-29 — 이 구역이 없으면 그 현장은 한전불입·모자분리로 나눌 길이 없다. 수전방식을 겸용으로 바꾼
        * 직후나, 나눠 둔 묶음 하나를 뗀 뒤가 그렇다).
        */}
      {canEdit && (lines.length !== 1 || project.powerType === '한전불입+모자분리') && (
        <ContractLineFacts projectId={projectId} project={project} lines={lines} termsLocked={termsLocked} />
      )}

      {project.note && (
        <p className="mt-3 rounded-box border border-slate-200 px-4 py-3 text-base leading-relaxed text-slate-700">
          <b className="mr-2 text-tiny font-bold text-slate-400">비고</b>
          {project.note}
        </p>
      )}
    </section>
  );
}

/**
 * 현장 정보 한 묶음 — 값이 없는 칸도 자리를 지킨다. 비어 있는 것이 보이는 것도 정보다.
 * 줄마다 한 칸이던 것을 두 칸씩 접었다 — 열두 값에 상자가 화면 반을 먹었다(한백 지적).
 */
/**
 * 계약대수 — 대수·연수를 적고 고치는 자리. ★한백만 본다★.
 *
 * ★왜 「라인」인가★ 한 현장의 대수는 ★계약 조건이 같은 묶음★으로 나뉜다 — 연수·수전방식·
 * 교체유형이 갈리면 붙는 단가가 달라서다(7년 3대 모자분리 + 10년 2대 한전불입). 그래서
 * 대수는 현장에 한 수가 아니라 묶음마다 한 수다. 162건 중 160건은 묶음이 하나라 사실상
 * 「이 현장 계약대수」와 같은 말이고, 그때는 제목도 그렇게 부른다 — 「계약 라인」이라는
 * 말은 묶음이 둘 이상일 때만 뜻이 있다(한백 물음 2026-09-17 「계약라인은 뭐지」).
 *
 * ★0개인 현장이 있다★ — 접수가 대수 없이 통과하기 때문이다(checkDraft 는 「현장 상세에서
 * 채웁니다」로 넘긴다). 그 약속을 지키는 자리가 여기다. 예전에는 빈 상자만 떠서 무엇을
 * 해야 하는지 알 수 없었다(한백 지적 2026-09-17 — 대수가 없어 단가도 기성도 못 서는
 * 현장이 생겼다).
 *
 * ★지급조건이 확정되면 잠긴다★ — 대수는 지급·기성 계획의 곱하는 수다.
 */
function ContractLineFacts(
  { projectId, project, lines, termsLocked }:
  {
    projectId: string;
    project: ProjectDetail['project'];
    lines: ProjectDetail['lines'];
    termsLocked: boolean;
  }
) {
  const many = lines.length > 1;
  /* 겸용 현장은 묶음이 하나여도 그 묶음의 수전을 보인다 — 「겸용인데 한 수전뿐」이 눈에 띄어야 나머지를 단다 */
  const labelled = many || project.powerType === '한전불입+모자분리';
  return (
    <section className="mt-4">
      <div className="mb-1.5">
        <GroupHead title="계약대수" meta={many ? `조건이 다른 ${lines.length}묶음` : undefined} />
      </div>
      <div className="rounded-box border border-slate-200 px-3.5 py-2.5">
        {/* 잠김 안내 문장은 걷었다(한백 지시 2026-10-07) — 잠긴 칸은 「수정」이 안 서는 것으로 말한다(규칙 2) */}
        {lines.length === 0 ? (
          /*
           * 빈 자리에 할 일을 둔다 — 「없음」만 적으면 접수 때 본 「현장 상세에서 채웁니다」가
           * 어디를 말하는지 알 수 없다(화면 규칙 6: 빈 값도 자리를 지킨다).
           */
          <NewLine projectId={projectId} project={project} locked={termsLocked} empty />
        ) : (
          <div className="flex flex-col gap-1">
            {lines.map((l, i) => (
              <dl
                key={l.id}
                className="grid grid-cols-1 gap-x-5 gap-y-1 border-t border-slate-100 pt-1.5 first:border-0 first:pt-0 sm:grid-cols-2"
              >
                {labelled && (
                  <p className="col-span-full flex items-baseline gap-2 text-micro font-bold text-slate-400">
                    {i + 1}번째 묶음
                    {[l.replType && replLabel(project.cpo, l.replType), l.powerType]
                      .filter(Boolean).length > 0 && (
                      <span className="font-semibold text-slate-400">
                        {[l.replType && replLabel(project.cpo, l.replType), l.powerType]
                          .filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </p>
                )}
                <EditableFact
                  row
                  label="계약대수"
                  value={`${l.qty}대`}
                  editValue={String(l.qty)}
                  numeric
                  canEdit={!termsLocked}
                  url={`/api/projects/${projectId}/lines/${l.id}`}
                  field="qty"
                  placeholder="5"
                />
                {/* 연수를 고치면 단가 지정이 풀린다 — 축이 바뀌면 케이스도 다시 고른다(저장소) */}
                <EditableFact
                  row
                  label="계약연수"
                  value={`${l.termYears}년`}
                  editValue={String(l.termYears)}
                  numeric
                  canEdit={!termsLocked}
                  url={`/api/projects/${projectId}/lines/${l.id}`}
                  field="termYears"
                  suggestions={TERM_YEARS.map(String)}
                />
                {/* 뗄 수 있는 것은 단가가 안 붙은 묶음뿐 — 붙었으면 저장소가 이유를 말한다 */}
                {!termsLocked && (
                  <div className="col-span-full flex">
                    <DropLine projectId={projectId} lineId={l.id} />
                  </div>
                )}
              </dl>
            ))}
            {!termsLocked && (
              <div className="border-t border-slate-100 pt-1.5">
                <NewLine projectId={projectId} project={project} locked={termsLocked} />
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * 묶음 하나를 새로 단다.
 *
 * 축(수전방식·교체유형)은 묻지 않는다 — 안 적으면 현장 값을 따른다(저장소). 묶음이 하나인
 * 현장에서 같은 값을 두 번 묻지 않기 위해서다.
 *
 * ★겸용(한전불입+모자분리) 현장만 수전방식을 묻는다★ (2026-10-29) — 라인은 한 수전이고 단가가 수전별로 갈린다. 예전에는
 * 묻지 않아 새 묶음에 「한전불입+모자분리」가 들어가 맞는 단가 케이스가 없었다. 저장소도 고르지 않으면 거절한다.
 */
function NewLine(
  { projectId, project, locked, empty = false }:
  { projectId: string; project: ProjectDetail['project']; locked: boolean; empty?: boolean }
) {
  const { busy, error, run } = useAction();
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState('');
  const [term, setTerm] = useState('10');
  const mixed = project.powerType === '한전불입+모자분리';
  const [power, setPower] = useState<'' | '한전불입' | '모자분리'>('');

  const save = async () => {
    const ok = await run({
      url: `/api/projects/${projectId}/lines`,
      method: 'POST',
      body: { qty: Number(qty), termYears: Number(term), ...(mixed ? { powerType: power } : {}) },
      fail: '계약대수를 넣지 못했습니다.',
    });
    if (ok) { setOpen(false); setQty(''); setPower(''); }
  };

  if (locked) return null;

  if (!open) {
    return (
      <div className="flex flex-wrap items-baseline gap-2">
        {empty && (
          <span className="text-small font-semibold text-slate-300">
            대수를 아직 안 적었습니다
          </span>
        )}
        <Btn size="sm" kind="quiet" onClick={() => setOpen(true)}>
          {empty ? '계약대수 넣기' : '묶음 더하기'}
        </Btn>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 py-1">
      <label className="flex items-center gap-1.5 text-tiny font-bold text-slate-400">
        대수
        <input
          value={qty}
          onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))}
          autoFocus
          inputMode="numeric"
          placeholder="5"
          className={`${FIELD} w-20`}
        />
      </label>
      <label className="flex items-center gap-1.5 text-tiny font-bold text-slate-400">
        연수
        <select value={term} onChange={(e) => setTerm(e.target.value)} className={`${FIELD} w-24`}>
          {TERM_YEARS.map((y) => <option key={y} value={y}>{y}년</option>)}
        </select>
      </label>
      {mixed && (
        <label className="flex items-center gap-1.5 text-tiny font-bold text-slate-400">
          수전방식
          <select value={power} onChange={(e) => setPower(e.target.value as typeof power)} className={`${FIELD} w-28`}>
            <option value="">고르세요</option>
            <option value="한전불입">한전불입</option>
            <option value="모자분리">모자분리</option>
          </select>
        </label>
      )}
      {/* 축은 현장 값을 따른다 — 무엇이 붙는지 그 자리에 적는다(겸용의 수전은 위에서 고른다) */}
      <span className="text-micro font-semibold text-slate-400">
        {[mixed ? null : project.powerType, project.replType && replLabel(project.cpo, project.replType)]
          .filter(Boolean).join(' · ') || '축은 현장 값을 따릅니다'}
      </span>
      <Btn size="sm" busy={busy} busyLabel="넣는 중…" disabled={!qty || (mixed && !power)} onClick={() => void save()}>
        {mixed && !power ? '수전방식 미지정 — 넣기 불가' : '넣기'}
      </Btn>
      <Btn size="sm" kind="quiet" disabled={busy} onClick={() => { setOpen(false); setQty(''); setPower(''); }}>
        취소
      </Btn>
      <Err>{error}</Err>
    </div>
  );
}

/** 묶음 떼기 — 단가가 붙었으면 저장소가 이유를 말한다(그때는 단가를 먼저 푼다) */
function DropLine({ projectId, lineId }: { projectId: string; lineId: string }) {
  const { busy, error, run } = useAction();
  return (
    <div className="ml-auto flex items-center gap-1.5">
      <Err>{error}</Err>
      <Btn
        size="sm"
        kind="quiet"
        busy={busy}
        busyLabel="떼는 중…"
        onClick={() => void run({
          url: `/api/projects/${projectId}/lines/${lineId}`,
          method: 'DELETE',
          fail: '묶음을 떼지 못했습니다.',
        })}
      >
        이 묶음 떼기
      </Btn>
    </div>
  );
}

function FactGroup(
  { title, rows, projectId, canEdit }:
  { title: string; rows: FactRow[]; projectId: string; canEdit: boolean }
) {
  return (
    <div className="rounded-box border border-slate-200 px-3.5 py-2.5">
      <p className="mb-1.5 text-tiny font-black tracking-[0.06em] text-slate-500">{title}</p>
      <dl className="grid grid-cols-1 gap-x-5 gap-y-1 sm:grid-cols-2">
        {rows.map((r) => (r.edit ? (
          <EditableFact
            key={r.label}
            row
            label={r.label}
            value={r.value}
            canEdit={canEdit}
            url={`/api/projects/${projectId}/facts`}
            field={r.edit.field}
            placeholder={r.edit.placeholder}
            suggestions={r.edit.suggestions ? [...r.edit.suggestions] : []}
            editValue={r.edit.editValue}
            numeric={r.edit.numeric}
          />
        ) : (
          <div key={r.label} className="flex items-baseline gap-2">
            <dt className="w-20 shrink-0 text-tiny font-bold text-slate-400">{r.label}</dt>
            <dd className={`min-w-0 break-keep text-small font-semibold ${r.value ? 'text-slate-800' : 'text-slate-300'}`}>
              {r.value ?? '—'}
            </dd>
          </div>
        )))}
      </dl>
    </div>
  );
}

export function IntakeTab({
  project, evaluated, byKind, contract, projectId, siteName, canReview, canSubmit, canEditDocs,
  canFillEmpty = false, knownOrgs, status, process, lines, preinstallCheck = null, parkingCheck = null, niceMail = null,
}: {
  /** 나이스인프라 현장 · 한백 관리자에게만 — 계약서 초안 메일(components/project/NiceSubmit) */
  niceMail?: NiceMailState | null;
  /** 기설치 이력 엑셀 ↔ 증빙의 마지막 대조 — 기설치 조사 구역이 그린다 */
  preinstallCheck?: ProjectDetail['preinstallCheck'];
  /** 건축물대장 대조(건축물대장·결과서·신청서)의 마지막 결과 — 서류 묶음 밑에 선다 */
  parkingCheck?: ProjectDetail['parkingCheck'];
  knownOrgs: string[];
  project: ProjectDetail['project'];
  evaluated: ReturnType<typeof evaluateDocs>;
  byKind: Map<string, ProjectDocument>;
  /** 계약 판정 — 서버가 한 것을 그대로 쓴다(lib/stage.ts contractStateOf) */
  contract: ContractState;
  projectId: string;
  siteName: string;
  canReview: boolean;
  /** 계약서 접수를 누를 수 있는가 — 내는 쪽(협력사·한백) */
  canSubmit: boolean;
  /**
   * 계약 서류를 올리고 뺄 수 있는가 — ★운영사에 낸 뒤로 협력사는 못 바꾼다★
   * (한백 지시 2026-08-29). 한백은 그 뒤에도 바꾼다: 운영사가 반려해 다시 내는 길이 있어야 한다.
   * 판정은 lib/process 의 canChangeContractDocs 한 곳이고 저장소도 같은 것을 본다.
   */
  canEditDocs: boolean;
  /**
   * 빈 칸에는 올릴 수 있는가 — 잠긴 뒤(canEditDocs=false)에도 파일 0장인 칸은 채운다
   * (한백 지시 2026-09-03). 잠금의 근거가 「낸 서류가 정본」인데 빈 칸은 낸 것이 없다.
   * 판정은 canChangeContractDocs(slotEmpty=true) — 저장소도 같은 것을 본다.
   */
  canFillEmpty?: boolean;
  /** 지금 서 있는 진행 단계 — 계약완료면 여기서 다음 걸음을 민다 */
  status: ProcessStatus;
  /** 공정 값 — 다음 걸음의 조건(기후부 승인의 환경부 승인일)이 찼는지 게이트에 묻는다 */
  process: ProjectDetail['process'];
  /** 설치 기수를 센다 — 나이스 제출 정보(NiceSubmitInfo)가 쓴다 */
  lines: ProjectDetail['lines'];
}) {
  /*
   * 「서류」 옆에 붙는 필수 수 — ★화면에 보이는 카드로 센다.★
   *
   * contract.satisfied 를 쓰지 않는다. 그쪽은 기설치 서류까지 넣어 세는데 그 서류는 위
   * 「기설치 조사」 구역에서 다뤄 이 구역에 카드가 없다 — 그 수를 여기 적으면 세어지는
   * 칸과 보이는 칸이 어긋나서, 다 채운 것처럼 보이는데 접수가 막히거나 그 반대가 된다.
   */
  /*
   * 확인 뒤의 다음 걸음 — 계약완료에서 계약서 제출로.
   *
   * 미는 자리가 보드 카드뿐이었다(한백 지시 2026-08-26). 상세에서 서류를 열여섯 칸 보고
   * 확인을 누른 사람이 그 걸음을 하려고 보드로 돌아가야 했다. 시공 탭에도 없다 —
   * 그 두 칸은 ★계약 국면★이라 시공 스테퍼가 행위신고부터 그린다(ConstructionTab).
   *
   * ★계약 국면의 칸에서 민다 — 계약완료 · 계약서 제출 · 기후부 승인★ (한백 지시 2026-09-22
   * 「운영사 계약서 제출 단계에 있는 현장에 행위신고로 넘기기 버튼 추가해줘」 · 2026-11-17 기후부 승인 칸이 사이에 섰다).
   *
   * 그 둘은 시공 스테퍼가 그리지 않는 칸이다(ConstructionTab 은 행위신고부터 그린다) —
   * 그래서 「두 자리에서 민다」가 아니다. 운영사가 승인을 알려 오면 그 소식을 듣는 사람은
   * 계약 보드를 보고 있는데, 앞으로 가려면 시공 탭을 따로 열어야 했다. 그 앞(접수·검토)은
   * 확인이 먼저라 여기 없고, 행위신고부터는 시공 탭 스테퍼가 민다(화면 규칙 5).
   * ★이웃 칸은 nextStatusOf 에게 묻는다 — 색인에 ±1 을 하지 않는다.★ PROCESS_STATUSES 는
   * 흐름 ★하나★가 아니라 모든 칸의 목록이고, 현장마다 지나는 칸이 다르다(stepsOf — 기설치
   * 연동은 충전기 발주·수령을 안 지난다). 색인 산술은 그 갈래도, 반려로만 들어가는 칸
   * (BRANCH_ONLY 준공보완)도 못 본다. 지금은 계약완료 다음이 모든 흐름에서 같아 우연히
   * 맞지만, 그 사이에 칸이 하나 생기거나 어느 흐름이 이 자리를 건너뛰면 조용히 틀린 칸을
   * 가리킨다 — 시공 탭은 이미 nextStatusOf 로 묻는다(ConstructionTab).
   */
  const gate = gateContextOf(project);
  const pushesFrom = (st: ProcessStatus | null) =>
    st !== null && (st === '계약완료' || HANDOFF_STATUSES.includes(st));
  const nextStep = pushesFrom(status) ? nextStatusOf(status, gate) : null;
  /*
   * 다음 칸의 조건이 안 찼으면 단추에 그 까닭을 적는다(화면 규칙 3) — 「기후부 승인」은 환경부 승인일이 있어야 선다.
   * 승인일을 적으면 저장소가 그 자리에서 옮기므로(store/process followApproval) 이 단추는 보통 흐린 채로 사라진다:
   * 눌리는 것은 승인일이 먼저 적혀 있던 현장뿐이다(계약완료에서 적었거나 계약이 다시 열렸던 현장).
   */
  const nextEntry = nextStep ? canEnter(nextStep, process, gate) : null;
  const nextBlocked = nextEntry && !nextEntry.ok ? nextEntry.blockedBy : null;
  /*
   * ★협력사도 미는 걸음 하나 — 「기후부 승인 → 행위신고」★ (한백 지시 2026-11-19 「기후부 승인에 있는 것들은 협력사들도
   * 행위신고로 넘길게 있게 해줘」 · lib/process partnerMayMove). 이 상세를 여는 협력사는 그 현장의 협력사다(접근이 이미 걸렀다) —
   * 손(canSubmit = 열람 전용이 아님)만 본다. 되돌리기는 한백이라 backStep 은 그대로 한백의 것이다.
   */
  const partnerPush = !canReview && canSubmit && nextStep !== null && partnerMayMove(status, nextStep);

  /*
   * ★밀었으면 되돌릴 자리도 같이 둔다★ (한백 지적 2026-09-01, 화면 규칙 7).
   *
   * 이 탭에는 앞으로 미는 단추만 있었다 — 「계약서 제출 로 넘기기 →」. 잘못 밀면
   * 되돌릴 길이 이 화면에 없어서, 「확인 취소」를 눌러 ★계약검토까지★ 내려갔다가 다시
   * 확인하는 수밖에 없었다(한 걸음 되돌리려고 두 걸음을 무른다). 되돌리는 자리는 시공
   * 탭에 있었는데, 계약 보드를 보고 있는 사람이 시공 탭을 열어 볼 이유가 없다.
   *
   * ★이 탭이 밀어 들어간 칸마다 선다 — 앞 칸이 미는 자리(pushesFrom)면 되돌린다★ (한백 지적 2026-10-30
   * 「운영사 계약제출에서 행위신고 넘어갔다가 취소하면 … 계약검토로 넘어가네」). 되돌리기를 「계약서 제출일
   * 때」로 따로 적어 두었더니, 2026-09-22 에 「행위신고 로 넘기기」를 더할 때 행위신고에서 되돌리는 자리가 같이
   * 안 생겨 위와 같은 일이 그 칸에서 다시 났다 — 남은 「취소」가 확인 취소뿐이었다. 확인 취소는 공정 칸을 그대로
   * 둔다(착공 뒤 서류를 고치게 계약을 다시 여는 단추라 공정을 지우면 안 된다) — 그래서 다시 확인하면 행위신고로
   * 돌아갔다. 미는 자리에서 끌어내므로 미는 칸이 늘면 되돌리기도 같이 는다. 그 뒤 칸은 이 탭이 밀지 않으니 시공
   * 탭 스테퍼가 밀고 되돌린다(화면 규칙 5).
   */
  /*
   * ★「기후부 승인」에서는 이 단추를 세우지 않는다★ (2026-11-17) — 그 칸에서 되돌리는 것은 승인 취소이고(저장소가 승인일을
   * 같이 지운다), 그 자리는 머리말의 승인일 옆 「승인 취소」다: 협력사에게 취소 알림이 가는 일이라 되묻고 무른다.
   * 같은 걸음을 두 자리에 두면 되묻는 쪽과 안 묻는 쪽이 갈린다(화면 규칙 5).
   */
  const prevStep = prevStatusOf(status, gate);
  const backStep = pushesFrom(prevStep) && status !== APPROVED_STATUS ? prevStep : null;

  const requiredHere = evaluated.filter((d) => d.req === 'm' && !d.preinstall);
  const requiredDone = requiredHere.filter((d) => {
    const st = byKind.get(d.key)?.status;
    return st === 'uploaded' || st === 'approved';
  }).length;
  /*
   * 「미충족」은 ★안 낸 것★을 말한다 — 반려는 칸이 차 있고, 그것은 위 반려 띠가 말한다.
   * 둘을 한 태그로 묶으면 반려 하나에 「미충족」과 「반려 1건」이 같이 떠서 무엇을 해야
   * 하는지 흐려진다.
   *
   * 확인된 뒤에는 띄우지 않는다. 이관 현장은 서류가 콘솔에 없는 채로 확인된 상태라
   * (lib/stage docsOutsideConsole) 이 태그가 영구히 붙어 있게 된다 — 끝난 계약에
   * 「모자란다」고 적는 것은 할 일이 아니라 잡음이다.
   */
  const requiredMissing =
    project.contractConfirmedAt === null &&
    requiredHere.some((d) => (byKind.get(d.key)?.status ?? 'none') === 'none');

  /*
   * 「누락 서류 보완요청」이 겨냥하는 칸 — 필수인데 ★파일이 없는★ 칸이다.
   *
   * 기설치 서류(설치이력·증빙)도 센다 — 화면 구역이 다른 것과 필수 여부는 별개다.
   * 판정 규칙은 저장소와 같다(lib/data/assemble.ts missingRequiredDocs) — 목록을 보내지
   * 않고 서버가 다시 세므로 「단추는 눌리는데 저장이 거절되는」 일이 없다.
   */
  const missing = evaluated.filter((d) => d.req === 'm' && !byKind.get(d.key)?.blobUrl);
  /* 서류 묶음 — 보이는 것만 센다(빈 묶음을 건너뛰면 1·3 으로 튄다). 건축물대장 대조가 그다음 번호를 받는다 */
  const shownGroups = DOC_GROUPS.filter((g) => evaluated.some((d) => d.req === g.req && !d.preinstall));
  /* 건축물대장 대조가 보는 네 칸(건축물대장·결과서·신청서·계약서)의 지금 파일 — 지난 대조와 견준다 */
  const parkingFiles = parkingFilesOf([...byKind.values()]);
  /* 대조가 열람용이나 오래된 발급일을 짚었으면 건축물대장 칸의 반려가 그 사유를 들고 연다(기설치의 직인 없음과 같다) */
  const registerReject = registerRejectOf(parkingCheck, parkingFiles, project.createdAt);
  /* 지금 서 있는 보완요청 — 파일 없이 반려로 세워진 칸 (되돌릴 수 있어야 한다) */
  const asked = evaluated.filter((d) => {
    const doc = byKind.get(d.key);
    return doc?.status === 'rejected' && !doc.blobUrl;
  });

  /* 띠가 세는 것 — 사유는 카드가 적는다(RejectReason). 여기서는 건수와 이름만 쓴다 */
  const rejected = evaluated
    .map((d) => ({ key: d.key, label: d.label, doc: byKind.get(d.key) }))
    .filter((x) => x.doc?.status === 'rejected')
    .map((x) => ({ key: x.key, label: x.label, reason: x.doc!.rejectReason }));

  return (
    <div className="flex flex-col gap-7">
      {/*
        * 끝난 일은 맨 위에서 말한다 (한백 지시 2026-08-25). 서류 열여섯 칸을 지나 맨 아래에
        * 두면 「이 계약이 어디까지 갔나」를 알려고 화면을 끝까지 내려야 했다.
        *
        * ★올라오는 것은 상태뿐이고 단추는 서류 아래에 남는다.★ 「접수하기」·「계약 확인
        * 완료」는 서류를 보고 누르는 것이고, 막힐 때 그 이유를 단추 이름에 적는다
        * (화면 규칙 3) — 그 이름이 가리키는 서류에서 멀어지면 무엇을 말하는지 알 수 없다.
        */}
      <ContractStatus
        projectId={projectId}
        submittedAt={project.contractSubmittedAt}
        confirmedAt={project.contractConfirmedAt}
        fixAsked={project.contractFixAskedAt !== null}
        canSubmit={canSubmit}
        canReview={canReview}
      />

      <SiteFacts
        project={project}
        projectId={projectId}
        canEdit={canReview}
        lines={lines}
        termsLocked={project.payoutTermsConfirmedAt !== null}
      />

      <PreInstall
        project={project}
        docs={evaluated.filter((d) => d.preinstall)}
        byKind={byKind}
        siteName={siteName}
        canReview={canReview}
        canRemove={canEditDocs}
        /*
         * 올리기 단추도 같은 판정을 따른다 — 서류 구역과 같은 잠금이다(반박 검토 2026-09-05,
         * 감사 M15). 안 넘기면 착공 뒤 협력사에게 눌리지 않는 「다시 업로드」가 서 있다.
         */
        canEditDocs={canEditDocs}
        canFillEmpty={canFillEmpty}
        check={preinstallCheck}
      />

      <section>
        {/*
          ★받는 단추를 제목 옆에 붙인다★ (한백 지시 2026-08-31). 오른쪽 끝으로 밀어 두었더니
          넓은 화면에서 제목과 단추가 양쪽 끝에 떨어져, 「무엇을 받는 것인가」를 눈이 가로질러
          이어야 했다. 구역 이름 옆이 그 구역에 대고 하는 일의 자리다.
          (같은 지적이 앞서 시공 탭의 서류 줄에도 있었다 — construction/rows 의 머리말)
        */}
        <div className="mb-3 flex flex-wrap items-baseline gap-x-2.5 gap-y-1.5">
          <h2 className={TEXT.section}>서류</h2>
          {/*
            * 필수 수와 막는 태그는 「1 필수」 묶음 머리로 옮겼다(2026-10-07 — 기설치 조사와 같은 꼴). 막는 말은 막힌
            * 자리에 있어야 한다(한백 지시 2026-08-25) — 그 자리가 이제 필수 묶음이다.
            */}
          {/* 테두리 있는 단추는 baseline 에서 조금 내려앉는다 — 글자 줄이 아니라 가운데에 맞춘다 */}
          <span className="self-center">
            <DownloadAll
              docs={evaluated.map((d) => byKind.get(d.key)).filter((d): d is ProjectDocument => Boolean(d))}
              siteName={siteName}
              labelOf={(kind) => evaluated.find((d) => d.key === kind)?.label ?? reviewKindLabel(kind)}
            />
          </span>
        </div>

        {/*
          * 잠긴 이유는 한 번만 적는다 — 칸마다 「못 바꿉니다」를 달면 열여섯 번 같은 말을
          * 하게 된다. 단추가 사라진 자리의 까닭을 여기서 말하고, 대신 무엇을 하라는 것까지
          * 적는다(화면 규칙 3). 쓸 수 있는 사람인데 못 바꾸는 경우만이다 — 열람 전용은
          * 애초에 바꿀 것이 없어서 이 말이 오해가 된다.
          */}
        {canSubmit && !canEditDocs && (
          <Note tone="mute" className="mb-3">
            {contractDocsLockedWhy(status)}
          </Note>
        )}

        {/*
          * ★반려는 한 색이다 — 주황★ (한백 지시 2026-09-04 「반려 사유 UXUI 를 일원화」).
          * 이 띠만 stop(빨강)이고 카드는 amber 라, 같은 반려를 화면이 두 색으로 말했다.
          * 빨강 배경은 되돌릴 수 없는 것을 확정할 때만이다(화면 규칙 12) — 반려는
          * 되돌릴 수 있고 사람이 봐야 하는 것이라 노랑이 맞다.
          *
          * 띠는 ★요약과 되돌리는 자리★만 맡는다 — 사유 목록은 걷었다. 같은 문장이 띠와
          * 카드에 두 번 적혀 있었고(화면 규칙 5), 칸 이름만 있는 목록은 그 칸을 찾아
          * 내려가게 할 뿐이다. 무엇이 반려됐는지는 카드가 주황으로 스스로 말한다.
          */}
        {rejected.length > 0 && (
          <Note tone="warn" className="mb-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p className="font-black">
                {/*
                  * 협력사에게 할 일을 말한다 — ★실제로 올릴 수 있는가★(canEditDocs)로 가른다,
                  * 단계로 가르지 않는다(한백 지시 2026-09-05 + 반박 검토). 단계로 갈랐더니
                  * 착공 뒤 반려된 채 단계를 되돌린 현장에서 「다시 올려주세요」가 뜨는데 단추가
                  * 없었다. 올릴 수 있으면 올리라고, 없으면 한백에 보내라고 — 판정과 말이 하나다.
                  * 한백(관리자·열람 전용)에게는 아무 지시도 안 적는다 — 협력사의 할 일이다.
                  */}
                반려 {rejected.length}건
                {!canSubmit || canReview
                  ? ''
                  : canEditDocs
                    ? ' — 사유를 보고 다시 올려주세요'
                    : ' — 고친 서류는 한백에 보내주세요. 한백이 올립니다'}
              </p>
              <p className="text-small text-amber-800">{rejected.map((d) => d.label).join(' · ')}</p>
              {/*
                * 보완요청을 되돌리는 자리 — 그 상태가 적힌 자리 옆, 반대쪽 끝이다
                * (화면 규칙 7·8). 파일이 올라온 반려는 칸마다 「반려 해제」가 있고,
                * 파일 없이 세운 칸은 여기서 한 번에 되돌린다.
                */}
              {canReview && asked.length > 0 && (
                <span className="ml-auto">
                  <AskMissingDocs projectId={projectId} labels={[]} standing={asked.length} />
                </span>
              )}
            </div>
          </Note>
        )}

        {/*
          * 16칸을 한 판에 늘어놓지 않는다.
          *
          * 필수만 계약을 막는다. 한 그리드에 다 펴놓으면 무엇이 막고 있는지 배지를 하나씩
          * 읽어야 알 수 있어서, 막는 것과 아닌 것을 자리로 가른다 — 접수 화면과 같은 문법이다.
          */}
        {/*
          * ★기설치 조사와 같은 꼴이다★ (한백 지시 2026-10-07 「기설치 조사에서 한 것처럼 서류 부분도」) — 묶음마다
          * 번호 붙은 머리(ui GroupHead), 묶음 사이는 얇은 선 하나(규칙 1).
          */}
        <div className="flex flex-col gap-4">
          {/* 번호는 보이는 묶음으로 센다 — 빈 묶음을 건너뛰면 1·3 으로 튄다 */}
          {shownGroups.map((g, gi) => {
            // 기설치 서류는 위 「기설치 조사」 구역에서 다룬다
            const list = evaluated.filter((d) => d.req === g.req && !d.preinstall);
            const done = list.filter((d) => {
              const st = byKind.get(d.key)?.status;
              return st === 'uploaded' || st === 'approved';
            }).length;

            return (
              <div key={g.req} className={gi > 0 ? 'border-t border-slate-100 pt-3' : ''}>
                {/*
                  * 묶음 머리 — 글자 역할(ui GroupHead)을 쓴다(한백 지적 2026-10-07 「회색이라 잘 안 보인다」 —
                  * 11px · slate-500 이었다). 필수 묶음은 수와 「필수 서류 미충족」을 같이 단다 — 계약을 막는 것이 여기다.
                  */}
                <div className="mb-2">
                  <GroupHead
                    step={gi + 1}
                    title={g.label}
                    meta={g.req === 'm'
                      ? `${requiredDone}/${requiredHere.length}`
                      : [`${done}/${list.length}`, g.note ?? null].filter(Boolean).join(' · ')}
                  >
                    {g.req === 'm' && requiredMissing && <Tag tone="warn">필수 서류 미충족</Tag>}
                  </GroupHead>
                </div>

                {/* 칸을 넷으로 — 서류 하나가 손바닥만 하던 것을 줄인다(한백 지적) */}
                <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {list.map((d) => {
                    const doc = byKind.get(d.key);
                    const st = docState(doc, d.req);
                    const rejected = doc?.status === 'rejected';
                    const slotEmpty = !doc || doc.files.length === 0;
                    return (
                      <div
                        key={d.key}
                        /*
                         * 칸 전체를 물들인다 (한백 지시 2026-08-25). 왼쪽 3px 선만으로는 넷씩
                         * 늘어선 카드 사이에서 안 보였다 — 화면 규칙 1 의 층 순서도 배경색이
                         * 테두리보다 앞이다. 선과 배경을 같이 쓰지 않는다: 한 뜻에 장치 하나다.
                         *
                         *   초록 — 냈다            (더 볼 것 없다)
                         *   빨강 — 필수인데 안 냈다  (접수를 막는다)
                         *   주황 — 반려, 보완할 차례 (냈는데 문제가 있다)
                         *   하늘 — 보완하며 새로 올렸다 (이번 판에 한백이 볼 칸 — DocFile.resubmit, 한백 지시 2026-10-08)
                         *   무색 — 조건부·선택      (해당되는 현장만이라 색을 줄 이유가 없다)
                         *
                         * 옅은 색(50)으로 채운다. 화면 규칙 12 는 짙은 빨강을 되돌릴 수 없는 것을
                         * 확정하는 자리에만 두라고 한다 — 여기는 상태이고, 반려 확정 단추가
                         * 그 짙은 빨강을 쓴다. 톤은 components/ui.tsx 의 stop·warn·ok 와 같다.
                         */
                        /* relative — 끌어다 놓는 덮개가 이 칸을 덮는다(DocFiles 의 DocUpload) */
                        className={`relative flex flex-col rounded-box border p-2.5 ${docCardTone(doc, d.req)}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="break-keep text-small font-bold leading-snug text-slate-800">
                            {d.label}
                            {/* 확장자는 남긴다 — 무슨 형식으로 내야 하는지는 협력사가 알아야 한다 */}
                            {d.ext && (
                              <span className="ml-1.5 text-micro font-bold text-slate-400">{d.ext}</span>
                            )}
                          </p>
                          <span className={`shrink-0 text-micro font-black ${st.tone}`}>
                            {st.label}
                          </span>
                        </div>

                        {/*
                          * 올린 사람 이름은 적지 않는다 — 회사마다 계정이 하나라 이름이 늘 같다.
                          * 여러 장이면 마지막으로 올린 날이다(파일마다의 날짜는 두지 않는다 —
                          * 칸 넷이 늘어선 화면에서 줄마다 날짜가 붙으면 이름을 읽을 자리가 없다).
                          */}
                        {doc?.uploadedAt && (
                          <p className="mt-1 text-tiny text-slate-400">{doc.uploadedAt}</p>
                        )}

                        {doc?.rejectReason && <RejectReason>{doc.rejectReason}</RejectReason>}
                        <ResubmitReason doc={doc} />

                        {/*
                          * ★카드를 세 구역으로 나눈다★ (한백 지시 2026-08-25 — 조작 UI 가 엉망이었다).
                          *
                          *   사실     이름 · 상태 · 날짜 · 반려 사유
                          *   ─────    파일 목록 (한 줄에 한 장: 이름 · 받기 · 빼기)
                          *   ─────    조작 줄 (파일 추가 … 반려 · 삭제)
                          *
                          * 파일 목록이 조작 단추들과 같은 flex 줄에 있었다. 한 칸에 여러 장이
                          * 붙게 되면서(migrations/0021) 파일 이름·받기·빼기가 「파일 추가」·「반려」·
                          * 「삭제」와 한 줄에서 서로 밀었고, 카드마다 줄바꿈이 달라 높이가 튀었다.
                          *
                          * 구역은 얇은 선으로만 가른다 — 상자 안에 상자를 넣지 않는다(화면 규칙 1).
                          * 선 색은 반투명 먹으로: 카드 배경이 초록·빨강·주황·흰색 넷이라 어느 바탕에서도
                          * 같은 세기로 보인다.
                          *
                          * 조작 줄은 왼쪽이 자주 누르는 것(파일 추가), 오른쪽 끝이 되돌리기 어려운
                          * 것(반려·삭제)이다(화면 규칙 8). 사유를 받을 때는 반려가 줄을 통째로 쓴다.
                          */}
                        {doc && doc.files.length > 0 && (
                          <div className="mt-2 border-t border-slate-900/[0.07] pt-2">
                            <DocFileActions
                              doc={doc}
                              siteName={siteName}
                              label={d.label}
                              projectId={projectId}
                              canRemove={canEditDocs}
                            />
                          </div>
                        )}

                        {/*
                          * 조작 줄은 담을 것이 있을 때만 그린다 — 빈 줄에 선만 그으면 카드마다
                          * 쓸모없는 층이 하나 늘어난다(화면 규칙 1).
                          *
                          * ★선택 서류에도 올린다★ (한백 지시 2026-08-30). 그 묶음의 이름이
                          * 「선택 · 있으면 함께」인데 정작 올릴 자리를 안 줬다 — 「기타」 칸이
                          * 그래서 못 쓰는 칸이었다(규칙에 없는 서류가 오는 자리인데 받을 길이
                          * 없었다). 필수 판정은 req 가 하므로 여기에 올려도 접수 게이트는
                          * 그대로다 — 올릴 수 있는 것과 내야 하는 것은 다른 말이다.
                          */}
                        {(canEditDocs || (canFillEmpty && slotEmpty) || canReview) && (
                        <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-900/[0.07] pt-2">
                          {/*
                            * 잠긴 뒤에도 열리는 칸은 빈 칸 하나다(canFillEmpty) — 그것도 착공 전까지.
                            * 「반려된 칸」 예외를 하루 두었다가 걷었다(2026-09-05): 첫 장을 넣는 순간
                            * 예외가 사라져 두 장짜리 스캔이 반쪽으로 잠겼고(감사 M12), 한백이 착공
                            * 뒤에는 협력사 손을 아예 닫기로 했다. 그때 협력사의 할 일은 위 띠가 말한다.
                            */}
                          {(canEditDocs || (canFillEmpty && slotEmpty)) && (
                            <DocUpload
                              projectId={projectId}
                              kind={d.key}
                              rejected={rejected}
                              fileCount={doc?.files.length ?? 0}
                              single={!canEditDocs && canFillEmpty && slotEmpty}
                            />
                          )}
                          {/*
                            * 운영사 직인 — 현대엔지니어링·SK 계약서(한백 2026-10-07). 올라오면 저절로 읽고, 이 단추는
                            * 이미 있던 계약서와 다시 볼 것을 읽힌다. 꼬리표는 파일 줄에 선다(DocFiles).
                            */}
                          {canReview && d.key === 'contract' && needsCpoSeal(project.cpo) && doc && doc.files.length > 0 && (
                            <CpoSealButton projectId={projectId} files={doc.files} />
                          )}
                          {/* 남는 자리를 밀어 반려·삭제를 반대쪽 끝으로 보낸다 */}
                          <span className="flex-1" />
                          {/*
                            * ★안 낸 서류도 칸마다 반려한다★ (한백 지시 2026-09-03) — 검토 중에
                            * 특정 칸 하나를 짚어 돌려보내는 길이 묶음(누락 서류 N건 보완요청)
                            * 뿐이었다. 빈 칸의 반려는 「반려 취소」로 미제출로 돌아간다.
                            */}
                          {canReview && (
                            <DocReview
                              projectId={projectId}
                              kind={d.key}
                              status={doc?.status ?? 'none'}
                              hasFile={(doc?.files.length ?? 0) > 0}
                              suggest={d.key === 'bldgreg' ? registerReject : null}
                            />
                          )}
                          {/*
                            * 삭제는 한백만 — 협력사는 파일을 빼거나 다시 올린다.
                            * 반려(붉은 테두리 칩) 뒤 맨 끝에 회색 글자로 — 색과 모양으로 가른다.
                            */}
                          {canReview && doc && doc.status !== 'none' && (
                            <DocDelete
                              projectId={projectId}
                              kind={d.key}
                              label={d.label}
                              filename={doc.filename}
                              count={doc.files.length}
                            />
                          )}
                        </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {/*
            * ★건축물대장 대조는 서류 묶음 밑, 「계약 확인 완료」 바로 위다★ (한백 지시 2026-10-16) — 대조하는 것이 위의 서류
            * 칸 셋(건축물대장·결과서·신청서)이고, 막는 것이 그 밑의 단추다. 번호는 서류 묶음 다음이다.
            * 이관 현장은 서류가 콘솔 밖이라 대조하지 않는다(parkingBlocker 의 면제와 같다).
            */}
          {!contract.docsExempt && (
            <div className="border-t border-slate-100 pt-3">
              <ParkingCheckBlock
                projectId={projectId}
                check={parkingCheck}
                currentFiles={parkingFiles}
                receivedOn={project.createdAt}
                skipped={project.parkingCheckSkipped ?? null}
                canRun={canReview}
                step={shownGroups.length + 1}
              />
            </div>
          )}
        </div>

        {/*
          * 「영업비 지급조건 미달」을 여기 적지 않는다 (한백 지시 2026-08-25). 계약 탭이
          * 답할 질문은 「계약이 되나」이고 지급 조건은 그 질문이 아니다 — 서류 칸이 이미
          * 무엇이 없는지 말하고 있는데 그 아래 같은 서류 이름을 다시 적으면 두 번 말하는
          * 것이다(화면 규칙 5).
          *
          * 정보는 안 사라진다. 막는 자리인 지급관리가 그대로 적는다
          * (lib/settlement payoutPrerequisiteBlockersOf → PayoutWorkBoard).
          */}

        {/*
          * 두 단추가 순서대로 선다 — 내는 쪽이 접수하고, 한백이 확인한다.
          * 계약이 확인된 뒤에는 접수 단추를 두지 않는다(끝난 일을 되돌리는 자리는 확인 취소다).
          * 이미 끝낸 것은 단추를 두지 않는다 — 그 상태와 되돌리는 자리는 맨 위에 있다.
          */}
        {canSubmit
          && !project.contractConfirmedAt
          && !project.contractSubmittedAt
          /*
           * ★재검토 요청은 협력사만 누른다★ (한백 지시 2026-09-04 — 「나한테도 버튼이
           * 계약재검토 요청하기로 뜬다」).
           *
           * 보완요청을 한 것이 한백인데 그 화면에 「계약 재검토 요청하기」가 서면, 자기가
           * 돌려보낸 것을 자기에게 다시 봐 달라고 하는 단추가 된다. 보완 뒤 한백의 자리는
           * 둘뿐이다 — 계약 확인, 아니면 다시 반려(한백이 적은 흐름 그대로다).
           * 누른다 해도 바뀌는 것이 없다: 보완요청을 받은 계약은 접수 선언 없이도 이미
           * 계약보완 칸에 서 있고, 협력사가 요청을 눌러야 검토로 온다(lib/board).
           *
           * ★처음 모으는 중인 계약은 그대로 둔다★ — 거기서는 한백도 대신 낸다(위
           * SubmitContract 머리말, 이관 현장이 그것이다). 걷는 것은 재검토 쪽뿐이다.
           */
          && !(canReview && project.contractFixAskedAt !== null) && (
          <SubmitContract
            projectId={projectId}
            contract={contract}
            fixAsked={project.contractFixAskedAt !== null}
          />
        )}

        {/*
          * ★검토의 두 갈래를 한 줄에 나란히 둔다★ (한백 지시 2026-08-25).
          * 계약 확인이냐 보완요청이냐 — 서류를 다 보고 나서 고르는 것이 이 둘이고,
          * 아래위로 떨어져 있으면 한쪽만 보인다. 색으로 가른다: 확인은 주 단추(brand),
          * 보완요청은 붉은 테두리(kind="warn") — 배경 빨강은 확정에만 쓴다(화면 규칙 12).
          */}
        <div className="mt-4 flex flex-wrap items-start gap-2">
        {canReview && !project.contractConfirmedAt && (
          <ConfirmContract
            projectId={projectId}
            contract={contract}
            /* 저장소(confirmContract)와 같은 판정 — 화면이 열어 둔 단추를 서버가 거절하지 않게 */
            preBlock={preCheckBlocker({
              needed: needsPreInstallCheck(project.bizType) && !contract.docsExempt,
              check: preinstallCheck,
              currentFiles: checkedFilesOf([...byKind.values()]),
              bundled: bundledAsPdf([...byKind.values()]),
              skipped: Boolean(project.preCheckSkipped),
              cpo: project.cpo,
            }) ?? parkingBlocker({
              // 건축물대장 대조도 계약 확인의 조건이다(한백 결정 2026-10-16) — 저장소 confirmContract 와 같은 판정
              needed: !contract.docsExempt,
              check: parkingCheck,
              currentFiles: parkingFiles,
              receivedOn: project.createdAt,
              skipped: Boolean(project.parkingCheckSkipped),
            })}
          />
        )}

        {/*
          * 확인이 끝나면 같은 자리에서 다음 걸음을 민다(한백 지시 2026-08-26).
          *
          * 처음에는 맨 위 상태 줄에 붙였는데, 확인을 누르는 자리는 여기다 — 서류를 다
          * 보고 나서 판정하는 줄이고, 그 판정의 다음 걸음도 같은 자리에서 이어져야
          * 눈이 옮겨 다니지 않는다. 확인 단추가 사라지면 그 자리를 이 단추가 잇는다.
          */}
        {(canReview || partnerPush) && project.contractConfirmedAt && nextStep && (
          <AdvanceStage projectId={projectId} next={nextStep} blocked={nextBlocked} />
        )}

        {/* 되돌리는 것은 곁다리 동작이라 테두리 단추다 — 미는 것과 무게가 달라야 한다 */}
        {canReview && project.contractConfirmedAt && backStep && (
          <AdvanceStage projectId={projectId} next={backStep} back />
        )}

        {canReview
          && !project.contractConfirmedAt
          && asked.length === 0
          && missing.length > 0
          /*
           * 검토에 올라온 계약만 — 모으는 중인 계약(계약접수)에 걸면 협력사가 다 냈다고
           * 말하기도 전에 「안 냈다」고 반려하는 것이 된다. 저장소도 같은 값을 본다.
           */
          && (project.contractSubmittedAt !== null || project.contractFixAskedAt !== null) && (
          /*
           * ★노션 이관 현장도 대상이다★ (한백 지적 2026-08-25 — 단추가 안 보였다).
           * 처음에는 막아뒀다: 이관분은 서류가 콘솔에 0건이라(docsExempt) 「있을 수 없는
           * 증거를 요구하는 것」으로 봤다. 그런데 이관 140건이 전부 계약검토에 서 있고
           * (migrations/0019) 지금 보완요청이 필요한 것이 바로 그 현장들이다 —
           * 노션에 있는 서류를 콘솔로 받아오는 것이 이관의 방향이라, 요구할 수 있는 증거다.
           * 다만 무엇을 요구하는지는 상자에서 말한다.
           */
          <AskMissingDocs
            projectId={projectId}
            labels={missing.map((d) => d.label)}
            standing={0}
            docsExempt={contract.docsExempt}
          />
        )}
        </div>
      </section>

      {/*
        ★검수 이력은 맨 아래다★ (한백 지시 2026-09-01). 서류 머리말에 두었더니 매번 보는
        줄에 가끔 여는 것이 끼어 있었다 — 이 화면의 차례는 현장정보 → 기설치 → 서류 →
        판정이고, 지나온 자취는 그 뒤에 읽는 것이다.
        기설치 구역에 따로 두지 않는다: 기설치 조사·조사 반려도 이 한 목록에 들어간다
        (REVIEW_ACTIONS) — 왕복은 하나인데 목록이 둘이면 어느 것이 전부인지 알 수 없다.
      */}
      {/*
        ★나이스인프라에 낼 현장 정보★ (한백 지시 2026-09-04). 나이스는 계약서류와 별개로
        이 여덟 줄을 따로 받는다 — 그동안 사람이 화면 여기저기(현장정보·기설치·라인)에서
        긁어 손으로 옮겨 적었다. 콘솔이 아는 것은 채워 두고, 모르는 둘(설치위치·기타)만
        비워 둔다: 없는 값을 지어내면 그대로 복사돼 나간다.
      */}
      {project.cpo === '나이스인프라' && (
        <NiceSubmitInfo
          projectId={projectId}
          project={project}
          lines={lines}
          draftFiles={byKind.get('contractDraft')?.files.length ?? 0}
          mail={niceMail}
        />
      )}

      <section>
        <ReviewHistory
          projectId={project.id}
          labelOf={(kind) => evaluated.find((d) => d.key === kind)?.label ?? reviewKindLabel(kind)}
        />
      </section>

    </div>
  );
}

/**
 * 나이스인프라 제출용 현장 정보 — ★복사해서 그대로 보내는 글이다★ (한백 지시 2026-09-04).
 *
 * 화면이 아니라 ★붙여 넣을 글★이라 규칙이 다르다:
 *   · 빈 값에 「미지정」을 적지 않는다 — 그대로 복사돼 나간다. 비워 두고 사람이 채운다.
 *   · ★설치위치는 현장 머리말의 값이다★ (2026-09-30 칸이 생겼다 — 그전에는 「옥내/옥외」를
 *     박아 두고 손으로 지우게 했다). 우리 말(실내·실외)을 나이스 말(옥내·옥외)로 옮긴다.
 *     콘솔에 없는 값은 ★기타★ 하나다 — 현장마다 한 번 적고 마는 값이라 여기서 손으로 채운다.
 *   · 설치유형은 우리 낱말(환경부·자체투자)이 아니라 ★나이스가 쓰는 말(보조·투자)★로 적는다.
 *
 * 나이스 현장에서만 선다. 다른 운영사는 이 양식을 안 받는다.
 */
/** 설치위치를 나이스가 쓰는 말로 — 결과서와 같은 낱말이다 */
/**
 * 계약서 접수 — 내는 쪽이 누른다(그 현장의 협력사 · 한백).
 *
 * ★보완요청을 받은 뒤의 「재검토 요청」은 협력사만 누른다★ (한백 지시 2026-09-04) —
 * 세우고 감추는 판정은 부르는 쪽에 있다(위 canReview && contractFixAskedAt 주석).
 *
 * ★이 단추가 계약검토로 넘긴다★ (한백 지시 2026-08-24). 예전에는 필수 서류 칸이 차는
 * 순간 저절로 넘어갔는데, 그러면 협력사가 아직 고치는 중인 것이 한백의 검토 칸에 서고
 * 협력사에게는 「다 냈다」고 말할 자리가 없었다.
 *
 * 되돌릴 수 있다 — 잘못 눌렀거나 뺄 서류가 생기면 접수를 취소하고 다시 모은다.
 */
function SubmitContract({
  projectId,
  contract,
  fixAsked,
}: {
  projectId: string;
  contract: ContractState;
  /** 한백이 보완요청을 한 적이 있는가 — 그 뒤로 이것은 접수가 아니라 재검토 요청이다 */
  fixAsked: boolean;
}) {
  const { busy, error, run } = useAction();

  const send = () =>
    void run({
      url: `/api/projects/${projectId}/contract-submit`,
      body: { submitted: true },
      fail: '처리에 실패했습니다.',
    });

  /*
   * 막는 것을 단추 이름에 적는다 — 반려는 다시 올리면 풀리므로 여기서 막지 않는다.
   * ★세는 것과 막는 것이 같아야 한다★ — 예전에는 satisfied 로 세고 docsFilled 로 막아서
   * 「0건 남음 — 접수 불가」가 나왔다(2026-08-29 흐름 워크스루).
   */
  const missing = contract.filesMissing;
  /*
   * 보완요청을 받은 뒤부터는 「접수」가 아니라 「재검토 요청」이다 (한백 지시 2026-08-25).
   * 접수는 처음 서류를 모아 내는 일이고, 이것은 고친 것을 다시 봐 달라고 하는 일이다 —
   * 같은 이름을 쓰면 협력사에게 처음으로 되돌아간 것처럼 읽힌다.
   */
  const act = fixAsked ? '재검토 요청' : '접수';
  /*
   * 이관 현장은 서류 조건을 면제한다 — 필수 서류가 콘솔 밖에 있어서(한백이 나중에 채운다)
   * 여기서 막으면 한 칸을 고쳐 올린 협력사가 「다 고쳤다」고 말할 자리가 영영 없다
   * (한백 지시 2026-08-26). 서버도 같은 판정을 한다(pg-store submitContract).
   */
  const ready = contract.docsFilled || contract.docsExempt;
  return (
    <div className="mt-4 flex flex-col gap-1.5">
      <Btn
        disabled={!ready}
        busy={busy}
        busyLabel={`${act} 중…`}
        onClick={send}
        className="self-start"
      >
        {ready
          ? (fixAsked ? '계약 재검토 요청하기' : '계약서 접수하기')
          : `필수 서류 ${missing}건 남음 — ${act} 불가`}
      </Btn>
      <Err>{error}</Err>
    </div>
  );
}

/**
 * 끝난 계약 상태 — 화면 맨 위.
 *
 * 접수와 확인은 서류를 보고 누르는 일이라 단추는 서류 아래에 있다. 그러나 ★끝난 뒤에는
 * 그것이 상태★이고, 상태는 맨 위에서 말해야 한다 — 열여섯 칸을 지나 맨 아래까지 내려야
 * 「이 계약이 어디까지 갔나」를 알 수 있으면 그 정보는 없는 것과 같다.
 *
 * 되돌리는 자리를 그 상태 옆에 둔다. 되돌리기는 상태를 지우는 일이라 상태가 있는 자리에
 * 있어야 하고, 자주 누르는 것과 붙지 않게 반대쪽 끝으로 밀어낸다(화면 규칙 8).
 *
 * 확인된 뒤에는 접수 상태를 적지 않는다 — 계약이 끝난 현장에서 「접수됨」은 이미 지나간
 * 말이고, 되돌리는 자리도 확인 취소 하나로 모인다(화면 규칙 5).
 */
function ContractStatus({
  projectId, submittedAt, confirmedAt, fixAsked, canSubmit, canReview,
}: {
  projectId: string;
  submittedAt: string | null;
  confirmedAt: string | null;
  /** 보완요청을 받은 적이 있는가 — 접수 선언의 이름이 재검토 요청으로 바뀐다 */
  fixAsked: boolean;
  canSubmit: boolean;
  canReview: boolean;
}) {
  const submit = useAction();
  const confirm = useAction();

  const showConfirmed = canReview && confirmedAt !== null;
  const showSubmitted = canSubmit && confirmedAt === null && submittedAt !== null;
  if (!showConfirmed && !showSubmitted) return null;

  return (
    <div className="flex flex-col gap-2">
      {showConfirmed && (
        <Note tone="ok" className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="font-bold">계약 확인 완료 · {confirmedAt}</span>
          <Btn
            kind="undo"
            busy={confirm.busy}
            busyLabel="되돌리는 중…"
            className="ml-auto"
            onClick={() => void confirm.run({
              url: `/api/projects/${projectId}/contract-confirm`,
              body: { confirmed: false },
              fail: '처리에 실패했습니다.',
            })}
          >
            확인 취소
          </Btn>
          <Err className="w-full">{confirm.error}</Err>
        </Note>
      )}

      {showSubmitted && (
        <Note tone="ok" className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="font-bold">
            {fixAsked ? '재검토 요청 완료' : '계약서 접수 완료'} · {submittedAt}
          </span>
          <Btn
            kind="undo"
            busy={submit.busy}
            busyLabel="되돌리는 중…"
            className="ml-auto"
            onClick={() => void submit.run({
              url: `/api/projects/${projectId}/contract-submit`,
              body: { submitted: false },
              fail: '처리에 실패했습니다.',
            })}
          >
            {fixAsked ? '요청 취소' : '접수 취소'}
          </Btn>
          <Err className="w-full">{submit.error}</Err>
        </Note>
      )}
    </div>
  );
}

/**
 * 계약 확인 완료 — 한백만.
 *
 * ★이 버튼이 계약을 넘긴다.★ 예전에는 서류와 단가가 채워지는 순간 저절로 계약완료로
 * 갔다. 그러면 한백이 보기 전에 시공으로 가 있고 「누가 확인한 계약인가」에 답할 수 없다.
 * 지금은 확인한 날이 저장되고(project.contractConfirmedAt) 그것이 단계의 조건이다.
 *
 * 되돌릴 수 있다. 잘못 눌렀을 때 길이 없으면 DB 를 직접 만져야 한다 —
 * 되돌리면 담당도 한백으로 돌아온다.
 */
function ConfirmContract({
  projectId,
  contract,
  preBlock,
}: {
  projectId: string;
  contract: ContractState;
  /**
   * 기설치 엑셀 ↔ 증빙 대조가 막는 사정 — 「기설치 대조 전」 등 (한백 지시 2026-10-07 「검증 필수」).
   * 서류·단가 조건(contract.ready)과 따로 받는다: 대조 결과는 계약 상태가 아니라 현장 상세만 읽는 값이다.
   */
  preBlock: string | null;
}) {
  const { busy, error, run } = useAction();

  /*
   * 무엇이 막고 있는지 버튼 이름에 그대로 적는다 — 안내문을 따로 두지 않는다.
   * 눌릴 수 있는지는 contract.ready 와 기설치 대조(preBlock) 둘로 판정한다. 저장소도 같은 두 값을
   * 보므로 「버튼은 눌리는데 저장이 거절되는」 일이 없다.
   */
  /*
   * 기설치 반려도 이 수에 든다 — 조사 반려라는 별도 문을 걷고 기설치 두 칸의
   * 서류 반려로 합쳤다(2026-09-03, migrations/0050).
   */
  const reason = contract.rejected > 0
    ? `반려 ${contract.rejected}건`
    /*
     * 서류가 콘솔 밖에 있는 현장(노션 이관분)은 서류로 막지 않는다 — ready 가 열려 있는데
     * 이름만 「계약 확인 불가」로 두면 눌리는 단추가 못 한다고 말한다. 판정은 lib/stage 가
     * 하고 여기는 그 값을 본다.
     */
    : !contract.docsExempt && contract.satisfied < contract.requiredTotal
      ? '필수 서류 미충족'
      /* 단가를 붙이는 자리는 이 탭이 아니다 — 막는 것만 적으면 어디로 갈지 모른다 */
      : !contract.allPriced
        ? '단가 미지정 (협력사 정산관리 탭)'
        /* 서류 칸이 다 차고 나서야 대조할 수 있으니 순서도 그 뒤다 */
        : preBlock;

  const send = () =>
    void run({
      url: `/api/projects/${projectId}/contract-confirm`,
      body: { confirmed: true },
      fail: '처리에 실패했습니다.',
    });

  /* 여백은 줄을 쥔 쪽(위 flex)이 준다 — 나란히 서는 단추가 자기 mt 를 갖고 있으면 어긋난다 */
  return (
    <div className="flex flex-col gap-1.5">
      <Btn
        disabled={!contract.ready || preBlock !== null}
        busy={busy}
        onClick={send}
        className="self-start"
      >
        {/* 막는 것을 단추 이름에 적는다 — 흐린 단추만으로는 왜 안 되는지 알 수 없다 */}
        {reason ? `${reason} — 계약 확인 불가` : '계약 확인 완료'}
      </Btn>
      <Err>{error}</Err>
    </div>
  );
}

/**
 * 확인된 계약을 다음 단계로 — 한백. 「기후부 승인 → 행위신고」 하나는 그 현장의 협력사도(partnerPush · 2026-11-19).
 *
 * 「계약 확인 완료」가 서 있던 자리를 그대로 잇는다. 모양도 같다(주 단추 + 그 밑 실패
 * 문구) — 같은 줄에서 이어지는 걸음이라 크기가 달라지면 다른 종류의 일로 읽힌다.
 *
 * 막는 것을 이름에 적지 않는다 — 이 걸음에는 조건이 없다(STATUS_GATES 의 운영사 계약서
 * 제출은 null). 넘기는 것이 곧 「우리가 냈다」는 선언이고, 낸 날은 저장소가 찍는다.
 */
function AdvanceStage({ projectId, next, back = false, blocked = null }: {
  projectId: string;
  next: ProcessStatus;
  /** 되돌리는 걸음인가 — 이름과 무게가 갈린다(미는 것은 주 단추, 되돌리는 것은 곁다리) */
  back?: boolean;
  /** 그 칸의 조건 중 아직 없는 것 — 있으면 단추가 흐리고 이름에 적힌다(lib/process canEnter 의 말 그대로) */
  blocked?: string | null;
}) {
  const { busy, error, run } = useAction();

  /* 조건이 안 차도 단추는 자리에 둔다 — 무엇이 없는지 그 줄만 보고 안다(시공 탭의 「다음 — …」과 같은 꼴) */
  if (blocked) return <Btn disabled className="self-start">{next} 로 넘기기 — {blocked} 필요</Btn>;

  /* 여백은 줄을 쥔 쪽(위 flex)이 준다 — ConfirmContract 와 같은 규칙이다 */
  return (
    <div className="flex flex-col gap-1.5">
      <Btn
        kind={back ? 'side' : 'do'}
        busy={busy}
        busyLabel={back ? '되돌리는 중…' : '넘기는 중…'}
        className="self-start"
        onClick={() => void run({
          url: `/api/projects/${projectId}/status`,
          body: { status: next },
          fail: back ? '되돌리지 못했습니다.' : '넘기지 못했습니다.',
        })}
      >
        {back ? `← ${next} 로 되돌리기` : `${next} 로 넘기기 →`}
      </Btn>
      <Err>{error}</Err>
    </div>
  );
}

/**
 * 누락 서류 보완요청 — 한백만.
 *
 * ★안 낸 서류는 칸마다 반려할 수 없다.★ 반려는 올라온 파일에 대한 판정이고, 저장소는
 * 미제출 검수를 거절한다(「제출되지 않은 서류는 검수할 수 없습니다」). 그래서 필수 서류가
 * 여러 칸 빈 채로 검토에 올라온 계약을 계약보완으로 내릴 길이 없었다(한백 지시 2026-08-25) —
 * 한백이 할 수 있는 일은 계약 확인을 안 누르고 두는 것뿐이었고, 그 현장은 검토 칸에
 * 그대로 서서 협력사에게는 아무 말도 가지 않았다.
 *
 * 여기서 그 칸들을 한 번에 반려로 세운다. 그러면 반려 한 장과 같은 일이 일어난다 —
 * 계약보완으로 내려가고, 공이 영업사로 넘어가고, 협력사 화면의 반려 띠에 무엇이 없는지
 * 서류 이름으로 적힌다.
 *
 * 목록은 서버에 보내지 않는다 — 저장소가 필수·미제출을 다시 판정한다. 여기 보이는 이름은
 * 「무엇이 반려될지」를 누르기 전에 보여주기 위한 것이다.
 *
 * 되돌릴 수 있다(화면 규칙 7) — 파일 없이 세운 칸은 한 번에 미제출로 돌아간다.
 */
function AskMissingDocs({
  projectId, labels, standing, docsExempt = false,
}: {
  projectId: string;
  /** 반려될 서류 이름들 — 누르기 전에 보여준다 */
  labels: string[];
  /** 이미 서 있는 보완요청 칸 수. 0 이 아니면 이 자리는 되돌리는 자리다. */
  standing: number;
  /** 노션 이관 현장인가 — 서류가 콘솔에 없다. 요구하는 것이 무엇인지 달라진다. */
  docsExempt?: boolean;
}) {
  const { busy, error, setError, run } = useAction();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');

  const send = (ask: boolean, why?: string) =>
    void run({
      url: `/api/projects/${projectId}/docs-missing`,
      body: { ask, reason: why?.trim() || null },
      fail: ask ? '보완요청에 실패했습니다.' : '되돌리지 못했습니다.',
    }).then((ok) => {
      if (ok) { setOpen(false); setReason(''); }
    });

  /* 되돌리는 자리 — 글자 단추다(확정이 아니다, 화면 규칙 12) */
  if (standing > 0) {
    return (
      <span className="ml-auto flex flex-col items-end gap-1">
        <Btn
          kind="undo"
          size="sm"
          busy={busy}
          busyLabel="되돌리는 중…"
          onClick={() => send(false)}
        >
          보완요청 취소 ({standing})
        </Btn>
        <Err>{error}</Err>
      </span>
    );
  }

  if (!open) {
    return (
      <div className="flex flex-col gap-1.5">
        {/*
          * 계약 확인 옆에 같은 크기로 선다 — 붉은 테두리 단추다(kind="warn").
          * 글자 단추였을 때는 주 단추 옆에서 배경으로 읽혀 못 찾았다(한백 지적).
          * 배경 빨강은 아래 「보완요청 확정」에만 쓴다(화면 규칙 12).
          */}
        <Btn kind="warn" disabled={busy} onClick={() => setOpen(true)}>
          누락 서류 {labels.length}건 보완요청
        </Btn>
        <Err>{error}</Err>
      </div>
    );
  }

  /* 열면 줄을 통째로 쓴다(w-full) — 확인 단추 옆에 끼면 서류 이름을 읽을 자리가 없다 */
  return (
    <div className="flex w-full max-w-xl flex-col gap-2 rounded-box border border-red-200 bg-red-50 px-3.5 py-3">
      <p className="text-small font-black text-red-900">
        아래 {labels.length}건을 반려하고 계약보완으로 내립니다
      </p>
      {/*
        * 이관 현장에서는 「없다」가 아니라 「콘솔에 없다」다 — 노션에 있는 서류를 콘솔로
        * 올려달라는 요구다. 그 말을 안 적으면 협력사가 이미 낸 서류를 다시 만들려 한다.
        */}
      {docsExempt && (
        <p className="text-tiny font-bold leading-snug text-red-800">
          노션 이관 현장입니다 — 이 서류들은 콘솔에 없습니다. 협력사에게 콘솔로 다시
          올려달라는 요청이 됩니다.
        </p>
      )}
      {/* 무엇이 반려될지 이름으로 보여준다 — 개수만으로는 눌러도 되는지 알 수 없다 */}
      <ul className="flex flex-wrap gap-1.5">
        {labels.map((l) => (
          <li key={l} className="rounded-tag bg-white px-2 py-0.5 text-tiny font-bold text-red-800">
            {l}
          </li>
        ))}
      </ul>
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={2}
        placeholder="사유 — 비우면 「미제출 — 제출해주세요」로 갑니다"
        className={`${FIELD} leading-snug`}
      />
      <div className="flex flex-wrap gap-1.5">
        <Btn size="sm" kind="stop" busy={busy} busyLabel="처리 중…" onClick={() => send(true, reason)}>
          보완요청 확정
        </Btn>
        <Btn size="sm" kind="side" disabled={busy} onClick={() => { setOpen(false); setReason(''); setError(null); }}>
          취소
        </Btn>
      </div>
      <Err>{error}</Err>
    </div>
  );
}

/** 계약서의 운영사 직인을 (다시) 읽는다 — 한백 관리자. 안 읽은 장이 있으면 「직인 읽기」 */
function CpoSealButton({ projectId, files }: { projectId: string; files: ProjectDocument['files'] }) {
  const { busy, error, run } = useAction();
  const unread = files.some((f) => f.cpoSeal === undefined);
  return (
    <>
      <Btn
        size="sm"
        kind="quiet"
        busy={busy}
        busyLabel={`직인 읽는 중… (${files.length}장)`}
        onClick={() => run({ url: `/api/projects/${projectId}/cpo-seal`, fail: '직인을 읽지 못했습니다.' })}
      >
        {unread ? '직인 읽기' : '직인 다시 읽기'}
      </Btn>
      <Err>{error}</Err>
    </>
  );
}
