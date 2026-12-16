'use client';

/**
 * 보드 위의 고르기 — 태양광 실사관리의 「보드 | 표」(2026-12-14 사용자 「칸반말고 표로도」)와 「진행 중 · 보류 · 닫힘」(2026-12-16 — 오래 쉬는
 * 영업 · 닫힌 현장을 진행 중 칸에서 내렸다). 고른 것은 주소에 남는다(`?view=table` · `?show=hold` — 링크로 그 보기를 보낸다 · 첫 값은 주소에서
 * 뺀다). 다른 고르기의 값은 그대로 둔다(query — 서버가 지금 주소의 값을 넘긴다). 서버가 그 보기를 그리므로 주소만 바꾸고(replace — 뒤로가기
 * 이력이 안 쌓인다) 다시 그린 화면을 받는다. 받는 동안에도 고른 칩은 곧바로 바뀐다(누른 것이 먹었는지 그 자리에 보인다 — 화면 규칙 9).
 */
import { usePathname, useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Segments } from '@/components/ui';

export type BoardView = 'board' | 'table';

export const VIEW_OPTIONS = [
  { value: 'board', label: '보드' },
  { value: 'table', label: '표' },
] as const;

export default function ViewSwitch({
  param, value, options, query,
}: {
  /** 주소의 열쇠 — view · show */
  param: string;
  value: string;
  /** 첫 것이 기본값(주소에서 뺀다) */
  options: ReadonlyArray<{ value: string; label: string; count?: number }>;
  /** 지금 주소의 다른 고르기 값 — 이 고르기를 바꿔도 남는다 */
  query: Readonly<Record<string, string>>;
}) {
  const router = useRouter();
  const path = usePathname();
  const [picked, setPicked] = useState(value);
  const [, startTransition] = useTransition();
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? options[0].label;
  return (
    <Segments
      value={labelOf(picked)}
      options={options.map((o) => ({ key: o.label, count: o.count }))}
      onPick={(label) => {
        const next = options.find((o) => o.label === label)?.value ?? options[0].value;
        if (next === picked) return;
        setPicked(next);
        const q = new URLSearchParams({ ...query });
        q.delete(param);
        if (next !== options[0].value) q.set(param, next);
        const search = q.toString();
        startTransition(() => router.replace(search ? `${path}?${search}` : path, { scroll: false }));
      }}
    />
  );
}
