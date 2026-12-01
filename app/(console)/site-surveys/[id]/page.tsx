/**
 * 실사 한 건 (2026-12-01). 남의 실사 · 없는 실사는 같은 404 다(있는지도 안 알린다).
 * 누가 무엇을 하는지는 lib/site-survey 의 판정으로 여기서 셈해 화면에 넘기고, 저장소가 잠근 줄로 한 번 더 본다.
 */
import { notFound, redirect } from 'next/navigation';
import SurveyDetail, { type SurveyCan } from '@/components/site-survey/SurveyDetail';
import { getSessionUser, viewerOf } from '@/lib/auth/session';
import { userStore } from '@/lib/auth/users';
import { siteSurveyStore } from '@/lib/data/site-surveys';
import { canWrite } from '@/lib/roles';
import {
  canAssignGc, canClearGc, canContract, canEditRequest, canFail, canIntake, canRecord, canRemove, canReopen, canSchedule, canUncontract, isMyTurn,
} from '@/lib/site-survey';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { id: string } }) {
  const session = await getSessionUser();
  const s = session ? await siteSurveyStore.get(params.id, viewerOf(session)) : null;
  return { title: s ? `실사 · ${s.name}` : '실사' };
}

export default async function SiteSurveyPage({ params }: { params: { id: string } }) {
  const session = await getSessionUser();
  if (!session) redirect(`/login?next=/site-surveys/${params.id}`);
  const s = await siteSurveyStore.get(params.id, viewerOf(session));
  if (!s) notFound();

  const v = { role: session.role, org: session.org };
  const w = canWrite(session.role);
  const can: SurveyCan = {
    editRequest: w && canEditRequest(v, s),
    assignGc: w && canAssignGc(v, s),
    clearGc: w && canClearGc(v, s),
    schedule: w && canSchedule(v, s),
    record: w && canRecord(v, s),
    contract: w && canContract(v, s),
    uncontract: w && canUncontract(v, s),
    intake: w && canIntake(v, s),
    fail: w && canFail(v, s),
    reopen: w && canReopen(v, s),
    remove: w && canRemove(v, s),
  };
  // 그 실사의 시공팀이 따로 정한 단가가 있으면 그것, 없으면 공통 — 결과를 적는 쪽(시공팀 · 한백)에만 싣는다(영업사에게 단가표를 통째로 보내지 않는다)
  const rules = can.record ? await siteSurveyStore.costRulesFor(s.gcOrg) : null;
  const gcOrgs = can.assignGc ? await siteSurveyStore.gcOrgs() : undefined;
  const requester = await userStore.find(s.requestedBy);
  const surveyor = s.surveyedBy ? await userStore.find(s.surveyedBy) : null;

  return (
    <SurveyDetail
      survey={s}
      can={can}
      mine={isMyTurn(v, s)}
      rules={rules}
      gcOrgs={gcOrgs}
      requestedByName={requester?.name ?? s.requestedBy}
      surveyedByName={s.surveyedBy ? (surveyor?.name ?? s.surveyedBy) : null}
    />
  );
}
