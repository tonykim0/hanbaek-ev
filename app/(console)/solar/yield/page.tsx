/**
 * 태양광 발전시간 검토 — 사이드바 「영업지원」의 제안서 생성 다음(2026-12-14 「다운로드 폴더에 있는 pv-yield-spec 를 사이드바에 기능으로 추가해봐」 —
 * 한백 신재생사업처 기획서 v3.0). [한백 전용]
 *
 * 위치 · 설치형태 · 각도 · 포스트 · 면 도형으로 하루 발전시간(h/일), 3.6h 설계안, 모듈 배치, 지자체 기준, 매입 · 기존 설비 평가, 시간대별 발전량을 낸다
 * (components/solar/yield · 셈은 lib/pv-yield · 서버 /api/solar/yield). 부지 검토와 따로 선 화면이다 — 부지 검토 · 제안서의 연 발전량은
 * 걷은 그대로 두고(2026-11-08 「필요없어」), 발전시간은 여기서만 잰다.
 *
 * 회사 설계 기준(3.6h · 포스트 · 경사 상한)과 매입 평가로 재는 한백 안의 일이라 한백의 눈(관리자 · 열람 전용)만 — 미들웨어 HANBAEK_ONLY 와 여기서
 * 두 번 막는다. 아무것도 저장하지 않는다.
 */
import { redirect } from 'next/navigation';
import YieldTool from '@/components/solar/yield/YieldTool';
import { getSessionUser } from '@/lib/auth/session';
import { BIZ_HOME } from '@/lib/biz';
import { isHanbaek } from '@/lib/roles';
import { firstParam } from '@/lib/search-param';

export const metadata = { title: '태양광 발전시간 검토' };

/** ?q= — 주소를 들고 오면 「1 위치」에 넣고 바로 불러온다 */
export default async function SolarYieldPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const session = await getSessionUser();
  if (!session || !isHanbaek(session.role)) redirect(BIZ_HOME.solar);
  const q = firstParam(searchParams.q).trim().slice(0, 500);
  return (
    <div className="max-w-6xl">
      <h1 className="mb-5 text-h1 font-black text-slate-900">발전시간 검토</h1>
      <YieldTool initialQ={q} />
    </div>
  );
}
