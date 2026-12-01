/**
 * 실사 요청 (2026-12-01, 한백 「영업자가 실사요청」). 요청하는 사람은 영업사 · 턴키 · 한백 관리자다(lib/site-survey canRequest) —
 * 시공만 하는 협력사 · 열람 전용은 보드로 돌려보낸다. 협력사는 제 소속이 영업사이고 ★시공팀을 고른다★(같은 날 「영업자는 어떤 시공팀
 * 할건지 선택하게 해줘」 — 턴키는 제 소속이 미리 골라져 있다). 한백 관리자는 영업사 · 시공팀을 다 고른다(시공팀은 비워도 된다).
 */
import { redirect } from 'next/navigation';
import RequestForm from '@/components/site-survey/RequestForm';
import { PANEL } from '@/components/ui';
import { getSessionUser } from '@/lib/auth/session';
import { siteSurveyStore } from '@/lib/data/site-surveys';
import { canWrite } from '@/lib/roles';
import { canRequest } from '@/lib/site-survey';

export const metadata = { title: '실사 요청' };
export const dynamic = 'force-dynamic';

export default async function SiteSurveyNewPage() {
  const session = await getSessionUser();
  if (!session) redirect('/login?next=/site-surveys/new');
  if (!canRequest(session.role) || !canWrite(session.role)) redirect('/site-surveys');
  const admin = session.role === 'admin';
  // 차례로 읽는다 — DB 쿼리를 Promise.all 로 그냥 묶지 않는다(코드 규칙)
  const salesOrgs = admin ? await siteSurveyStore.salesOrgs() : undefined;
  const gcOrgs = await siteSurveyStore.gcOrgs();
  // 턴키는 제 소속이 시공팀으로 미리 골라져 있다 — 다른 시공팀을 고를 수도 있다
  const defaultGc = session.role === 'salesCons' && session.org && gcOrgs.includes(session.org) ? session.org : null;

  return (
    <div className="max-w-3xl">
      <h1 className="mb-5 text-h1 font-black text-slate-900">실사 요청</h1>
      <div className={`${PANEL} p-5`}>
        <RequestForm salesOrgs={salesOrgs} gcOrgs={gcOrgs} defaultGc={defaultGc} />
      </div>
    </div>
  );
}
