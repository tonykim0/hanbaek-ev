/**
 * 실사 요청 (2026-12-01, 한백 「영업자가 실사요청」). 요청하는 사람은 영업사 · 한백 관리자다(lib/site-survey canRequest) — 턴키 · 시공만
 * 하는 협력사 · 열람 전용은 보드로 돌려보낸다(12-02 「턴키는 요청이 따로없어」). 영업사는 제 소속이 영업사이고 ★시공팀은 고르지 않는다 —
 * 한백이 배정한다★(같은 날 「영업자가 실사요청 할 때 시공팀은 한백이 배정하는걸로」). 한백 관리자는 영업사를 고르고 시공팀은 골라도 비워도 된다.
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
  const gcOrgs = admin ? await siteSurveyStore.gcOrgs() : undefined;

  return (
    <div className="max-w-3xl">
      <h1 className="mb-5 text-h1 font-black text-slate-900">실사 요청</h1>
      <div className={`${PANEL} p-5`}>
        <RequestForm salesOrgs={salesOrgs} gcOrgs={gcOrgs} />
      </div>
    </div>
  );
}
