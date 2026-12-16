// 옥상 배치 — 부지 검토 · 제안서와 같은 배치 엔진(lib/solar/layout layoutRoof · cutLayout)으로 지붕마다 깔아 사업성 검토의 배치 결과 모양으로 옮긴다.
//
// ★옥상은 이 화면의 지상 배치(layout computeLayout)로 깔지 않는다★(2026-12-15 사용자 「지붕은 지붕만 해야하고 지상이라고 하더라도 일부만 하는 경우가
// 있는데」 → 「그래 그렇게 바꿔줘」). 그전에는 도로명주소 건물 윤곽 전체를 지붕으로 보고 이 화면의 배치(경사 15° · 이격 1.5m · 동지 9~15시)로 깔아
// 같은 지붕이 부지 검토(12° · 1m · 동지 10~14시 · 20장마다 통로 · 짧은 토막 빼기 — 실제 설계 223곳으로 맞춘 것)와 다른 kW 로 나왔다. 지금은 지붕이
// AI 가 항공사진에서 딴 지붕(못 까는 곳은 뺀다)이고 까는 엔진도 같다 — 경사 · 가장자리 이격 · 모듈만 이 화면의 칸에서 받아, 처음 값(12° · 1m · 645W)
// 에서는 세 화면이 같은 장수다. 모듈 방위는 줄이 건물 변을 따르므로 지붕마다 정해진다(facingAzimuth) — 연간 음영 · 일사 보정은 그 장수 가중 평균으로 센다.
import { areaOf, bboxOf, coveredShare, polygonsOf, type PolygonCoords } from '@/lib/solar/geo';
import { cutLayout, facingAzimuth, layoutRoof, rowPitch, SPEC, type LayoutSpec, type LayoutStyle } from '@/lib/solar/layout';
import type { LocalProjection, Ring } from './geo';
import type { DesignConfig, LayoutResult, ModuleSpec, TableGeom } from './layout';
import { differenceGeometry, unionGeometries, type PolygonGeometry } from './polygon';

const RAD = Math.PI / 180;

export interface RoofPiece {
  polygons: PolygonCoords[];
}

export interface RoofLayout {
  layout: LayoutResult;
  /** 모듈이 바라보는 방위(°, 정남 180) — 깐 장수 가중 평균. 하나도 못 깔았으면 null */
  azimuth: number | null;
  /** 깐 지붕들의 넓이(못 까는 곳 포함 — 지붕 면적) */
  roofArea: number;
}

const multi = (polygons: PolygonCoords[]): PolygonGeometry => ({ type: 'MultiPolygon', coordinates: polygons });
const boxesMeet = (a: PolygonCoords[], b: PolygonCoords[]) => {
  const p = bboxOf(a);
  const q = bboxOf(b);
  return !!p && !!q && p[0] <= q[2] && q[0] <= p[2] && p[1] <= q[3] && q[1] <= p[3];
};

/** 그린 지붕(들)이 AI 지붕 넓이의 이 몫 이상을 덮으면 그 AI 지붕은 그린 지붕이 대신한다(roofPlanOf) */
export const DRAWN_TAKES_OVER = 0.5;

export interface RoofPlan {
  /** 깔 조각 — 남은 AI 지붕 다음에 그린 지붕 */
  pieces: RoofPiece[];
  /** AI 지붕마다(같은 차례) — 그린 지붕이 대신해 깔지 않는가 */
  replaced: boolean[];
}

/**
 * 깔 조각 — 고른 AI 지붕과 그린 지붕. ★그린 지붕이 이긴다★(2026-12-15 사용자 「지금 지붕 영역설정이 잘 안되고 있어」 — 지붕마다 따로 깔아
 * 그린 지붕과 AI 지붕이 겹친 곳에 모듈을 두 번 깔고 두 번 셌다):
 *  · AI 지붕 넓이의 절반 이상이 그린 지붕(들) 안이면 그 AI 지붕은 빠진다 — AI 가 지붕을 크게(마당 · 보도까지) 따거나 여러 동을 한 지붕으로 땄을 때
 *    그려서 바로잡는 길이다. 그린 지붕을 빼면 되살아난다(고른 상태 on 은 건드리지 않는다).
 *  · 덜 덮였으면 겹친 곳만 AI 지붕에서 뺀다 — 놓친 부속동을 그리다 본동 끝에 걸친 경우.
 *  · 그린 지붕끼리 겹치면 하나로 합친다(ㄱ자 지붕을 사각형 둘로 그린 경우) — 떨어진 지붕은 따로 깐다(줄 방향이 지붕마다다).
 * 덮인 몫은 점을 뿌려 센다(coveredShare). 그린 지붕과 상자도 안 겹치는 AI 지붕은 그대로 넘긴다 — 처음 값이면 부지 검토와 같은 장수가 그대로다.
 * 빼기 · 합치기가 틀어지면 빼기 전 · 합치기 전 모양으로 둔다.
 */
export function roofPlanOf(ai: ReadonlyArray<{ polygons: PolygonCoords[]; on: boolean }>, drawn: PolygonCoords[][]): RoofPlan {
  const replaced = ai.map((r) => drawn.length > 0 && coveredShare(r.polygons, drawn) >= DRAWN_TAKES_OVER);
  const pieces: RoofPiece[] = [];
  ai.forEach((r, i) => {
    if (!r.on || replaced[i]) return;
    const over = drawn.filter((d) => boxesMeet(r.polygons, d));
    if (!over.length) {
      pieces.push({ polygons: r.polygons });
      return;
    }
    try {
      const rest = differenceGeometry(multi(r.polygons), over.map(multi));
      if (rest) pieces.push({ polygons: polygonsOf(rest) });
    } catch {
      pieces.push({ polygons: r.polygons });
    }
  });
  const merged = drawn.length > 1 ? unionGeometries(drawn.map(multi)) : null;
  for (const d of merged ? polygonsOf(merged).map((p) => [p]) : drawn) pieces.push({ polygons: d });
  return { pieces, replaced };
}

/** 지붕 갈래로 정한 배치 방식 — 기와(경사 지붕)가 넓으면 지붕면 부착형, 아니면 경사고정형(부지 검토 useRoofPlan 과 같은 규칙) */
export function roofStyleOf(pieces: ReadonlyArray<{ area: number; kind?: string }>): LayoutStyle {
  const tile = pieces.filter((r) => r.kind === '기와').reduce((s, r) => s + r.area, 0);
  const rest = pieces.reduce((s, r) => s + r.area, 0) - tile;
  return tile > rest ? 'flush' : 'tilted';
}

/** 이 화면의 칸에서 받는 것 — 경사 · 가장자리 이격 · 모듈. 나머지(통로 · 짧은 토막 · 동지 10~14시)는 부지 검토 값 그대로 */
export function roofSpecOf(cfg: Pick<DesignConfig, 'tilt' | 'setback'>, m: ModuleSpec): Partial<LayoutSpec> {
  return { module: { lengthM: m.length, widthM: m.width, watt: m.watt }, tiltDeg: cfg.tilt, setbackM: cfg.setback };
}

export function computeRoofLayout(opts: {
  roofs: RoofPiece[];
  /** 못 까는 곳 — AI 가 본 설비 · 채광창과 손으로 그린 제외 구역 */
  cuts: PolygonCoords[][];
  style: LayoutStyle;
  cfg: Pick<DesignConfig, 'tilt' | 'setback'>;
  module: ModuleSpec;
  lat: number;
  proj: LocalProjection;
}): RoofLayout {
  const { roofs, cuts, style, cfg, module, lat, proj } = opts;
  const over = roofSpecOf(cfg, module);
  const spec: LayoutSpec = { ...SPEC, ...over };
  const tables: LayoutResult['tables'] = [];
  let count = 0;
  let used = 0;
  let ex = 0;
  let ey = 0;
  let roofArea = 0;
  for (const r of roofs) {
    roofArea += areaOf(r.polygons);
    const l = cutLayout(layoutRoof(r.polygons, style, lat, over), cuts);
    if (!l.count) continue;
    used++;
    count += l.count;
    for (const q of l.quads) tables.push({ ring: q.map((p) => proj.toXY(p)) as Ring, modules: 1 });
    const az = facingAzimuth(r.polygons, style, over);
    if (az != null) {
      ex += Math.sin(az * RAD) * l.count;
      ey += Math.cos(az * RAD) * l.count;
    }
  }
  const L = spec.module.lengthM;
  const t = style === 'flush' ? 0 : spec.tiltDeg;
  const geom: TableGeom = {
    slopeLength: L,
    depth: L * Math.cos(t * RAD),
    rise: L * Math.sin(t * RAD),
    colWidth: spec.module.widthM + spec.gapM,
  };
  const capacityKw = (count * spec.module.watt) / 1000;
  const projected = count * L * spec.module.widthM * Math.cos(t * RAD);
  const azimuth = count && (ex || ey) ? ((Math.atan2(ex, ey) / RAD) % 360 + 360) % 360 : null;
  return {
    layout: {
      tables,
      moduleCount: count,
      capacityKw,
      pitch: rowPitch(style, lat, spec),
      geom,
      rowCount: 0,
      usableArea: roofArea,
      steepDropped: 0,
      steepArea: 0,
      gcr: roofArea > 0 ? projected / roofArea : 0,
      roofs: used,
    },
    azimuth: azimuth == null ? null : Math.round(azimuth * 10) / 10,
    roofArea,
  };
}
