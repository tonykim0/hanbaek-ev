/**
 * 태양광 사업성 검토 — 사이드바 「영업지원」의 발전시간 검토 다음(2026-12-15 「다운로드폴더에 있는 hanbaek-solar-map.zip 이것도 사이드바에
 * 기능으로 올려봐」 — 신재생사업처의 사내 프로토타입을 들였다). [한백 전용]
 *
 * 지도에서 부지(필지 · 직접 그리기 · 건물 지붕)를 고르면 모듈을 깔고, 둘레 건물 · 지형의 그림자로 음영 손실을 재고, 발전량 → 매출 → 투자비 ·
 * 운영비 → IRR · NPV · 회수 · DSCR 까지 센다(components/solar/feasibility · 셈은 lib/solar-map · 지도 자료는 /api/solar/map/*).
 * 부지 검토 · 제안서와 따로 선 화면이다 — 그 둘의 연 발전량 · 수익은 걷은 그대로 둔다(2026-11-03 · 11-08).
 *
 * 투자비 · 운영비 단가와 수익을 재는 한백 안의 셈이라 한백의 눈(관리자 · 열람 전용)만 — 미들웨어 HANBAEK_ONLY 와 여기서 두 번 막는다.
 * 서버에 아무것도 저장하지 않는다(단가만 그 브라우저에).
 */
import { redirect } from 'next/navigation';
import FeasibilityTool from '@/components/solar/feasibility/FeasibilityTool';
import { getSessionUser } from '@/lib/auth/session';
import { BIZ_HOME } from '@/lib/biz';
import { isHanbaek } from '@/lib/roles';
import { firstParam } from '@/lib/search-param';

export const metadata = { title: '태양광 사업성 검토' };

/** ?q= — 주소를 들고 오면 「1 위치」에 넣고 그 자리의 필지를 바로 고른다 */
export default async function SolarFeasibilityPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const session = await getSessionUser();
  if (!session || !isHanbaek(session.role)) redirect(BIZ_HOME.solar);
  const q = firstParam(searchParams.q).trim().slice(0, 500);
  // 제목은 도구가 그린다 — 제목 줄에 「검토 보고서」 단추가 같이 선다
  return <FeasibilityTool initialQ={q} />;
}
