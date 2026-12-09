import { redirect } from 'next/navigation';

/**
 * /solar/sites — 옛 「현장관리」 보드. 2026-12-07 실사관리 · 계약관리 · 시공관리로 나눠(한백 지시) 첫 보드로 보낸다.
 * 현장 한 곳(/solar/sites/[id])은 그대로 이 자리다. 상담 접수(/solar/sites/new)는 2026-12-09 부지 검토로 옮겼다(그 주소는 부지 검토로 보낸다).
 */
export default function SolarSitesPage() {
  redirect('/solar/surveys');
}
