/**
 * GET /api/solar/map/tile/{Satellite|Base|Hybrid}/{z}/{y}/{x} — 사업성 검토 지도의 바탕 타일(VWorld WMTS). 키는 서버에만 있다.
 *
 * ★문은 쿠키만 본다★ — 지도 한 화면이 타일 수십 장이라 장마다 DB 로 계정을 묻지 않는다(getSessionUser 는 요청마다 한 번 묻는다).
 * 미들웨어와 같은 판정이다: 서명이 맞고 만료 전이며 한백의 눈(관리자 · 열람 전용)이고 대행 중이 아님. 타일은 공개 영상이고 이 문은
 * VWorld 키의 하루 한도를 지키려는 것이라, 중지된 계정의 쿠키가 만료(하루)까지 타일을 받는 것은 감수한다.
 * 못 받은 타일은 404 로 비운다(바다 · 자료 없는 칸은 원래 없다) — 장마다 오류 로그를 남기지 않는다.
 */
import { cookies } from 'next/headers';
import { verifyPayload } from '@/lib/auth/crypto';
import { getSecret } from '@/lib/auth/secret';
import { SESSION_COOKIE, type SessionPayload } from '@/lib/auth/types';
import { isHanbaek } from '@/lib/roles';
import { hasVworld, vworldKey } from '@/lib/solar/sources/vworld';

export const dynamic = 'force-dynamic';

const LAYERS: Record<string, string> = { Satellite: 'jpeg', Base: 'png', Hybrid: 'png' };

const empty = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(_req: Request, { params }: { params: { layer: string; z: string; y: string; x: string } }) {
  const token = cookies().get(SESSION_COOKIE)?.value;
  const signed = token ? await verifyPayload<SessionPayload>(token, getSecret()) : null;
  if (!signed || signed.asId || !isHanbaek(signed.role)) return empty(401);

  const ext = LAYERS[params.layer];
  const z = Number(params.z);
  const y = Number(params.y);
  const x = Number(params.x);
  const valid = (v: number) => Number.isInteger(v) && v >= 0 && v < 2 ** z;
  if (!ext || !Number.isInteger(z) || z < 5 || z > 19 || !valid(y) || !valid(x)) return empty(400);
  if (!hasVworld()) return empty(503);

  const { key, domain } = vworldKey();
  try {
    const res = await fetch(`https://api.vworld.kr/req/wmts/1.0.0/${key}/${params.layer}/${z}/${y}/${x}.${ext}`, {
      headers: domain ? { Referer: domain } : undefined,
      signal: AbortSignal.timeout(10_000),
    });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !type.startsWith('image/')) return empty(404);
    return new Response(await res.arrayBuffer(), { headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=86400' } });
  } catch {
    return empty(404);
  }
}
