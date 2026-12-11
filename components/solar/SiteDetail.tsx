'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Btn, Confirm, Empty, GroupHead, PANEL, SectionHead, Tag, TEXT } from '@/components/ui';
import { dayOf } from '@/lib/date';
import { BOARD_HREF, BOARD_LABEL, boardOf, doneOf, stageOf, turnAnchorOf, turnOf } from '@/lib/solar/progress';
import { flagsOf } from '@/lib/solar/checklist';
import type { SiteNote, SolarSite } from '@/lib/solar/sites';
import { NoteThread } from '@/components/NoteThread';
import { uploadNoteFile } from '@/lib/solar/site-upload';
import { SiteFacts, SiteName } from './ConsultFacts';
import { FACT_FLOW, Facts, Row } from './facts';
import Fold from './Fold';
import { jumpToRow } from './jump';
import { FoldSummary, kwLabel, reviewTone, StageBadge, whoOf } from './progress-bits';
import { checkStatusOf } from './ui';
import SiteChecklist from './SiteChecklist';
import SiteProgress, { type ProgressCan } from './SiteProgress';

/**
 * 태양광 현장 한 곳 — 머리말(이름 · 단계 · 번호 · 접수 · 차례 · 현장 정보) 밑은 위에서 아래로 일의 차례다: ① 상담(부지 검토 · 첨부 · 메모 · 상담
 * 체크리스트) → ② 실사 → ③ 계약 → ④ 시공 (2026-12-07 실사관리 · 계약관리 · 시공관리). 되돌아가는 길은 지금 칸의 보드다.
 * ★현장 정보(주소 · 설치 형태 · 진행 플랫폼 · 예상 용량 · 고객 담당자 · 연락처 · 담당 협력사)는 머리말이다★(2026-12-11 사용자 「상담에 대한
 * 기본정보를 위로 올리는게 좋을거같아 현장명과 함께」 → 「4칸 요약 두 줄」 · ./ConsultFacts SiteFacts) — ① 안에 있을 때는 ①이 접히면 같이
 * 숨었다. 접히지 않는다. 실사 협력사와 실사 결과는 ②의 줄과 접힌 한 줄에 있다(같은 값을 한 화면에 두 번 두지 않는다 — 화면 규칙 5 · 그래서 ①의
 * 접힌 줄에서 담당 · 플랫폼 · 예상 용량을 뺐다). ★「차례」는 그 일이 서는 줄로 내려가는 고리다★ — 차례는
 * 머리말에 적혀 있는데 그 일을 하는 줄은 두 화면 아래였다(상담 접수의 「실사 협력사 배정」 1,780px · 실사 완료의 「제안」 2,270px — 1280×900).
 * 줄은 lib/solar/progress turnAnchorOf 가 정하고 jumpToRow 가 그 줄로 내려가 잠깐 비춘다. 현장명은 제목을 눌러 고친다(./ConsultFacts SiteName).
 * 지우기는 머리말의 반대쪽 끝(규칙 8 · 전기차 현장 상세와 같은 자리)이고 되묻는다 — ①이 접혀도 보인다(그전에는 ① 맨 밑이라 접히면 사라졌다).
 * 현장 정보의 값은 눌러 그 자리에서 고친다(./ConsultFacts — 그전의 「수정」 칩이 ①을 통째로 폼으로 바꾸던 것은 걷었다 · 화면 규칙 4).
 * 진행 플랫폼 · 예상 용량은 상담 때 적는 사실이다(2026-12-07). 플랫폼은 제안이 이어받으므로 ③의 제안 줄은 날짜만 적는다.
 * 부지 검토로 가는 길은 부지 검토 묶음 머리의 「다시 검토 →」(없으면 그 줄의 「검토하기 →」)이고 주소 · 설치 형태를 들고 간다(/solar/check?q=&mode=).
 * ★맨 위는 「진행현황 및 메모」다★(2026-12-08 한백 「현장누르면 진행현황과 메모를 따로 적을 수 있는 곳을 만들어」) — 어느 칸에도 안 들어가는
 * 사정을 한백과 그 현장의 협력사가 한 줄기로 남긴다(전기차 현장 상세와 같은 NoteThread · 저장소 lib/data/solar-site-notes). 단계마다 가르지
 * 않는다 — 현장 하나에 한 줄기. 입력칸은 한 줄로 접혀 있다가 누르면 펴진다(compact — 글이 없는 현장에서도 판이 190px 이라 할 일이 그만큼 밀렸다).
 * ★상담 메모 · 상담 첨부파일도 여기다★(2026-12-11 사용자 「상담메모는 없어도될거같고 첨부파일 넣는것도 진행현황 및 메모에」 — ①에 따로 있던 두 칸은
 * 걷었다 · migrations/0154 가 있던 것을 현장마다 첫 글로 옮겼다): 접수 때의 메모가 첫 글이 되고, 파일은 글에 붙인다(NoteThread attach).
 */
export default function SiteDetail({
  site,
  canEdit,
  canRemove,
  can,
  mine,
  orgs,
  createdByName,
  notes,
  noteAuthor,
  canPost,
  fresh = [],
}: {
  site: SolarSite;
  /** 상담 값 고치기 — 한백 관리자 · 그 현장의 담당 협력사 */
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
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stage = stageOf(site);
  const board = boardOf(stage);
  const turn = turnOf(site);
  const at = turnAnchorOf(site);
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

  // 현장 번호를 들고 간다 — 같은 부지를 검토하면 결과에 「SL-… 에 반영」이 선다(상담 값을 고치는 사람에게만 · check page)
  const review = `/solar/check?${new URLSearchParams({ q: site.address, mode: site.kind, site: site.id })}`;

  return (
    <div className="max-w-4xl">
      <Link href={BOARD_HREF[board]} className={`${TEXT.meta} hover:text-brand-800`}>
        ← {BOARD_LABEL[board]}
      </Link>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <SiteName site={site} canEdit={canEdit} />
        <StageBadge stage={stage} size="lg" />
        {/* 접수는 번호 곁 — 현장 정보 칸은 두 줄(여덟 칸)에 맞췄다 */}
        <span className={`${TEXT.meta} tabular-nums`}>
          {site.id} · {dayOf(new Date(site.createdAt))} 접수 · {createdByName}
        </span>
        {/* 지우기는 반대쪽 끝 — 자주 누르는 것과 붙여 두지 않는다(규칙 8). 여는 자리는 글자, 확정만 빨강(규칙 12) */}
        {canRemove && (
          <span className="ml-auto">
            <Btn kind="undo" onClick={() => setAsking(true)}>
              현장 지우기
            </Btn>
          </span>
        )}
      </div>
      {/* 끝난 · 멈춘 현장은 차례가 없다 — 단계 배지가 그 말이다 */}
      {turn && at && (
        <p className={`mt-1.5 ${TEXT.body}`}>
          {/* 고리다 — 그 줄로 내려가 비춘다(스크립트가 없어도 #id 로 내려간다). 내 차례면 사업 색 */}
          <a
            href={`#${at}`}
            onClick={(e) => {
              if (jumpToRow(at)) e.preventDefault();
            }}
            className={`underline underline-offset-[3px] transition ${
              mine ? 'font-black text-brand-700 decoration-brand-300 hover:text-brand-900' : 'font-semibold text-slate-600 decoration-slate-300 hover:text-slate-900'
            }`}
          >
            차례 · {whoOf(turn.who, site)} — {turn.what} <span aria-hidden>↓</span>
          </a>
        </p>
      )}

      <div className="mt-4">
        <SiteFacts site={site} canEdit={canEdit} orgs={orgs} />
      </div>

      <div className="mt-5 grid gap-4">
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
              compact
              attach={canPost ? (file, onPct) => uploadNoteFile(site.id, file, onPct) : undefined}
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
              parts={[site.review && `부지 검토 ${site.review.verdict}`]}
              flags={flagsOf(site.checklist, site.kind, 'consult')}
            />
          }
        >
          <div className="mt-3">
            {site.review ? (
              <ReviewSnapshot site={site} href={review} />
            ) : (
              // 부지 검토를 거치지 않은 현장(옛 접수 · API) — 그 자리에서 검토하러 간다(같은 부지면 결과에서 이 현장에 반영한다)
              <Facts>
                <Row label="부지 검토">
                  <span>
                    <Empty kind="wait" />
                    <ReviewLink href={review}>검토하기 →</ReviewLink>
                  </span>
                </Row>
              </Facts>
            )}
            <div className="mt-4 border-t border-slate-100 pt-4">
              <SiteChecklist site={site} group="consult" canEdit={can.check.consult} />
            </div>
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

/** 부지 검토로 가는 고리 — 글자 고리(그전에는 ① 맨 밑의 큰 단추라 이 묶음과 떨어져 있었고, 화면에서 가장 큰 단추였다) */
function ReviewLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="ml-2 text-small font-semibold text-brand-800 underline decoration-brand-300 underline-offset-2 hover:text-brand-900">
      {children}
    </Link>
  );
}

const factLine = (facts: readonly { label: string; value: string }[]): string => facts.map((f) => `${f.label} ${f.value}`).join(' · ');

/**
 * 부지 검토에서 넣은 현장 — 그때의 판정 · 용량 · 검토 항목(lib/solar/sites SiteReview). 검토는 DB 에 안 남아 넣을 때(또는 「SL-… 에 반영」할 때)
 * 적어 둔 것이다 — 지금 다시 보려면 머리의 「다시 검토 →」가 그 주소로 다시 돈다.
 * ★검토 항목★(2026-12-11 사용자 「부지검토에 있는 내용도 상담 접수하면 같이」) — 항목마다 결론 한 줄과 그 사실(건축면적 · 용도지역 · 선로 …).
 * 상태는 걸리는 것만 꼬리표다(조건부 · 미달 · 불가 · 확인 못함) — 체크리스트의 답과 같은 꼴(대부분 통과라 짚을 것이 덜 튄다). 그전에 넣은 현장은
 * 항목이 없어 계통 한 줄만 선다.
 */
function ReviewSnapshot({ site, href }: { site: SolarSite; href: string }) {
  const r = site.review!;
  return (
    <div>
      <GroupHead title="부지 검토" meta={`${dayOf(new Date(r.checkedAt))} 검토`}>
        <ReviewLink href={href}>다시 검토 →</ReviewLink>
      </GroupHead>
      <div className="mt-1">
        <Facts>
          <Row label="판정" flow>
            <Tag size="value" tone={reviewTone(r.verdict)}>
              {r.verdict}
            </Tag>
            {r.because.length > 0 && <span className="ml-2">{r.because.join(' · ')}</span>}
          </Row>
          <Row label="설치 가능 용량" flow>
            {r.capacityKw !== null ? <b className="font-bold tabular-nums">{kwLabel(r.capacityKw)}</b> : <Empty kind="wait" />}
            {(r.basis || r.areaM2 !== null) && (
              <span className={`ml-2 ${TEXT.meta}`}>
                {[r.basis, r.areaM2 !== null && `${r.areaM2.toLocaleString('ko-KR')}㎡`].filter(Boolean).join(' · ')}
              </span>
            )}
          </Row>
          {r.checks.length === 0 ? (
            <Row label="계통" flow>
              {r.grid ?? <Empty kind="wait" />}
            </Row>
          ) : (
            r.checks.map((c) => {
              const st = c.status === 'ok' ? null : checkStatusOf(c.status);
              return (
                <Row key={c.key} label={c.title}>
                  <div className={FACT_FLOW}>
                    <span className="break-keep">
                      {c.summary || <Empty kind="wait" />}
                      {st && (
                        <span className="ml-2 align-middle">
                          <Tag tone={st.tone}>{st.label}</Tag>
                        </span>
                      )}
                    </span>
                    {/* 사실은 두 줄까지 — 용도지역처럼 걸린 지역 · 지구가 많으면 결론보다 길어진다. 다 보려면 손을 얹는다(검토 화면에는 다 선다) */}
                    {c.facts.length > 0 && (
                      <p title={factLine(c.facts)} className={`mt-0.5 line-clamp-2 break-keep ${TEXT.meta}`}>{factLine(c.facts)}</p>
                    )}
                  </div>
                </Row>
              );
            })
          )}
        </Facts>
      </div>
    </div>
  );
}
