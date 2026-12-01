/**
 * 공사 단가 — 실사 결과 추가공사비 · 자재비의 기본 단가(2026-12-01, 에코일렉 앱의 「공사 단가」를 옮겼다). 한백 관리자만 — 문은 (write) 레이아웃.
 * 공통 한 벌에 시공사마다 따로 정한 벌을 더한다(같은 날 「공사단가는 시공사별로 따로 기준을 갖고 갈 수 있나」 — components/site-survey/CostRulesPanel).
 * 단가 값은 DB(survey_cost_rules)에만 있다 — 저장소가 공개라서다(lib/site-survey-costs 머리말).
 */
import Link from 'next/link';
import CostRulesBoard, { type CostSheet } from '@/components/site-survey/CostRulesPanel';
import { userStore } from '@/lib/auth/users';
import { siteSurveyStore, type SavedCostRules } from '@/lib/data/site-surveys';
import { dayOf } from '@/lib/date';

export const metadata = { title: '공사 단가' };
export const dynamic = 'force-dynamic';

export default async function SurveyCostsPage({ searchParams }: { searchParams: { gc?: string } }) {
  const board = await siteSurveyStore.costRulesBoard();
  // 저장한 사람 이름 — 줄이 몇 안 된다(공통 + 따로 정한 시공사). 차례로 읽는다
  const names = new Map<string, string>();
  for (const x of [board.common, ...Object.values(board.own)]) {
    if (x.by && !names.has(x.by)) names.set(x.by, (await userStore.find(x.by))?.name ?? x.by);
  }
  const sheet = (x: SavedCostRules): CostSheet => ({
    rules: x.rules,
    updated: x.at ? `${dayOf(new Date(x.at))}${x.by ? ` · ${names.get(x.by) ?? x.by}` : ''}` : null,
  });
  const own = Object.fromEntries(Object.entries(board.own).map(([org, x]) => [org, sheet(x)]));
  const initial = searchParams.gc && board.gcOrgs.includes(searchParams.gc) ? searchParams.gc : null;
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-baseline gap-3">
        <h1 className="text-h1 font-black text-slate-900">공사 단가</h1>
        <Link href="/site-surveys" className="text-small font-semibold text-brand-800 underline decoration-brand-300 underline-offset-2">
          ← 실사관리
        </Link>
      </div>
      <CostRulesBoard common={sheet(board.common)} own={own} gcOrgs={board.gcOrgs} initial={initial} />
    </div>
  );
}
