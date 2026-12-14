'use client';

/**
 * 보드 · 표 고르기 — 태양광 실사관리(2026-12-14 사용자 「칸반말고 표로도」). 고른 보기는 주소에 남는다(`?view=table` — 링크로 그 보기를
 * 보낸다 · 전기차 계약관리와 같은 열쇠). 서버가 그 보기를 그리므로 주소만 바꾸고(replace — 뒤로가기 이력이 안 쌓인다) 다시 그린 화면을 받는다.
 * 받는 동안에도 고른 칩은 곧바로 바뀐다(누른 것이 먹었는지 그 자리에 보인다 — 화면 규칙 9).
 */
import { usePathname, useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Segments } from '@/components/ui';

export type BoardView = 'board' | 'table';

const LABEL: Record<BoardView, string> = { board: '보드', table: '표' };

export default function ViewSwitch({ view }: { view: BoardView }) {
  const router = useRouter();
  const path = usePathname();
  const [picked, setPicked] = useState<BoardView>(view);
  const [, startTransition] = useTransition();
  return (
    <Segments
      value={LABEL[picked]}
      options={[{ key: LABEL.board }, { key: LABEL.table }]}
      onPick={(key) => {
        const next: BoardView = key === LABEL.table ? 'table' : 'board';
        if (next === picked) return;
        setPicked(next);
        startTransition(() => router.replace(next === 'table' ? `${path}?view=table` : path, { scroll: false }));
      }}
    />
  );
}
