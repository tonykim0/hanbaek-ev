'use client';

/**
 * 태양광 사업성 검토 — 지도에서 부지(필지)를 고르고 설치 구역을 정하면 모듈을 깔고, 둘레 건물 · 지형의 그림자로 음영 손실을 재고,
 * 발전량 → 매출 → 투자비 · 운영비 → IRR · NPV 까지 한 화면에서 센다. 원형은 신재생사업처의 사내 프로토타입(hanbaek-solar-map)이고 셈은 그대로
 * 옮겼다(lib/solar-map). 바꾼 것: 화면은 콘솔 부품 · 지도 자료는 콘솔 API(VWorld 키는 서버) · turf 대신 polygon.ts · OSM · 데모 · 오프라인은 걷었다.
 *
 * 차례: 1 위치(부지 검토와 같은 검색창 — 찾으면 그 자리의 필지를 바로 고른다, 옥상이면 AI 가 그 필지의 지붕을 찾는다) → 2 용량 · 음영 → 3 발전량 · 수익
 * → 4 비용 → 5 투자.
 *
 * ★부지와 설치 구역은 따로다★(2026-12-15 사용자 「주소를 치면 자동적으로 그 주소 부지 전체를 설치면적으로 보잖아? … 지붕은 지붕만 해야하고 지상이라고
 * 하더라도 일부만 하는 경우가 있는데」 → 「그래 그렇게 바꿔줘」). 부지(필지)는 검토 범위의 경계 · 땅값이 세는 넓이다. 모듈은 설치 구역에 깐다 —
 * 지상은 처음에 부지에서 건물을 뺀 곳(「개략」 · lib/solar-map/install-area)이고 설치 구역 · 제외 구역을 그려 고친다. 옥상은 AI 가 항공사진에서 딴
 * 지붕에 부지 검토와 같은 배치 엔진으로 깐다(lib/solar-map/roof-layout — 처음 값이면 부지 검토 · 제안서와 같은 장수). 그전에는 필지 전체(옥상은
 * 도로명주소 건물 윤곽 전체)에 깔았다.
 * 아무것도 서버에 안 남긴다 — 단가만 이 브라우저에 저장할 수 있다(4 비용). 부지 검토 · 제안서의 연 발전량은 걷은 그대로다(2026-11-08) —
 * 이 화면은 한백의 눈만 보는 따로 선 셈이다.
 */
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MlMap } from 'maplibre-gl';
import { SearchBox } from '@/components/solar/Checker';
import { Btn, Empty, PANEL } from '@/components/ui';
import { fetchBuildings, fetchParcel, fetchZoning, loadDem } from '@/lib/solar-map/client';
import { computeCosts, defaultCosts, type CostConfig, type Quantities } from '@/lib/solar-map/costs';
import { FlatDem } from '@/lib/solar-map/dem';
import { autoRecWeight, defaultFinance, type FinanceConfig } from '@/lib/solar-map/finance';
import { LocalProjection, geometryToRings, ringsArea, type Ring } from '@/lib/solar-map/geo';
import { defaultInvest, minBidPrice, runInvestment, sensitivity, type InvestConfig, type RevenueInput } from '@/lib/solar-map/invest';
import {
  MODULES,
  computeLayout,
  computeSlopeGrid,
  defaultConfig,
  usesTerrainSlope,
  winterDesignSuns,
  type DesignConfig,
  type SiteType,
} from '@/lib/solar-map/layout';
import { bboxOf, expandBbox, insetGeometry, pointInGeometry, unionGeometries, vertexMean, type PolygonGeometry } from '@/lib/solar-map/polygon';
import { annualShading, buildShadingContext, instantShading, prepareBuildings, type AnnualShading, type BuildingFeature } from '@/lib/solar-map/shading';
import { orientationFactor, seasonDate, sunPosition, type Season } from '@/lib/solar-map/sun';
import type { ParcelFeature } from '@/lib/solar-map/vworld-data';
import { centroidOf, areaOf, type PolygonCoords } from '@/lib/solar/geo';
import { traceKeyOf } from '@/lib/solar/parcels';
import type { Mode, Suggestion } from '@/lib/solar/types';
import { fetchRoofTrace, SKIP_KINDS } from '@/components/solar/useRoofPlan';
import { builtShare, closeRing, groundArea, ringGeometry, ROOF_SITE_SHARE, type DrawnRing } from '@/lib/solar-map/install-area';
import { computeRoofLayout, roofPlanOf, roofStyleOf } from '@/lib/solar-map/roof-layout';
import CostPanel, { loadPreset } from './CostPanel';
import DesignPanel, { type InstallInfo, type RoofHeightSrc } from './DesignPanel';
import { Block } from './fields';
import InvestPanel from './InvestPanel';
import {
  EMPTY_FC,
  areaLayer,
  cutsLayer,
  draftLayer,
  drawKindOf,
  samplesLayer,
  shadowsLayer,
  shapeLayer,
  slopeLayer,
  tablesLayer,
  withoutIds,
  type MapLayers,
  type MapMode,
} from './layers';
import { LayerLegend, MapSwitch, ToolBar, ToolHint, type MapShow } from './MapTools';
import Report from './Report';
import RevenuePanel from './RevenuePanel';
import SunBar from './SunBar';
import type { Site, SiteContext, SiteGeo } from './types';

const MapView = dynamic(() => import('./MapView'), {
  ssr: false,
  loading: () => <div className="absolute inset-0 grid place-items-center text-small text-slate-500">지도 불러오는 중…</div>,
});

/** 처음 화면 — 남한 가운데쯤. 검색하면 그리로 간다 */
const KOREA: [number, number] = [127.8, 36.2];
const MAX_PARCELS = 20;
const CTX_LOADING = '둘레 건물 · 지형 받는 중…';

/** AI 가 딴 지붕 하나 — on 은 모듈을 깔지(천막 · 슬레이트는 처음에 안 깐다 · 지도에서 눌러 바꾼다) */
type AiRoof = { polygons: PolygonCoords[]; kind: string; area: number; on: boolean };
/** AI 지붕 따기의 결과 — key 는 필지번호 열쇠(lib/solar/parcels traceKeyOf). 필지가 바뀌면 그 결과는 안 쓴다 */
type RoofTrace = { key: string; roofs: AiRoof[]; obstacles: PolygonCoords[][] };
const multi = (polygons: PolygonCoords[]): PolygonGeometry => ({ type: 'MultiPolygon', coordinates: polygons });
const ringsLength = (rs: Ring[]) => {
  let p = 0;
  for (const r of rs) for (let i = 0; i < r.length; i++) p += Math.hypot(r[(i + 1) % r.length][0] - r[i][0], r[(i + 1) % r.length][1] - r[i][1]);
  return p;
};

type Tab = 'design' | 'revenue' | 'cost' | 'invest';
const TABS: { key: Tab; step: number; label: string }[] = [
  { key: 'design', step: 2, label: '용량 · 음영' },
  { key: 'revenue', step: 3, label: '발전량 · 수익' },
  { key: 'cost', step: 4, label: '비용' },
  { key: 'invest', step: 5, label: '투자' },
];
/**
 * 지도와 오른쪽 판의 폭 — 판은 바깥 폭의 43%(26rem ~ 40rem), 지도는 나머지. 두 번 오갔다: 처음엔 판이 26rem 이고 지도가 화면 높이를 다 써
 * 「지도 사이즈를 좀 줄여도 될거같아 지금은 너무 커보여. 차라리 오른쪽 설정값 너비를 넓혀줘」(2026-12-15) → 판을 58%(~52rem)로 넓히니 노트북
 * 폭(1,440 · 1,512)에서 지도가 486 · 516px 로 줄어 「지도사진이 너무 작아진거같네」(12-16). 43% 면 그 폭에서 지도가 670 · 710px 남짓이다.
 * ★탭마다 폭을 바꾸지 않는다★ — 비용 · 투자 탭에서만 판을 넓히니 탭을 옮길 때마다 지도가 줄었다 늘었다 했다. 비용의 항목은 두 줄짜리 줄이라
 * 26rem 에도 금액까지 들고(CostPanel ItemTable — 한 줄 표였을 때는 금액이 잘렸다), 연도별 표만 좁으면 제 칸 안에서 가로로 민다. 판이 40rem 에
 * 닿으면 남는 폭은 지도가 받는다.
 * ★두 칸은 xl(1,280)부터다★ — 그보다 좁으면 지도 위 · 판 아래로 쌓는다. 1,024 에서 나란히 두면 지도가 300px 남짓이고(그전 비용 · 투자 탭은
 * 판의 최소 폭에 밀려 지도가 100px 밑까지 줄었다) 판의 표도 안에서 밀렸다. Tailwind 는 글을 통째로 읽으므로 클래스 이름을 잘라 짓지 않는다.
 */
const SPLIT = 'xl:grid-cols-[minmax(0,1fr)_clamp(26rem,43%,40rem)]';

/** 입력칸에서 친 키는 지도 그리기로 받지 않는다(단가 칸의 Enter 가 그리기를 끝내지 않게) */
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export default function FeasibilityTool({ initialQ }: { initialQ: string }) {
  const [mode, setMode] = useState<MapMode>('parcel');
  const [cfg, setCfg] = useState<DesignConfig>(() => defaultConfig('ground'));
  const [fin, setFin] = useState<FinanceConfig>(defaultFinance);
  const [cost, setCost] = useState<CostConfig>(() => defaultCosts('ground'));
  const [inv, setInv] = useState<InvestConfig>(defaultInvest);
  const [parcels, setParcels] = useState<ParcelFeature[]>([]);
  const [siteOverride, setSiteOverride] = useState<Site | null>(null);
  const [drawPts, setDrawPts] = useState<[number, number][]>([]);
  const [zones, setZones] = useState<DrawnRing[]>([]);
  const [excludes, setExcludes] = useState<DrawnRing[]>([]);
  const [trace, setTrace] = useState<RoofTrace | null>(null);
  const [traceBusy, setTraceBusy] = useState(false);
  const [traceErr, setTraceErr] = useState<string | null>(null);
  const [ctxData, setCtxData] = useState<SiteContext | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  /** 지도를 눌렀는데 안 된 까닭 — 지도 밑 줄(ToolHint)에 선다. 다음에 누르거나 도구를 바꾸거나 새로 찾으면 걷힌다 */
  const [mapErr, setMapErr] = useState<string | null>(null);
  /** 지붕 높이를 어디서 넣었나 — 지붕 높이 칸 밑에 적는다. 손으로 고치면 걷힌다 */
  const [heightSrc, setHeightSrc] = useState<RoofHeightSrc>(null);
  const [season, setSeason] = useState<Season>('winter');
  const [minutes, setMinutes] = useState(12 * 60 + 30);
  const [annual, setAnnual] = useState<AnnualShading | null>(null);
  const [annualProgress, setAnnualProgress] = useState<number | null>(null);
  const [annualFailed, setAnnualFailed] = useState(false);
  const [view3d, setView3d] = useState(false);
  const [basemap, setBasemap] = useState<'satellite' | 'map'>('satellite');
  // 음영점은 처음에 끈다 — 모듈 하나에 점 하나꼴로 노랗게 덮여 깐 모듈 · 그린 구역의 테두리가 안 보였다(2026-12-15 · 음영 손실은 판에 그대로 선다)
  const [show, setShow] = useState<MapShow>({ shadows: true, slope: false, buildings: true, samples: false });
  const [flyTo, setFlyTo] = useState<{ lon: number; lat: number; zoom: number; key: number } | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('design');
  const [sensStep, setSensStep] = useState(0.1);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  const [lastQuery, setLastQuery] = useState<string | null>(null);
  const mapRef = useRef<MlMap | null>(null);
  /** 찾기 · 옥상으로 바꾸기 뒤 필지가 서면 AI 지붕 찾기를 한 번 — 필지를 하나씩 누를 때마다 부르지 않는다(한 번 약 $0.04 · 계정마다 하루 20번) */
  const traceWant = useRef(false);
  /** 지금 필지 열쇠 · 마지막으로 부른 차례 — 늦게 온 AI 답은 버린다 */
  const traceKeyRef = useRef<string | null>(null);
  const traceRun = useRef(0);
  /** 지붕 높이를 건물 자료에서 읽어 넣은 AI 결과 — 한 번만(그 뒤 고친 값을 덮지 않는다) */
  const heightFor = useRef<string | null>(null);
  /**
   * 찾은 부지의 유형을 둘레 건물을 받은 뒤 한 번 고른다 — 건물이 부지의 20%(ROOF_SITE_SHARE) 넘게 서 있으면 노지 → 옥상. 찾기와 빈 지도에서 처음
   * 고른 필지만 고르고(필지를 더하고 빼는 것은 같은 부지를 고치는 일), 사람이 고른 유형은 덮지 않는다 — 저절로 고른 옥상만 다음 부지에서 노지로
   * 되돌린다(autoRoof)
   */
  const typePending = useRef(false);
  const autoRoof = useRef(false);

  // 이 브라우저에 저장해 둔 노지 단가 — 서버 그림과 맞추려고 그린 뒤에 읽는다
  useEffect(() => {
    const p = loadPreset('ground');
    if (p) setCost(p);
  }, []);

  // ── 부지
  const site: Site | null = useMemo(() => {
    if (!parcels.length) return siteOverride;
    // 필지끼리는 겹치지 않는다 — 합치기가 틀어지면 조각을 그대로 모아 한 부지로 본다
    const g: PolygonGeometry =
      parcels.length === 1
        ? parcels[0].geometry
        : (unionGeometries(parcels.map((p) => p.geometry)) ?? {
            type: 'MultiPolygon',
            coordinates: parcels.flatMap((p) => (p.geometry.type === 'Polygon' ? [p.geometry.coordinates] : p.geometry.coordinates)),
          });
    const first = parcels[0].properties;
    const name = first.addr || first.jibun;
    return { feature: { type: 'Feature', properties: {}, geometry: g }, source: 'parcel', label: parcels.length > 1 ? `${name} 외 ${parcels.length - 1}필지` : name };
  }, [parcels, siteOverride]);

  const geo: SiteGeo | null = useMemo(() => {
    if (!site) return null;
    const [lon, lat] = vertexMean(site.feature.geometry);
    const proj = new LocalProjection(lon, lat);
    const rings = geometryToRings(site.feature.geometry, proj);
    return { proj, rings, area: ringsArea(rings), lon, lat, bbox: bboxOf(site.feature.geometry) };
  }, [site]);

  const rooftop = cfg.siteType === 'rooftop';
  const traceKey = useMemo(() => traceKeyOf(parcels.map((p) => p.properties.pnu)), [parcels]);
  useEffect(() => {
    traceKeyRef.current = traceKey;
  }, [traceKey]);
  const liveTrace = trace && trace.key === traceKey ? trace : null;

  // ── 둘레 자료 — 부지(둘레 상자)가 바뀌면 다시 받는다
  const ctxKey = geo ? geo.bbox.map((v) => v.toFixed(5)).join(',') : null;
  useEffect(() => {
    if (!geo || !ctxKey) return;
    let cancelled = false;
    void (async () => {
      setLoading(CTX_LOADING);
      // 못 받은 것은 그 값의 줄이 말한다(2 용량 · 음영의 부지 — 둘레 건물 · 용도지역 · 지형). 알림으로 따로 띄우지 않는다
      let buildingErr: string | null = null;
      let zoningErr: string | null = null;
      const [b, d, z] = await Promise.all([
        fetchBuildings(expandBbox(geo.bbox, 350)).catch((e: Error) => {
          buildingErr = e.message;
          return { features: [] as BuildingFeature[], source: '없음', truncated: false };
        }),
        loadDem(geo.bbox).catch(() => ({ dem: new FlatDem('지형 자료 없음 — 평지 가정'), note: null })),
        fetchZoning(geo.lon, geo.lat).catch((e: Error) => {
          zoningErr = e.message;
          return [] as string[];
        }),
      ]);
      if (cancelled) return;
      // 지형을 통째로 못 받았으면 dem 의 이름(「지형 자료 없음 — 평지 가정」)이 말한다 — 일부만 못 받은 것만 따로
      const demNote = d.dem instanceof FlatDem ? null : d.note;
      setCtxData({ key: ctxKey, buildings: b.features, buildingSource: b.source, truncated: b.truncated, buildingErr, dem: d.dem, demNote, zoning: z, zoningErr });
      setLoading(null);
    })();
    return () => {
      cancelled = true;
      setLoading((l) => (l === CTX_LOADING ? null : l));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 둘레 상자(ctxKey)가 바뀔 때만 다시 받는다
  }, [ctxKey]);
  const ctx = ctxData && ctxData.key === ctxKey ? ctxData : null;

  // ── 설치 구역 — 지상은 (부지 − 경계 이격) − 건물(개략) 또는 그 안의 그린 설치 구역, 제외 구역은 뺀다. 그린 구역이 없으면 건물을 받은 뒤에 센다.
  // ★경계 이격은 부지 경계에서 먼저 뺀다★ — 건물을 뺀 모양을 들이면 구멍이 많은 큰 필지(천안 230-1 · 건물 116동)에서 다각형 셈이 틀어져 0장이
  // 됐다(3.7초). 부지만 들이면 1초 남짓이고 부지 · 이격이 그대로면 그림을 고치는 동안 다시 안 센다
  const boundary = useMemo(() => {
    if (rooftop || !site || !geo) return null;
    if (!(cfg.setback > 0)) return { geometry: site.feature.geometry, failed: false };
    const g = insetGeometry(site.feature.geometry, cfg.setback, geo.proj);
    return g ? { geometry: g, failed: false } : { geometry: site.feature.geometry, failed: true };
  }, [rooftop, site, geo, cfg.setback]);
  const install = useMemo(() => {
    if (!boundary || (!zones.length && !ctx)) return null;
    const buildings = zones.length ? [] : (ctx?.buildings ?? []).map((b) => b.geometry as PolygonGeometry);
    return groundArea({ boundary: boundary.geometry, zones, excludes, buildings });
  }, [boundary, zones, excludes, ctx]);
  const installRings = useMemo(() => (install?.geometry && geo ? geometryToRings(install.geometry, geo.proj) : []), [install, geo]);

  // ── 옥상 — 고른 AI 지붕 + 그린 지붕에 깔고, AI 가 본 설비 · 그린 제외 구역은 뺀다. 그린 지붕이 덮은 AI 지붕은 그린 지붕이 대신한다(roofPlanOf)
  const roofPlan = useMemo(() => {
    if (!rooftop) return null;
    const ai = liveTrace?.roofs ?? [];
    return roofPlanOf(ai, zones.map((z) => [[closeRing(z)]] as PolygonCoords[]));
  }, [rooftop, liveTrace, zones]);
  const roofPieces = useMemo(() => {
    if (!roofPlan?.pieces.length) return null;
    const used = (liveTrace?.roofs ?? []).filter((r, i) => r.on && !roofPlan.replaced[i]);
    return { pieces: roofPlan.pieces, style: roofStyleOf(used) };
  }, [roofPlan, liveTrace]);
  const roofCuts = useMemo(() => [...(liveTrace?.obstacles ?? []), ...excludes.map((e) => [[closeRing(e)]] as PolygonCoords[])], [liveTrace, excludes]);

  // ── 배치 · 음영
  const prepared = useMemo(() => (geo && ctx ? prepareBuildings(ctx.buildings, geo.proj) : []), [geo, ctx]);
  const slope = useMemo(() => (geo && ctx && usesTerrainSlope(cfg.siteType) ? computeSlopeGrid(geo.rings, ctx.dem, geo.proj) : null), [geo, ctx, cfg.siteType]);
  const designSuns = useMemo(() => (geo ? winterDesignSuns(geo.lat, geo.lon) : []), [geo]);
  const mod = MODULES.find((m) => m.id === cfg.moduleId) ?? MODULES[0];
  const roofRes = useMemo(
    () => (roofPieces && geo ? computeRoofLayout({ roofs: roofPieces.pieces, cuts: roofCuts, style: roofPieces.style, cfg, module: mod, lat: geo.lat, proj: geo.proj }) : null),
    [roofPieces, roofCuts, geo, cfg, mod],
  );
  const groundLayout = useMemo(
    () => (install && geo ? computeLayout({ inset: installRings, cfg, module: mod, slope, designSuns }) : null),
    [install, installRings, geo, cfg, mod, slope, designSuns],
  );
  const layout = rooftop ? (roofRes?.layout ?? null) : groundLayout;
  /** 모듈 방위 — 옥상은 줄이 건물 변을 따라 배치에서 나온다(깐 장수 가중 평균), 나머지는 칸의 값 */
  const azimuth = rooftop ? Math.round(roofRes?.azimuth ?? 180) : cfg.azimuth;
  /** 모듈을 까는 곳의 국소 좌표 고리 — 음영점 · 둘레 · 넓이를 센다 */
  const areaRings = useMemo(() => {
    if (!geo) return [] as Ring[];
    if (rooftop) return (roofPieces?.pieces ?? []).flatMap((p) => geometryToRings(multi(p.polygons), geo.proj));
    return installRings;
  }, [geo, rooftop, roofPieces, installRings]);
  const surface = rooftop ? cfg.roofHeight : 0;
  const h0 = surface + cfg.mountHeight;
  const shadeCtx = useMemo(() => {
    if (!geo || !ctx) return null;
    if (!areaRings.length) return null;
    return buildShadingContext({ rings: areaRings, h0, buildings: prepared, dem: ctx.dem, proj: geo.proj, maxSamples: 220 });
  }, [geo, ctx, areaRings, h0, prepared]);
  const sun = useMemo(() => (geo ? sunPosition(seasonDate(season, minutes), geo.lat, geo.lon) : null), [geo, season, minutes]);
  const instant = useMemo(() => (shadeCtx && sun ? instantShading(shadeCtx, sun) : null), [shadeCtx, sun]);

  // 연간 음영은 무겁다(시간 표본 × 음영점) — 칸을 고치는 동안 0.3초 기다렸다 센다. 새로 셀 때 앞 셈은 버린다
  useEffect(() => {
    setAnnual(null);
    setAnnualProgress(null);
    setAnnualFailed(false);
    if (!shadeCtx || !geo) return;
    let cancelled = false;
    const t = setTimeout(() => {
      setAnnualProgress(0);
      annualShading(shadeCtx, geo.lat, geo.lon, cfg.tilt, azimuth, (p) => !cancelled && setAnnualProgress(p), () => cancelled)
        .then((r) => {
          if (cancelled) return;
          setAnnual(r);
          setAnnualProgress(null);
        })
        .catch(() => {
          if (cancelled) return;
          // 「셈 못 함」은 연간 음영 손실 칸 · 발전량이 말한다(음영 0% 로 센다)
          setAnnualProgress(null);
          setAnnualFailed(true);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [shadeCtx, geo, cfg.tilt, azimuth]);

  // ── 발전량 · 수익 · 비용 · 투자
  const orient = useMemo(() => (geo ? orientationFactor(geo.lat, geo.lon, cfg.tilt, azimuth) : 1), [geo, cfg.tilt, azimuth]);
  const jimok = parcels[0]?.properties.jimok ?? null;
  const autoW = layout ? autoRecWeight(cfg.siteType, layout.capacityKw, jimok) : null;
  const weight = fin.recWeightOverride ?? autoW?.weight ?? 1;
  const kwhY1 = layout ? layout.capacityKw * fin.baseHours * 365 * orient * (1 - (annual?.loss ?? 0)) : 0;
  /**
   * 연간 음영이 아직 발전량에 안 들었다 — 세는 중(둘레 자료를 받는 동안도). 그동안 발전량 · 매출 · IRR 은 음영 0% 로 센 값이라 「음영 반영 전」을
   * 달고 보고서는 막는다(그전에는 큰 부지에서 몇 초 동안 음영 없는 숫자가 끝 값처럼 보였고 그때 뽑은 보고서에 그대로 실렸다). 셈이 실패하면 0% 가
   * 끝 값이다 — 그때는 「셈 못 함」으로 적고 막지 않는다
   */
  const shadePending = !!layout && layout.capacityKw > 0 && !annual && !annualFailed;
  /** 설치 구역의 넓이(옥상은 지붕 면적) — 둘레 건물을 받기 전의 지상은 null */
  const installArea = rooftop ? (roofRes?.roofArea ?? 0) : install ? ringsArea(installRings) : null;
  const perimeter = useMemo(() => ringsLength(areaRings), [areaRings]);
  const quantities: Quantities = useMemo(
    () => ({
      kwp: layout?.capacityKw ?? 0,
      kwac: (layout?.capacityKw ?? 0) / Math.max(0.5, cost.dcAcRatio),
      modules: layout?.moduleCount ?? 0,
      // 부지 정리 · 울타리는 설치 구역에, 땅 매입 · ㎡당 임대는 부지 전체에(필지째 사고 빌린다 — 옥상은 지붕 면적)
      siteArea: installArea ?? 0,
      perimeter,
      steepArea: cfg.allowGrading && usesTerrainSlope(cfg.siteType) ? (layout?.steepArea ?? 0) : 0,
      landArea: rooftop ? (installArea ?? 0) : (geo?.area ?? 0),
    }),
    [layout, installArea, perimeter, rooftop, geo, cost.dcAcRatio, cfg.allowGrading, cfg.siteType],
  );
  const jigaAvg = useMemo(() => {
    const ps = parcels.filter((p) => p.properties.jiga);
    return ps.length ? ps.reduce((s, p) => s + (p.properties.jiga ?? 0), 0) / ps.length : null;
  }, [parcels]);
  const revenueInput: RevenueInput = useMemo(
    () => ({
      kwhY1,
      saleMode: fin.saleMode,
      contractPrice: fin.contractPrice,
      bonusPrice: fin.bonusPrice,
      termYears: fin.termYears,
      smp: fin.smp,
      rpsMode: fin.rpsMode,
      fixedPrice: fin.fixedPrice,
      recPrice: fin.recPrice,
      weight,
    }),
    [kwhY1, fin.saleMode, fin.contractPrice, fin.bonusPrice, fin.termYears, fin.smp, fin.rpsMode, fin.fixedPrice, fin.recPrice, weight],
  );
  const invest = useMemo(
    () => (layout && layout.capacityKw > 0 ? runInvestment({ revenue: revenueInput, cost, q: quantities, inv }) : null),
    [layout, revenueInput, cost, quantities, inv],
  );
  // 민감도는 투자 탭을 볼 때만(셈 아홉 번)
  const sens = useMemo(
    () =>
      invest && tab === 'invest'
        ? sensitivity({ revenue: revenueInput, cost, q: quantities, inv }, sensStep, inv.financing.mode === 'pf' ? 'equity' : 'project')
        : null,
    [invest, tab, revenueInput, cost, quantities, inv, sensStep],
  );
  // 계약시장의 최저 입찰가 — 목표 프로젝트 IRR 에 닿는 가장 낮은 입찰가(셈 스무 번 남짓)
  const minBid = useMemo(
    () => (invest ? minBidPrice({ revenue: revenueInput, cost, q: quantities, inv }, fin.targetIrr / 100) : undefined),
    [invest, revenueInput, cost, quantities, inv, fin.targetIrr],
  );
  const costRes = useMemo(() => computeCosts(cost, quantities, invest?.revenueY1 ?? 0), [cost, quantities, invest]);

  // ── 지도 겹 — 겹마다 따로 짓는다(까닭은 layers.ts 「겹 짓기」). 부지가 없으면 그리는 중인 선 · 둘레 건물만
  const drawKind = drawKindOf(mode);
  const draftL = useMemo(() => draftLayer(drawPts, drawKind), [drawPts, drawKind]);
  // 둘레 건물은 id(건물관리번호)를 떼고 넘긴다 — 그대로 넘기면 maplibre 가 타일을 버려 지도에 안 섰다(까닭은 layers withoutIds)
  const buildingsL = useMemo(() => (ctx ? withoutIds(ctx.buildings) : EMPTY_FC), [ctx]);
  const siteL = useMemo(() => shapeLayer(site?.feature.geometry), [site]);
  const areaL = useMemo(() => {
    if (!rooftop) return areaLayer(install?.geometry ? [install.geometry] : []);
    const off = (liveTrace?.roofs ?? []).filter((r, i) => !r.on || roofPlan?.replaced[i]).map((r) => multi(r.polygons));
    return areaLayer((roofPieces?.pieces ?? []).map((p) => multi(p.polygons)), off);
  }, [rooftop, install, liveTrace, roofPieces, roofPlan]);
  const cutsL = useMemo(() => cutsLayer(rooftop ? roofCuts.map(multi) : excludes.map(ringGeometry)), [rooftop, roofCuts, excludes]);
  // 경계 이격선(지상) — 옥상은 배치 엔진이 지붕마다 가장자리를 들여 깔아 따로 그리지 않는다
  const insetL = useMemo(() => shapeLayer(boundary && cfg.setback > 0 && !boundary.failed ? boundary.geometry : null), [boundary, cfg.setback]);
  const tablesL = useMemo(() => (layout && geo ? tablesLayer(layout, geo.proj, surface, cfg.mountHeight) : EMPTY_FC), [layout, geo, surface, cfg.mountHeight]);
  const samplesL = useMemo(() => (shadeCtx && instant && geo ? samplesLayer(shadeCtx.samples, instant.states, geo.proj) : EMPTY_FC), [shadeCtx, instant, geo]);
  const slopeL = useMemo(() => (slope && geo ? slopeLayer(slope, geo.proj) : EMPTY_FC), [slope, geo]);
  const shadowsL = useMemo(() => (sun && geo && prepared.length ? shadowsLayer(prepared, sun, geo.proj) : EMPTY_FC), [sun, geo, prepared]);
  const layers: MapLayers = useMemo(
    () => ({ draft: draftL, buildings: buildingsL, site: siteL, area: areaL, cuts: cutsL, inset: insetL, tables: tablesL, samples: samplesL, slope: slopeL, shadows: shadowsL }),
    [draftL, buildingsL, siteL, areaL, cutsL, insetL, tablesL, samplesL, slopeL, shadowsL],
  );

  // ── 지도 누르기
  /** 그 자리의 필지를 고른다(이미 고른 필지면 뺀다) — 못 고른 까닭을 돌려준다. 지도에서 누르면 지도 밑 줄, 찾기면 검색창 곁에 선다 */
  const pickParcel = useCallback(
    async (ll: [number, number], replace = false): Promise<string | null> => {
      setLoading('필지 찾는 중…');
      try {
        const f = await fetchParcel(ll[0], ll[1]);
        if (!f) return '이 자리에 필지 없음';
        const has = parcels.some((p) => p.properties.pnu === f.properties.pnu);
        if (!replace && !has && parcels.length >= MAX_PARCELS) return `필지는 ${MAX_PARCELS}개까지 — 더 못 고름`;
        setSiteOverride(null);
        setParcels((ps) => {
          if (replace) return [f];
          if (ps.some((p) => p.properties.pnu === f.properties.pnu)) return ps.filter((p) => p.properties.pnu !== f.properties.pnu);
          return ps.length >= MAX_PARCELS ? ps : [...ps, f];
        });
        return null;
      } catch (e) {
        return `필지 못 받음 — ${e instanceof Error ? e.message : String(e)}`;
      } finally {
        setLoading(null);
      }
    },
    [parcels],
  );

  // ── AI 지붕 — 부지 검토와 같은 길(/api/solar/roofs · 하루 저장 · 계정마다 하루 20번). 늦게 온 답(필지가 바뀐 뒤)은 버린다
  const runTrace = useCallback(async (key: string) => {
    const run = ++traceRun.current;
    setTraceBusy(true);
    setTraceErr(null);
    try {
      const t = await fetchRoofTrace(key);
      if (run !== traceRun.current || traceKeyRef.current !== key) return;
      setTrace({
        key,
        roofs: t.roofs.map((r) => ({ polygons: r.polygons, kind: r.kind, area: r.area ?? areaOf(r.polygons), on: !SKIP_KINDS.has(r.kind) })),
        obstacles: t.obstacles.map((o) => o.polygons),
      });
    } catch (e) {
      if (run === traceRun.current) setTraceErr(e instanceof Error ? e.message : String(e));
    } finally {
      if (run === traceRun.current) setTraceBusy(false);
    }
  }, []);
  useEffect(() => {
    if (!rooftop || !traceKey || !traceWant.current || traceBusy || trace?.key === traceKey) return;
    traceWant.current = false;
    void runTrace(traceKey);
  }, [rooftop, traceKey, traceBusy, trace, runTrace]);

  // 지붕 높이(음영) — AI 가 딴 가장 큰 지붕 아래의 건물 높이를 한 번 읽어 넣는다. 그 뒤 손으로 고친 값은 덮지 않는다
  useEffect(() => {
    if (!rooftop || !liveTrace || !ctx || heightFor.current === liveTrace.key) return;
    heightFor.current = liveTrace.key;
    const big = [...liveTrace.roofs].sort((a, b) => Number(b.on) - Number(a.on) || b.area - a.area)[0];
    const c = big ? centroidOf(big.polygons) : null;
    const b = c ? ctx.buildings.find((f) => pointInGeometry(c, f.geometry as PolygonGeometry)) : undefined;
    if (!b) {
      setHeightSrc(big ? 'missing' : null);
      return;
    }
    setCfg((x) => ({ ...x, roofHeight: Math.round(b.properties.height * 10) / 10 }));
    setHeightSrc(b.properties.estimated ? 'estimated' : 'read');
  }, [rooftop, liveTrace, ctx]);

  const toggleRoof = useCallback(
    (ll: [number, number]) => {
      // AI 가 찾는 중이면 지도 위 「AI 지붕 찾는 중…」이 말한다
      if (!liveTrace) {
        if (!traceBusy) setMapErr('AI 지붕 찾기 전 — 고를 지붕 없음');
        return;
      }
      const i = liveTrace.roofs.findIndex((r) => pointInGeometry(ll, multi(r.polygons)));
      if (i < 0) {
        setMapErr('누른 자리에 AI 지붕 없음 — 놓친 지붕은 「지붕 그리기」');
        return;
      }
      if (roofPlan?.replaced[i]) {
        setMapErr('그린 지붕이 대신한 지붕 — 되살리려면 그린 지붕 「빼기」');
        return;
      }
      setTrace((t) => t && { ...t, roofs: t.roofs.map((r, j) => (j === i ? { ...r, on: !r.on } : r)) });
    },
    [liveTrace, traceBusy, roofPlan],
  );

  // 그리기 — 설치 구역(옥상은 놓친 지붕)은 부지가 없으면 그것이 부지가 된다 · 제외 구역은 부지가 있어야. 끝내도 도구는 그대로라 이어 그린다
  const finishDraw = useCallback(() => {
    const kind = drawKindOf(mode);
    if (!kind) return;
    const pts: [number, number][] = [];
    for (const p of drawPts) {
      const last = pts[pts.length - 1];
      if (last && Math.abs(last[0] - p[0]) < 1e-5 && Math.abs(last[1] - p[1]) < 1e-5) continue;
      pts.push(p);
    }
    // 못 끝내는 까닭은 완료 단추 이름이 말한다(ToolHint — 「꼭짓점 3개부터 — 완료 불가」 · 「부지 고르기 전 — 완료 불가」)
    if (pts.length < 3) return;
    if (kind === 'exclude') {
      if (!site) return;
      setExcludes((x) => [...x, pts]);
    } else {
      if (!site) setSiteOverride({ feature: { type: 'Feature', properties: {}, geometry: ringGeometry(pts) }, source: 'draw', label: rooftop ? '직접 그린 지붕' : '직접 그린 구역' });
      setZones((z) => [...z, pts]);
    }
    setDrawPts([]);
  }, [mode, drawPts, site, rooftop]);

  const onMapClick = useCallback(
    (ll: [number, number]) => {
      setMapErr(null);
      if (drawKindOf(mode)) setDrawPts((p) => [...p, ll]);
      else if (mode === 'roof') toggleRoof(ll);
      else if (mode === 'parcel') {
        if (!site) typePending.current = true;
        void pickParcel(ll).then(setMapErr);
      }
    },
    [mode, site, toggleRoof, pickParcel],
  );
  const onMapDblClick = useCallback(() => {
    if (drawKindOf(mode)) finishDraw();
  }, [mode, finishDraw]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!drawKindOf(mode) || typing(e.target)) return;
      if (e.key === 'Escape') setDrawPts([]);
      if (e.key === 'Enter') finishDraw();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, finishDraw]);

  const clearSite = useCallback(() => {
    typePending.current = false;
    setParcels([]);
    setSiteOverride(null);
    setDrawPts([]);
    setZones([]);
    setExcludes([]);
    setTrace(null);
    setTraceErr(null);
    heightFor.current = null;
    setHeightSrc(null);
    setCtxData(null);
    setMapErr(null);
  }, []);

  // ── 1 위치 — 찾으면 그 자리로 가서 필지를 바로 고른다(옥상이면 AI 가 그 필지의 지붕을 찾는다). 새로 찾으면 새 부지다
  async function search(_mode: Mode, q: string, picked?: Suggestion) {
    setSearchErr(null);
    let s = picked;
    if (!s) {
      setSearching(true);
      try {
        const res = await fetch(`/api/solar/suggest?q=${encodeURIComponent(q.trim().slice(0, 100))}`);
        const body = (await res.json()) as { items?: Suggestion[]; error?: string | null };
        s = body.items?.[0];
        if (!s) setSearchErr(body.error ? `주소를 찾지 못했습니다 — ${body.error}` : '주소를 찾지 못했습니다 — 후보 없음');
      } catch (err) {
        setSearchErr(`주소를 찾지 못했습니다 — ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setSearching(false);
      }
    }
    if (!s) return;
    setLastQuery(s.parcel ?? s.road ?? q);
    setFlyTo({ lon: s.lng, lat: s.lat, zoom: 17.5, key: Date.now() });
    clearSite();
    typePending.current = true;
    // 사람이 고른 옥상이면 바로 AI 지붕을 찾는다. 저절로 고른 옥상은 이 부지가 건물 자리인지 본 뒤에(아래 「부지 유형 고르기」) — 노지로 되돌아갈 부지에 AI 를 부르지 않게
    traceWant.current = cfg.siteType === 'rooftop' && !autoRoof.current;
    const err = await pickParcel([s.lng, s.lat], true);
    if (err) setSearchErr(`찾은 자리의 필지를 못 골랐습니다 — ${err}`);
  }

  // ?q= 로 오면 바로 찾는다(한 번)
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !initialQ) return;
    started.current = true;
    void search('ground', initialQ);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 한 번만
  }, [initialQ]);

  /** 부지 유형을 바꾼다 — 사람이 고를 때(changeType)와 찾은 부지를 보고 저절로 고를 때가 같은 길 */
  const applyType = (t: SiteType) => {
    setCfg((c) => defaultConfig(t, c.roofHeight));
    setCost(loadPreset(t) ?? defaultCosts(t));
    setDrawPts([]);
    // 옥상과 지상을 오가면 그린 구역의 뜻이 바뀐다(그린 지붕 ↔ 설치 구역) — 비운다
    if ((t === 'rooftop') !== rooftop) {
      setZones([]);
      setExcludes([]);
    }
    if (t === 'rooftop') {
      if (traceKey && trace?.key !== traceKey) traceWant.current = true;
    } else if (mode === 'roof') setMode('parcel');
  };
  const changeType = (t: SiteType) => {
    typePending.current = false;
    autoRoof.current = false;
    applyType(t);
  };

  // 부지 유형 고르기 — 찾은 부지에 건물이 부지의 20% 넘게 서 있으면 옥상으로 연다(까닭은 lib/solar-map/install-area ROOF_SITE_SHARE). 둘레 건물을
  // 받은 뒤 한 번. 노지(처음 값)만 옥상으로 바꾸고 · 저절로 고른 옥상만 노지로 되돌린다 — 영농형 · 주차장 · 수상 · 사람이 고른 옥상은 그대로다
  useEffect(() => {
    if (!typePending.current || !ctx || !site || !geo || site.source !== 'parcel') return;
    typePending.current = false;
    // 고른 유형은 부지 유형 칩이 말한다 — 따로 알리지 않는다(2026-12-16 사용자 「건물이 부지의 79% — 옥상으로 봄 … 이런거 필요없어」)
    const share = builtShare(site.feature.geometry, ctx.buildings.map((b) => b.geometry as PolygonGeometry), geo.proj);
    if (cfg.siteType === 'ground' && share > ROOF_SITE_SHARE) {
      autoRoof.current = true;
      traceWant.current = true;
      applyType('rooftop');
    } else if (cfg.siteType === 'rooftop' && autoRoof.current) {
      if (share > ROOF_SITE_SHARE) {
        if (traceKey && trace?.key !== traceKey && !traceBusy) void runTrace(traceKey);
      } else {
        autoRoof.current = false;
        applyType('ground');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 찾은 부지의 둘레 자료(ctx)가 오면 한 번(typePending) — 나머지는 그때의 값을 읽는다
  }, [ctx, site, geo]);

  const set = <K extends keyof DesignConfig>(k: K, v: DesignConfig[K]) => {
    if (k === 'roofHeight') setHeightSrc(null);
    setCfg((c) => ({ ...c, [k]: v }));
  };
  const setF = <K extends keyof FinanceConfig>(k: K, v: FinanceConfig[K]) => setFin((c) => ({ ...c, [k]: v }));

  const proj = geo?.proj;
  const zoneAreas = useMemo(() => (proj ? zones.map((z) => ringsArea(geometryToRings(ringGeometry(z), proj))) : []), [zones, proj]);
  const excludeAreas = useMemo(() => (proj ? excludes.map((z) => ringsArea(geometryToRings(ringGeometry(z), proj))) : []), [excludes, proj]);
  const installInfo: InstallInfo = {
    area: installArea,
    rough: !!install?.rough,
    buildings: install?.buildings ?? 0,
    failed: !!install?.failed,
    setbackFailed: !!boundary?.failed,
    zones: zoneAreas,
    excludes: excludeAreas,
    onRemoveZone: (i) => setZones((z) => z.filter((_, j) => j !== i)),
    onRemoveExclude: (i) => setExcludes((x) => x.filter((_, j) => j !== i)),
    roof: rooftop
      ? {
          found: liveTrace?.roofs.length ?? trace?.roofs.length ?? 0,
          on: liveTrace ? liveTrace.roofs.filter((r, i) => r.on && !roofPlan?.replaced[i]).length : (trace?.roofs.filter((r) => r.on).length ?? 0),
          replaced: liveTrace ? (roofPlan?.replaced.filter(Boolean).length ?? 0) : 0,
          obstacles: liveTrace?.obstacles.length ?? trace?.obstacles.length ?? 0,
          style: roofPieces?.style ?? 'tilted',
          azimuth,
          busy: traceBusy,
          error: traceErr,
          state: !traceKey ? 'noParcel' : liveTrace ? 'done' : trace ? 'stale' : 'none',
          onRun: () => traceKey && void runTrace(traceKey),
        }
      : null,
  };

  const terrainSlope = usesTerrainSlope(cfg.siteType);
  /** 지도 위 「받는 중」 — 필지 · 둘레 자료가 먼저, 그다음 AI 지붕(옥상 · 십몇 초) */
  const busyLine = loading ?? (rooftop && traceBusy ? 'AI 지붕 찾는 중…' : null);
  const yieldQ = parcels[0]?.properties.addr || lastQuery;
  const at = TABS.findIndex((t) => t.key === tab);
  const prev = TABS[at - 1];
  const next = TABS[at + 1];

  return (
    <div className="space-y-4">
      {/* 보고서는 이 화면 전체(부지 · 배치 · 수익 · 투자)를 한 장으로 — 페이지의 일이라 제목 줄에 둔다 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-h1 font-black text-slate-900">사업성 검토</h1>
        <Btn kind="side" size="sm" disabled={!layout || !geo || shadePending} onClick={() => setReportOpen(true)}>
          {!layout || !geo ? '부지 고르기 전 — 보고서 불가' : shadePending ? '연간 음영 세는 중 — 보고서 불가' : '검토 보고서'}
        </Btn>
      </div>
      <SearchBox
        step={1}
        mode="ground"
        title="위치"
        sub="검토할 땅 · 건물"
        placeholder="도로명·지번 주소 또는 건물명"
        initialQuery={initialQ}
        busy={searching ? 'ground' : null}
        error={searchErr}
        onRun={search}
        action="찾기"
        busyAction="찾는 중…"
      />

      <div className={`space-y-4 xl:grid xl:items-start xl:gap-4 xl:space-y-0 ${SPLIT}`}>
        <div className="min-w-0 space-y-2 xl:sticky xl:top-[calc(var(--console-top)+1rem)]">
          {/* 지도의 조작은 하는 일로 셋 — 도구(여기 · 쓰는 법은 지도 밑) · 보기(지도 안 왼쪽 위) · 지도에 표시(지도 밑). 까닭은 MapTools 머리 */}
          <ToolBar
            mode={mode}
            onMode={(m) => {
              if (m !== mode) setDrawPts([]);
              setMapErr(null);
              setMode(m);
            }}
            rooftop={rooftop}
          />
          {/* 두 칸일 때 지도는 4:3 — 폭에서 높이가 나온다(화면 높이를 다 쓰던 것이 「너무 커 보인다」였다) · 22rem 밑으로는 안 줄고 낮은 화면에서는
              화면 높이에 걸린다. ★폭은 w-full 로 못 박는다★ — 폭이 auto 면 4:3 이 높이의 최소 · 최대를 폭으로 옮겨, 1,280 에서는 지도가 제 칸보다
              넓어져 판의 왼쪽을 덮었고 낮고 넓은 창에서는 칸보다 좁아졌다 */}
          <div className="relative h-[60vh] min-h-[22rem] overflow-hidden rounded-panel border border-slate-200 bg-slate-100 xl:aspect-[4/3] xl:h-auto xl:w-full xl:max-h-[calc(100vh-var(--console-top)-10rem)]">
            <MapView
              basemap={basemap}
              view3d={view3d}
              show={show}
              layers={layers}
              mode={mode}
              initialCenter={KOREA}
              initialZoom={6.5}
              flyTo={flyTo}
              fit={geo && site && site.source !== 'parcel' ? { bbox: geo.bbox, key: ctxKey ?? '' } : null}
              onClick={onMapClick}
              onDblClick={onMapDblClick}
              onReady={(m) => {
                mapRef.current = m;
              }}
            />
            <MapSwitch basemap={basemap} onBasemap={setBasemap} view3d={view3d} onView3d={setView3d} />
            {/* 받는 중 — 아래쪽 가운데(SiteMap 의 지도 위 말과 같은 자리). 위 가운데에 두면 좁은 지도(1,280 에서 421px)에서 왼쪽 위의 보기 칩과 겹친다 ·
                왼쪽 아래 축척보다 위 */}
            {busyLine && (
              <p
                role="status"
                className="absolute bottom-9 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-slate-200 bg-white/95 px-3 py-1 text-small font-bold text-slate-700 shadow-sm"
              >
                {busyLine}
              </p>
            )}
          </div>
          <ToolHint
            mode={mode}
            rooftop={rooftop}
            view3d={view3d}
            drawCount={drawPts.length}
            onFinishDraw={finishDraw}
            onClearDraw={() => setDrawPts([])}
            drawBlock={drawKindOf(mode) === 'exclude' && !site ? '부지 고르기 전 — 완료 불가' : null}
            error={mapErr}
          />
          <LayerLegend show={show} onShow={(p) => setShow((s) => ({ ...s, ...p }))} slopeOk={terrainSlope} />
          {geo && sun && <SunBar season={season} minutes={minutes} onSeason={setSeason} onMinutes={setMinutes} sun={sun} instant={instant} />}
        </div>

        <section className={`${PANEL} min-w-0`} aria-label="사업성 검토">
          <div role="tablist" aria-label="검토 차례" className="flex overflow-x-auto border-b border-slate-200 px-2">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`feasibility-tab-${t.key}`}
                aria-selected={tab === t.key}
                aria-controls="feasibility-panel"
                onClick={() => setTab(t.key)}
                className={`-mb-px shrink-0 whitespace-nowrap rounded-t-ctl border-b-2 px-3 py-2.5 text-base font-bold ${
                  tab === t.key ? 'border-brand-600 text-brand-800' : 'border-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-600'
                }`}
              >
                <span className="mr-1 tabular-nums">{t.step}</span>
                {t.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" id="feasibility-panel" aria-labelledby={`feasibility-tab-${tab}`}>
            {tab === 'design' && (
              <DesignPanel
                cfg={cfg}
                set={set}
                changeType={changeType}
                site={site}
                geo={geo}
                parcels={parcels}
                removeParcel={(pnu) => setParcels((ps) => ps.filter((p) => p.properties.pnu !== pnu))}
                ctx={ctx}
                clearSite={clearSite}
                layout={layout}
                annual={annual}
                annualProgress={annualProgress}
                annualFailed={annualFailed}
                orient={orient}
                slope={slope}
                install={installInfo}
                heightSrc={heightSrc}
              />
            )}
            {tab === 'revenue' && (
              <RevenuePanel
                layout={layout}
                kwhY1={kwhY1}
                fin={fin}
                setF={setF}
                orient={orient}
                azimuth={azimuth}
                annual={annual}
                annualFailed={annualFailed}
                cfg={cfg}
                inv={inv}
                setInv={setInv}
                autoW={autoW}
                weight={weight}
                minBid={minBid}
                yieldHref={yieldQ ? `/solar/yield?q=${encodeURIComponent(yieldQ)}` : null}
              />
            )}
            {tab === 'cost' && (
              <CostPanel
                siteType={cfg.siteType}
                cost={cost}
                setCost={setCost}
                q={quantities}
                res={costRes}
                jigaAvg={jigaAvg}
              />
            )}
            {tab === 'invest' && (
              <InvestPanel
                res={invest && sens ? invest : null}
                inv={inv}
                setInv={setInv}
                sens={sens}
                sensStep={sensStep}
                setSensStep={setSensStep}
                siteLabel={site?.label ?? '부지'}
                shadePending={shadePending}
              />
            )}
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 sm:px-5">
              {prev ? (
                <Btn kind="quiet" size="sm" onClick={() => setTab(prev.key)}>
                  ← {prev.step} {prev.label}
                </Btn>
              ) : (
                <span />
              )}
              {next && (
                <Btn kind="side" size="sm" onClick={() => setTab(next.key)}>
                  {next.step} {next.label} →
                </Btn>
              )}
            </div>
          </div>
        </section>
      </div>

      {reportOpen && layout && geo && site && (
        <Report
          onClose={() => setReportOpen(false)}
          map={mapRef.current}
          site={site.label}
          parcels={parcels}
          zoning={ctx?.zoning ?? []}
          area={geo.area}
          installArea={installArea}
          rough={!!install?.rough}
          azimuth={azimuth}
          cfg={cfg}
          module={mod}
          layout={layout}
          annual={annual}
          annualFailed={annualFailed}
          orient={orient}
          invest={invest}
          inv={inv}
          fin={fin}
          weight={weight}
          minBid={minBid}
          buildingSource={ctx?.buildingSource ?? '없음'}
        />
      )}
    </div>
  );
}
