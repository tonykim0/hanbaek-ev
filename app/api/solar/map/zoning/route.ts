/**
 * GET /api/solar/map/zoning?lng=&lat= — 그 자리의 용도지역(국토계획법 — 도시 · 관리 · 농림 · 자연환경보전의 세부 이름).
 * 넷 중 한 겹이 실패해도 나머지는 돌려준다(failed 에 실패한 겹 수).
 */
import { NextResponse } from 'next/server';
import { fail, inKorea, mapGate } from '@/lib/solar-map/gate';
import { zonesAt } from '@/lib/solar-map/vworld-data';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const shut = await mapGate();
  if (shut) return shut;
  const params = new URL(req.url).searchParams;
  const lng = Number(params.get('lng'));
  const lat = Number(params.get('lat'));
  if (!inKorea(lng, lat)) return fail('좌표(lng · lat)가 이상합니다.', 400);
  const got = await zonesAt(lng, lat);
  if (got.failed === 4) {
    console.error('[solar-map] 용도지역 넷 다 실패', lng, lat);
    return fail('용도지역을 받지 못했습니다.', 502);
  }
  return NextResponse.json(got);
}
