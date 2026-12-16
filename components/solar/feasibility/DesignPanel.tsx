'use client';

/**
 * 「2 용량 · 음영」 — 부지 · 설치 구역 · 설계 조건 · 배치와 음영. 셈은 lib/solar-map(layout · roof-layout · install-area · shading), 여기는 보이고
 * 고치기만 한다. ★부지(필지)와 설치 구역은 다른 값이다★(2026-12-15) — 부지는 검토 범위의 경계 · 땅값이 세는 넓이, 설치 구역은 모듈을 까는 곳이라
 * 둘을 늘 같이 적는다(설치 구역은 「부지의 N%」).
 */
import type { ReactNode } from 'react';
import { Btn, Clear, Empty, Err, FIELD, Note, Tag, type Tone } from '@/components/ui';
import { formatArea } from '@/lib/solar-map/geo';
import { LAYOUT } from '@/lib/solar/assumptions';
import type { LayoutStyle } from '@/lib/solar/layout';
import { AREA_FILL, CUT_FILL } from './layers';
import { MODULES, SITE_TYPES, usesTerrainSlope, type DesignConfig, type LayoutResult, type SiteType, type SlopeGrid } from '@/lib/solar-map/layout';
import type { AnnualShading } from '@/lib/solar-map/shading';
import type { ParcelFeature } from '@/lib/solar-map/vworld-data';
import { Block, Check, Field, KV, NumInput, Pick, Stat, fmt } from './fields';
import type { Site, SiteContext, SiteGeo } from './types';

/** 연간 음영 손실의 판정 — 3% 밑은 적음, 10% 밑은 봐야 함 */
/** 값 대신 선 「못 받음」 — 노랑(셈은 그것 없이 이어진다 · 막지 않는다) */
function Miss({ text }: { text: string }) {
  return <span className="break-keep font-bold text-amber-800">{text}</span>;
}

export function lossTag(loss: number): { tone: Tone; text: string } {
  if (loss < 0.03) return { tone: 'ok', text: '적음' };
  if (loss < 0.1) return { tone: 'warn', text: '봐야 함' };
  return { tone: 'stop', text: '큼' };
}

/**
 * 지붕 높이를 어디서 넣었나 — read 건물 자료의 높이 · estimated 층수가 없어 어림한 높이 · missing 지붕 아래 건물을 자료에서 못 찾음(앞 값 그대로).
 * null 이면 손으로 넣었거나 아직 안 읽음. 칸 밑에 적는다(알림 목록은 2026-12-16 걷었다)
 */
export type RoofHeightSrc = 'read' | 'estimated' | 'missing' | null;
const HEIGHT_HINT: Record<Exclude<RoofHeightSrc, null>, ReactNode> = {
  read: '지면 기준 · 건물 자료의 높이',
  estimated: <span className="text-amber-900">층수 없어 어림한 높이 — 확인</span>,
  missing: <span className="text-amber-900">지붕 아래 건물이 자료에 없음 — 확인</span>,
};

/** 설치 구역 판이 받는 것 — 셈은 FeasibilityTool 이 하고 여기는 보이기만 */
export interface InstallInfo {
  /** 모듈을 깔 곳의 넓이(옥상은 고른 지붕 · 그린 지붕). null 이면 아직 못 셈(둘레 건물 받는 중) */
  area: number | null;
  /** 지상 — 그린 설치 구역 없이 부지에서 건물만 뺀 처음 값 */
  rough: boolean;
  /** 지상 — 부지 안이라 뺀 건물 수 */
  buildings: number;
  /** 다각형 셈이 틀어져 건물 · 제외 구역을 못 뺐다 */
  failed: boolean;
  /** 지상 — 경계 이격을 셈하지 못해 이격 없이 셌다 */
  setbackFailed: boolean;
  /** 그린 설치 구역(옥상은 그린 지붕) · 제외 구역의 넓이 — 차례대로 */
  zones: number[];
  excludes: number[];
  onRemoveZone: (i: number) => void;
  onRemoveExclude: (i: number) => void;
  /** 옥상만 — AI 가 찾은 지붕 */
  roof: null | {
    found: number;
    /** 까는 AI 지붕 — 고른 것 중 그린 지붕이 대신하지 않은 것 */
    on: number;
    /** 그린 지붕이 대신한 AI 지붕(절반 넘게 덮임 — lib/solar-map/roof-layout roofPlanOf) */
    replaced: number;
    obstacles: number;
    style: LayoutStyle;
    /** 모듈 방위(건물 변을 따른다) */
    azimuth: number;
    busy: boolean;
    error: string | null;
    /** noParcel 필지 없음(그린 부지) · none 아직 · stale 필지가 바뀜 · done 이 필지로 찾음 */
    state: 'noParcel' | 'none' | 'stale' | 'done';
    onRun: () => void;
  };
}

function Swatch({ color }: { color: string }) {
  return <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color }} />;
}

/** 그린 구역 목록 — 이름 · 넓이 · 빼기. 0개면 줄째 없다(그리는 도구가 지도 위에 있다) */
function Drawn({ label, color, areas, onRemove }: { label: string; color: string; areas: number[]; onRemove: (i: number) => void }) {
  if (!areas.length) return null;
  return (
    <ul className="divide-y divide-slate-100 border-y border-slate-100" aria-label={label}>
      {areas.map((a, i) => (
        <li key={i} className="flex items-center gap-2 py-1.5">
          <Swatch color={color} />
          <span className="min-w-0 flex-1 truncate text-small font-semibold text-slate-800">
            {label} {i + 1}
          </span>
          <span className="shrink-0 text-tiny font-semibold tabular-nums text-slate-500">{formatArea(a)}</span>
          <Clear size="chip" onClick={() => onRemove(i)}>
            빼기
          </Clear>
        </li>
      ))}
    </ul>
  );
}

const TRACE_LABEL = { noParcel: '필지 없음 — AI 지붕 찾기 불가', none: 'AI로 지붕 찾기', stale: '다시 찾기 — 필지 바뀜', done: '' } as const;

function InstallBlock({ info, siteArea, hasSite }: { info: InstallInfo; siteArea: number | null; hasSite: boolean }) {
  const roof = info.roof;
  const share = info.area != null && siteArea ? ` · 부지의 ${Math.round((info.area / siteArea) * 100)}%` : '';
  const action =
    roof && hasSite && roof.state !== 'done' ? (
      <Btn kind="side" size="sm" busy={roof.busy} disabled={roof.state === 'noParcel'} onClick={roof.onRun}>
        {roof.busy ? 'AI 지붕 찾는 중…' : TRACE_LABEL[roof.state]}
      </Btn>
    ) : null;
  return (
    <Block title="설치 구역" action={action}>
      {roof?.error && <Err>{`AI 지붕 못 찾음 — ${roof.error}`}</Err>}
      {!hasSite ? (
        <KV rows={[[roof ? '지붕' : '설치 구역', <Empty key="a" kind="wait" label="부지 고르기 전" />]]} />
      ) : roof ? (
        <KV
          rows={[
            [
              'AI 지붕',
              roof.busy ? (
                '찾는 중…'
              ) : roof.state === 'done' || roof.state === 'stale' ? (
                `${fmt(roof.found)}곳 중 ${fmt(roof.on)}곳${roof.replaced ? ` · 그린 지붕이 대신 ${fmt(roof.replaced)}곳` : ''} · 못 까는 곳 ${fmt(roof.obstacles)}곳`
              ) : (
                <Empty key="ai" kind="miss" label="찾기 전" />
              ),
            ],
            [
              <span key="k" className="inline-flex items-center gap-1.5">
                <Swatch color={AREA_FILL.color} />
                지붕 면적
              </span>,
              info.area ? `${formatArea(info.area)}${share}` : <Empty key="r" kind="miss" label="지붕 고르기 전" />,
            ],
          ]}
        />
      ) : (
        <KV
          rows={[
            [
              <span key="k" className="inline-flex items-center gap-1.5">
                <Swatch color={AREA_FILL.color} />
                설치 구역
              </span>,
              info.area == null ? (
                '둘레 건물 받는 중…'
              ) : (
                <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
                  {info.rough && <Tag tone="warn">필지 − 건물 · 개략</Tag>}
                  {`${formatArea(info.area)}${share}`}
                </span>
              ),
            ],
            info.rough && info.area != null && ['부지 안이라 뺀 건물', `${fmt(info.buildings)}동`],
          ]}
        />
      )}
      <Drawn label={roof ? '그린 지붕' : '설치 구역'} color={AREA_FILL.color} areas={info.zones} onRemove={info.onRemoveZone} />
      <Drawn label="제외 구역" color={CUT_FILL.color} areas={info.excludes} onRemove={info.onRemoveExclude} />
      {info.failed && <Note tone="warn">건물 · 제외 구역을 빼지 못함 — 빼기 전 모양으로 셈</Note>}
    </Block>
  );
}

export default function DesignPanel({
  cfg,
  set,
  changeType,
  site,
  geo,
  parcels,
  removeParcel,
  ctx,
  clearSite,
  layout,
  annual,
  annualProgress,
  annualFailed,
  orient,
  slope,
  install,
  heightSrc,
}: {
  cfg: DesignConfig;
  set: <K extends keyof DesignConfig>(k: K, v: DesignConfig[K]) => void;
  changeType: (t: SiteType) => void;
  site: Site | null;
  geo: SiteGeo | null;
  parcels: ParcelFeature[];
  removeParcel: (pnu: string) => void;
  ctx: SiteContext | null;
  clearSite: () => void;
  layout: LayoutResult | null;
  annual: AnnualShading | null;
  annualProgress: number | null;
  /** 연간 음영 셈이 실패 — 발전량은 음영 0% 로 셌다 */
  annualFailed: boolean;
  orient: number;
  slope: SlopeGrid | null;
  install: InstallInfo;
  heightSrc: RoofHeightSrc;
}) {
  const terrainSlope = usesTerrainSlope(cfg.siteType);
  const roof = install.roof;
  const estimated = ctx ? ctx.buildings.filter((b) => b.properties.estimated).length : 0;
  return (
    <>
      <Block title="부지" action={site && <Btn kind="quiet" size="sm" onClick={clearSite}>부지 비우기</Btn>}>
        <Field label="부지 유형">
          <Pick label="부지 유형" value={cfg.siteType} onPick={changeType} options={SITE_TYPES.map((t) => ({ value: t.key, label: t.label, title: t.hint }))} />
        </Field>
        {!site ? (
          <KV rows={[['부지', <Empty key="site" kind="miss" label="미지정 — 지도에서 고르기 전" />]]} />
        ) : (
          <>
            {/* 필지로 고른 부지는 목록이 곧 이름이다(같은 주소를 두 번 적지 않는다). 그려서 세운 부지만 이름 한 줄 */}
            {parcels.length === 0 && <p className="break-keep text-base font-bold text-slate-900">{site.label}</p>}
            {parcels.length > 0 && (
              <ul className="divide-y divide-slate-100 border-y border-slate-100" aria-label="고른 필지">
                {parcels.map((p) => (
                  <li key={p.properties.pnu} className="flex items-center gap-2 py-1.5">
                    <span className="min-w-0 flex-1 truncate text-small font-semibold text-slate-800">{p.properties.addr || p.properties.jibun}</span>
                    <span className="shrink-0 text-tiny font-semibold tabular-nums text-slate-500">
                      {p.properties.jimok ?? '지목 —'}
                      {p.properties.jiga ? ` · ${fmt(p.properties.jiga)}원/㎡` : ''}
                    </span>
                    {/* 한 필지뿐이면 「부지 비우기」와 같은 일이라 세우지 않는다 */}
                    {parcels.length > 1 && (
                      <Clear size="chip" onClick={() => removeParcel(p.properties.pnu)}>
                        빼기
                      </Clear>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <KV
              rows={[
                ['부지 면적', geo ? formatArea(geo.area) : <Empty kind="wait" />],
                [
                  '용도지역',
                  !ctx ? '불러오는 중…' : ctx.zoningErr ? <Miss key="z" text={`못 받음 — ${ctx.zoningErr}`} /> : ctx.zoning.length ? ctx.zoning.join(', ') : <Empty kind="wait" label="자료 없음" />,
                ],
                [
                  '둘레 건물',
                  !ctx ? (
                    '불러오는 중…'
                  ) : ctx.buildingErr ? (
                    // 0동으로 적으면 「둘레에 건물이 없다」로 읽힌다 — 그림자 셈에서 건물이 빠졌다는 말
                    <Miss key="b" text={`못 받음 — 건물 그림자 빠짐 · ${ctx.buildingErr}`} />
                  ) : (
                    `${fmt(ctx.buildings.length)}동${ctx.truncated ? '(가까운 것만)' : ''} · ${ctx.buildingSource}${estimated ? ` · 높이 추정 ${fmt(estimated)}동` : ''}`
                  ),
                ],
                ['지형', !ctx ? '불러오는 중…' : ctx.demNote ? <Miss key="d" text={`${ctx.dem.label} · ${ctx.demNote}`} /> : ctx.dem.label],
              ]}
            />
          </>
        )}
      </Block>

      <InstallBlock info={install} siteArea={geo?.area ?? null} hasSite={!!site} />

      <Block title="설계 조건">
        <div className="grid grid-cols-2 gap-x-3 gap-y-3">
          <Field
            label={roof ? '지붕 가장자리 이격 (m)' : '경계 이격 (m)'}
            hint={install.setbackFailed ? <span className="text-amber-900">셈하지 못함 — 이격 없이 셈</span> : undefined}
          >
            <NumInput label={roof ? '지붕 가장자리 이격' : '경계 이격'} value={cfg.setback} min={0} max={100} onChange={(v) => set('setback', v)} />
          </Field>
          {cfg.siteType === 'rooftop' ? (
            <Field label="지붕 높이 (m)" hint={heightSrc ? HEIGHT_HINT[heightSrc] : '지면 기준 · 음영 높이'}>
              <NumInput label="지붕 높이" value={cfg.roofHeight} min={0} max={300} onChange={(v) => set('roofHeight', v)} />
            </Field>
          ) : (
            <Field label="지면 최대 경사 (°)" hint={terrainSlope ? '넘는 곳은 배치 제외' : '이 유형은 지형 경사 해당없음'}>
              <NumInput label="지면 최대 경사" value={cfg.maxSlope} min={0} max={90} onChange={(v) => set('maxSlope', v)} />
            </Field>
          )}
          {terrainSlope && (
            <div className="col-span-2">
              <Check on={cfg.allowGrading} onChange={(v) => set('allowGrading', v)} label="정지(절 · 성토) 검토" hint="경사가 넘는 곳도 정지 뒤 설치 — 토목비를 더한다" />
            </div>
          )}
          {roof ? (
            // 옥상은 줄이 건물 변을 따른다(부지 검토와 같은 배치) — 방위는 고치는 값이 아니라 배치에서 나온 값
            <Field label="방위 (°)">
              <p className="py-1.5 text-base font-bold tabular-nums text-slate-900">건물 변을 따름 · {fmt(roof.azimuth)}°</p>
            </Field>
          ) : (
            <Field label="방위 (°)" hint="정남 180 · 동 90 · 서 270">
              <NumInput label="방위" value={cfg.azimuth} min={0} max={359} onChange={(v) => set('azimuth', v)} />
            </Field>
          )}
          <Field label="모듈 경사각 (°)" hint={roof?.style === 'flush' ? '기와 지붕 — 지붕면에 붙여 깖' : undefined}>
            <NumInput label="모듈 경사각" value={cfg.tilt} min={0} max={60} onChange={(v) => set('tilt', v)} />
          </Field>
          <div className="col-span-2">
            <Field label="모듈">
              <select aria-label="모듈" className={FIELD} value={cfg.moduleId} onChange={(e) => set('moduleId', e.target.value)}>
                {MODULES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {roof && (
            <div className="col-span-2">
              <KV
                rows={[
                  [
                    '배치 방식',
                    `부지 검토와 같음 · ${roof.style === 'flush' ? '지붕면 부착' : '경사 고정'} · 1단 세로 · 동지 ${12 - LAYOUT.shadeHours}~${12 + LAYOUT.shadeHours}시 · ${LAYOUT.aisleEvery}장마다 통로 ${LAYOUT.aisleM}m`,
                  ],
                ]}
              />
            </div>
          )}
          {!roof && (
          <Field label="테이블 단수">
            <NumInput label="테이블 단수" value={cfg.rowsPerTable} min={1} max={8} int onChange={(v) => set('rowsPerTable', v)} />
          </Field>
          )}
          {!roof && (
          <Field label="모듈 방향">
            <Pick
              label="모듈 방향"
              value={cfg.orientation}
              onPick={(v) => set('orientation', v)}
              options={[
                { value: 'portrait', label: '세로' },
                { value: 'landscape', label: '가로' },
              ]}
            />
          </Field>
          )}
          {!roof && (
          <div className="col-span-2">
            <Field label="열 사이 거리" hint={cfg.spacingMode === 'auto' ? '동지 진태양시 9~15시에 앞 열 그림자가 닿지 않는 거리' : undefined}>
              <Pick
                label="열 사이 거리"
                value={cfg.spacingMode}
                onPick={(v) => set('spacingMode', v)}
                options={[
                  { value: 'auto', label: '동지 기준 자동' },
                  { value: 'gap', label: '통로 폭' },
                  { value: 'coverage', label: '피복률' },
                ]}
              />
            </Field>
          </div>
          )}
          {!roof && cfg.spacingMode === 'gap' && (
            <Field label="열 사이 통로 (m)">
              <NumInput label="열 사이 통로" value={cfg.gap} min={0} max={50} onChange={(v) => set('gap', v)} />
            </Field>
          )}
          {!roof && cfg.spacingMode === 'coverage' && (
            <Field label="투영 피복률 (%)" hint={cfg.siteType === 'agri' ? '영농형 차광률 — 보통 30% 안팎' : undefined}>
              <NumInput label="투영 피복률" value={cfg.coverage} min={5} max={100} onChange={(v) => set('coverage', v)} />
            </Field>
          )}
          <Field label="모듈 높이 (m)" hint={cfg.siteType === 'rooftop' ? '지붕면 기준' : '지면 기준'}>
            <NumInput label="모듈 높이" value={cfg.mountHeight} min={0} max={20} onChange={(v) => set('mountHeight', v)} />
          </Field>
        </div>
      </Block>

      <Block title="배치 · 음영">
        {!layout ? (
          <KV
            rows={[['설치 용량', <Empty key="kw" kind="wait" label={!site ? '부지 고르기 전' : roof ? '지붕 고르기 전' : '둘레 건물 받는 중'} />]]}
          />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Stat
                label="설치 용량"
                value={`${fmt(layout.capacityKw, 1)} kW`}
                sub={`모듈 ${fmt(layout.moduleCount)}장 · ${roof ? `지붕 ${fmt(layout.roofs ?? 0)}곳` : `${fmt(layout.rowCount)}열`}`}
                tag={layout.capacityKw > 0 ? null : { tone: 'stop', text: '0장' }}
              />
              <Stat
                label="연간 음영 손실"
                value={
                  annual ? `${(annual.loss * 100).toFixed(1)}%` : annualFailed ? '셈 못 함' : annualProgress != null ? `세는 중 ${Math.round(annualProgress * 100)}%` : '—'
                }
                sub={
                  annual
                    ? `건물 ${(annual.lossBuilding * 100).toFixed(1)}% · 지형 ${(annual.lossTerrain * 100).toFixed(1)}%`
                    : annualFailed
                      ? '발전량은 음영 0% 로 셈'
                      : '1년 치 해 위치로 세는 중'
                }
                tag={annual ? lossTag(annual.loss) : null}
              />
            </div>
            <KV
              rows={[
                ['열 사이 거리(피치)', `${layout.pitch.toFixed(2)} m · 통로 ${(layout.pitch - layout.geom.depth).toFixed(2)} m`],
                ['투영 피복률', `${(layout.gcr * 100).toFixed(1)}%`],
                ['면적당 용량', layout.usableArea > 0 ? `${((layout.capacityKw / layout.usableArea) * 3305.785).toFixed(1)} kW/1,000평` : <Empty kind="wait" />],
                ['경사 · 방위 일사 보정', `${(orient * 100).toFixed(1)}% · 30° 정남 대비`],
                slope && ['지면 경사 평균 · 최대', `${slope.mean.toFixed(1)}° · ${slope.max.toFixed(1)}°`],
                slope && [`경사 ${cfg.maxSlope}° 넘는 면적`, formatArea(layout.steepArea)],
                slope && layout.steepDropped > 0 && ['경사로 뺀 모듈', `${fmt(layout.steepDropped)}장`],
              ]}
            />
            {layout.capacityKw === 0 && (
              <Note tone="warn">
                {roof ? '배치된 모듈 0장 — 지붕을 더 고르거나 가장자리 이격을 낮춘다' : '배치된 모듈 0장 — 경계 이격 · 경사 조건을 낮추거나 설치 구역을 넓힌다'}
              </Note>
            )}
          </>
        )}
      </Block>
    </>
  );
}
