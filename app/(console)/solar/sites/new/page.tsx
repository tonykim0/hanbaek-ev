import { redirect } from 'next/navigation';
import { SITE_KINDS } from '@/lib/solar/sites';
import { firstParam } from '@/lib/search-param';

/**
 * /solar/sites/new — 옛 상담 접수 폼(2026-11-03). 2026-12-09 한백 「상담접수 하는 것도 부지검토로 넘겨서 진행하는 방식으로」 —
 * 상담 접수는 부지 검토 결과의 「상담 접수」에서만 한다(components/solar/QuickAdd — 접수 폼의 칸을 그리로 옮겼다). 이 주소는
 * 부지 검토로 보낸다 — ?address=&kind= 로 왔으면 그 주소 · 형태로 검토를 바로 돌린다(부지 검토의 ?q=&mode=).
 * 폴더를 지우지 않는 것은 그러면 이 주소가 현장 상세(/solar/sites/[id])의 「new」로 읽혀서다.
 */
export default function SolarSiteNewPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const q = firstParam(searchParams.address).trim().slice(0, 500);
  const kind = SITE_KINDS.find((k) => k === firstParam(searchParams.kind));
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (q && kind) params.set('mode', kind);
  const qs = params.toString();
  redirect(`/solar/check${qs ? `?${qs}` : ''}`);
}
