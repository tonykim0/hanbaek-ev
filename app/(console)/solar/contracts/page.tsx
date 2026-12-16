import { redirect } from 'next/navigation';

/**
 * /solar/contracts — 옛 「계약관리」 보드(2026-12-07 ~ 12-16). 제안 · 계약 체결 · 계약 실패는 실사관리(영업 파이프라인)에, 사업자 접수는
 * 시공관리에 선다(2026-12-16 사용자 「실사관리 페이지를 사실상 파이프라인 관리로 보고싶어」 → 「응」 · lib/solar/progress 머리 주석).
 * 걸어 둔 링크 · 즐겨찾기가 닿게 주소는 남기고 실사관리로 보낸다.
 */
export default function SolarContractsPage() {
  redirect('/solar/surveys');
}
