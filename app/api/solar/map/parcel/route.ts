/**
 * GET /api/solar/map/parcel?lng=&lat= — 사업성 검토 지도에서 누른 자리의 필지(연속지적도) 하나. 없으면 { feature: null }.
 * 공시지가 · 지목이 같이 온다(토지 매입가의 기본값 · REC 가중치의 임야 판정).
 */
import { NextResponse } from 'next/server';
import { fail, inKorea, mapGate } from '@/lib/solar-map/gate';
import { parcelFeatureAt } from '@/lib/solar-map/vworld-data';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const shut = await mapGate();
  if (shut) return shut;
  const params = new URL(req.url).searchParams;
  const lng = Number(params.get('lng'));
  const lat = Number(params.get('lat'));
  if (!inKorea(lng, lat)) return fail('좌표(lng · lat)가 이상합니다.', 400);
  try {
    return NextResponse.json({ feature: await parcelFeatureAt(lng, lat) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[solar-map] 필지', lng, lat, msg);
    return fail(`필지를 받지 못했습니다 — ${msg}`, 502);
  }
}
