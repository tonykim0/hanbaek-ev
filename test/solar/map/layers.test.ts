/**
 * 사업성 검토 지도에 넘기는 겹 — 둘레 건물의 id 를 떼는가(components/solar/feasibility/layers withoutIds).
 * id 는 도로명주소 건물관리번호(25자리 숫자 글)라 maplibre 가 parseInt 해 varint 로 쓰다 2^64 를 넘어 타일을 통째로 버렸다 —
 * 둘레 건물이 지도에 하나도 서지 않았다(2026-12-15). 번호 · 좌표는 지어낸 것이다
 */
import { describe, expect, it } from 'vitest';
import { EMPTY_FC, areaLayer, draftLayer, drawKindOf, shapeLayer, tablesLayer, withoutIds } from '@/components/solar/feasibility/layers';
import { LocalProjection } from '@/lib/solar-map/geo';
import type { LayoutResult } from '@/lib/solar-map/layout';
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

describe('겹 짓기 — 지도는 바뀐 겹만 다시 받는다', () => {
  it('비면 늘 같은 빈 모음 — 객체가 같아 지도에 다시 넘기지 않는다', () => {
    expect(draftLayer([], 'zone')).toBe(EMPTY_FC);
    expect(areaLayer([])).toBe(EMPTY_FC);
    expect(shapeLayer(null)).toBe(EMPTY_FC);
  });

  it('그리는 중: 점 둘은 선, 셋부터 닫힌 선', () => {
    const two = draftLayer(
      [
        [127, 36],
        [127.001, 36],
      ],
      'exclude',
    );
    expect(two.features.map((f) => f.geometry.type)).toEqual(['Point', 'Point', 'LineString']);
    // 제외 구역은 빨강으로 그리도록 k 가 붙는다
    expect(two.features.every((f) => f.properties?.k === 'exclude')).toBe(true);
    const three = draftLayer(
      [
        [127, 36],
        [127.001, 36],
        [127.001, 36.001],
      ],
      null,
    );
    const line = three.features.find((f) => f.geometry.type === 'LineString')!.geometry as { coordinates: number[][] };
    expect(line.coordinates).toHaveLength(4);
    expect(line.coordinates[3]).toEqual(line.coordinates[0]);
  });

  it('그리기 도구는 설치 구역 · 제외 구역 둘 · 설치 구역은 깔 곳(on 1)과 뺀 AI 지붕(on 0)', () => {
    expect(['pan', 'parcel', 'roof', 'zone', 'exclude'].map((m) => drawKindOf(m as never))).toEqual([null, null, null, 'zone', 'exclude']);
    const sq = { type: 'Polygon' as const, coordinates: [[[127, 36], [127.001, 36], [127.001, 36.001], [127, 36]]] };
    expect(areaLayer([sq], [sq]).features.map((f) => f.properties?.on)).toEqual([1, 0]);
  });

  it('모듈 테이블의 3D 높이 — 바닥은 지붕 + 가대 높이 − 테이블 높이 절반, 꼭대기는 바닥 + 테이블 높이', () => {
    const proj = new LocalProjection(127, 36);
    const layout = {
      tables: [
        {
          ring: [
            [0, 0],
            [5, 0],
            [5, 2],
            [0, 2],
          ],
          modules: 4,
        },
      ],
      geom: { rise: 1.2 },
    } as unknown as LayoutResult;
    const fc = tablesLayer(layout, proj, 10, 1.5);
    expect(fc.features).toHaveLength(1);
    expect(fc.features[0].properties).toEqual({ base: 10 + 1.5 - 0.6, top: 10 + 1.5 - 0.6 + 1.2 });
  });
});

