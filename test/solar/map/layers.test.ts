/**
 * 사업성 검토 지도에 넘기는 겹 — 둘레 건물의 id 를 떼는가(components/solar/feasibility/layers withoutIds).
 * id 는 도로명주소 건물관리번호(25자리 숫자 글)라 maplibre 가 parseInt 해 varint 로 쓰다 2^64 를 넘어 타일을 통째로 버렸다 —
 * 둘레 건물이 지도에 하나도 서지 않았다(2026-12-15). 번호 · 좌표는 지어낸 것이다
 */
import { describe, expect, it } from 'vitest';
import { withoutIds } from '@/components/solar/feasibility/layers';
import type { BuildingFeature } from '@/lib/solar-map/shading';

const building: BuildingFeature = {
  type: 'Feature',
  id: '1111111111111111111111111',
  properties: { height: 9.9, floors: 3, name: '가나 빌딩', estimated: false },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [127, 36],
        [127.001, 36],
        [127.001, 36.001],
        [127, 36],
      ],
    ],
  },
};

describe('지도에 넘기는 겹', () => {
  it('건물관리번호 id 는 maplibre 가 쓸 수 있는 varint(2^64 미만)를 넘는다 — 그래서 뗀다', () => {
    expect(parseInt(String(building.id), 10)).toBeGreaterThanOrEqual(2 ** 64);
  });

  it('id 를 떼고 속성 · 도형은 그대로 둔다', () => {
    const fc = withoutIds([building]);
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features).toHaveLength(1);
    expect('id' in fc.features[0]).toBe(false);
    expect(fc.features[0].type).toBe('Feature');
    expect(fc.features[0].properties).toEqual(building.properties);
    expect(fc.features[0].geometry).toEqual(building.geometry);
  });

  it('건물이 없으면 빈 모음', () => {
    expect(withoutIds([]).features).toEqual([]);
  });
});
