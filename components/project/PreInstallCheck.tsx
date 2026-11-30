'use client';

/**
 * 기설치 조사의 두 번째 걸음 — 낸 서류(설치이력·증빙)와 그 둘의 대조 (한백 지시 2026-10-06·07).
 *
 * ★서류 두 칸이 이 걸음 안에 있다★ (UI 리뷰 2026-10-07 「뒤죽박죽에 보기 쉽지 않다」) — 대조가 판정하는 것이 이
 * 두 칸이라, 칸이 구역 맨 밑에 따로 있을 때는 결과를 읽다 무슨 파일을 봤는지 보려고 내려갔다 올라와야 했다.
 * 이제 머리(상태·대조 시각·다시 대조) → 두 칸 → 결과 순이다.
 *
 * ★결과는 엑셀 한 줄마다 항목을 나란히 보인다★ (한백 2026-11-30 「실제 기설치 충전기 설치이력파일 내용과 증빙이 하나하나 다
 * 일치하는지가 중요한거야」) — 줄 머리(n행 · 일자 · 구분 · 기수 · 판정 · 그 줄의 증빙 파일) 밑에 항목(서류 · 일자 · 구분 · 기수 ·
 * 현장 · 운영사)마다 엑셀 값 | 증빙 값 | 판정. 같은 행위를 받치는 다른 증빙(사용검사 · 필증)은 그 줄 밑에 같은 모양으로 붙는다.
 * 엑셀에 없는 증빙은 표 끝에 한 줄씩. 그전에는 짚을 것만 펼치고 증빙은 파일 이름 · 일자 · 기수만 적어, 무엇과 무엇을 견줬는지
 * 보이지 않았다. 판정 말은 맞음 · 어긋남 · 확인 필요 · 참고, 항목은 맞음 · 다름 · 확인 필요 · 견주지 않음.
 * 항목이 없는 옛 결과(판 1)는 줄 머리만 선다 — 머리의 「다시 대조」가 까닭이다(outdatedPreCheck).
 * ★반려하는 문은 칸의 「반려」 하나다★ — 직인이 없으면 설치이력 칸의 반려가 「반려 — 직인 없음」으로 사유를 채워
 * 둔다(PreInstall). 여기에는 따로 보완요청 단추를 두지 않는다.
 *
 * 접수 단계에서 저절로 돈다(lib/preinstall-run) · 한백은 여기서 다시 돌린다 · 결과는 협력사도 본다.
 * 필수다 — 맞음이거나 한백이 「확인하고 넘기기」를 눌러야 계약 확인이 열린다(preCheckBlocker).
 * ★볼 결과가 없으면(대조 전 · 서류 바뀜) 「대조 없이 넘기기」★(한백 2026-11-26 「force 버튼」) — 결과를 보고 넘기는
 * 「확인하고 넘기기」와 한 자리에 같이 서지 않는다(둘 중 하나만 — 결과가 있으면 그것을 보고 넘긴다). 넘긴 것은 현장에
 * 붙어(project.preCheckSkipped) 다시 대조해도 그대로고, 무르는 것은 같은 자리의 「넘김 취소」다.
 */
import { Fragment, type ReactNode } from 'react';
import { useAction } from '@/lib/use-action';
import { stampOf } from '@/lib/date';
import {
  DOC_LABEL, issueCount, missingSeals, operatorSealNeeded, outdatedPreCheck, reviewCount, sameFiles,
  type CheckLine, type EvidenceAct, type FieldCheck, type LineVerdict, type PreInstallCheck,
} from '@/lib/preinstall-check';
import { Btn, Err, GroupHead, Tag, TEXT, Td, Th } from '@/components/ui';
import { CheckRunBtn } from './CheckRunBtn';

type Group = '맞음' | '어긋남' | '확인 필요' | '참고';

/** 판정 말은 넷으로 묶는다 — 아홉 가지 까닭은 곁글로 */
const SHOW: Record<LineVerdict, { group: Group; detail: string | null }> = {
  ok: { group: '맞음', detail: null },
  diff: { group: '어긋남', detail: null },
  unsure: { group: '확인 필요', detail: null },
  'no-row': { group: '어긋남', detail: '엑셀에 없는 행위신고' },
  'no-evidence': { group: '확인 필요', detail: '짝 증빙 없음' },
  'no-count': { group: '확인 필요', detail: '증빙에서 기수를 못 읽음' },
  review: { group: '확인 필요', detail: '설계도면 증빙 — 개별 검토' },
  exempt: { group: '참고', detail: '보조사업 설치분 · 증빙 면제' },
  current: { group: '참고', detail: '이번 설치 건의 신고' },
  extra: { group: '참고', detail: '어느 줄에도 안 붙음' },
};

const TONE: Record<Group, string> = {
  맞음: 'text-ok-700',
  어긋남: 'text-red-700',
  '확인 필요': 'text-amber-700',
  참고: 'text-slate-500',
};

/** 항목의 판정 말 — 견주지 않는 항목(운영사 · 엑셀이 빈 일자)은 곁글만 */
const FIELD: Record<FieldCheck['verdict'], { word: string; tone: string }> = {
  ok: { word: '맞음', tone: TONE.맞음 },
  diff: { word: '다름', tone: TONE.어긋남 },
  unsure: { word: '확인 필요', tone: TONE['확인 필요'] },
  info: { word: '견주지 않음', tone: TONE.참고 },
};

/** 빈 값 — 엑셀 칸이 비었거나 증빙에 적힌 것이 없다(못 읽음 포함) */
const Blank = () => <span className="text-slate-500">없음</span>;

/** 항목 한 줄 — 이름 | 엑셀 | 증빙 | 판정(+ 까닭) */
function FieldRows({ fields }: { fields: FieldCheck[] }) {
  return (
    <>
      {fields.map((f) => {
        const v = FIELD[f.verdict];
        return (
          <tr key={f.key} className="border-t border-slate-100">
            <Td left tight className={`py-1.5 ${TEXT.label}`}>{f.key}</Td>
            <Td left tight className="break-words py-1.5">{f.sheet ?? <Blank />}</Td>
            <Td left tight className="break-words py-1.5">{f.evidence ?? <Blank />}</Td>
            <Td left tight className="py-1.5">
              {/* 견주지 않는 항목에 까닭이 있으면 그 까닭이 판정 자리다(「엑셀 일자 비어 있음」) */}
              {f.verdict === 'info' && f.why
                ? <span className={TEXT.meta}>{f.why}</span>
                : (
                  <>
                    <b className={v.tone}>{v.word}</b>
                    {f.why && <span className={`block ${TEXT.meta}`}>{f.why}</span>}
                  </>
                )}
            </Td>
          </tr>
        );
      })}
    </>
  );
}

/** 증빙 하나의 이름 — 「설치 계약서 「…」 · 파일」 */
function ActName({ act }: { act: EvidenceAct }) {
  return (
    <span className="min-w-0 break-all">
      {DOC_LABEL[act.doc]}{act.title && act.title !== DOC_LABEL[act.doc] && <> 「{act.title}」</>}
      <span className={TEXT.meta}> · {act.file}</span>
    </span>
  );
}

/** 엑셀 줄의 머리 — n행 · 일자 · 구분 · 기수 | 판정 | 그 줄의 증빙 */
function LineHead({ line }: { line: CheckLine }) {
  const s = SHOW[line.verdict];
  const r = line.row;
  // 항목이 있으면 까닭은 항목 줄이 말한다 — 머리에 다시 적지 않는다(규칙 5)
  const why = line.fields ? null : line.why ?? s.detail;
  return (
    <tr className="border-t border-slate-200 bg-slate-50">
      <td colSpan={4} className="px-3 py-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          {r ? (
            <span className="tabular-nums">
              <span className={TEXT.meta}>{r.row}행</span>{' '}
              <b>{r.dateText ?? r.date ?? '일자 없음'} · {r.kind ?? '구분 없음'} · {r.d ?? '—'}기</b>
            </span>
          ) : line.act ? (
            <b className="min-w-0"><ActName act={line.act} /></b>
          ) : null}
          <b className={TONE[s.group]}>{s.group}</b>
          {why && <span className={TEXT.meta}>{why}</span>}
        </div>
        {r && line.act && (
          <div className={`mt-0.5 flex flex-wrap gap-x-1 ${TEXT.meta}`}>
            <span>증빙</span>
            <span className="min-w-0 break-all text-slate-700"><ActName act={line.act} /></span>
            {/* 항목이 없는 줄(옛 결과 · 설계도면)은 증빙의 일자 · 기수를 여기 적는다 */}
            {!line.fields && <span className="tabular-nums">· {line.act.date ?? '일자 없음'}{line.actCount !== null && ` · ${line.actCount}기`}</span>}
            {line.pairedBy && <span>· 짝 근거 {line.pairedBy}</span>}
          </div>
        )}
      </td>
    </tr>
  );
}

export function PreInstallCheckBlock({
  projectId, check, currentFiles, canRun, hasSheet, logRejected = false, docs, bundled = false, skipped = null, cpo,
}: {
  /**
   * 설치이력을 PDF 로도 냈다 — 자료를 한 묶음으로 다 냈으니 대조하지 않는다(한백 지시 2026-10-07, bundledAsPdf).
   * 대조 결과가 있으면 참고로 그대로 보이고, 계약 확인은 막지 않는다.
   */
  bundled?: boolean;
  /** 한백이 대조 없이 넘겼다(project.preCheckSkipped) — 대조 결과가 있으면 PDF 면제처럼 참고로 보인다 */
  skipped?: { by: string; at: string } | null;
  projectId: string;
  check: PreInstallCheck | null | undefined;
  /** 지금 설치이력·증빙 칸의 파일 주소 — 지난 대조와 다르면 「서류가 바뀜」 */
  currentFiles: string[];
  /** 대조를 돌릴 수 있는가 — 한백 관리자 */
  canRun: boolean;
  /** 설치이력 칸에 파일이 있는가 — 없으면 대조할 것이 없다 */
  hasSheet: boolean;
  /** 설치이력 칸이 지금 반려(보완요청) 중인가 — 직인 줄에 「보완요청함」 */
  logRejected?: boolean;
  /** 이 걸음의 서류 두 칸(설치이력·증빙) — 머리 밑, 결과 위에 선다 */
  docs: ReactNode;
  /** 현장의 운영사 — 플러그링크·SK일렉링크는 운영사 직인을 받지 않는다(operatorSealNeeded) */
  cpo: string;
}) {
  const { busy, error, run } = useAction();
  const accepting = useAction();
  const skipping = useAction();

  const stale = !!check && !sameFiles(check.files, currentFiles);
  /* 항목별 대조 · 공단 인정 범위 전의 결과 — 그때의 맞음 · 확인함은 지금 기준이 아니다(preCheckBlocker 와 같은 판정) */
  const outdated = !!check && !stale && !check.subsidyOnly && outdatedPreCheck(check);
  /* 모든 줄이 보조사업(사업연도·대기번호)이면 검수하지 않는다 — 계약 확인을 막지 않는다(한백 지시 2026-10-08, subsidyOnly) */
  const subsidy = !!check?.subsidyOnly && !stale;
  /* 대조가 계약 확인을 막지 않는 까닭이 이미 있는가 — 그때는 돌리라고 재촉하지도, 넘기는 단추를 세우지도 않는다 */
  const exempt = bundled || subsidy || skipped !== null;
  const skip = (on: boolean) => skipping.run({
    url: `/api/projects/${projectId}/preinstall/check/skip`,
    body: { skip: on },
    fail: on ? '넘기지 못했습니다.' : '넘김을 취소하지 못했습니다.',
  });
  const n = check ? issueCount(check, cpo) : 0;
  const m = check ? reviewCount(check) : 0;
  /* 넘긴 것은 그 결과의 일이다 — 서류가 바뀌면 넘긴 것도 같이 무효다(preCheckBlocker) */
  const accepted = check && !stale && !outdated ? check.accepted ?? null : null;
  const accept = (on: boolean) => accepting.run({
    url: `/api/projects/${projectId}/preinstall/check/accept`,
    body: { checkedAt: check?.checkedAt, accept: on },
    fail: on ? '넘기지 못했습니다.' : '확인을 취소하지 못했습니다.',
  });

  const lines = check?.lines ?? [];
  /* 엑셀 줄이 먼저, 엑셀에 없는 증빙이 끝 — 줄 대조가 물음이고 짝 없는 증빙은 그 곁의 사정이다 */
  const rowLines = lines.filter((l) => l.row !== null);
  const looseLines = lines.filter((l) => l.row === null);

  return (
    <div className="flex flex-col gap-2.5">
      <GroupHead
        step={2}
        title="서류 · 대조"
        action={canRun && (
          <CheckRunBtn
            /* 면제(PDF 로 냄 · 보조사업 이력 · 대조 없이 넘김)면 돌릴 까닭이 없다 — 단추는 남기되 곁 단추로 */
            due={!exempt && (!check || stale || outdated || (check.unread.length > 0 && !accepted))}
            done={!!check}
            blocked={!hasSheet ? '설치이력 없음 — 대조 불가' : null}
            busy={busy}
            error={error}
            onClick={() => run({ url: `/api/projects/${projectId}/preinstall/check`, fail: '대조하지 못했습니다.' })}
          />
        )}
        // 대조 시각은 상태 곁이다 — 단추 곁에 두면 단추 없는 사람(협력사·열람 전용)에게 시각만 떠 있었다
        meta={check ? `${stampOf(new Date(check.checkedAt))} 대조` : undefined}
      >
        {/* 넘긴 것이 먼저다 — 다른 면제가 같이 서도 「넘김 취소」가 무엇을 무르는지 보여야 한다 */}
        {skipped
          ? <Tag tone="ok">대조 없이 넘김 · {skipped.by} {stampOf(new Date(skipped.at))}</Tag>
          : bundled
          ? <Tag tone="ok">PDF 로 냄 · 대조 면제</Tag>
          : subsidy
          ? <Tag tone="ok">보조사업 이력 · 대조 면제</Tag>
          : !check
          /* 저절로 도는 것이라 누구를 기다린다고 적지 않는다 — 한백에게는 손으로 돌릴 단추가 곁에 선다 */
          ? <Tag tone={canRun ? 'warn' : 'mute'}>대조 전</Tag>
          : stale ? <Tag tone="warn">서류가 바뀜 — 다시 대조</Tag>
          : outdated ? <Tag tone="warn">항목별 대조 · 공단 인정 범위 추가 — 다시 대조</Tag>
          : n === 0 && m === 0 ? <Tag tone="ok">맞음</Tag>
          : (
            <>
              {n > 0 && <Tag tone={accepted ? 'mute' : 'warn'}>짚을 것 {n}</Tag>}
              {/* 어긋남이 아니라 코드가 판정 못 하는 줄(설계도면 증빙) — 따로 센다 */}
              {m > 0 && <Tag tone={accepted ? 'mute' : 'warn'}>개별 검토 {m}</Tag>}
              {accepted && <Tag tone="ok">확인함 · {accepted.by} {stampOf(new Date(accepted.at))}</Tag>}
            </>
          )}
      </GroupHead>

      {docs}

      {check?.problem && <p className="text-small font-bold text-amber-800">{check.problem}</p>}

      {check && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {check.standing && (
            <>
              <dt className={TEXT.label}>지금 서 있는 수</dt>
              <dd className={`${TEXT.body} tabular-nums`}>
                엑셀 <b>{check.standing.sheet}기</b> · 증빙 {check.standing.evidence === null ? '—' : <b>{check.standing.evidence}기</b>}
                {check.standing.from && <span className={TEXT.meta}> ({check.standing.from})</span>}
                {' '}
                <b className={check.standing.verdict === 'ok' ? TONE.맞음 : check.standing.verdict === 'diff' ? TONE.어긋남 : TONE['확인 필요']}>
                  {check.standing.verdict === 'ok' ? '맞음' : check.standing.verdict === 'diff' ? '어긋남' : '확인 필요 · 행위신고 없음'}
                </b>
              </dd>
            </>
          )}
          {check.sheet && check.sheet.final !== check.sheet.standing && (
            <>
              <dt className={TEXT.label}>최종 기설치 수량</dt>
              <dd className={`${TEXT.body} tabular-nums`}>엑셀 <b>{check.sheet.final}기</b> <span className={TEXT.meta}>(8년 전 임의 철거·교체분 포함)</span></dd>
            </>
          )}
          {check.seal && (
            <>
              <dt className={TEXT.label}>직인</dt>
              <dd className={TEXT.body}>
                아파트(설치 신청자) <Mark ok={check.seal.applicant} /> · 운영사(사업수행기관){' '}
                {/* 받지 않는 운영사의 빈 칸은 빠뜨린 것이 아니다 — 「해당없음」(규칙 10) */}
                {check.seal.operator || operatorSealNeeded(cpo)
                  ? <Mark ok={check.seal.operator} />
                  : <span className="text-slate-500">해당없음</span>}
                {check.seal.oldForm && <span className={TEXT.meta}> (서명 칸 없는 옛 양식)</span>}
                {missingSeals(check.seal, cpo).length > 0 && logRejected && <span className={TEXT.meta}> · 보완요청함</span>}
              </dd>
            </>
          )}
          {check.sheet && check.sheet.badSplit.length > 0 && (
            <>
              <dt className={TEXT.label}>수량 검증</dt>
              <dd className={`${TEXT.body} font-bold text-red-700`}>
                엑셀 {check.sheet.badSplit.join(' · ')}행 — 철거·교체 기수(E+F+G)가 행위 기수(D)와 다름
              </dd>
            </>
          )}
          {check.unread.length > 0 && (
            <>
              <dt className={TEXT.label}>못 읽은 증빙</dt>
              <dd className={`${TEXT.body} break-all text-amber-800`}>{check.unread.join(' · ')}</dd>
            </>
          )}
        </dl>
      )}

      {check && lines.length > 0 && (
        <div className="overflow-x-auto rounded-box border border-slate-200">
          <table className="w-full min-w-[680px] table-fixed">
            <colgroup>
              <col className="w-16" />
              <col className="w-[30%]" />
              <col className="w-[34%]" />
              <col />
            </colgroup>
            {/* 항목이 없는 옛 결과(판 1)는 줄 머리만이라 열 이름이 빈 열을 가리킨다 — 그때는 세우지 않는다 */}
            {lines.some((l) => l.fields?.length) && <thead className={`bg-white ${TEXT.label}`}>
              <tr>
                {/* 글이 쌓이는 칸이라 왼쪽이다(화면 규칙 13 셋째) */}
                <Th tight left className="py-2">항목</Th>
                <Th tight left className="py-2">엑셀</Th>
                <Th tight left className="py-2">증빙</Th>
                <Th tight left className="py-2">판정</Th>
              </tr>
            </thead>}
            <tbody className={TEXT.body}>
              {rowLines.map((l, i) => (
                <Fragment key={`r${i}`}>
                  <LineHead line={l} />
                  {l.fields && <FieldRows fields={l.fields} />}
                  {/* 같은 행위를 받치는 다른 증빙 — 그 줄의 판정은 위의 증빙이 정한다 */}
                  {l.more?.map((m, j) => (
                    <Fragment key={j}>
                      <tr className="border-t border-slate-100">
                        <td colSpan={4} className={`px-3 pb-0.5 pt-2 ${TEXT.meta}`}>
                          같은 행위의 다른 증빙 <span className="break-all text-slate-700"><ActName act={m.act} /></span>
                        </td>
                      </tr>
                      <FieldRows fields={m.fields} />
                    </Fragment>
                  ))}
                </Fragment>
              ))}
              {looseLines.length > 0 && (
                <tr className="border-t border-slate-200">
                  <td colSpan={4} className={`px-3 pb-1 pt-3 ${TEXT.group}`}>엑셀에 없는 증빙 {looseLines.length}</td>
                </tr>
              )}
              {looseLines.map((l, i) => <LooseLine key={`a${i}`} line={l} />)}
            </tbody>
          </table>
        </div>
      )}
      {check && !check.problem && lines.length === 0 && check.sheet && (
        <p className={TEXT.meta}>{check.sheet.none ? '엑셀: 이력 없음 · 증빙 0건' : '엑셀 0줄 · 증빙 0건'}</p>
      )}

      {/*
        ★넘기는 자리는 결과 밑이다★ — 줄을 다 읽고 나서 누르는 일이다(한백 지시 2026-10-07 「한백이 확인하고
        넘긴다」). 남은 것이 없으면 이미 통과라 자리가 없고, 서류가 바뀐 결과는 넘길 수 없다.
      */}
      {check && canRun && !stale && !outdated && !exempt && n + m > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {accepted ? (
            <Btn kind="quiet" size="sm" busy={accepting.busy} busyLabel="취소 중…" onClick={() => accept(false)}>
              확인 취소
            </Btn>
          ) : (
            <Btn kind="side" size="sm" busy={accepting.busy} busyLabel="넘기는 중…" onClick={() => accept(true)}>
              {`${n + m}건 확인하고 넘기기`}
            </Btn>
          )}
          <Err>{accepting.error}</Err>
        </div>
      )}

      {/*
        ★볼 결과가 없을 때의 문 — 대조 없이 넘기기★ (한백 2026-11-26 「force 버튼」). 대조 전 · 서류가 바뀐 · 판이 낮은 결과에만 선다 —
        결과가 서 있으면 위의 「확인하고 넘기기」가 그 자리다(넘기는 단추가 둘이 되지 않게). 넘겼으면 무르는 자리만 남는다.
      */}
      {canRun && (skipped || (!exempt && (!check || stale || outdated))) && (
        <div className="flex flex-wrap items-center gap-2">
          {skipped ? (
            <Btn kind="quiet" size="sm" busy={skipping.busy} busyLabel="취소 중…" onClick={() => skip(false)}>
              넘김 취소
            </Btn>
          ) : (
            <Btn kind="side" size="sm" busy={skipping.busy} busyLabel="넘기는 중…" onClick={() => skip(true)}>
              대조 없이 넘기기
            </Btn>
          )}
          <Err>{skipping.error}</Err>
        </div>
      )}
    </div>
  );
}

/** 엑셀에 없는 증빙 한 줄 — 서류 · 일자 · 기수 · 현장과 그 까닭(엑셀에 없는 행위신고 · 공단 인정 안 됨 · 이번 설치 건) */
function LooseLine({ line }: { line: CheckLine }) {
  const s = SHOW[line.verdict];
  const a = line.act!;
  const facts = (line.fields ?? []).filter((f) => f.key !== '서류' && f.evidence).map((f) => f.evidence);
  return (
    <tr className="border-t border-slate-100">
      <td colSpan={4} className="px-3 py-1.5">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <ActName act={a} />
          <b className={TONE[s.group]}>{s.group}</b>
          {(line.why ?? s.detail) && <span className={TEXT.meta}>{line.why ?? s.detail}</span>}
        </div>
        {facts.length > 0 && <div className={`${TEXT.meta} tabular-nums`}>{facts.join(' · ')}</div>}
      </td>
    </tr>
  );
}

function Mark({ ok }: { ok: boolean }) {
  return <b className={ok ? TONE.맞음 : TONE.어긋남}>{ok ? '있음' : '없음'}</b>;
}
