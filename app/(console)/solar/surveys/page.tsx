/**
 * 태양광 실사관리 — 상담 → 실사 예정 → 실사 완료 → 제안 대기 | 설치 불가 (한백 지시 2026-12-07 「실사관리 / 계약관리 / 시공관리로 나눠줘」 ·
 * 2026-12-11 칸을 상담 · 실사 체크리스트에 맞췄다 — lib/solar/progress 머리 주석).
 * 현장은 부지 검토 결과의 「상담 접수」로 들어와 첫 칸에 선다(2026-12-09 — 머리의 「상담 접수」도 부지 검토로 간다). 한백이 실사 협력사를 배정하고, 그 협력사가 실사일 ·
 * 결과 · 실사보고서를 올린다(lib/solar/progress).
 * 보드와 표 두 보기다(2026-12-14 사용자 「칸반말고 표로도」) — `?view=table` 이면 표(components/solar/BoardPage).
 */
import BoardPage from '@/components/solar/BoardPage';

export const metadata = { title: '태양광 실사관리' };
export const dynamic = 'force-dynamic';

export default function SolarSurveysPage({ searchParams }: { searchParams: { view?: string | string[] } }) {
  return <BoardPage board="survey" view={searchParams.view === 'table' ? 'table' : 'board'} />;
}
