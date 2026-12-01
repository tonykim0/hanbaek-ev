/**
 * 공사 단가 — 실사 결과 추가공사비 · 자재비의 기본 단가(2026-12-01, 에코일렉 앱의 「공사 단가」를 옮겼다). 한백 관리자만 — 문은 (write) 레이아웃.
 * 단가 값은 DB(survey_cost_rules)에만 있다 — 저장소가 공개라서다(lib/site-survey-costs 머리말).
 */
import Link from 'next/link';
import CostRulesPanel from '@/components/site-survey/CostRulesPanel';
import { userStore } from '@/lib/auth/users';
import { siteSurveyStore } from '@/lib/data/site-surveys';
import { dayOf } from '@/lib/date';

export const metadata = { title: '공사 단가' };
export const dynamic = 'force-dynamic';

export default async function SurveyCostsPage() {
  const { rules, at, by } = await siteSurveyStore.costRulesSaved();
  const who = by ? ((await userStore.find(by))?.name ?? by) : null;
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-baseline gap-3">
        <h1 className="text-h1 font-black text-slate-900">공사 단가</h1>
        <Link href="/site-surveys" className="text-small font-semibold text-brand-800 underline decoration-brand-300 underline-offset-2">
          ← 실사관리
        </Link>
      </div>
      <CostRulesPanel rules={rules} updated={at ? `${dayOf(new Date(at))}${who ? ` · ${who}` : ''}` : null} />
    </div>
  );
}
