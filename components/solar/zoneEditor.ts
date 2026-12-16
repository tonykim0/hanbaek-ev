import { cleanRing, moveVertex, moveZone, zoneBlocker, zoneCenter, zoneCorner, type Zone } from '@/lib/solar/ground-zones';
import type { LngLat } from '@/lib/solar/geo';
import { latLngOf, type KakaoMaps, type KMap, type Listener, type Overlay, type PolygonShape } from './kakao';

/**
 * 지상형 설치면적 그리기 · 고치기 — 모서리를 차례로 눌러 여러 점으로 그린다(2026-12-16 사용자 「사각형이 아니라 점을 여러개
 * 이어서 특정 구역을 설정할 수 있도록 · 여러 구역」 — 그전에는 누른 채 끌어 그리는 돌릴 수 있는 네모였다).
 *
 * 그리는 동안: 지도를 누를 때마다 점 하나(끌면 점 대신 지도가 움직인다 — 찍는 사이에 화면을 옮길 수 있다) · 마지막 점에서
 * 손 끝까지 노란 점선 · 두 번 누르기 · 처음 점 누르기 · Enter 로 끝낸다(지도 위 「그리기 완료」도 같다) · Esc 는 그리던 것을 버린다.
 * 닫을 수 없는 점들(3개 미만 · 변이 엇갈림 · 너무 작음)은 닫지 않는다 — 까닭은 onChange 의 blocker 로 단추 이름에 간다.
 * 끝내면 그 구역을 고른다. 고른 구역은 꼭짓점 □ 를 끌어 모양을 고치고, 가운데 글자를 끌어 옮기고, × 로 지운다.
 *
 * 카카오 그리기 도구(libraries=drawing)는 쓰지 않는다 — 도형 · 손잡이(CustomOverlay)를 직접 그리고 끈다. 끄는 동안은 지도 끌기를
 * 끄고(setDraggable), 손을 떼면 바뀐 구역들을 onChange 로 알린다. React 상태는 거기서만 바뀐다.
 */
export type EditorState = {
  zones: Zone[];
  /** 그리는 중 */
  drawing: boolean;
  /** 그리는 중인 꼭짓점 수(같은 자리 점은 하나로) */
  points: number;
  /** 지금 점들로 닫을 수 없는 까닭 — 닫을 수 있으면 null */
  blocker: string | null;
  selected: string | null;
};

export type ZoneEditor = { startDraw(): void; finishDraw(): void; cancelDraw(): void; zones(): Zone[]; destroy(): void };

type View = { zone: Zone; poly: PolygonShape; label: Overlay; labelEl: HTMLElement; remove: Overlay };

/** 누르고 뗀 사이가 이보다 멀면 누르기가 아니라 지도 끌기다 (px) */
const CLICK_SLOP_PX = 6;
/** 처음 점을 이만큼 가까이 누르면 끝낸다 (px) */
const CLOSE_PX = 12;

export function createZoneEditor(o: {
  maps: KakaoMaps;
  map: KMap;
  /** 지도 상자 — 화면 좌표를 지도 좌표로 바꿀 때 */
  container: HTMLElement;
  initial: Zone[];
  style: Record<string, unknown>;
  selectedStyle: Record<string, unknown>;
  previewStyle: Record<string, unknown>;
  /** 구역 가운데 글자 */
  text: (z: Zone) => string;
  newId: () => string;
  onChange: (s: EditorState) => void;
}): ZoneEditor {
  const { maps, map } = o;
  const at = latLngOf(maps);
  const views = new Map<string, View>();
  let selected: string | null = null;
  let drawing = false;
  /** 그리는 중인 점 */
  let pts: LngLat[] = [];
  /** 손 끝 — 마지막 점에서 여기까지 미리보기 */
  let hover: LngLat | null = null;
  let preview: PolygonShape | null = null;
  let dots: Overlay[] = [];
  let handles: Overlay[] = [];
  /** 도형 누름과 지도 누름이 한 번에 같이 온다 — 같은 누름을 두 번 쓰지 않게 */
  let shapeClickAt = 0;

  const emit = () =>
    o.onChange({
      zones: [...views.values()].map((v) => v.zone),
      drawing,
      points: cleanRing(pts).length,
      blocker: drawing ? zoneBlocker(pts) : null,
      selected,
    });

  /** 화면(client) 좌표 → 경위도 */
  const toLL = (clientX: number, clientY: number): LngLat => {
    const r = o.container.getBoundingClientRect();
    const ll = map.getProjection().coordsFromContainerPoint(new maps.Point(clientX - r.left, clientY - r.top));
    return [ll.getLng(), ll.getLat()];
  };
  /** 경위도 → 화면(client) 좌표 */
  const toPx = (p: LngLat): [number, number] => {
    const r = o.container.getBoundingClientRect();
    const q = map.getProjection().containerPointFromCoords(at(p));
    return [q.x + r.left, q.y + r.top];
  };

  /** 손잡이 끌기 — 누른 자리에서 시작해 손을 뗄 때까지. 그동안 지도는 안 끌린다 */
  const startDrag = (e: PointerEvent, begin: (p: LngLat) => (q: LngLat) => void) => {
    e.preventDefault();
    e.stopPropagation();
    map.setDraggable(false);
    const step = begin(toLL(e.clientX, e.clientY));
    const move = (ev: PointerEvent) => step(toLL(ev.clientX, ev.clientY));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      map.setDraggable(true);
      emit();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  /* ---------------- 고른 구역의 꼭짓점 손잡이 */
  const clearHandles = () => {
    handles.forEach((h) => h.setMap(null));
    handles = [];
  };
  const placeHandles = (v: View) => {
    if (handles.length === v.zone.ring.length) {
      v.zone.ring.forEach((p, i) => handles[i].setPosition(at(p)));
      return;
    }
    clearHandles();
    v.zone.ring.forEach((p, i) => {
      const el = handleEl('끌어서 꼭짓점 옮기기');
      el.addEventListener('pointerdown', (e) => startDrag(e, () => (q) => setZone(v, moveVertex(v.zone, i, q))));
      handles.push(new maps.CustomOverlay({ map, position: at(p), content: el, xAnchor: 0.5, yAnchor: 0.5, zIndex: 9, clickable: true }));
    });
  };

  const render = (v: View) => {
    v.poly.setPath(v.zone.ring.map(at));
    v.label.setPosition(at(zoneCenter(v.zone)));
    v.labelEl.textContent = o.text(v.zone);
    v.remove.setPosition(at(zoneCorner(v.zone)));
    if (selected === v.zone.id) placeHandles(v);
  };
  const setZone = (v: View, z: Zone) => {
    v.zone = z;
    render(v);
  };

  const select = (id: string | null) => {
    if (selected === id) return;
    selected = id;
    clearHandles();
    for (const w of views.values()) w.poly.setOptions(w.zone.id === id ? o.selectedStyle : o.style);
    const v = id ? views.get(id) : undefined;
    if (v) placeHandles(v);
    emit();
  };

  const drop = (id: string) => {
    const v = views.get(id);
    if (!v) return;
    if (selected === id) {
      selected = null;
      clearHandles();
    }
    v.poly.setMap(null);
    v.label.setMap(null);
    v.remove.setMap(null);
    views.delete(id);
    emit();
  };

  const add = (z: Zone) => {
    const poly = new maps.Polygon({ map, path: z.ring.map(at), ...o.style });
    const labelEl = document.createElement('div');
    labelEl.title = '끌어서 옮기기';
    labelEl.style.cssText = `${PILL_CSS};cursor:move;touch-action:none;user-select:none`;
    const label = new maps.CustomOverlay({ map, position: at(zoneCenter(z)), content: labelEl, xAnchor: 0.5, yAnchor: 0.5, zIndex: 8, clickable: true });
    const rmEl = removeEl();
    const remove = new maps.CustomOverlay({ map, position: at(zoneCorner(z)), content: rmEl, ...REMOVE_ANCHOR, zIndex: 9, clickable: true });
    const v: View = { zone: z, poly, label, labelEl, remove };
    views.set(z.id, v);
    maps.event.addListener(poly, 'click', () => {
      shapeClickAt = Date.now();
      if (!drawing) select(v.zone.id);
    });
    // 그리는 동안은 글자 · × 위를 눌러도 점을 찍는다(아래 onUp) — 옮기기 · 지우기는 그리기를 마친 뒤
    labelEl.addEventListener('pointerdown', (e) => {
      if (drawing) return;
      select(v.zone.id);
      startDrag(e, (p0) => {
        const start = v.zone;
        return (q) => setZone(v, moveZone(start, p0, q));
      });
    });
    rmEl.addEventListener('click', (e) => {
      if (drawing) return;
      e.stopPropagation();
      drop(v.zone.id);
    });
    render(v);
  };

  /* ---------------- 그리기 — 찍은 점 · 손 끝까지의 미리보기 */
  const clearSketch = () => {
    preview?.setMap(null);
    preview = null;
    dots.forEach((d) => d.setMap(null));
    dots = [];
  };
  const drawSketch = () => {
    const path = hover ? [...pts, hover] : pts;
    if (path.length >= 2) {
      if (preview) preview.setPath(path.map(at));
      else preview = new maps.Polygon({ map, path: path.map(at), ...o.previewStyle });
    } else if (preview) {
      preview.setMap(null);
      preview = null;
    }
    while (dots.length > pts.length) dots.pop()?.setMap(null);
    pts.forEach((p, i) => {
      if (dots[i]) dots[i].setPosition(at(p));
      else dots.push(new maps.CustomOverlay({ map, position: at(p), content: dotEl(i === 0), xAnchor: 0.5, yAnchor: 0.5, zIndex: 9 }));
    });
  };

  /** 그리기를 켜고 끈다 — 켜도 지도는 끌린다(찍는 사이에 화면을 옮긴다) */
  const setDrawing = (on: boolean) => {
    drawing = on;
    pts = [];
    hover = null;
    clearSketch();
    o.container.style.cursor = on ? 'crosshair' : '';
  };

  const finish = () => {
    if (!drawing) return;
    if (zoneBlocker(pts)) return emit();
    const z: Zone = { id: o.newId(), ring: cleanRing(pts) };
    setDrawing(false);
    add(z);
    // 놓은 뒤 지도가 보내는 누름이 방금 고른 구역을 풀지 않게
    shapeClickAt = Date.now() + 250;
    select(z.id);
    emit();
  };

  /*
   * 누르기 — 누르고 뗀 자리가 가까우면 점 하나, 멀면 지도를 끈 것. 지도 상자에서 먼저 받지만(캡처) 막지는 않는다 — 카카오가 그대로
   * 끌기를 한다. 처음 점 가까이를 누르면 끝낸다.
   */
  let down: { x: number; y: number; id: number } | null = null;
  const onDown = (e: PointerEvent) => {
    if (!drawing || e.button > 0) return;
    down = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const onUp = (e: PointerEvent) => {
    const d = down;
    down = null;
    if (!drawing || !d || d.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > CLICK_SLOP_PX) return;
    if (pts.length >= 3) {
      const [fx, fy] = toPx(pts[0]);
      if (Math.hypot(e.clientX - fx, e.clientY - fy) <= CLOSE_PX) return finish();
    }
    pts.push(toLL(e.clientX, e.clientY));
    drawSketch();
    emit();
  };
  let frame = 0;
  const onMove = (e: PointerEvent) => {
    if (!drawing || !pts.length || e.pointerType === 'touch') return;
    hover = toLL(e.clientX, e.clientY);
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (drawing) drawSketch();
      });
  };
  /* 두 번 누르기 — 끝낸다. 카카오의 두 번 눌러 확대는 막는다(창에서 먼저 받아 지도에 안 보낸다) */
  const onDblClick = (e: MouseEvent) => {
    if (!drawing || !(e.target instanceof Node) || !o.container.contains(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    finish();
  };

  /* 지도 누름 — 구역 밖을 누르면 고른 것을 푼다 */
  const onClick: Listener = () => {
    if (!drawing && Date.now() - shapeClickAt > 80) select(null);
  };
  const onKey = (e: KeyboardEvent) => {
    if (!drawing) return;
    if (e.key === 'Escape') {
      setDrawing(false);
      emit();
    } else if (e.key === 'Enter') {
      // 입력칸에서 누른 Enter 는 그 칸의 것이다
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName)) return;
      e.preventDefault();
      finish();
    }
  };

  maps.event.addListener(map, 'click', onClick);
  o.container.addEventListener('pointerdown', onDown, true);
  window.addEventListener('pointerup', onUp, true);
  o.container.addEventListener('pointermove', onMove);
  window.addEventListener('dblclick', onDblClick, true);
  window.addEventListener('keydown', onKey);
  for (const z of o.initial) add(z);

  return {
    startDraw() {
      select(null);
      setDrawing(true);
      emit();
    },
    finishDraw: finish,
    cancelDraw() {
      setDrawing(false);
      emit();
    },
    zones: () => [...views.values()].map((v) => v.zone),
    destroy() {
      maps.event.removeListener(map, 'click', onClick);
      o.container.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointerup', onUp, true);
      o.container.removeEventListener('pointermove', onMove);
      window.removeEventListener('dblclick', onDblClick, true);
      window.removeEventListener('keydown', onKey);
      if (frame) cancelAnimationFrame(frame);
      setDrawing(false);
      clearHandles();
      for (const v of views.values()) {
        v.poly.setMap(null);
        v.label.setMap(null);
        v.remove.setMap(null);
      }
      views.clear();
      map.setDraggable(true);
    },
  };
}

/** 꼭짓점 □ — 손가락으로도 잡히게 14px + 테두리 */
function handleEl(title: string): HTMLElement {
  const d = document.createElement('div');
  d.title = title;
  d.setAttribute('aria-label', title);
  d.style.cssText = 'width:14px;height:14px;background:#fff;border:2px solid #1d4ed8;cursor:move;touch-action:none;box-shadow:0 1px 3px rgba(0,0,0,.35)';
  return d;
}

/** 그리는 중인 점 — 처음 점은 크게(누르면 끝낸다). 누름은 밑의 지도로 지나간다 */
function dotEl(first: boolean): HTMLElement {
  const d = document.createElement('div');
  const s = first ? 14 : 10;
  d.style.cssText = `width:${s}px;height:${s}px;border-radius:9999px;background:${first ? '#facc15' : '#fff'};border:2px solid #a16207;pointer-events:none;box-shadow:0 1px 3px rgba(0,0,0,.35)`;
  return d;
}

/** 지도 위 흰 둥근 꼬리표(구역 가운데 넓이 · 용량) — 끌어 옮기는 꼬리표와 확정한 구역의 꼬리표가 같은 모양이다 */
export const PILL_CSS =
  "padding:2px 8px;border-radius:9999px;background:rgba(255,255,255,.92);color:#0f172a;font:700 12px/1.6 'Pretendard Variable',sans-serif;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.35);font-variant-numeric:tabular-nums";

/** × 는 오른쪽 위 꼭짓점에서 오른쪽 위로 비켜 선다 — 고른 구역의 꼭짓점 □ 와 겹치지 않게 */
export const REMOVE_ANCHOR = { xAnchor: -0.25, yAnchor: 1.25 } as const;

/** 구역 지우기 × */
export function removeEl(onClick?: () => void): HTMLElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = '×';
  b.setAttribute('aria-label', '이 설치면적 지우기');
  b.style.cssText =
    "width:24px;height:24px;border-radius:9999px;background:#fff;color:#0f172a;font:700 16px/22px 'Pretendard Variable',sans-serif;border:1px solid #cbd5e1;box-shadow:0 1px 3px rgba(0,0,0,.35);cursor:pointer;padding:0";
  if (onClick)
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
  return b;
}
