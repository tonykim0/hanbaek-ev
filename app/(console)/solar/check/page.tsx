/**
 * 태양광 부지 검토 — 태양광 사업의 첫 화면(2026-11-03, 한백 「태양광 설치 검토 기능을 이 페이지에 넣어줘」). [한백 · 태양광 참여 협력사]
 *
 * 검토 사이트(~/Documents/solar-site)를 콘솔로 들였다 — 계산·규칙은 lib/solar, 화면은 components/solar, API 는 /api/solar.
 * ★이제 정본은 콘솔이다★ — 검토 사이트는 고치지 않는다(두 벌을 고치면 갈린다).
 * 주소 하나를 넣으면 필지 · 건물 · 용도지역 · 계통 여유 · 이격거리 조례 · 개발 인허가를 보고 판정과 설치 가능 용량을 낸다.
 * 지붕형은 「AI로 패널배치하기」가 항공사진에서 딴 지붕에 패널을 깔고, 지상형은 지도에 그린 설치면적으로 용량을 센다.
 * 검토 자체는 DB 에 남지 않는다(조회 도구 — 그래서 열람 전용도 쓴다). 결과의 「상담 접수」가 그 부지를 그때의 판정 · 용량 · 계통과
 * 함께 실사관리의 첫 칸 「상담」에 세운다(2026-12-07 「실사관리에 넣기」 → 12-09 상담 접수가 이 자리로 옮겨 왔다 — 따로 있던 접수 폼은
 * 걷었고 실사관리 머리의 「상담 접수」가 이 화면으로 온다).
 */
import Checker from '@/components/solar/Checker';
import type { ReviewTarget } from '@/components/solar/ReportView';
import { getSessionUser } from '@/lib/auth/session';
import type { SessionPayload } from '@/lib/auth/types';
import { solarSiteStore } from '@/lib/data/solar-sites';
import { canWrite, isHanbaek } from '@/lib/roles';
import { sidesOf } from '@/lib/solar/progress';
import { canRegisterSite } from '@/lib/solar/sites';
import type { Mode } from '@/lib/solar/types';
import { firstParam } from '@/lib/search-param';

export const metadata = { title: '태양광 부지 검토' };

/**
 * 현장 상세의 「다시 검토 →」가 데려온 현장(?site=SL-…) — 그 현장의 상담 값을 고치는 사람(한백 관리자 · 참여 중인 담당 협력사 — 현장 상세의
 * canEdit 과 같은 판정)에게만 반영 대상으로 넘긴다. 아니면 평소처럼 상담 접수다(저장소가 한 번 더 본다).
 */
async function targetOf(id: string, session: SessionPayload | null): Promise<ReviewTarget | null> {
  if (!session || !/^SL-\d{4}-\d+$/.test(id)) return null;
  const site = await solarSiteStore.get(id, session);
  if (!site) return null;
  const active = session.role === 'admin' || (canWrite(session.role) && session.solar === true);
  return active && sidesOf(session, site).owner ? { id: site.id, address: site.address, kind: site.kind } : null;
}

/** ?q=&mode= — 현장 상세의 「부지 검토」가 주소 · 설치 형태를 들고 온다. 그 검색창에 넣고 바로 돈다 */
export default async function SolarCheckPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const session = await getSessionUser();
  const q = firstParam(searchParams.q).trim().slice(0, 500);
  const mode: Mode = firstParam(searchParams.mode) === 'ground' ? 'ground' : 'roof';
  const canRegister = !!session && canRegisterSite(session);
  // 한백 관리자가 넣을 때 고르는 담당 협력사 — 협력사는 제 소속이 담당이라 칸이 없다
  const orgs = canRegister && session?.role === 'admin' ? await solarSiteStore.partnerOrgs() : undefined;
  const target = await targetOf(firstParam(searchParams.site).trim(), session);
  return (
    <div className="max-w-4xl">
      <h1 className="mb-5 text-h1 font-black text-slate-900">부지 검토</h1>
      {/* 카카오 JavaScript 키는 브라우저에 보이는 것이 정상인 키다 — 카카오 앱에 등록한 도메인에서만 지도가 뜬다 */}
      <Checker
        mapKey={process.env.KAKAO_JS_KEY || null}
        initial={q.length >= 2 ? { q, mode } : null}
        // 상담 접수는 한백 관리자와 태양광 참여 협력사 — 열람 전용에게는 결과의 접수 단추가 없다
        canRegister={canRegister}
        orgs={orgs}
        // 제안서는 「제안서 생성」에서만 짓는다 — 여기는 그리로 가는 고리뿐. 사업자 자료(템플릿)라 한백만(타이런트 업무협약서 3조)
        canPropose={!!session && isHanbaek(session.role)}
        target={target}
      />
    </div>
  );
}
