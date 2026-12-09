/**
 * 태양광 현장 한 곳 — 상담 접수로 들어온 현장(2026-11-03)과 그 진행(실사 · 계약 · 시공 — 2026-12-07). 남의 현장 · 없는 현장은 같은
 * 404 다(있는지도 안 알린다). 볼 수 있는 사람: 한백 · 그 현장의 담당 협력사 · 실사 협력사.
 * 누가 무엇을 하는지는 lib/solar/progress(canAct · sidesOf) 하나가 정하고 — 화면은 단추를 감추고, 저장소가 한 번 더 본다.
 * 협력사는 태양광 참여를 켠 계정만 손을 쓴다(참여를 끄면 저장소가 막는다 — 화면은 여기까지만 본다).
 * 진행현황 및 메모(2026-12-08)는 그 현장을 보는 사람 모두가 읽고, 손을 쓰는 사람(active)이 남긴다 — 열면 이 현장의 알림이 읽힌다.
 */
import { notFound, redirect } from 'next/navigation';
import SiteDetail from '@/components/solar/SiteDetail';
import { getSessionUser, viewerOf } from '@/lib/auth/session';
import { userStore } from '@/lib/auth/users';
import { solarNoteStore, siteNoteAuthorOf } from '@/lib/data/solar-site-notes';
import { solarSiteStore } from '@/lib/data/solar-sites';
import { canWrite } from '@/lib/roles';
import { ACTION_NAMES, canAct, FILE_SLOTS, isMyTurn, sidesOf, slotSide, stageOf, type ActionName, type FileSlot } from '@/lib/solar/progress';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { id: string } }) {
  const session = await getSessionUser();
  const site = session ? await solarSiteStore.get(params.id, viewerOf(session)) : null;
  return { title: site ? site.name : '태양광 현장' };
}

export default async function SolarSitePage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const session = await getSessionUser();
  if (!session) redirect(`/login?next=/solar/sites/${params.id}`);
  const site = await solarSiteStore.get(params.id, viewerOf(session));
  if (!site) notFound();

  const v = { role: session.role, org: session.org };
  // 손을 쓰는 계정 — 한백 관리자와 태양광 참여를 켠 협력사(열람 전용은 아니다)
  const active = session.role === 'admin' || (canWrite(session.role) && session.solar === true);
  const sides = sidesOf(v, site);
  // 상담 값 고치기 — 한백 관리자 · 담당 협력사
  const canEdit = active && sides.owner;
  // 지우기 — 한백 관리자, 담당 협력사는 실사 협력사를 배정하기 전의 상담 접수만(저장소가 같은 것을 본다)
  const canRemove = canEdit && (session.role === 'admin' || (stageOf(site) === '상담 접수' && !site.surveyOrg));
  const can = {
    ...(Object.fromEntries(ACTION_NAMES.map((a) => [a, active && canAct(v, site, a)])) as Record<ActionName, boolean>),
    files: Object.fromEntries(FILE_SLOTS.map((slot) => [slot, active && sides[slotSide(slot)]])) as Record<FileSlot, boolean>,
    // 체크리스트 — 상담은 담당 협력사, 실사는 실사 협력사(저장소 check 가 같은 쪽을 본다)
    check: { consult: active && sides.owner, survey: active && sides.surveyor },
  };
  const maker = await userStore.find(site.createdBy);
  // 담당 · 실사 협력사는 한백 관리자만 고른다 — 고를 소속(태양광 참여 협력사)
  const orgs = session.role === 'admin' ? await solarSiteStore.partnerOrgs() : undefined;

  // 진행현황 및 메모 — 차례로 읽는다(쿼리를 나란히 던지지 않는다 · 코드 규칙)
  const notes = await solarNoteStore.list(site.id);
  const fresh = await solarNoteStore.unread(session.id, site.id);

  // 부지 검토의 상담 접수가 파일을 다 못 올렸으면 그 수를 들고 온다 — 상세의 파일 구역이 알린다
  const unsent = Math.max(0, Math.min(99, Number(searchParams.unsent) || 0));
  return (
    <SiteDetail
      site={site}
      canEdit={canEdit}
      canRemove={canRemove}
      can={can}
      mine={isMyTurn(v, site)}
      orgs={orgs}
      createdByName={maker?.name ?? site.createdBy}
      unsent={unsent}
      notes={notes}
      noteAuthor={siteNoteAuthorOf(session)}
      canPost={active}
      fresh={fresh}
    />
  );
}
