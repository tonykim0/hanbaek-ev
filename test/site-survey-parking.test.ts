/**
 * 실사 요청의 주차면 — 건축물대장에서 자주식만 센다(lib/site-survey-parking) · 주소 → 필지(lib/solar/sources/kakao parcelOfAddress).
 * 숫자는 2026-12-07 실측의 꼴을 지어낸 것이다(되풀이 · 0 · 기계식만 · 구분 없음).
 */
import { describe, expect, it } from 'vitest';
import { parkingFillOf, parkingNoteOf, registerParkingOf } from '@/lib/site-survey-parking';
import { parcelOfAddress } from '@/lib/solar/sources/kakao';

const row = (indrAuto: number, oudrAuto: number, indrMech = 0, oudrMech = 0, tot = indrAuto + oudrAuto + indrMech + oudrMech) => ({
  indrAutoUtcnt: String(indrAuto),
  oudrAutoUtcnt: String(oudrAuto),
  indrMechUtcnt: indrMech,
  oudrMechUtcnt: oudrMech,
  totPkngCnt: String(tot),
});

describe('registerParkingOf — 자주식만', () => {
  it('총괄표제부가 먼저 — 기계식은 빼고 자주식(옥내 + 옥외)만', () => {
    const r = registerParkingOf({ recap: [row(1200, 34, 50, 6)], titles: [row(10, 0)] });
    expect(r).toEqual({ self: 1234, mech: 56, total: 1290, from: '총괄표제부' });
    expect(parkingFillOf(r)).toBe(1234);
    expect(parkingNoteOf(r!)).toBe('건축물대장(총괄표제부) 자주식 1,234면 · 기계식 56면 뺌');
  });

  it('총 주차 대수가 넷의 합보다 커도 칸에는 자주식만', () => {
    const r = registerParkingOf({ recap: [row(500, 20, 0, 0, 560)], titles: [] });
    expect(parkingFillOf(r)).toBe(520);
    expect(parkingNoteOf(r!)).toBe('건축물대장(총괄표제부) 자주식 520면');
  });

  it('총괄표제부가 0 뿐이면(옛 단지) 표제부로', () => {
    const r = registerParkingOf({ recap: [row(0, 0)], titles: [row(300, 0), row(0, 0)] });
    expect(r?.from).toBe('표제부');
    expect(r?.self).toBe(300);
  });

  it('표제부가 단지 전체 값을 동마다 되풀이하면 한 번만 센다', () => {
    const titles = Array.from({ length: 23 }, () => row(9752, 14));
    expect(registerParkingOf({ recap: [], titles })?.self).toBe(9766);
  });

  it('표제부 줄마다 값이 다르면 동마다 적은 것 — 다 더한다(같은 값의 두 동도)', () => {
    const titles = [row(100, 0), row(100, 0), row(80, 5), row(0, 0)];
    expect(registerParkingOf({ recap: [], titles })?.self).toBe(285);
  });

  it('기계식뿐이면 칸을 채우지 않고 짚는다', () => {
    const r = registerParkingOf({ recap: [row(0, 0, 40, 0)], titles: [] });
    expect(parkingFillOf(r)).toBeNull();
    expect(parkingNoteOf(r!)).toBe('건축물대장(총괄표제부) 기계식 40면뿐 — 자주식 0');
  });

  it('총 주차 대수만 있고 자주식 · 기계식이 비면 가를 수 없어 채우지 않는다', () => {
    const r = registerParkingOf({ recap: [{ totPkngCnt: '120' }], titles: [] });
    expect(parkingFillOf(r)).toBeNull();
    expect(parkingNoteOf(r!)).toBe('건축물대장(총괄표제부) 총 120대 — 자주식 · 기계식 구분 없음');
  });

  it('주차 칸이 다 비면 null — 화면은 「직접 입력」', () => {
    expect(registerParkingOf({ recap: [row(0, 0)], titles: [{}, row(0, 0)] })).toBeNull();
    expect(parkingFillOf(null)).toBeNull();
  });
});

describe('parcelOfAddress — 카카오 주소 검색의 지번', () => {
  const doc = (type: string, address: Record<string, string> | null) => ({ documents: [{ address_type: type, address }] });

  it('법정동코드 · 본번 · 부번 · 산', () => {
    const got = parcelOfAddress(
      doc('ROAD_ADDR', { address_name: '서울 송파구 잠실동 19', b_code: '1171010100', main_address_no: '19', sub_address_no: '', mountain_yn: 'N' }),
    );
    expect(got?.parts).toEqual({ sido: '11', sigungu: '710', sigunguCd: '11710', bjdongCd: '10100', mountain: false, bun: 19, ji: 0 });
    expect(got?.jibun).toBe('서울 송파구 잠실동 19');
    const hill = parcelOfAddress(doc('REGION_ADDR', { b_code: '4413110100', main_address_no: '142', sub_address_no: '1', mountain_yn: 'Y' }));
    expect(hill?.parts).toMatchObject({ mountain: true, bun: 142, ji: 1 });
  });

  it('동네 · 길 이름만 걸린 줄 · 본번 없는 줄은 땅이 아니다', () => {
    expect(parcelOfAddress(doc('REGION', { b_code: '1171010100', main_address_no: '' }))).toBeNull();
    expect(parcelOfAddress(doc('REGION_ADDR', { b_code: '1171010100', main_address_no: '' }))).toBeNull();
    expect(parcelOfAddress(doc('ROAD_ADDR', null))).toBeNull();
    expect(parcelOfAddress({})).toBeNull();
  });
});
