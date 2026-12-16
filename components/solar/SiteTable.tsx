'use client';

/**
 * 태양광 진행 표 — 실사관리의 「표」 보기 (2026-12-14 사용자 「실사관리에서 칸반말고 표로도 실사관리를 볼 수 있게해줘」).
 *
 * 보드와 같은 현장을 한 줄씩 — 칸 · 소식 · 다음 확인 · 차례 · 용량 · 협력사 · 실사 · 체크리스트 · 지금 상황을 보드 카드와 같은 말로(줄은
 * 서버가 셈해 준다 — site-rows). 보드는 닫힘 칸의 최근 30장만 세우지만 표는 다 싣는다. 보드 위의 갈래(진행 중 · 보류 · 닫힘)를 같이 따른다.
 * 열의 차례는 훑는 차례다 — 어디 서 있나(단계) → 살아 있나(소식 · 다음 확인 — 2026-12-16 「머문 날」을 걷었다: 호흡이 긴 영업은 다 커서
 * 쓸모가 없었다 · lib/solar/pipeline) → 누가 무엇을(차례) → 얼마나(용량 · 진행 플랫폼) → 누구와 · 실사 → 그 밖. 앞의 것들이 첫 화면에 들고
 * 나머지는 가로로 민다. 머리글을 눌러 줄 세운다(현장 · 단계 · 소식 · 다음 확인 · 용량 · 실사일 · 접수일). 처음은 보드의 차례 — 칸 차례, 같은 칸은
 * 다음 확인이 이른 것 → 오래 조용한 것이 위, 닫힌 칸은 최근 것이 위.
 * ★표는 페이지와 같이 스크롤하고 머리 줄 · 현장 열 · 가로 스크롤 막대는 화면에 붙는다★ — 전기차 표(components/ProjectTable)와 같은 훅이다
 * (lib/use-page-scroll — 제 상자 안에서 따로 스크롤하는 표는 전기차에서 걷었다). 붙은 칸은 제 바탕이 있어야 밀려 들어오는 글자가 안 비친다.
 * 맨 밑 합계 줄의 용량은 끝 칸이 아닌 줄만 더한다(lib/solar/pipeline). 끝 칸 줄의 용량은 옅게 적어 합에 안 든 것을 보인다.
 * 칸 정렬은 화면 규칙 13 — 현장 열만 왼쪽, 여러 줄로 쌓이는 글(차례 · 지금 상황)은 왼쪽, 나머지는 가운데.
 */
import Link from 'next/link';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Blank, Empty, Tag, Td } from '@/components/ui';
import { usePageScroll } from '@/lib/use-page-scroll';
import { followOrder, sumKw } from '@/lib/solar/pipeline';
import { KwSumText, ResultTag, StageBadge } from './progress-bits';
import type { SiteRow } from './site-rows';

type SortKey = 'name' | 'stage' | 'touch' | 'due' | 'kw' | 'surveyDate' | 'created';

/** 처음 누를 때 큰 것부터인 열 — 용량은 큰 현장, 접수일은 최근 현장이 먼저 궁금하다 */
const DESC_FIRST: readonly SortKey[] = ['kw', 'created'];

/** 보드와 같은 차례 — 칸 차례, 같은 칸은 다음 확인이 이른 것 → 오래 조용한 것이 위(끝 칸은 최근 것이 위) */
function byStage(a: SiteRow, b: SiteRow): number {
  return a.stageIdx - b.stageIdx || (a.ended ? b.since.localeCompare(a.since) : followOrder(a.follow, b.follow));
}

const VALUE: Record<Exclude<SortKey, 'stage'>, (r: SiteRow) => string | number | null> = {
  name: (r) => r.name,
  touch: (r) => (r.ended ? null : r.follow.touch),
  due: (r) => r.follow.due,
  kw: (r) => r.kw,
  surveyDate: (r) => r.surveyDate,
  created: (r) => r.createdAt,
};

/** 줄 세우기 — 빈 값은 어느 쪽으로 세워도 맨 밑이다(값 있는 줄을 먼저 훑게). 같으면 보드의 차례 */
function order(rows: readonly SiteRow[], key: SortKey, desc: boolean): SiteRow[] {
  if (key === 'stage') return [...rows].sort((a, b) => (desc ? -byStage(a, b) : byStage(a, b)));
  const val = VALUE[key];
  return [...rows].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    if (x === null || y === null) return x === y ? byStage(a, b) : x === null ? 1 : -1;
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'ko');
    return (desc ? -c : c) || byStage(a, b);
  });
}

/** 표의 날짜는 두 자리 해까지 — 「26-12-03」(전기차 표의 「최근 완료」와 같은 꼴) */
const shortDay = (d: string): string => d.slice(2);

/*
 * 현장 열을 붙이는 칸 — 전기차 표와 같은 그림자 선(표가 border-collapse 라 칸의 테두리는 칸을 따라 붙지 않고 밀려간다).
 * 줄 위의 옅은 바탕은 불투명 brand-50 이다 — 붙은 칸과 줄이 같은 색이어야 한 줄로 읽힌다. 머리 칸은 몸 칸보다 위다(머리 줄도 위에 붙는다).
 */
const PIN_HEAD = 'sticky left-0 z-20 bg-slate-50 shadow-[inset_-1px_0_0_theme(colors.slate.200),inset_0_-1px_0_theme(colors.slate.200)]';
const PIN_CELL = 'sticky left-0 z-[1] bg-white group-hover:bg-brand-50 shadow-[inset_-1px_0_0_theme(colors.slate.200)]';
const PIN_FOOT = 'sticky left-0 z-[1] bg-slate-50 shadow-[inset_-1px_0_0_theme(colors.slate.200),inset_0_1px_0_theme(colors.slate.200)]';
const HEAD_LINE = 'shadow-[inset_0_-1px_0_theme(colors.slate.200)]';
const FOOT_LINE = 'shadow-[inset_0_1px_0_theme(colors.slate.200)]';

/** 열 하나 — 머리 · 줄 세우는 열쇠 · 칸. 열의 차례를 바꿔도 합계 줄의 용량은 용량 열 밑에 선다(열쇠로 찾는다) */
type Col = {
  key: string;
  head: string;
  sort?: SortKey;
  /** 여러 줄로 쌓이는 글 — 왼쪽 */
  left?: boolean;
  /** 자릿수 글꼴(날짜 · 수) */
  num?: boolean;
  className?: string;
  cell: (r: SiteRow) => ReactNode;
};

/** 넣어야 하는데 안 넣은 값 — 끝 칸 줄에서는 더 넣을 일이 없어 「—」 */
const missOr = (r: SiteRow, label?: string): ReactNode => (r.ended ? <Empty kind="wait" /> : <Empty kind="miss" label={label} />);

const COLS: Col[] = [
  {
    key: 'stage',
    head: '단계',
    sort: 'stage',
    className: 'whitespace-nowrap',
    cell: (r) => <StageBadge stage={r.stage} />,
  },
  {
    key: 'touch',
    head: '소식',
    sort: 'touch',
    num: true,
    className: 'whitespace-nowrap text-slate-600',
    // 마지막 소식 — 30일 넘게 조용하면 노랑(보드 카드와 같다) · 끝 칸은 더 기다릴 것이 없다
    cell: (r) => (r.touch ? <span className={r.touch.quiet ? 'font-bold text-amber-700' : ''}>{r.touch.label}</span> : <Empty kind="wait" />),
  },
  {
    key: 'due',
    head: '다음 확인',
    sort: 'due',
    num: true,
    className: 'whitespace-nowrap text-slate-600',
    // 지금 상황의 확인할 날 · 보류의 재접촉일 — 지남 빨강 · 오늘 노랑
    cell: (r) =>
      r.follow.due ? (
        <span className={r.dueState === 'late' ? 'font-bold text-red-700' : r.dueState === 'today' ? 'font-bold text-amber-700' : ''}>
          {r.hold && '재접촉 '}
          {shortDay(r.follow.due)}
          {r.dueState === 'late' ? ' · 지남' : r.dueState === 'today' ? ' · 오늘' : ''}
        </span>
      ) : (
        <Empty kind="wait" />
      ),
  },
  {
    key: 'turn',
    head: '차례',
    left: true,
    className: 'min-w-[180px] max-w-[240px]',
    cell: (r) =>
      r.turn ? (
        <span className={`text-small leading-snug ${r.turn.mine ? 'font-black text-brand-700' : 'font-semibold text-slate-600'}`}>{r.turn.text}</span>
      ) : (
        <Empty kind="wait" />
      ),
  },
  {
    key: 'kw',
    head: '용량(kW)',
    sort: 'kw',
    num: true,
    className: 'whitespace-nowrap',
    cell: (r) =>
      r.kw !== null ? (
        <>
          {/* 끝 칸 줄은 옅게 — 합계(잠재물량)에 안 든다 */}
          <span className={r.ended ? 'font-semibold text-slate-500' : 'font-bold text-slate-800'}>{r.kw.toLocaleString('ko-KR')}</span>
          <span className="ml-1 text-tiny text-slate-500">{r.basis}</span>
        </>
      ) : (
        missOr(r, '용량 미정')
      ),
  },
  {
    key: 'platform',
    head: '진행 플랫폼',
    className: 'whitespace-nowrap text-slate-700',
    cell: (r) => r.platform ?? missOr(r, '플랫폼 미정'),
  },
  {
    key: 'org',
    head: '담당 협력사',
    className: 'whitespace-nowrap text-slate-700',
    cell: (r) => r.org ?? <Empty kind="miss" />,
  },
  {
    key: 'surveyOrg',
    head: '실사 협력사',
    className: 'whitespace-nowrap text-slate-700',
    cell: (r) => r.surveyOrg ?? missOr(r),
  },
  {
    key: 'surveyDate',
    head: '실사일',
    sort: 'surveyDate',
    num: true,
    className: 'whitespace-nowrap text-slate-600',
    // 실사 협력사가 정해졌는데 날이 없다 — 그 협력사가 잡을 차례(넣어야 하는데 안 넣음). 배정 전이면 아직 올 때가 아니다
    cell: (r) => (r.surveyDate ? shortDay(r.surveyDate) : r.surveyOrg ? missOr(r) : <Empty kind="wait" />),
  },
  {
    key: 'result',
    head: '실사 결과',
    className: 'whitespace-nowrap',
    cell: (r) => (r.surveyResult ? <ResultTag result={r.surveyResult} /> : <Empty kind="wait" />),
  },
  {
    key: 'checks',
    head: '체크리스트',
    className: 'min-w-[150px]',
    cell: (r) =>
      r.checks ? (
        <div className="flex flex-col items-center gap-1">
          <span className="whitespace-nowrap text-small text-slate-700">
            {r.checks.map((c, i) => (
              <span key={c.name} className={c.done === c.total ? 'text-slate-500' : ''}>
                {i > 0 && <span aria-hidden className="text-slate-500"> · </span>}
                {c.name} <span className="tabular-nums">{c.done}/{c.total}</span>
              </span>
            ))}
          </span>
          {r.flags.length > 0 && (
            <span className="flex flex-wrap justify-center gap-1">
              {r.flags.map((f) => (
                <Tag key={f.key} tone={f.tone}>
                  {f.text}
                </Tag>
              ))}
            </span>
          )}
        </div>
      ) : (
        <Empty kind="wait" />
      ),
  },
  {
    key: 'now',
    head: '지금 상황',
    left: true,
    className: 'min-w-[220px] max-w-[320px]',
    // 보류면 그 사유가 먼저다 — 왜 쉬는지(재접촉일은 「다음 확인」 열)
    cell: (r) =>
      r.now || r.hold ? (
        <>
          {r.hold && (
            <p className="line-clamp-2 break-keep text-small text-slate-700">
              <b className="font-bold text-slate-800">보류</b> · {r.hold.reason}
            </p>
          )}
          {r.now && (
            <div className={r.hold ? 'mt-1' : ''}>
              <p className="line-clamp-2 break-keep text-small font-semibold text-slate-800">{r.now.body}</p>
              <p className="mt-0.5 text-tiny text-slate-500">{r.now.meta}</p>
            </div>
          )}
        </>
      ) : (
        <Empty kind="wait" />
      ),
  },
  { key: 'kind', head: '형태', className: 'whitespace-nowrap text-slate-600', cell: (r) => r.kind },
  {
    key: 'created',
    head: '접수일',
    sort: 'created',
    num: true,
    className: 'whitespace-nowrap text-slate-500',
    cell: (r) => shortDay(r.createdAt),
  },
];

export default function SiteTable({ rows, label }: {
  rows: SiteRow[];
  /** 빈 표의 말 — 「실사관리 현장 0건」 */
  label: string;
}) {
  const [sort, setSort] = useState<SortKey>('stage');
  const [desc, setDesc] = useState(false);
  const sorted = useMemo(() => order(rows, sort, desc), [rows, sort, desc]);
  // 합계 줄의 용량 — 진행 중인 줄만(끝 칸은 물량이 아니다 · 잠재물량과 같은 셈)
  const live = rows.filter((r) => !r.ended);
  const liveKw = sumKw(live.map((r) => r.kw));
  const rail = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  usePageScroll(rail, box, rows.length > 0);

  if (rows.length === 0) return <Blank>{label} 0건</Blank>;

  /** 머리 칸 — 줄 세우는 열이면 누르는 단추(▴ 오름 · ▾ 내림), 아니면 글자 */
  function head(id: string, text: string, key: SortKey | undefined, opts: { left?: boolean; pin?: boolean } = {}): ReactNode {
    const on = key !== undefined && sort === key;
    return (
      <th
        key={id}
        aria-sort={on ? (desc ? 'descending' : 'ascending') : undefined}
        className={`whitespace-nowrap px-3 py-2 ${opts.left ? 'text-left' : 'text-center'} ${opts.pin ? PIN_HEAD : HEAD_LINE}`}
      >
        {key ? (
          <button
            type="button"
            onClick={() => {
              if (on) setDesc((v) => !v);
              else {
                setSort(key);
                setDesc(DESC_FIRST.includes(key));
              }
            }}
            className={`inline-flex items-center gap-1 font-bold transition hover:text-slate-800 ${on ? 'text-brand-800' : 'text-slate-500'}`}
          >
            {text}
            <span aria-hidden className={on ? 'text-brand-600' : 'text-transparent'}>
              {desc ? '▾' : '▴'}
            </span>
          </button>
        ) : (
          <span className="font-bold text-slate-500">{text}</span>
        )}
      </th>
    );
  }

  return (
    // 레일 — 표의 온 높이만큼 페이지에 자리를 잡는다(overflow 를 주지 않는다 — 주면 그것이 스크롤 상자가 되어 안의 상자가 화면에 못 붙는다)
    <div ref={rail}>
      {/* 상단 바 밑에 붙는 상자 — 가로는 이 상자가, 세로는 페이지가 민다 */}
      <div
        ref={box}
        className="sticky overflow-x-auto overflow-y-hidden rounded-panel border border-slate-200 bg-white"
        style={{ top: 'var(--console-top, 48px)' }}
      >
        <table className="w-full text-center text-base" style={{ minWidth: 1700 }}>
          <thead className="sticky top-0 z-10 bg-slate-50 text-tiny tracking-[0.06em]">
            <tr>
              {head('site', '현장', 'name', { left: true, pin: true })}
              {COLS.map((c) => head(c.key, c.head, c.sort, { left: c.left }))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sorted.map((r) => (
              <tr key={r.id} className="group transition hover:bg-brand-50">
                <td className={`min-w-[240px] max-w-[300px] px-3 py-2.5 text-left align-top ${PIN_CELL}`}>
                  <Link href={`/solar/sites/${r.id}`} className="font-bold text-slate-900 hover:text-brand-800 hover:underline">
                    {r.name}
                  </Link>
                  <span className="ml-2 whitespace-nowrap text-tiny tabular-nums text-slate-500">{r.id}</span>
                  <p className="mt-0.5 text-tiny text-slate-500">{r.address}</p>
                </td>
                {COLS.map((c) => (
                  <Td key={c.key} num={c.num} left={c.left} className={c.className}>
                    {c.cell(r)}
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
          {/* 합계 줄 — 줄 수 · 진행 중인 줄의 용량 합(끝 칸은 물량이 아니다). 상자 밑에 붙이지 않는다(전기차 표 2026-11-19 「아래는 고정하고싶지않아」) */}
          <tfoot className="bg-slate-50">
            <tr>
              <td className={`px-3 py-2.5 text-left font-bold text-slate-700 ${PIN_FOOT}`}>
                합계 <span className="tabular-nums">{rows.length}</span>곳
                {live.length < rows.length && (
                  <span className="font-semibold text-slate-500">
                    {' · '}진행 중 <span className="tabular-nums">{live.length}</span>곳
                  </span>
                )}
              </td>
              {COLS.map((c) => (
                <td key={c.key} className={`whitespace-nowrap px-3 py-2.5 font-bold text-slate-800 ${FOOT_LINE}`}>
                  {c.key === 'kw' && (liveKw.count > 0 ? <KwSumText sum={liveKw} /> : <Empty kind="wait" />)}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
