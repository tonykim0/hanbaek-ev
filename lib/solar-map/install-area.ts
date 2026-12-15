// 설치 구역 — 부지(필지)는 검토 범위의 경계이고, 모듈을 까는 곳은 따로 정한다(지상형 · 영농형 · 주차장 · 수상).
//
// ★필지 전체를 설치면적으로 보지 않는다★(2026-12-15 사용자 「지금 위치에 주소를 치면 자동적으로 그 주소 부지 전체를 설치면적으로 보잖아? 근데 이
// 접근방식이 틀리지않나. 지붕은 지붕만 해야하고 지상이라고 하더라도 일부만 하는 경우가 있는데」 → 「그래 그렇게 바꿔줘」). 그전에는 필지 안의 기존
// 건물 위에도 모듈이 깔렸고, 일부만 쓰는 현장은 「직접 그리기」로 부지를 통째로 바꾸는 길뿐이었다.
//  · 처음 값 = 부지 − 부지 안 건물(도로명주소 건물 윤곽) — 「개략」. 지적도에서 도로 · 구거는 대개 따로 지번이라 쓸 만한 시작점이지만, 길 · 수로 ·
//    남길 숲 · 주거지 이격은 남는다.
//  · 설치 구역을 그리면 그린 곳 ∩ 부지만 쓴다(건물은 빼지 않는다 — 그린 것이 뜻이다) — 「개략」이 떨어진다.
//  · 제외 구역은 어느 쪽에서든 뺀다.
// ★이격거리는 저절로 빼지 않는다★ — 도로 이격은 재생에너지법 시행령(2026-09-18)으로 지자체가 정할 수 없게 됐고, 주거지 이격(최대 200m)은 이 화면의
// 건물 자료에 용도가 없어 주택을 가릴 수 없다. 부지 검토의 이격거리 판정을 보고 제외 구역으로 그린다.
// 경계 이격은 부르는 쪽이 부지에서 먼저 뺀 경계(boundary)를 넘긴다 — 건물을 뺀 모양(구멍 수십 개)을 들이면 다각형 셈이 틀어진다(FeasibilityTool).
// 옥상은 여기를 거치지 않는다 — AI 가 딴 지붕을 roof-layout 이 깐다.
import { bboxOf, differenceGeometry, intersectGeometry, pointInGeometry, unionGeometries, vertexMean, type PolygonGeometry } from './polygon';

/** 지도에 찍은 꼭짓점(닫지 않은 차례 그대로) — 그린 설치 구역 · 제외 구역 */
export type DrawnRing = [number, number][];

export interface InstallArea {
  /** 모듈을 깔 곳(경위도). 다 빠지면 null */
  geometry: PolygonGeometry | null;
  /** 그린 설치 구역 없이 부지에서 건물만 뺀 처음 값 */
  rough: boolean;
  /** 부지 안에 있어 뺀 건물 수(처음 값일 때만 — 그린 설치 구역이 있으면 0) */
  buildings: number;
  /** 다각형 셈이 틀어져 건물 · 제외 구역을 못 뺐다 — 그때는 뺄 것을 빼기 전 도형이다 */
  failed: boolean;
}

/** 찍은 꼭짓점을 닫은 고리로 */
export const closeRing = (r: DrawnRing): [number, number][] => [...r, r[0]];

export function ringGeometry(r: DrawnRing): PolygonGeometry {
  return { type: 'Polygon', coordinates: [closeRing(r)] };
}

const overlaps = (a: [number, number, number, number], b: [number, number, number, number]) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

export function groundArea(opts: {
  /** 부지에서 경계 이격을 뺀 경계 */
  boundary: PolygonGeometry;
  zones: DrawnRing[];
  excludes: DrawnRing[];
  /** 둘레 건물 윤곽 — 부지 상자에 걸친 것만 빼기에 쓴다 */
  buildings: PolygonGeometry[];
}): InstallArea {
  const { boundary, zones, excludes } = opts;
  const box = bboxOf(boundary);
  let failed = false;
  let base: PolygonGeometry | null;
  let buildings = 0;
  if (zones.length) {
    const drawn = unionGeometries(zones.map(ringGeometry));
    try {
      base = drawn ? intersectGeometry(drawn, boundary) : null;
    } catch {
      base = drawn;
      failed = true;
    }
  } else {
    const inBox = opts.buildings.filter((b) => overlaps(bboxOf(b), box));
    buildings = inBox.filter((b) => pointInGeometry(vertexMean(b), boundary)).length;
    try {
      base = differenceGeometry(boundary, inBox);
    } catch {
      base = boundary;
      buildings = 0;
      failed = true;
    }
  }
  let geometry = base;
  if (base && excludes.length) {
    try {
      geometry = differenceGeometry(base, excludes.map(ringGeometry));
    } catch {
      failed = true;
    }
  }
  return { geometry, rough: !zones.length, buildings, failed };
}
