'use client';

/**
 * 알림 목록 — 진행현황 글 · 서류 반려 · 누락 서류 보완요청 · 환경부 대기번호·승인 · 공지 메모 (app/(console)/notifications).
 *
 * 한 줄 = 알림 하나: 현장 · 탭(계약·시공) · 누가 · 언제, 그 밑에 본문 두 줄. 반려·보완요청은 본문 앞에 붉은
 * 꼬리표(「반려 — 계약서」)가 서고 본문이 한백의 메시지(반려 사유)다. 환경부 대기번호·승인은 초록 꼬리표 — 막힌 일이
 * 아니라 열린 일이다. 에이전트 담당이 못 한 일(「설치승인서 없음 — 메일 못 보냄」, lib/site-mail)은 붉은 꼬리표에 「AI 담당」이
 * 쓴 쪽으로 선다 — 누르면 서류 칸이 있는 계약 탭이다. 담당의 정기 알림(「열린구매 상신 — 11월 10일 정기결제」, lib/agents/open-purchase)은
 * 현장이 없다 — 머리에 그 담당, 노란 꼬리표(사람이 할 일이다), 누르면 그 담당과의 대화고 거기를 열면 읽힌다(ReadAgentAlarms).
 * 한전 여유용량 조회가 돌아오거나 끊긴 것(매일 아침 크론 · lib/solar/kepco-health — 태양광, 한백 관리자)은 머리가 「한전 여유용량」, 쓴 쪽이
 * 「자동 확인」 · 돌아옴은 초록 · 끊김은 노랑이고, 누르면 제안서 생성이다 — 갈 화면에 읽을 자리가 없어 누를 때 그 한 줄을 읽음으로 찍는다.
 * 태양광 현장의 진행현황 글(2026-12-08 · lib/data/solar-site-notes)은 머리가 그 현장 · 갈래가 「진행현황」이고, 누르면 그 현장 상세다 —
 * 태양광 현장은 탭이 없어 상세를 열면 그 현장의 글 알림이 다 읽힌다(NoteThread).
 * 안 읽은 줄은 굵고 왼쪽에 점이 선다. 줄을 누르면 그 현장의 그 탭으로 간다 — 그 탭을 열면 그 갈래의 알림이 읽힌다(ProgressLog).
 */
import { BIZ_NOTICES, type Biz } from '@/lib/biz';
import Link from 'next/link';
import { useState } from 'react';
import { isSourceNotice, type NoteNotification } from '@/types/project';
import { TAB_OF_SCOPE } from '@/lib/notify';
import { Btn, Err, Tag } from '@/components/ui';
import { NOTIFICATIONS_CHANGED } from '@/lib/notify-events';

/**
 * 줄을 누르면 가는 곳 — 현장 알림은 그 현장의 그 탭, 공지 메모는 그 공지
 * (/notices?open=… — 공지 화면이 그 공지를 펼치고 그리로 내려간다, 거기서 읽힌다).
 * 공지 메모 알림은 그 공지의 사업에 선다(migrations/0116) — 이 목록의 사업이 곧 그 공지의 사업이라 그 사업의 공지 화면으로 간다.
 */
function hrefOf(n: NoteNotification, biz: Biz): string {
  if (n.kind === 'notice' && n.noticeId) return `${BIZ_NOTICES[biz]}?open=${encodeURIComponent(n.noticeId)}`;
  if (n.kind === 'remind' && n.agentId) return `/admin/agents/${encodeURIComponent(n.agentId)}`;
  // 한전 여유용량 — 그 칸을 쓰는 것이 제안서다(모햇 · 루모라 지붕임대)
  if (isSourceNotice(n.kind)) return '/solar/proposals';
  // 태양광 현장의 진행현황 글 — 그 현장 상세(진행현황 및 메모가 맨 위다)
  if (n.kind === 'siteNote' && n.siteId) return `/solar/sites/${encodeURIComponent(n.siteId)}`;
  return `/projects/${encodeURIComponent(n.projectId ?? '')}?tab=${TAB_OF_SCOPE[n.scope ?? '시공']}`;
}

/**
 * 꼬리표의 색 — 열린 일(환경부 대기번호·승인)은 초록, 정해진 날에 사람이 할 일(담당의 정기 알림)과 되돌려진 일(승인 취소 —
 * 막힌 것이 아니라 아직 기다리는 중이다)은 노랑, 막힌 것(반려·보완요청·담당이 못 한 일)은 빨강(ui.tsx 말투)
 */
const toneOf = (n: NoteNotification) =>
  n.kind === 'approval' || n.kind === 'queue' || n.kind === 'kepcoUp' ? 'ok'
    : n.kind === 'remind' || n.kind === 'approvalCancel' || n.kind === 'kepcoDown' ? 'warn' : 'stop';

/**
 * 줄의 머리와 갈래 — 공지 메모는 그 공지 · 「공지」, 담당의 정기 알림은 그 담당 · 「AI에이전트」, 한전 여유용량은 그 이름 · 「제안서 생성」
 * (누르면 가는 곳), 태양광 현장 글은 그 현장 · 「진행현황」(탭이 없다), 나머지는 현장 · 탭
 */
const headOf = (n: NoteNotification) =>
  n.kind === 'notice' ? n.noticeTitle : n.kind === 'remind' ? n.agentName : isSourceNotice(n.kind) ? '한전 여유용량'
    : n.kind === 'siteNote' ? n.siteName : n.projectName;
const laneOf = (n: NoteNotification) =>
  n.kind === 'notice' ? '공지' : n.kind === 'remind' ? 'AI에이전트' : isSourceNotice(n.kind) ? '제안서 생성'
    : n.kind === 'siteNote' ? '진행현황' : n.scope;

export default function NotificationList({ items, viewingAs, biz = 'ev' }: {
  items: NoteNotification[];
  /** 이 목록의 사업 — 「모두 읽음」이 그 사업의 것만 찍는다(migrations/0107) */
  biz?: Biz;
  /** 대행 중이면 그 계정 이름 — 그동안은 읽음을 찍지 않는다(라우트가 거른다) */
  viewingAs: string | null;
}) {
  const [list, setList] = useState(items);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unread = list.filter((n) => !n.read).length;

  /**
   * 갈 화면에 읽을 자리가 없는 알림(한전 여유용량)은 누를 때 그 한 줄을 읽음으로 — 화면을 떠나도 끝나게 keepalive. 대행 중에는 찍지 않는다
   * (라우트도 거른다). 못 찍어도 넘어가는 것은 막지 않는다 — 안 읽은 줄로 남을 뿐이다.
   */
  function readOnLeave(n: NoteNotification) {
    if (n.read || viewingAs || !isSourceNotice(n.kind)) return;
    setList((l) => l.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    void fetch('/api/notifications/read', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: n.id }), keepalive: true,
    }).then((r) => { if (r.ok) window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED)); }).catch(() => undefined);
  }

  async function readAll() {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch('/api/notifications/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ biz }) });
      if (!r.ok) throw new Error();
      setList((l) => l.map((n) => ({ ...n, read: true })));
      window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
    } catch {
      setError('읽음으로 바꾸지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-small font-bold tabular-nums text-slate-500">
          {list.length}건 · 안 읽음 {unread}
        </span>
        {viewingAs ? (
          <span className="ml-auto text-tiny font-bold text-slate-500">{viewingAs} 계정으로 보는 중 — 읽음은 바뀌지 않습니다</span>
        ) : (
          <span className="ml-auto flex items-center gap-2">
            <Err>{error}</Err>
            <Btn size="sm" kind="quiet" disabled={unread === 0} busy={busy} busyLabel="바꾸는 중…" onClick={() => void readAll()}>
              모두 읽음
            </Btn>
          </span>
        )}
      </div>
      {list.length > 0 && (
        <ol className="divide-y divide-slate-100 rounded-panel border border-slate-200 bg-white">
          {list.map((n) => (
            <li key={n.id}>
              <Link
                href={hrefOf(n, biz)}
                onClick={() => readOnLeave(n)}
                className="flex gap-3 px-4 py-3 transition hover:bg-slate-50"
              >
                <span
                  aria-label={n.read ? undefined : '안 읽음'}
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? 'bg-transparent' : 'bg-amber-500'}`}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className={`truncate ${n.read ? 'font-semibold text-slate-600' : 'font-black text-slate-900'}`}>
                      {headOf(n)}
                    </span>
                    {/* 갈래 꼬리표 — 현장 알림은 탭(계약·시공·기성), 공지 메모는 「공지」, 담당의 정기 알림은 「AI에이전트」, 한전 여유용량은 「제안서 생성」,
                        태양광 현장 글은 「진행현황」 */}
                    <span className="rounded-tag bg-slate-100 px-1.5 py-0.5 text-tiny leading-tight font-bold text-slate-500">
                      {laneOf(n)}
                    </span>
                    <span className={`rounded-tag px-1.5 py-0.5 text-tiny leading-tight font-black ${
                      n.author === '한백' ? 'bg-slate-900 text-white' : 'bg-brand-100 text-brand-900'
                    }`}>
                      {n.author}
                    </span>
                    <span className="ml-auto shrink-0 text-tiny tabular-nums text-slate-500">{n.at}</span>
                  </span>
                  <span className={`mt-1 line-clamp-2 whitespace-pre-wrap break-keep text-base leading-relaxed ${n.read ? 'text-slate-500' : 'text-slate-800'}`}>
                    {n.title && <span className="mr-1.5"><Tag tone={toneOf(n)}>{n.title}</Tag></span>}
                    {n.body}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
