'use client';

/**
 * 사업성 검토 지도의 도구 — 지도 위 한 줄에 칩 열둘(이동 ~ 경사도)이 늘어서 있던 것을 하는 일로 셋으로 갈랐다(2026-12-15 사용자 「지도 위에
 * 있는 기능들 있잖아 이동부터 경사도까지 … 지금 한줄로 나열되어있어서 직관적으로 어떤 기능을 어떻게 이용해야하는지 알기 어려워」). 하나만 고르는
 * 도구 · 둘 중 하나인 보기 · 따로 켜고 끄는 겹이 같은 칩이었고 묶음 이름도 없어, 무엇을 누르면 무엇이 되는지 칩만 보고는 알 수 없었다.
 *  · 도구(ToolBar) — 지도 위. 지도를 누르면 무엇이 되는가 — 하나만 고른다. 고른 도구를 쓰는 법은 지도 밑 한 줄이다(ToolHint — 그리기는 그 줄에
 *    꼭짓점 수 · 완료 · 지우기). 그 말은 고른 도구를 따라 바뀌는 상태라 지도 안에 얹지 않는다 — 지도는 4:3 으로 작아 덮을 자리가 없다.
 *    그리기를 끝내도 도구는 그대로라 다음 구역을 이어 그린다(FeasibilityTool).
 *  · 보기(MapSwitch) — 지도 안 왼쪽 위. 위성 · 지도 · 2D · 3D — 지도 앱들이 바탕 지도를 바꾸는 자리(확대 · 나침반은 오른쪽 위).
 *  · 지도에 표시(LayerLegend) — 지도 밑. 켜고 끄는 겹은 칩이 아니라 체크이고 범례를 겸한다: 색이 하나인 겹은 이름 앞에 그 색, 여럿인 겹(음영점 ·
 *    경사도)은 켰을 때 이름 뒤에 그 색들. 그전에는 경사도의 색만 지도 오른쪽 아래에 따로 떴고 음영점 세 색은 어디에도 풀이가 없었다.
 */
import { useId } from 'react';
import { IcBan, IcHand, IcLandPlot, IcPenTool, IcWarehouse } from '@/components/icons';
import { Btn, Choice, Clear, Err, TEXT } from '@/components/ui';
import { Check } from './fields';
import { BUILDING_FILL, SAMPLE_KEYS, SHADOW_FILL, SLOPE_STEPS, drawKindOf, type MapMode } from './layers';

type Tool = { key: MapMode; label: string; Icon: typeof IcHand; how: string };

/**
 * 도구 — how 는 그 도구로 지도를 누르면 무엇이 되는가(도구 밑 한 줄). ★부지(필지)는 검토 범위의 경계 · 모듈을 까는 곳은 설치 구역이다★
 * (2026-12-15 사용자 「지붕은 지붕만 해야하고 지상이라고 하더라도 일부만 하는 경우가 있는데」) — 그전의 「직접 그리기」는 부지를 통째로 바꿨고
 * 「건물 지붕」은 도로명주소 건물 윤곽을 지붕으로 봤다. 옥상은 AI 가 찾은 지붕을 고르고(lib/solar-map/roof-layout), 놓친 지붕은 그린다
 */
export function toolsOf(rooftop: boolean): Tool[] {
  return [
    { key: 'pan', label: '이동', Icon: IcHand, how: '끌어서 옮기고 휠로 확대합니다 — 눌러도 부지는 그대로입니다' },
    { key: 'parcel', label: '필지 고르기', Icon: IcLandPlot, how: '필지를 누르면 부지(검토 범위)에 더하고, 다시 누르면 뺍니다' },
    ...(rooftop
      ? [
          { key: 'roof' as const, label: '지붕 고르기', Icon: IcWarehouse, how: 'AI 가 찾은 지붕을 누르면 모듈을 깔고, 다시 누르면 뺍니다' },
          { key: 'zone' as const, label: '지붕 그리기', Icon: IcPenTool, how: 'AI 가 놓친 지붕의 모서리를 차례로 누르고, 두 번 누르거나 Enter 로 끝냅니다' },
        ]
      : [{ key: 'zone' as const, label: '설치 구역 그리기', Icon: IcPenTool, how: '모듈을 깔 곳의 모서리를 차례로 누르고, 두 번 누르거나 Enter 로 끝냅니다 — 부지 밖은 잘립니다' }]),
    {
      key: 'exclude',
      label: '제외 구역 그리기',
      Icon: IcBan,
      how: rooftop ? '모듈을 깔지 않을 곳(설비 · 채광창)의 모서리를 차례로 누르고, 두 번 누르거나 Enter 로 끝냅니다' : '모듈을 깔지 않을 곳(길 · 수로 · 남길 숲 · 이격)의 모서리를 차례로 누르고, 두 번 누르거나 Enter 로 끝냅니다',
    },
  ];
}

export function ToolBar({ mode, onMode, rooftop }: { mode: MapMode; onMode: (m: MapMode) => void; rooftop: boolean }) {
  return (
    <div role="group" aria-label="지도 도구" className="flex flex-wrap gap-1">
      {toolsOf(rooftop).map((t) => (
        <Choice key={t.key} on={mode === t.key} onClick={() => onMode(t.key)}>
          <span className="inline-flex items-center gap-1.5">
            <t.Icon className="inline-block h-3.5 w-3.5 shrink-0" />
            {t.label}
          </span>
        </Choice>
      ))}
    </div>
  );
}

/**
 * 고른 도구를 쓰는 법 — 지도 밑 한 줄(그리기는 그 줄에 꼭짓점 수 · 완료 · 지우기). ★지도 위에 두지 않는다★(2026-12-15) — 도구 칩 밑에 둘 때는
 * 그리기 도구를 고르면 이 줄이 두세 줄로 접혀 지도가 밀려 내려갔고, 셋째 꼭짓점을 찍으면 「꼭짓점 3개부터 — 완료 불가」가 「그리기 완료」로 짧아지며
 * 줄이 다시 접혀 지도가 손 밑에서 움직였다. 지도 밑이면 이 줄이 늘고 줄어도 지도는 그대로다.
 * 지도를 눌렀는데 아무 일도 안 된 까닭(「누른 자리에 필지 없음」 등)도 이 줄 끝이다 — 누른 자리 곁(화면 규칙 9). 판 위의 알림 목록은 걷었다(2026-12-16
 * 사용자 「이런 알림 필요없어」 — 「옥상으로 봄」처럼 칩이 이미 말하는 것까지 쌓여 판 맨 위를 덮었다)
 */
export function ToolHint({
  mode,
  rooftop,
  view3d,
  drawCount,
  onFinishDraw,
  onClearDraw,
  drawBlock,
  error,
}: {
  mode: MapMode;
  rooftop: boolean;
  view3d: boolean;
  /** 그리는 중인 구역의 찍은 꼭짓점 수 */
  drawCount: number;
  onFinishDraw: () => void;
  onClearDraw: () => void;
  /** 꼭짓점이 셋이어도 끝낼 수 없는 까닭(제외 구역인데 부지가 없음) — 완료 단추 이름이 된다 */
  drawBlock?: string | null;
  /** 지도를 눌렀는데 안 된 까닭 — 다음에 누르거나 도구를 바꾸면 걷힌다 */
  error?: string | null;
}) {
  const tools = toolsOf(rooftop);
  const tool = tools.find((t) => t.key === mode) ?? tools[0];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <p aria-live="polite" className={TEXT.body}>
        {tool.how}
      </p>
      {drawKindOf(mode) && (
        <span className="inline-flex flex-wrap items-center gap-2">
          <span className={`${TEXT.label} tabular-nums`}>꼭짓점 {drawCount}개</span>
          <Btn kind="do" size="sm" disabled={drawCount < 3 || !!drawBlock} onClick={onFinishDraw} title="Enter · 지도를 두 번 눌러도 끝난다">
            {drawBlock ?? (drawCount < 3 ? '꼭짓점 3개부터 — 완료 불가' : '그리기 완료')}
          </Btn>
          <Clear size="chip" disabled={!drawCount} onClick={onClearDraw}>
            지우기
          </Clear>
        </span>
      )}
      {/* 3D 는 돌려 봐야 그림자 · 건물 높이가 읽힌다 — maplibre 의 회전 · 기울기는 오른쪽 버튼 끌기 · Ctrl + 끌기(기본 dragRotate) */}
      {view3d && <span className={TEXT.meta}>3D — 오른쪽 버튼(또는 Ctrl)으로 끌면 돌리고 기울입니다</span>}
      <Err>{error}</Err>
    </div>
  );
}

/**
 * 지도 안 왼쪽 위 — 바탕 지도 · 시점. 부모 상자(relative) 안에 선다. 칩은 콘솔의 고르는 칩(Choice) 그대로다 — 다른 지도(SiteMap)도 지도 위
 * 단추를 콘솔 단추로 둔다. 흰 바탕이라 위성 사진 위에서도 읽힌다
 */
export function MapSwitch({
  basemap,
  onBasemap,
  view3d,
  onView3d,
}: {
  basemap: 'satellite' | 'map';
  onBasemap: (b: 'satellite' | 'map') => void;
  view3d: boolean;
  onView3d: (v: boolean) => void;
}) {
  return (
    <div className="absolute left-2 top-2 z-10 flex flex-wrap gap-2">
      <div role="group" aria-label="바탕 지도" className="flex gap-1">
        <Choice on={basemap === 'satellite'} onClick={() => onBasemap('satellite')}>
          위성
        </Choice>
        <Choice on={basemap === 'map'} onClick={() => onBasemap('map')}>
          지도
        </Choice>
      </div>
      <div role="group" aria-label="시점" className="flex gap-1">
        <Choice on={!view3d} onClick={() => onView3d(false)}>
          2D
        </Choice>
        <Choice on={view3d} onClick={() => onView3d(true)}>
          3D
        </Choice>
      </div>
    </div>
  );
}

export type MapShow = { shadows: boolean; slope: boolean; buildings: boolean; samples: boolean };

/** 지도 밑 — 켜고 끄는 겹 + 그 색. 색은 지도의 paint 와 같은 상수(layers.ts)를 읽는다 */
export function LayerLegend({
  show,
  onShow,
  slopeOk,
}: {
  show: MapShow;
  onShow: (patch: Partial<MapShow>) => void;
  /** 지형 경사를 보는 부지 유형인가(노지 · 영농형 — layout usesTerrainSlope) */
  slopeOk: boolean;
}) {
  const id = useId();
  // 이름은 왼쪽 한 칸, 겹은 그 오른쪽에서 줄을 바꾼다 — 넘친 겹이 이름 밑으로 들어가면 「지도에 표시」가 첫 줄의 이름으로만 읽힌다.
  // 글자 높이가 같아(12px · 18px 줄) 위로 붙이면 이름과 첫 줄이 한 줄에 선다
  return (
    <div role="group" aria-labelledby={id} className="flex items-start gap-x-4">
      <span id={id} className={`${TEXT.label} shrink-0`}>
        지도에 표시
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1.5">
        <Check className="shrink-0" on={show.shadows} onChange={(v) => onShow({ shadows: v })} label="그림자" mark={<Swatch color={SHADOW_FILL.color} opacity={SHADOW_FILL.opacity} />} />
        <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <Check className="shrink-0" on={show.samples} onChange={(v) => onShow({ samples: v })} label="음영점" />
          {show.samples && <Keys items={[SAMPLE_KEYS.sun, SAMPLE_KEYS.terrain, SAMPLE_KEYS.shade]} round />}
        </span>
        <Check className="shrink-0" on={show.buildings} onChange={(v) => onShow({ buildings: v })} label="둘레 건물" mark={<Swatch color={BUILDING_FILL.color} edge />} />
        <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <Check
            className="shrink-0"
            on={show.slope && slopeOk}
            disabled={!slopeOk}
            onChange={(v) => onShow({ slope: v })}
            label={slopeOk ? '경사도' : '경사도 — 노지 · 영농형만'}
          />
          {show.slope && slopeOk && <Keys items={SLOPE_STEPS} />}
        </span>
      </div>
    </div>
  );
}

/** 색이 하나인 겹의 표지 — 둘레 건물은 지도에서도 옅은 칸 + 테두리라 테두리를 같이 그린다 */
function Swatch({ color, opacity = 1, edge = false }: { color: string; opacity?: number; edge?: boolean }) {
  return <i aria-hidden className={`inline-block h-3 w-3 shrink-0 rounded-sm ${edge ? 'ring-1 ring-slate-400' : ''}`} style={{ background: color, opacity }} />;
}

/** 색이 여럿인 겹의 뜻 — 음영점 셋(동그라미 — 지도의 점) · 경사도 다섯(네모 — 지도의 칸) */
function Keys({ items, round = false }: { items: ReadonlyArray<{ color: string; label: string }>; round?: boolean }) {
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 ${TEXT.meta}`}>
      {items.map((k) => (
        <span key={k.label} className="inline-flex items-center gap-1">
          <i aria-hidden className={`inline-block h-2.5 w-2.5 shrink-0 ring-1 ring-black/15 ${round ? 'rounded-full' : 'rounded-sm'}`} style={{ background: k.color }} />
          {k.label}
        </span>
      ))}
    </span>
  );
}
