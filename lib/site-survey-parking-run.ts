import { parkingFillOf, parkingNoteOf, registerParkingOf, type ParkingLookup } from '@/lib/site-survey-parking';
import { registerParkingItems } from '@/lib/solar/sources/bldg';
import { kakaoParcel } from '@/lib/solar/sources/kakao';
import { onceMoreOnTimeout } from '@/lib/solar/sources/http';

/**
 * 주소 → 필지(카카오 주소 검색의 지번) → 건축물대장의 주차 칸 → 자주식 주차면(lib/site-survey-parking).
 * 바깥 자료가 끊기면 던진다(SourceError) — 라우트가 「조회 못 함」으로 바꾼다. 키가 없으면 miss.
 */
export async function lookupParking(address: string): Promise<ParkingLookup> {
  if (!process.env.KAKAO_REST_KEY || !process.env.DATA_GO_KR_KEY) return { miss: '건축물대장 조회 설정 없음', jibun: null };
  const parcel = await onceMoreOnTimeout(() => kakaoParcel(address));
  if (!parcel) return { miss: '주소의 지번을 못 찾음', jibun: null };
  const got = await registerParkingItems(parcel.parts);
  if (!got) return { miss: '건축물대장 조회 설정 없음', jibun: parcel.jibun };
  const found = registerParkingOf(got);
  if (!found) {
    // 한 갈래가 끊겨 빈 것이면 「대장에 없음」이 아니다 — 다시 찾게 한다
    if (got.failed) throw new Error(`[건축물대장] ${got.failed} 응답 없음`);
    return { miss: got.recap.length || got.titles.length ? '건축물대장에 주차 대수 없음' : '건축물대장 없음', jibun: parcel.jibun };
  }
  return { found, jibun: parcel.jibun, fill: parkingFillOf(found), note: parkingNoteOf(found) };
}
