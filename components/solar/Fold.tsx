'use client';

import { useState, type ReactNode } from 'react';
import { PANEL, SectionHead } from '@/components/ui';

/**
 * 태양광 현장 상세의 구역 하나(① ~ ④) — 끝난 구간은 한 줄로 접힌다 (2026-12-10 사용자 「응 그렇게 해줘」 · 판정은 lib/solar/progress doneOf).
 * 끝난 ① 상담 · ② 실사가 펼쳐진 채 위를 차지해 지금 할 일이 맨 아래에 있었다.
 *
 * 접힌 줄은 구역 이름 + 그 구역의 요약(summary — 걸리는 체크리스트 답의 꼬리표 포함)이다. 판 전체가 누르는 자리고(손 · 마우스),
 * 제목 단추가 키보드 · 화면 읽기의 자리다(aria-expanded). ★처음 그릴 때만 접는다★ — 이 화면에서 마지막 답을 적어 구간이 끝나도 그 자리에서
 * 접히지 않는다(방금 한 일이 사라져 보인다). 펼친 끝난 구간은 제목 뒤 꺾쇠로 다시 접는다. 끝나지 않은 구간은 접는 단추가 없다.
 */
export default function Fold({
  step, title, done, summary, action, children,
}: {
  step: number;
  title: string;
  /** 끝난 구간인가 — 처음 그릴 때 접는다 */
  done: boolean;
  /** 접힌 줄의 요약 */
  summary: ReactNode;
  /** 펼쳤을 때 제목 뒤의 단추 */
  action?: ReactNode;
  /** 구역의 몸 — 머리 밑에 그대로 선다 */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(!done);
  // 끝나지 않은 구간은 접힌 채 두지 않는다 — 남이 답을 무르는 등으로 그 구간에 다시 할 일이 생기면 펼친다
  if (!open && done) {
    return (
      <section
        className={`${PANEL} cursor-pointer px-5 py-3.5 transition hover:border-brand-300`}
        onClick={() => setOpen(true)}
      >
        <SectionHead step={step} title={title} fold={{ open: false, onToggle: () => setOpen(true) }}>
          {summary}
        </SectionHead>
      </section>
    );
  }
  return (
    <section className={`${PANEL} p-5`}>
      <SectionHead step={step} title={title} action={action} fold={done ? { open: true, onToggle: () => setOpen(false) } : undefined} />
      {children}
    </section>
  );
}
