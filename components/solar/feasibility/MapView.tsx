'use client';

/**
 * 사업성 검토 지도 — maplibre(WebGL). 바탕은 VWorld 위성 · 지도(키는 서버 — /api/solar/map/tile), 3D 지형은 공개 DEM(Terrarium).
 * 이 파일은 next/dynamic(ssr:false)으로만 불린다 — maplibre 는 브라우저에서만 돈다(약 800KB, 이 화면에서만 받는다).
 * 겹(필지 · 설치 구역 · 제외 구역 · 이격선 · 모듈 · 그림자 · 음영점 · 경사 · 둘레 건물)은 부모가 지어 넘기고, 여기는 그리기만 한다.
 */
import { useEffect, useRef } from 'react';
import maplibregl, { type GeoJSONSource, type LayerSpecification, type SourceSpecification, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { TERRARIUM_URL } from '@/lib/solar-map/dem';
import {
  AREA_FILL,
  BUILDING_FILL,
  CUT_FILL,
  DRAFT_ZONE,
  EMPTY_FC,
  MAP_SOURCES,
  SAMPLE_KEYS,
  SHADOW_FILL,
  SITE_LINE,
  SLOPE_STEPS,
  drawKindOf,
  type MapLayers,
  type MapMode,
} from './layers';

export type MapViewProps = {
  basemap: 'satellite' | 'map';
  view3d: boolean;
  show: { shadows: boolean; slope: boolean; buildings: boolean; samples: boolean };
  layers: MapLayers;
  mode: MapMode;
  initialCenter: [number, number];
  initialZoom: number;
  flyTo: { lon: number; lat: number; zoom: number; key: number } | null;
  /** 부지가 바뀌면 화면 맞춤 */
  fit: { bbox: number[]; key: string } | null;
  onClick: (lngLat: [number, number]) => void;
  onDblClick: (lngLat: [number, number]) => void;
  onReady?: (map: maplibregl.Map) => void;
};

const VWORLD = '© VWorld 국토교통부';
const tiles = (layer: string) => [`/api/solar/map/tile/${layer}/{z}/{y}/{x}`];

function buildStyle(): StyleSpecification {
  const sources: Record<string, SourceSpecification> = {
    sat: { type: 'raster', tileSize: 256, maxzoom: 19, tiles: tiles('Satellite'), attribution: VWORLD },
    base: { type: 'raster', tileSize: 256, maxzoom: 19, tiles: tiles('Base'), attribution: VWORLD },
    hybrid: { type: 'raster', tileSize: 256, maxzoom: 19, tiles: tiles('Hybrid') },
    dem: { type: 'raster-dem', tiles: [TERRARIUM_URL], encoding: 'terrarium', tileSize: 256, maxzoom: 14, attribution: 'Terrain: Mapzen/AWS' },
  };
  for (const s of MAP_SOURCES) sources[s] = { type: 'geojson', data: EMPTY_FC };
  const layers: LayerSpecification[] = [
    { id: 'bg', type: 'background', paint: { 'background-color': '#1f2a24' } },
    { id: 'base', type: 'raster', source: 'base', layout: { visibility: 'none' } },
    { id: 'sat', type: 'raster', source: 'sat' },
    { id: 'hybrid', type: 'raster', source: 'hybrid', paint: { 'raster-opacity': 0.9 } },
    {
      id: 'slope',
      type: 'fill',
      source: 'slope',
      paint: {
        'fill-color': ['step', ['get', 'slope'], SLOPE_STEPS[0].color, 5, SLOPE_STEPS[1].color, 10, SLOPE_STEPS[2].color, 15, SLOPE_STEPS[3].color, 20, SLOPE_STEPS[4].color],
        'fill-opacity': 0.45,
      },
    },
    { id: 'shadows', type: 'fill', source: 'shadows', paint: { 'fill-color': SHADOW_FILL.color, 'fill-opacity': SHADOW_FILL.opacity } },
    { id: 'site-fill', type: 'fill', source: 'site', paint: { 'fill-color': SITE_LINE.fill, 'fill-opacity': SITE_LINE.fillOpacity } },
    { id: 'site-line', type: 'line', source: 'site', paint: { 'line-color': SITE_LINE.color, 'line-width': 2.5 } },
    { id: 'area-fill', type: 'fill', source: 'area', filter: ['==', ['get', 'on'], 1], paint: { 'fill-color': AREA_FILL.color, 'fill-opacity': AREA_FILL.opacity } },
    { id: 'area-line', type: 'line', source: 'area', filter: ['==', ['get', 'on'], 1], paint: { 'line-color': AREA_FILL.line, 'line-width': 1.5 } },
    { id: 'area-off', type: 'line', source: 'area', filter: ['==', ['get', 'on'], 0], paint: { 'line-color': '#e2e8f0', 'line-width': 1.5, 'line-dasharray': [2, 2] } },
    { id: 'cuts-fill', type: 'fill', source: 'cuts', paint: { 'fill-color': CUT_FILL.color, 'fill-opacity': CUT_FILL.opacity } },
    { id: 'cuts-line', type: 'line', source: 'cuts', paint: { 'line-color': CUT_FILL.line, 'line-width': 1.2 } },
    { id: 'inset-line', type: 'line', source: 'inset', paint: { 'line-color': '#f8fafc', 'line-width': 1.2, 'line-dasharray': [2, 2] } },
    { id: 'tables-flat', type: 'fill', source: 'tables', paint: { 'fill-color': '#1d4ed8', 'fill-opacity': 0.85, 'fill-outline-color': '#bfdbfe' } },
    {
      id: 'tables-3d',
      type: 'fill-extrusion',
      source: 'tables',
      layout: { visibility: 'none' },
      paint: { 'fill-extrusion-color': '#1e40af', 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-opacity': 0.95 },
    },
    {
      id: 'samples',
      type: 'circle',
      source: 'samples',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 1.5, 18, 4],
        // 0 햇빛 · 1 건물 그늘 · 2 지형 그늘 · 3 둘 다(또는 해 진 시간)
        'circle-color': ['match', ['get', 's'], 0, SAMPLE_KEYS.sun.color, 2, SAMPLE_KEYS.terrain.color, SAMPLE_KEYS.shade.color],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 0.4,
        'circle-pitch-alignment': 'map',
      },
    },
    { id: 'bld-flat', type: 'fill', source: 'buildings', paint: { 'fill-color': BUILDING_FILL.color, 'fill-opacity': BUILDING_FILL.opacity, 'fill-outline-color': BUILDING_FILL.outline } },
    {
      id: 'bld-3d',
      type: 'fill-extrusion',
      source: 'buildings',
      layout: { visibility: 'none' },
      paint: {
        'fill-extrusion-color': ['case', ['get', 'estimated'], '#cbd5e1', '#f1f5f9'],
        'fill-extrusion-height': ['get', 'height'],
        'fill-extrusion-base': 0,
        'fill-extrusion-opacity': 0.82,
        'fill-extrusion-vertical-gradient': true,
      },
    },
    {
      id: 'draft-line',
      type: 'line',
      source: 'draft',
      filter: ['==', ['geometry-type'], 'LineString'],
      paint: { 'line-color': ['match', ['get', 'k'], 'exclude', CUT_FILL.color, DRAFT_ZONE], 'line-width': 2, 'line-dasharray': [1, 1] },
    },
    {
      id: 'draft-pts',
      type: 'circle',
      source: 'draft',
      filter: ['==', ['geometry-type'], 'Point'],
      paint: { 'circle-radius': 4, 'circle-color': ['match', ['get', 'k'], 'exclude', CUT_FILL.color, DRAFT_ZONE], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 },
    },
  ];
  return { version: 8, sources, layers };
}

export default function MapView(props: MapViewProps) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const loaded = useRef(false);
  /** 지도에 마지막으로 넘긴 겹 — 같은 객체면 다시 안 넘긴다(넘길 때마다 지도가 타일로 다시 굽는다) */
  const sent = useRef<Partial<MapLayers>>({});
  const cb = useRef(props);
  cb.current = props;

  useEffect(() => {
    if (!ref.current) return;
    const map = new maplibregl.Map({
      container: ref.current,
      style: buildStyle(),
      center: cb.current.initialCenter,
      zoom: cb.current.initialZoom,
      maxZoom: 20,
      maxPitch: 75,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    map.on('load', () => {
      loaded.current = true;
      sent.current = {};
      sync(map, cb.current, sent.current);
      cb.current.onReady?.(map);
    });
    // 판 폭이 바뀌면(탭마다 오른쪽 판 폭이 다르다) 지도 크기를 다시 맞춘다
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(ref.current);
    map.on('click', (e) => cb.current.onClick([e.lngLat.lng, e.lngLat.lat]));
    map.on('dblclick', (e) => {
      if (drawKindOf(cb.current.mode)) e.preventDefault();
      cb.current.onDblClick([e.lngLat.lng, e.lngLat.lat]);
    });
    return () => {
      ro.disconnect();
      loaded.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 겹 · 보이기를 그릴 때마다 맞춘다
  useEffect(() => {
    const map = mapRef.current;
    if (map && loaded.current) sync(map, props, sent.current);
  });

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      if (props.view3d) {
        if (map.getSource('dem')) map.setTerrain({ source: 'dem', exaggeration: 1 });
        map.easeTo({ pitch: 60, duration: 700 });
      } else {
        map.setTerrain(null);
        map.easeTo({ pitch: 0, bearing: 0, duration: 500 });
      }
    };
    if (loaded.current) apply();
    else map.once('load', apply);
  }, [props.view3d]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !props.flyTo) return;
    map.flyTo({ center: [props.flyTo.lon, props.flyTo.lat], zoom: props.flyTo.zoom, duration: 1200 });
  }, [props.flyTo]);

  const fitKey = props.fit?.key;
  useEffect(() => {
    const map = mapRef.current;
    const fit = cb.current.fit;
    if (!map || !fit) return;
    const run = () => {
      const [w, s, e, n] = fit.bbox;
      const { clientWidth: cw, clientHeight: ch } = map.getContainer();
      const pv = Math.min(140, ch * 0.2);
      const ph = Math.min(60, cw * 0.1);
      const cam = map.cameraForBounds(
        [
          [w, s],
          [e, n],
        ],
        { padding: { top: pv, bottom: pv, left: ph, right: ph } },
      );
      const is3d = cb.current.view3d;
      if (cam) map.easeTo({ center: cam.center, zoom: Math.min(18.5, (cam.zoom ?? 17) - (is3d ? 0.4 : 0)), pitch: is3d ? 60 : 0, duration: 900 });
    };
    if (loaded.current) run();
    else map.once('load', run);
  }, [fitKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = props.mode === 'pan' ? '' : 'crosshair';
    if (drawKindOf(props.mode)) map.doubleClickZoom.disable();
    else map.doubleClickZoom.enable();
  }, [props.mode]);

  // maplibre CSS(.maplibregl-map{position:relative})가 Tailwind 보다 뒤에 와서 이긴다 — 인라인으로 붙박는다
  return <div ref={ref} style={{ position: 'absolute', inset: 0 }} />;
}

function sync(map: maplibregl.Map, p: MapViewProps, sent: Partial<MapLayers>) {
  for (const s of MAP_SOURCES) {
    if (sent[s] === p.layers[s]) continue;
    const src = map.getSource(s) as GeoJSONSource | undefined;
    if (!src) continue;
    src.setData(p.layers[s]);
    sent[s] = p.layers[s];
  }
  const vis = (id: string, on: boolean) => {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  };
  vis('sat', p.basemap === 'satellite');
  vis('hybrid', p.basemap === 'satellite');
  vis('base', p.basemap === 'map');
  vis('shadows', p.show.shadows);
  vis('slope', p.show.slope);
  vis('samples', p.show.samples);
  vis('bld-flat', p.show.buildings && !p.view3d);
  vis('bld-3d', p.show.buildings && p.view3d);
  vis('tables-flat', !p.view3d);
  vis('tables-3d', p.view3d);
}
