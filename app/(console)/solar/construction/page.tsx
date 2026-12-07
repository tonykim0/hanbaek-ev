/**
 * 태양광 시공관리 — 사업자 접수 → 발전사업허가 → 계통 접수(한전) → 착공 → 설치 완료 → 사용전검사 → 상업운전 (2026-12-07).
 * 칸마다 날짜 하나 — 한백 관리자가 차례대로 적는다(당분간 — lib/solar/progress ACTION_SIDE · BUILD_STEPS).
 */
import BoardPage from '@/components/solar/BoardPage';

export const metadata = { title: '태양광 시공관리' };
export const dynamic = 'force-dynamic';

export default function SolarConstructionPage() {
  return <BoardPage board="build" />;
}
