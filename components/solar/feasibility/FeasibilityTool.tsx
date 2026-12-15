'use client';

/**
 * 태양광 사업성 검토 — 지도에서 부지를 고르면(필지 · 직접 그리기 · 건물 지붕) 모듈을 깔고, 둘레 건물 · 지형의 그림자로 음영 손실을 재고,
 * 발전량 → 매출 → 투자비 · 운영비 → IRR · NPV 까지 한 화면에서 센다. 원형은 신재생사업처의 사내 프로토타입(hanbaek-solar-map)이고 셈은 그대로
 * 옮겼다(lib/solar-map). 바꾼 것: 화면은 콘솔 부품 · 지도 자료는 콘솔 API(VWorld 키는 서버) · turf 대신 polygon.ts · OSM · 데모 · 오프라인은 걷었다.
 *
 * 차례: 1 위치(부지 검토와 같은 검색창 — 찾으면 그 자리의 필지를 바로 고른다, 옥상이면 건물) → 2 용량 · 음영 → 3 발전량 · 수익 → 4 비용 → 5 투자.
 * 아무것도 서버에 안 남긴다 — 단가만 이 브라우저에 저장할 수 있다(4 비용). 부지 검토 · 제안서의 연 발전량은 걷은 그대로다(2026-11-08) —
 * 이 화면은 한백의 눈만 보는 따로 선 셈이다.
 */
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Feature } from 'geojson';
import type { Map as MlMap } from 'maplibre-gl';
import { SearchBox } from '@/components/solar/Checker';
import { Btn, Choice, Clear, Empty, Note, PANEL, TEXT } from '@/components/ui';
import { fetchBuildings, fetchParcel, fetchZoning, loadDem } from '@/lib/solar-map/client';
import { computeCosts, defaultCosts, type CostConfig, type Quantities } from '@/lib/solar-map/costs';
import { FlatDem } from '@/lib/solar-map/dem';
import { autoRecWeight, defaultFinance, type FinanceConfig } from '@/lib/solar-map/finance';
import { LocalProjection, geometryToRings, ringToLngLat, ringsArea, type Ring } from '@/lib/solar-map/geo';
import { defaultInvest, runInvestment, sensitivity, type InvestConfig } from '@/lib/solar-map/invest';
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
import {
  annualShading,
  buildShadingContext,
  instantShading,
  prepareBuildings,
  shadowRings,
  type AnnualShading,
  type BuildingFeature,
} from '@/lib/solar-map/shading';
import { orientationFactor, seasonDate, sunPosition, type Season } from '@/lib/solar-map/sun';
import type { ParcelFeature } from '@/lib/solar-map/vworld-data';
import type { Mode, Suggestion } from '@/lib/solar/types';
import CostPanel, { loadPreset } from './CostPanel';
import DesignPanel from './DesignPanel';
import { Block } from './fields';
import InvestPanel from './InvestPanel';
import { SLOPE_STEPS, emptyLayers, type MapLayers, type MapMode } from './layers';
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

type Tab = 'design' | 'revenue' | 'cost' | 'invest';
const TABS: { key: Tab; step: number; label: string }[] = [
  { key: 'design', step: 2, label: '용량 · 음영' },
  { key: 'revenue', step: 3, label: '발전량 · 수익' },
  { key: 'cost', step: 4, label: '비용' },
  { key: 'invest', step: 5, label: '투자' },
];
/**
 * 지도와 오른쪽 판의 폭 — 판은 바깥 폭의 58%(26rem ~ 52rem), 지도는 나머지(2026-12-15 사용자 「사업성 검토에서 지도 사이즈를 좀 줄여도
 * 될거같아 지금은 너무 커보여. 차라리 오른쪽 설정값 너비를 넓혀줘」 — 그전에는 용량 · 수익 탭의 판이 26rem 이고 지도가 화면 높이를 다 썼다).
 * ★탭마다 폭을 바꾸지 않는다★ — 비용 · 투자 탭에서만 판을 넓히니 탭을 옮길 때마다 지도가 줄었다 늘었다 했다. 넓은 화면에서 판이 52rem 에
 * 닿으면 남는 폭은 지도가 받는다. 58% 는 비용 · 투자의 표가 1,366 폭부터 가로로 밀리지 않는 폭이다(그보다 좁으면 표 안에서 민다).
 * ★두 칸은 xl(1,280)부터다★ — 그보다 좁으면 지도 위 · 판 아래로 쌓는다. 1,024 에서 나란히 두면 지도가 300px 남짓이고(그전 비용 · 투자 탭은
 * 판의 최소 폭에 밀려 지도가 100px 밑까지 줄었다) 판의 표도 안에서 밀렸다. Tailwind 는 글을 통째로 읽으므로 클래스 이름을 잘라 짓지 않는다.
 */
const SPLIT = 'xl:grid-cols-[minmax(0,1fr)_clamp(26rem,58%,52rem)]';
const MODES: { key: MapMode; label: string }[] = [
  { key: 'pan', label: '이동' },
  { key: 'parcel', label: '필지 고르기' },
  { key: 'draw', label: '직접 그리기' },
  { key: 'building', label: '건물 지붕' },
];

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
  const [ctxData, setCtxData] = useState<SiteContext | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [season, setSeason] = useState<Season>('winter');
  const [minutes, setMinutes] = useState(12 * 60 + 30);
  const [annual, setAnnual] = useState<AnnualShading | null>(null);
  const [annualProgress, setAnnualProgress] = useState<number | null>(null);
  const [view3d, setView3d] = useState(false);
  const [basemap, setBasemap] = useState<'satellite' | 'map'>('satellite');
  const [show, setShow] = useState({ shadows: true, slope: false, buildings: true, samples: true });
  const [flyTo, setFlyTo] = useState<{ lon: number; lat: number; zoom: number; key: number } | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('design');
  const [sensStep, setSensStep] = useState(0.1);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  const [lastQuery, setLastQuery] = useState<string | null>(null);
  const mapRef = useRef<MlMap | null>(null);

  // 이 브라우저에 저장해 둔 노지 단가 — 서버 그림과 맞추려고 그린 뒤에 읽는다
  useEffect(() => {
    const p = loadPreset('ground');
    if (p) setCost(p);
  }, []);

  const addNote = useCallback((n: string) => setNotes((x) => [n, ...x.filter((y) => y !== n)].slice(0, 4)), []);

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

  const inset = useMemo(() => {
    if (!site || !geo) return null;
    const g = cfg.setback > 0 ? insetGeometry(site.feature.geometry, cfg.setback, geo.proj) : site.feature.geometry;
    return g ? { geometry: g, rings: geometryToRings(g, geo.proj) } : { geometry: null, rings: [] as Ring[] };
  }, [site, geo, cfg.setback]);

  // ── 둘레 자료 — 부지(둘레 상자)가 바뀌면 다시 받는다
  const ctxKey = geo ? geo.bbox.map((v) => v.toFixed(5)).join(',') : null;
  useEffect(() => {
    if (!geo || !ctxKey) return;
    let cancelled = false;
    void (async () => {
      setLoading(CTX_LOADING);
      const msgs: string[] = [];
      const [b, d, z] = await Promise.all([
        fetchBuildings(expandBbox(geo.bbox, 350)).catch((e: Error) => {
          msgs.push(`둘레 건물 못 받음 — ${e.message}`);
          return { features: [] as BuildingFeature[], source: '없음', truncated: false };
        }),
        loadDem(geo.bbox).catch(() => ({ dem: new FlatDem('지형 자료 없음 — 평지 가정'), note: '지형(DEM)을 못 받아 평지로 가정' })),
        fetchZoning(geo.lon, geo.lat).catch((e: Error) => {
          msgs.push(`용도지역 못 받음 — ${e.message}`);
          return [] as string[];
        }),
      ]);
      if (cancelled) return;
      if (d.note) msgs.push(d.note);
      if (b.truncated) msgs.push('둘레 건물이 많아 가까운 것만 받음 — 먼 건물의 그림자는 빠질 수 있음');
      setCtxData({ key: ctxKey, buildings: b.features, buildingSource: b.source, truncated: b.truncated, dem: d.dem, zoning: z });
      msgs.forEach(addNote);
      setLoading(null);
    })();
    return () => {
      cancelled = true;
      setLoading((l) => (l === CTX_LOADING ? null : l));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 둘레 상자(ctxKey)가 바뀔 때만 다시 받는다
  }, [ctxKey]);
  const ctx = ctxData && ctxData.key === ctxKey ? ctxData : null;

  // ── 배치 · 음영
  const prepared = useMemo(() => (geo && ctx ? prepareBuildings(ctx.buildings, geo.proj) : []), [geo, ctx]);
  const slope = useMemo(() => (geo && ctx && usesTerrainSlope(cfg.siteType) ? computeSlopeGrid(geo.rings, ctx.dem, geo.proj) : null), [geo, ctx, cfg.siteType]);
  const designSuns = useMemo(() => (geo ? winterDesignSuns(geo.lat, geo.lon) : []), [geo]);
  const mod = MODULES.find((m) => m.id === cfg.moduleId) ?? MODULES[0];
  const layout = useMemo(() => (inset && geo ? computeLayout({ inset: inset.rings, cfg, module: mod, slope, designSuns }) : null), [inset, geo, cfg, mod, slope, designSuns]);
  const surface = cfg.siteType === 'rooftop' ? cfg.roofHeight : 0;
  const h0 = surface + cfg.mountHeight;
  const shadeCtx = useMemo(() => {
    if (!geo || !ctx) return null;
    const rings = inset?.rings.length ? inset.rings : geo.rings;
    return buildShadingContext({ rings, h0, buildings: prepared, dem: ctx.dem, proj: geo.proj, maxSamples: 220 });
  }, [geo, ctx, inset, h0, prepared]);
  const sun = useMemo(() => (geo ? sunPosition(seasonDate(season, minutes), geo.lat, geo.lon) : null), [geo, season, minutes]);
  const instant = useMemo(() => (shadeCtx && sun ? instantShading(shadeCtx, sun) : null), [shadeCtx, sun]);

  // 연간 음영은 무겁다(시간 표본 × 음영점) — 칸을 고치는 동안 0.3초 기다렸다 센다. 새로 셀 때 앞 셈은 버린다
  useEffect(() => {
    setAnnual(null);
    setAnnualProgress(null);
    if (!shadeCtx || !geo) return;
    let cancelled = false;
    const t = setTimeout(() => {
      setAnnualProgress(0);
      annualShading(shadeCtx, geo.lat, geo.lon, cfg.tilt, cfg.azimuth, (p) => !cancelled && setAnnualProgress(p), () => cancelled)
        .then((r) => {
          if (cancelled) return;
          setAnnual(r);
          setAnnualProgress(null);
        })
        .catch((e: unknown) => {
          if (cancelled) return;
          setAnnualProgress(null);
          addNote(`연간 음영을 셈하지 못함 — ${e instanceof Error ? e.message : String(e)}`);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [shadeCtx, geo, cfg.tilt, cfg.azimuth, addNote]);

  // ── 발전량 · 수익 · 비용 · 투자
  const orient = useMemo(() => (geo ? orientationFactor(geo.lat, geo.lon, cfg.tilt, cfg.azimuth) : 1), [geo, cfg.tilt, cfg.azimuth]);
  const jimok = parcels[0]?.properties.jimok ?? null;
  const autoW = layout ? autoRecWeight(cfg.siteType, layout.capacityKw, jimok) : null;
  const weight = fin.recWeightOverride ?? autoW?.weight ?? 1;
  const kwhY1 = layout ? layout.capacityKw * fin.baseHours * 365 * orient * (1 - (annual?.loss ?? 0)) : 0;
  const perimeter = useMemo(() => {
    if (!geo) return 0;
    let p = 0;
    for (const r of geo.rings) for (let i = 0; i < r.length; i++) p += Math.hypot(r[(i + 1) % r.length][0] - r[i][0], r[(i + 1) % r.length][1] - r[i][1]);
    return p;
  }, [geo]);
  const quantities: Quantities = useMemo(
    () => ({
      kwp: layout?.capacityKw ?? 0,
      kwac: (layout?.capacityKw ?? 0) / Math.max(0.5, cost.dcAcRatio),
      modules: layout?.moduleCount ?? 0,
      siteArea: geo?.area ?? 0,
      perimeter,
      steepArea: cfg.allowGrading && usesTerrainSlope(cfg.siteType) ? (layout?.steepArea ?? 0) : 0,
    }),
    [layout, geo, perimeter, cost.dcAcRatio, cfg.allowGrading, cfg.siteType],
  );
  const jigaAvg = useMemo(() => {
    const ps = parcels.filter((p) => p.properties.jiga);
    return ps.length ? ps.reduce((s, p) => s + (p.properties.jiga ?? 0), 0) / ps.length : null;
  }, [parcels]);
  const revenueInput = useMemo(
    () => ({ kwhY1, saleMode: fin.saleMode, fixedPrice: fin.fixedPrice, smp: fin.smp, recPrice: fin.recPrice, weight }),
    [kwhY1, fin.saleMode, fin.fixedPrice, fin.smp, fin.recPrice, weight],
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
  const costRes = useMemo(() => computeCosts(cost, quantities, invest?.revenueY1 ?? 0), [cost, quantities, invest]);

  // ── 지도 겹
  const layers: MapLayers = useMemo(() => {
    const L = emptyLayers();
    if (drawPts.length) {
      const feats: Feature[] = drawPts.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } }));
      if (drawPts.length > 1)
        feats.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: drawPts.length > 2 ? [...drawPts, drawPts[0]] : drawPts } });
      L.draft = { type: 'FeatureCollection', features: feats };
    }
    if (ctx) L.buildings = { type: 'FeatureCollection', features: ctx.buildings as unknown as Feature[] };
    if (!site || !geo) return L;
    L.site = { type: 'FeatureCollection', features: [site.feature as Feature] };
    if (inset?.geometry && cfg.setback > 0) L.inset = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: inset.geometry }] };
    if (layout) {
      const base = surface + Math.max(0.2, cfg.mountHeight - layout.geom.rise / 2);
      L.tables = {
        type: 'FeatureCollection',
        features: layout.tables.map((t) => ({
          type: 'Feature',
          properties: { base, top: base + Math.max(0.25, layout.geom.rise) },
          geometry: { type: 'Polygon', coordinates: [ringToLngLat(t.ring, geo.proj)] },
        })),
      };
    }
    if (shadeCtx && instant)
      L.samples = {
        type: 'FeatureCollection',
        features: shadeCtx.samples.map((p, i) => ({ type: 'Feature', properties: { s: instant.states[i] }, geometry: { type: 'Point', coordinates: geo.proj.toLngLat(p) } })),
      };
    if (slope) {
      const h = slope.cell / 2;
      L.slope = {
        type: 'FeatureCollection',
        features: slope.cells.map((c) => ({
          type: 'Feature',
          properties: { slope: c.slope },
          geometry: {
            type: 'Polygon',
            coordinates: [
              ringToLngLat(
                [
                  [c.x - h, c.y - h],
                  [c.x + h, c.y - h],
                  [c.x + h, c.y + h],
                  [c.x - h, c.y + h],
                ],
                geo.proj,
              ),
            ],
          },
        })),
      };
    }
    if (sun && prepared.length) {
      const polys: PolygonGeometry[] = shadowRings(prepared, sun, 0).map((r) => ({ type: 'Polygon', coordinates: [ringToLngLat(r, geo.proj)] }));
      // 겹친 그림자는 한 덩이로(겹친 곳이 진해지지 않게). 너무 많으면 겹친 채 둔다
      const merged = polys.length > 1 && polys.length < 400 ? unionGeometries(polys) : null;
      L.shadows = {
        type: 'FeatureCollection',
        features: (merged ? [merged] : polys).map((g) => ({ type: 'Feature', properties: {}, geometry: g })),
      };
    }
    return L;
  }, [drawPts, ctx, site, geo, inset, cfg.setback, cfg.mountHeight, layout, surface, shadeCtx, instant, slope, sun, prepared]);

  // ── 지도 누르기
  const pickParcel = useCallback(
    async (ll: [number, number], replace = false) => {
      setLoading('필지 찾는 중…');
      try {
        const f = await fetchParcel(ll[0], ll[1]);
        if (!f) {
          addNote('이 자리에 필지 없음');
          return;
        }
        setSiteOverride(null);
        setParcels((ps) => {
          if (replace) return [f];
          if (ps.some((p) => p.properties.pnu === f.properties.pnu)) return ps.filter((p) => p.properties.pnu !== f.properties.pnu);
          if (ps.length >= MAX_PARCELS) {
            addNote(`필지는 ${MAX_PARCELS}개까지`);
            return ps;
          }
          return [...ps, f];
        });
      } catch (e) {
        addNote(`필지 못 받음 — ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        setLoading(null);
      }
    },
    [addNote],
  );

  const pickBuilding = useCallback(
    async (ll: [number, number]) => {
      const find = (fs: BuildingFeature[]) => fs.find((f) => pointInGeometry(ll, f.geometry as PolygonGeometry));
      let hit = ctx ? find(ctx.buildings) : undefined;
      if (!hit) {
        setLoading('건물 찾는 중…');
        try {
          hit = find((await fetchBuildings(expandBbox([ll[0], ll[1], ll[0], ll[1]], 120))).features);
        } catch (e) {
          addNote(`건물 못 받음 — ${e instanceof Error ? e.message : String(e)}`);
        } finally {
          setLoading(null);
        }
      }
      if (!hit) {
        addNote('누른 자리에 건물 없음 — 「직접 그리기」로 지붕 윤곽을 그려도 된다');
        return;
      }
      const b = hit;
      setParcels([]);
      setSiteOverride({
        feature: { type: 'Feature', properties: {}, geometry: b.geometry as PolygonGeometry },
        source: 'building',
        label: b.properties.name || '고른 건물 지붕',
      });
      setCfg((c) => ({ ...c, roofHeight: Math.round(b.properties.height * 10) / 10 }));
      if (b.properties.estimated) addNote('층수 정보가 없어 건물 높이를 어림함 — 지붕 높이 확인');
      setMode('pan');
    },
    [ctx, addNote],
  );

  const finishDraw = useCallback(() => {
    const pts: [number, number][] = [];
    for (const p of drawPts) {
      const last = pts[pts.length - 1];
      if (last && Math.abs(last[0] - p[0]) < 1e-5 && Math.abs(last[1] - p[1]) < 1e-5) continue;
      pts.push(p);
    }
    if (pts.length < 3) {
      addNote('꼭짓점은 3개부터');
      return;
    }
    setParcels([]);
    setSiteOverride({ feature: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...pts, pts[0]]] } }, source: 'draw', label: '직접 그린 부지' });
    setDrawPts([]);
    setMode('pan');
  }, [drawPts, addNote]);

  const onMapClick = useCallback(
    (ll: [number, number]) => {
      if (mode === 'draw') setDrawPts((p) => [...p, ll]);
      else if (mode === 'building') void pickBuilding(ll);
      else if (mode === 'parcel') void pickParcel(ll);
    },
    [mode, pickBuilding, pickParcel],
  );
  const onMapDblClick = useCallback(() => {
    if (mode === 'draw') finishDraw();
  }, [mode, finishDraw]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (mode !== 'draw' || typing(e.target)) return;
      if (e.key === 'Escape') setDrawPts([]);
      if (e.key === 'Enter') finishDraw();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, finishDraw]);

  const clearSite = useCallback(() => {
    setParcels([]);
    setSiteOverride(null);
    setDrawPts([]);
    setCtxData(null);
    setNotes([]);
  }, []);

  // ── 1 위치 — 찾으면 그 자리로 가서 필지(옥상이면 건물)를 바로 고른다. 새로 찾으면 새 부지다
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
    if (cfg.siteType === 'rooftop') await pickBuilding([s.lng, s.lat]);
    else await pickParcel([s.lng, s.lat], true);
  }

  // ?q= 로 오면 바로 찾는다(한 번)
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !initialQ) return;
    started.current = true;
    void search('ground', initialQ);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 한 번만
  }, [initialQ]);

  const changeType = (t: SiteType) => {
    setCfg((c) => defaultConfig(t, c.roofHeight));
    setCost(loadPreset(t) ?? defaultCosts(t));
    if (t === 'rooftop' && site?.source !== 'building') {
      setMode('building');
      setDrawPts([]);
    } else if (t !== 'rooftop' && mode === 'building') setMode('parcel');
  };
  const set = <K extends keyof DesignConfig>(k: K, v: DesignConfig[K]) => setCfg((c) => ({ ...c, [k]: v }));
  const setF = <K extends keyof FinanceConfig>(k: K, v: FinanceConfig[K]) => setFin((c) => ({ ...c, [k]: v }));

  const terrainSlope = usesTerrainSlope(cfg.siteType);
  const yieldQ = parcels[0]?.properties.addr || lastQuery;
  const at = TABS.findIndex((t) => t.key === tab);
  const prev = TABS[at - 1];
  const next = TABS[at + 1];

  return (
    <div className="space-y-4">
      {/* 보고서는 이 화면 전체(부지 · 배치 · 수익 · 투자)를 한 장으로 — 페이지의 일이라 제목 줄에 둔다 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-h1 font-black text-slate-900">사업성 검토</h1>
        <Btn kind="side" size="sm" disabled={!layout || !geo} onClick={() => setReportOpen(true)}>
          {layout && geo ? '검토 보고서' : '부지 고르기 전 — 보고서 불가'}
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
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <div role="group" aria-label="지도에서 하는 일" className="flex flex-wrap gap-1">
              {MODES.map((m) => (
                <Choice
                  key={m.key}
                  on={mode === m.key}
                  onClick={() => {
                    setMode(m.key);
                    if (m.key !== 'draw') setDrawPts([]);
                  }}
                >
                  {m.label}
                </Choice>
              ))}
            </div>
            <div role="group" aria-label="지도 보기" className="flex flex-wrap gap-1">
              <Choice on={!view3d} onClick={() => setView3d(false)}>
                2D
              </Choice>
              <Choice on={view3d} onClick={() => setView3d(true)}>
                3D
              </Choice>
              <Choice on={basemap === 'satellite'} onClick={() => setBasemap('satellite')}>
                위성
              </Choice>
              <Choice on={basemap === 'map'} onClick={() => setBasemap('map')}>
                지도
              </Choice>
            </div>
            <div role="group" aria-label="지도에 보일 것" className="flex flex-wrap gap-1">
              <Choice on={show.shadows} onClick={() => setShow((s) => ({ ...s, shadows: !s.shadows }))}>
                그림자
              </Choice>
              <Choice on={show.samples} onClick={() => setShow((s) => ({ ...s, samples: !s.samples }))}>
                음영점
              </Choice>
              <Choice on={show.buildings} onClick={() => setShow((s) => ({ ...s, buildings: !s.buildings }))}>
                건물
              </Choice>
              <Choice on={show.slope && terrainSlope} disabled={!terrainSlope} onClick={() => setShow((s) => ({ ...s, slope: !s.slope }))}>
                {terrainSlope ? '경사도' : '경사도 — 지상형만'}
              </Choice>
            </div>
          </div>
          {mode === 'draw' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className={TEXT.label}>꼭짓점 {drawPts.length}개</span>
              <Btn kind="do" size="sm" disabled={drawPts.length < 3} onClick={finishDraw} title="Enter · 지도를 두 번 눌러도 끝난다">
                {drawPts.length < 3 ? '꼭짓점 3개부터 — 완료 불가' : '그리기 완료'}
              </Btn>
              <Clear size="chip" disabled={!drawPts.length} onClick={() => setDrawPts([])}>
                지우기
              </Clear>
            </div>
          )}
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
            {loading && (
              <p
                role="status"
                className="absolute left-1/2 top-3 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-slate-200 bg-white/95 px-3 py-1 text-small font-bold text-slate-700 shadow-sm"
              >
                {loading}
              </p>
            )}
            {show.slope && terrainSlope && (
              <p className="absolute bottom-8 right-2 z-10 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-box border border-slate-200 bg-white/95 px-2 py-1 text-tiny font-semibold text-slate-600 shadow-sm">
                {SLOPE_STEPS.map((s) => (
                  <span key={s.label} className="inline-flex items-center gap-1">
                    <i aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
                    {s.label}
                  </span>
                ))}
              </p>
            )}
          </div>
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
            {notes.length > 0 && (
              <div className="space-y-1.5 px-4 pt-3 sm:px-5">
                {notes.map((n) => (
                  <Note key={n} tone="warn" className="text-small">
                    {n}
                  </Note>
                ))}
                <p className="text-right">
                  <Clear size="chip" onClick={() => setNotes([])}>
                    알림 지우기
                  </Clear>
                </p>
              </div>
            )}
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
                orient={orient}
                slope={slope}
              />
            )}
            {tab === 'revenue' && (
              <RevenuePanel
                layout={layout}
                kwhY1={kwhY1}
                fin={fin}
                setF={setF}
                orient={orient}
                annual={annual}
                cfg={cfg}
                inv={inv}
                autoW={autoW}
                weight={weight}
                yieldHref={yieldQ ? `/solar/yield?q=${encodeURIComponent(yieldQ)}` : null}
              />
            )}
            {tab === 'cost' && (
              <CostPanel
                siteType={cfg.siteType}
                cost={cost}
                setCost={setCost}
                inv={inv}
                setInv={setInv}
                q={quantities}
                res={costRes}
                revenueY1={invest?.revenueY1 ?? 0}
                jigaAvg={jigaAvg}
              />
            )}
            {tab === 'invest' &&
              (invest && sens ? (
                <InvestPanel res={invest} inv={inv} sens={sens} sensStep={sensStep} setSensStep={setSensStep} siteLabel={site?.label ?? '부지'} />
              ) : (
                <Block title="투자 지표" meta="모듈 배치 전">
                  <Empty kind="wait" />
                </Block>
              ))}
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
          cfg={cfg}
          module={mod}
          layout={layout}
          annual={annual}
          orient={orient}
          invest={invest}
          inv={inv}
          fin={fin}
          weight={weight}
          buildingSource={ctx?.buildingSource ?? '없음'}
        />
      )}
    </div>
  );
}
