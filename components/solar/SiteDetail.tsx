'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Btn, BtnLink, Confirm, Empty, GroupHead, PANEL, SectionHead, Tag, TEXT } from '@/components/ui';
import { dayOf } from '@/lib/date';
import { BOARD_HREF, BOARD_LABEL, boardOf, doneOf, platformLock, stageOf, turnOf } from '@/lib/solar/progress';
import { flagsOf } from '@/lib/solar/checklist';
import { draftOf, SITE_KIND_LABEL, type SiteNote, type SolarSite } from '@/lib/solar/sites';
import { NoteThread } from '@/components/NoteThread';
import Fold from './Fold';
import { FoldSummary, kwLabel, platformLabel, ResultTag, reviewTone, StageBadge, whoOf } from './progress-bits';
import SiteChecklist from './SiteChecklist';
import SiteFiles from './SiteFiles';
import SiteForm from './SiteForm';
import SiteProgress, { type ProgressCan } from './SiteProgress';

/**
 * 태양광 현장 한 곳 — 위에서 아래로 일의 차례다: ① 상담(접수한 값 · 부지 검토 · 첨부 · 메모 · 상담 체크리스트) → ② 실사 → ③ 계약 → ④ 시공 (2026-12-07
 * 실사관리 · 계약관리 · 시공관리). 머리말의 단계 · 차례가 보드 카드와 같은 말이다(내 차례면 사업 색). 되돌아가는 길은 지금 칸의 보드다.
 * ①은 평소엔 글자, 「수정」을 눌러야 입력칸(화면 규칙 4). 지우기는 반대쪽 끝(규칙 8)이고 되묻는다.
 * 진행 플랫폼 · 예상 용량은 ①의 사실이다(2026-12-07 — 상담 때 적는다). 플랫폼은 제안이 이어받으므로 ③의 제안 줄은 날짜만 적는다
 * (같은 값을 한 화면에 두 번 두지 않는다 — 화면 규칙 5).
 * 부지 검토로 가는 길은 주소 · 설치 형태를 들고 간다(/solar/check?q=&mode=) — 상담하며 그 부지를 바로 본다.
 * ★맨 위는 「진행현황 및 메모」다★(2026-12-08 한백 「현장누르면 진행현황과 메모를 따로 적을 수 있는 곳을 만들어」) — 어느 칸에도 안 들어가는
 * 사정을 한백과 그 현장의 협력사가 한 줄기로 남긴다(전기차 현장 상세와 같은 NoteThread · 저장소 lib/data/solar-site-notes). ①의 「상담 메모」는
 * 접수 때의 한 칸이라 그대로 두고, 이것은 그 뒤로 이어지는 기록이다. 단계마다 가르지 않는다 — 현장 하나에 한 줄기.
 */
export default function SiteDetail({
  site,
  canEdit,
  canRemove,
  can,
  mine,
  orgs,
  createdByName,
  unsent = 0,
  notes,
  noteAuthor,
  canPost,
  fresh = [],
}: {
  site: SolarSite;
  /** 상담 값 고치기 · 상담 첨부 — 한백 관리자 · 그 현장의 담당 협력사 */
  canEdit: boolean;
  /** 지우기 — 한백 관리자, 담당 협력사는 실사 협력사 배정 전의 상담 접수만 */
  canRemove: boolean;
  /** 진행의 일과 파일 자리마다의 손 */
  can: ProgressCan;
  /** 지금 차례가 이 사람의 것인가 */
  mine: boolean;
  /** 한백 관리자에게만 — 담당 · 실사 협력사로 고를 태양광 참여 협력사의 소속 */
  orgs?: readonly string[];
  /** 접수한 사람 — 계정 이름(없으면 로그인 ID) */
  createdByName: string;
  /** 접수 때 못 올린 파일 수(부지 검토의 상담 접수가 ?unsent= 로 데려온다) */
  unsent?: number;
  /** 진행현황 및 메모 — 최신이 위 */
  notes: SiteNote[];
  /** 지금 남기면 붙을 이름 — 한백 관리자는 「한백」, 협력사는 소속(서버가 적는 값과 같다) */
  noteAuthor: string;
  /** 남길 수 있는가 — 한백 관리자 · 태양광 참여를 켠 협력사(열람 전용은 읽기만) */
  canPost: boolean;
  /** 내가 아직 안 읽은 글 — 「새 글」. 이 화면을 열면 이 현장의 알림이 읽힌다 */
  fresh?: string[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stage = stageOf(site);
  const board = boardOf(stage);
  const turn = turnOf(site);
  const done = doneOf(site);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/solar/sites/${site.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        setError(b.error ?? '지우지 못했습니다.');
        return;
      }
      router.push(BOARD_HREF[board]);
      router.refresh();
    } catch {
      setError('네트워크 오류입니다. 다시 시도해주세요.');
    } finally {
      setBusy(false);
    }
  }

  const review = `/solar/check?${new URLSearchParams({ q: site.address, mode: site.kind })}`;
  const facts: [string, React.ReactNode][] = [
    ['주소', site.address],
    ['설치 형태', SITE_KIND_LABEL[site.kind]],
    // 넣어야 하는 값이라 비면 미지정(노랑) — 제안이 이 값을 이어받는다
    ['진행 플랫폼', platformLabel(site) ?? <Empty kind="miss" />],
    ['예상 용량', site.expectedKw !== null ? kwLabel(site.expectedKw) : <Empty kind="wait" />],
    ['고객 담당자', site.customer ?? <Empty kind="wait" />],
    ['연락처', site.phone ?? <Empty kind="wait" />],
    // 담당이 빈 현장은 「한백 직접」 시절의 것뿐이다 — 넣어야 하는 값이라 미지정(노랑), 한백이 「수정」에서 고른다
    ['담당 협력사', site.org ?? <Empty kind="miss" />],
    ['접수', `${dayOf(new Date(site.createdAt))} · ${createdByName}`],
  ];

  return (
    <div className="max-w-4xl">
      <Link href={BOARD_HREF[board]} className={`${TEXT.meta} hover:text-brand-800`}>
        ← {BOARD_LABEL[board]}
      </Link>
      <div className="mb-1.5 mt-1 flex flex-wrap items-center gap-2">
        <h1 className="text-h1 font-black text-slate-900">{site.name}</h1>
        <StageBadge stage={stage} size="lg" />
        <ResultTag result={site.surveyResult} />
        <span className={`${TEXT.meta} tabular-nums`}>{site.id}</span>
      </div>
      <p className={`mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 ${TEXT.body}`}>
        <span>
          담당 협력사 {site.org ? <b className="font-bold">{site.org}</b> : <Empty kind="miss" />}
        </span>
        <span aria-hidden className="text-slate-500">
          →
        </span>
        <span>
          실사 협력사 {site.surveyOrg ? <b className="font-bold">{site.surveyOrg}</b> : <Empty kind="miss" />}
        </span>
        {turn && (
          <span className={`ml-2 ${mine ? 'font-black text-brand-700' : 'font-semibold text-slate-600'}`}>
            차례 · {whoOf(turn.who, site)} — {turn.what}
          </span>
        )}
      </p>

      <div className="grid gap-4">
        <section className={`${PANEL} p-5`}>
          <SectionHead title="진행현황 및 메모" meta={`${notes.length}건`} />
          <div className="mt-3">
            <NoteThread
              endpoint={`/api/solar/sites/${encodeURIComponent(site.id)}/notes`}
              readScope={{ solarSiteId: site.id }}
              notes={notes.filter((n) => !n.pinned)}
              now={{ note: notes.find((n) => n.pinned) ?? null, endpoint: `/api/solar/sites/${encodeURIComponent(site.id)}/now` }}
              author={noteAuthor}
              canPost={canPost}
              fresh={fresh}
              unread={fresh.length > 0}
              placeholder="예) 관리인 통화 — 지붕 방수 공사 끝난 뒤에 실사 원함"
            />
          </div>
        </section>

        {/* ① 상담 — 실사 협력사가 배정되고 상담 체크리스트가 다 차면 한 줄로 접힌다(lib/solar/progress doneOf) */}
        <Fold
          step={1}
          title="상담"
          done={done.consult}
          summary={
            <FoldSummary
              parts={[platformLabel(site) ?? <Empty kind="miss" label="플랫폼 미정" />, site.expectedKw !== null && `예상 ${kwLabel(site.expectedKw)}`]}
              flags={flagsOf(site.checklist, 'consult')}
            />
          }
          action={
            canEdit && !editing ? (
              <Btn kind="quiet" size="sm" onClick={() => setEditing(true)}>
                수정
              </Btn>
            ) : undefined
          }
        >
          <div className="mt-3">
            {editing ? (
              <SiteForm
                siteId={site.id}
                initial={draftOf(site)}
                orgs={orgs}
                platformLock={platformLock(site)}
                onDone={() => setEditing(false)}
              />
            ) : (
              <>
                <dl className="grid grid-cols-[7rem_1fr] gap-x-4 gap-y-2.5">
                  {facts.map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt className={TEXT.label}>{label}</dt>
                      <dd className={TEXT.body}>{value}</dd>
                    </div>
                  ))}
                </dl>
                {site.review && <ReviewSnapshot site={site} />}
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <SiteFiles siteId={site.id} files={site.files} canEdit={can.files.consult} unsent={unsent} />
                </div>
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <p className={TEXT.label}>상담 메모</p>
                  <p className={`mt-1.5 whitespace-pre-line ${TEXT.body}`}>{site.memo ?? <Empty kind="wait" />}</p>
                </div>
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <SiteChecklist site={site} group="consult" canEdit={can.check.consult} />
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <BtnLink kind="side" size="md" href={review}>
                    부지 검토
                  </BtnLink>
                  {canRemove && (
                    <span className="ml-auto">
                      <Btn kind="undo" onClick={() => setAsking(true)}>
                        현장 지우기
                      </Btn>
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        </Fold>

        <SiteProgress site={site} can={can} orgs={orgs} />
      </div>

      <Confirm
        open={asking}
        title={`${site.name} 을(를) 지울까요?`}
        detail={`${site.id} 의 기록과 파일이 사라집니다. 번호는 다시 쓰지 않습니다.`}
        confirmLabel="지우기"
        busy={busy}
        busyLabel="지우는 중…"
        error={error}
        onConfirm={remove}
        onCancel={() => {
          setAsking(false);
          setError(null);
        }}
      />
    </div>
  );
}

/**
 * 부지 검토에서 넣은 현장 — 그때의 판정 · 용량 · 계통 한 줄(lib/solar/sites SiteReview). 검토는 DB 에 안 남아 넣을 때 적어 둔 것이다 —
 * 지금 다시 보려면 밑의 「부지 검토」가 그 주소로 다시 돈다.
 */
function ReviewSnapshot({ site }: { site: SolarSite }) {
  const r = site.review!;
  return (
    <div className="mt-4 border-t border-slate-100 pt-4">
      <GroupHead title="부지 검토" meta={`${dayOf(new Date(r.checkedAt))} 검토`} />
      <dl className="mt-2 grid grid-cols-[7rem_1fr] gap-x-4 gap-y-2">
        <dt className={TEXT.label}>판정</dt>
        <dd className={`${TEXT.body} flex flex-wrap items-center gap-2`}>
          <Tag tone={reviewTone(r.verdict)}>{r.verdict}</Tag>
          {r.because.length > 0 && <span>{r.because.join(' · ')}</span>}
        </dd>
        <dt className={TEXT.label}>설치 가능 용량</dt>
        <dd className={TEXT.body}>
          {r.capacityKw !== null ? <b className="font-bold tabular-nums">{kwLabel(r.capacityKw)}</b> : <Empty kind="wait" />}
          {(r.basis || r.areaM2 !== null) && (
            <span className={`ml-2 ${TEXT.meta}`}>
              {[r.basis, r.areaM2 !== null && `${r.areaM2.toLocaleString('ko-KR')}㎡`].filter(Boolean).join(' · ')}
            </span>
          )}
        </dd>
        <dt className={TEXT.label}>계통</dt>
        <dd className={TEXT.body}>{r.grid ?? <Empty kind="wait" />}</dd>
      </dl>
    </div>
  );
}
