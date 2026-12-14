/**
 * 사업성 검토 API 의 문 — 한백의 눈(관리자 · 열람 전용)만. 바깥 자료(VWorld)의 하루 한도가 걸려 있다.
 * 지도 타일 문은 이것을 쓰지 않는다(타일마다 DB 를 묻지 않게 쿠키만 본다 — tile 라우트의 주석).
 */
import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth/session';
import { isHanbaek } from '@/lib/roles';
import { hasVworld } from '@/lib/solar/sources/vworld';

export const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function mapGate(): Promise<NextResponse | null> {
  const session = await getSessionUser();
  if (!session) return fail('로그인이 필요합니다.', 401);
  if (!isHanbaek(session.role)) return fail('사업성 검토는 한백만 씁니다.', 403);
  if (!hasVworld()) return fail('지도 자료 키(VWORLD_KEY)가 아직 없습니다.', 503);
  return null;
}

/** 한국 둘레 안의 경위도인가 — 바깥 좌표로 바깥 자료를 부르지 않는다 */
export function inKorea(lng: number, lat: number): boolean {
  return Number.isFinite(lng) && Number.isFinite(lat) && lng >= 124 && lng <= 132 && lat >= 33 && lat <= 39;
}
