/**
 * GET /api/solar/map/buildings?bbox=서,남,동,북 — 부지 둘레의 건물(도로명주소 건물). 음영 셈의 재료다.
 * 높이는 지상 층수 × 3.3m(층수가 없으면 1층으로 치고 estimated). 둘레 한 변은 6km 까지.
 */
import { NextResponse } from 'next/server';
import { fail, inKorea, mapGate } from '@/lib/solar-map/gate';
import { MAX_BBOX_M, bboxMeters, buildingsAround } from '@/lib/solar-map/vworld-data';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  const shut = await mapGate();
  if (shut) return shut;
  const bbox = (new URL(req.url).searchParams.get('bbox') ?? '').split(',').map(Number) as [number, number, number, number];
  if (bbox.length !== 4 || bbox.some((v) => !Number.isFinite(v))) return fail('둘레(bbox)가 이상합니다.', 400);
  const [w, s, e, n] = bbox;
  if (!(w < e && s < n) || !inKorea(w, s) || !inKorea(e, n)) return fail('둘레가 뒤집혔거나 한국 밖입니다.', 400);
  const { wM, hM } = bboxMeters(bbox);
  if (wM > MAX_BBOX_M || hM > MAX_BBOX_M) return fail(`둘레가 너무 큽니다(한 변 ${MAX_BBOX_M / 1000}km 까지).`, 400);
  try {
    const { features, truncated } = await buildingsAround(bbox);
    return NextResponse.json({ type: 'FeatureCollection', source: 'VWorld 도로명주소 건물', truncated, features });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[solar-map] 건물', bbox.join(','), msg);
    return fail(`둘레 건물을 받지 못했습니다 — ${msg}`, 502);
  }
}
