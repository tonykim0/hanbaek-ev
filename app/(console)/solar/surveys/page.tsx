/**
 * 태양광 실사관리 — 영업 파이프라인: 상담 → 실사 예정 → 실사 완료 → 제안 대기 → 제안 → 계약 체결 | 설치 불가 · 계약 실패 (한백 지시
 * 2026-12-07 · 2026-12-11 칸을 상담 · 실사 체크리스트에 맞췄다 · 2026-12-16 계약관리를 합쳤다 — 사용자 「실사관리 페이지를 사실상 파이프라인
 * 관리로 보고싶어」 · lib/solar/progress 머리 주석).
 * 현장은 부지 검토 결과의 「상담 접수」로 들어와 첫 칸에 선다(2026-12-09 — 머리의 「상담 접수」도 부지 검토로 간다). 한백이 실사 협력사를 배정하고, 그 협력사가 실사일 ·
 * 결과 · 실사보고서를 올린다(lib/solar/progress). 계약 체결 뒤 사업자 접수부터는 시공관리다.
 * 보드와 표 두 보기(`?view=table` — 2026-12-14 「칸반말고 표로도」) · 갈래 셋(`?show=hold|closed` — 진행 중 · 보류 · 닫힘)이다(components/solar/BoardPage).
 */
import BoardPage from '@/components/solar/BoardPage';
import type { Show } from '@/lib/solar/pipeline';

export const metadata = { title: '태양광 실사관리' };
export const dynamic = 'force-dynamic';

export default function SolarSurveysPage({ searchParams }: { searchParams: { view?: string | string[]; show?: string | string[] } }) {
  const show: Show = searchParams.show === 'hold' ? 'hold' : searchParams.show === 'closed' ? 'closed' : 'open';
  return <BoardPage board="survey" view={searchParams.view === 'table' ? 'table' : 'board'} show={show} />;
}
