'use client';

/**
 * 진행현황 및 메모 — 전기차 현장 상세의 탭마다 한 갈래(계약 · 시공 · 기성).
 *
 * ★어느 칸에도 안 들어가는 사정이 여기 온다.★ 관리사무소가 공사를 미뤘다, 한전 불입이
 * 지연됐다 — 날짜 칸이나 서류 칸으로는 적을 수 없고, 전화로만 오가면 다음 사람이 모른다.
 *
 * 입력칸 · 글 목록 · 고치기 · 지우기 · 「새 글」은 components/NoteThread 에 있다 — 태양광 현장 상세도 같은 것을 쓴다(2026-12-08).
 * 여기는 전기차의 몫만: 머리(제목 · 건수 · 기성 갈래의 「한백만 봄」) · 글 주소 · 갈래 · 갈래마다의 예.
 */
import type { NoteScope, ProjectNote } from '@/types/project';
import { Badge, TEXT } from '@/components/ui';
import { NoteThread } from '@/components/NoteThread';

export function ProgressLog({
  projectId, notes, author, scope, canPost, fresh = [], unread = false,
}: {
  projectId: string;
  /** ★이 갈래의 글만 넘긴다★ — 거르는 것은 부르는 쪽(탭)이 한다 */
  notes: ProjectNote[];
  /** 지금 남기면 붙을 이름 — 서버가 적는 값과 같다 */
  author: string;
  /**
   * 어느 탭의 자리인가 (한백 지시 2026-09-17) — 여기서 남긴 글은 이 갈래로 남는다.
   * 머리말 아래 한 자리에 다 쌓일 때는 계약 이야기와 시공 사정이 한 줄기로 섞였다.
   */
  scope: NoteScope;
  /** 남길 수 있는 사람인가 — 열람 전용에게는 입력칸을 주지 않는다(NoteThread) */
  canPost: boolean;
  /** 내가 아직 안 읽은 글 — 「새 글」로 보이고, 이 탭을 열면 이 갈래의 알림을 읽음으로 찍는다(NoteThread) */
  fresh?: string[];
  /** 이 갈래에 안 읽은 알림이 있다 — 글이 아닌 것(반려·보완요청)까지. 이 탭을 열면 읽음으로 찍는다 */
  unread?: boolean;
}) {
  return (
    // 자리(위 선·여백)는 부모가 정한다 — 머리말 오른쪽 열에 설 때와 아래에 쌓일 때가 다르다
    <section>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h2 className="text-lead font-black text-slate-900">진행현황 및 메모</h2>
        <span className={`${TEXT.meta} tabular-nums`}>{notes.length}건</span>
        {/* 기성 갈래는 한백끼리의 기록이다 — 협력사에게는 그 탭이 없고 응답에서도 빠진다(redactForViewer).
            계약·시공 갈래는 협력사와 같이 쓰고 알림이 가는 자리라, 어느 쪽인지 머리에서 보인다(2026-10-05) */}
        {scope === '기성' && <span className="self-center"><Badge tone="hold">한백만 봄</Badge></span>}
      </div>
      <NoteThread
        endpoint={`/api/projects/${projectId}/notes`}
        extra={{ scope }}
        readScope={{ projectId, scope }}
        notes={notes}
        author={author}
        canPost={canPost}
        fresh={fresh}
        unread={unread}
        placeholder={scope === '계약'
          ? '예) 입주자대표회의 의결 지연 — 다음 달 첫째 주 재상정'
          : '예) 관리사무소 요청으로 착공 2주 연기 — 3월 첫째 주 재협의'}
      />
    </section>
  );
}
