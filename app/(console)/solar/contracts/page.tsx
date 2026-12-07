/**
 * 태양광 계약관리 — 제안 → 계약 체결 → 사업자 접수 | 계약 실패 (2026-12-07). 한백이 사업자 · 상품으로 제안하고, 계약 체결 · 사업자
 * 접수를 적으면 시공관리로 넘어간다(「사업자 접수」는 두 보드에 같이 선다 · 계약 · 실패도 당분간 한백이 적는다 — lib/solar/progress).
 */
import BoardPage from '@/components/solar/BoardPage';

export const metadata = { title: '태양광 계약관리' };
export const dynamic = 'force-dynamic';

export default function SolarContractsPage() {
  return <BoardPage board="contract" />;
}
