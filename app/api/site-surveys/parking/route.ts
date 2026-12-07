import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth/session';
import { canWrite } from '@/lib/roles';
import { SURVEY_LIMITS } from '@/lib/site-survey';
import type { ParkingLookup } from '@/lib/site-survey-parking';
import { lookupParking } from '@/lib/site-survey-parking-run';

/**
 * GET /api/site-surveys/parking?address= — 실사 요청 폼의 주차면 칸을 채울 건축물대장의 자주식 주차면(lib/site-survey-parking).
 * 공개 자료라 우리 DB 에는 아무것도 안 쓴다. 바깥 자료(카카오 · 공공데이터포털)의 하루 한도가 걸려 있어 로그인한 쓰는 계정만 —
 * 요청 · 요청 고치기를 하는 쪽이다(열람 전용은 폼이 없다). 같은 주소는 잠깐 들고 있는다. 끊기면 502 { error }.
 */
export const dynamic = 'force-dynamic';

const cache = new Map<string, { at: number; result: ParkingLookup }>();
const TTL_MS = 10 * 60_000;
const MAX = 500;

export async function GET(req: Request) {
  const session = await getSessionUser();
  if (!session) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  if (!canWrite(session.role)) return NextResponse.json({ error: '열람 전용 계정은 쓸 수 없습니다.' }, { status: 403 });
  const address = new URL(req.url).searchParams.get('address')?.normalize('NFC').trim() ?? '';
  if (address.length < 4 || address.length > SURVEY_LIMITS.address) return NextResponse.json({ error: '주소를 확인해주세요.' }, { status: 400 });

  const hit = cache.get(address);
  if (hit && Date.now() - hit.at < TTL_MS) return NextResponse.json(hit.result);
  try {
    const result = await lookupParking(address);
    if (cache.size >= MAX) cache.delete(cache.keys().next().value!);
    cache.set(address, { at: Date.now(), result });
    return NextResponse.json(result);
  } catch (err) {
    console.error('[source] 실사 주차면', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: '건축물대장 조회 못 함' }, { status: 502 });
  }
}
