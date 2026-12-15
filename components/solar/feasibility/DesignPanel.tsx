'use client';

/** 「2 용량 · 음영」 — 부지 · 설계 조건 · 배치와 음영. 셈은 lib/solar-map(layout · shading), 여기는 보이고 고치기만 한다 */
import { Btn, Clear, Empty, FIELD, Note, type Tone } from '@/components/ui';
import { formatArea } from '@/lib/solar-map/geo';
import { MODULES, SITE_TYPES, usesTerrainSlope, type DesignConfig, type LayoutResult, type SiteType, type SlopeGrid } from '@/lib/solar-map/layout';
import type { AnnualShading } from '@/lib/solar-map/shading';
import type { ParcelFeature } from '@/lib/solar-map/vworld-data';
import { Block, Check, Field, KV, NumInput, Pick, Stat, fmt } from './fields';
import type { Site, SiteContext, SiteGeo } from './types';

/** 연간 음영 손실의 판정 — 3% 밑은 적음, 10% 밑은 봐야 함 */
export function lossTag(loss: number): { tone: Tone; text: string } {
  if (loss < 0.03) return { tone: 'ok', text: '적음' };
  if (loss < 0.1) return { tone: 'warn', text: '봐야 함' };
  return { tone: 'stop', text: '큼' };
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
}) {
  const terrainSlope = usesTerrainSlope(cfg.siteType);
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
            {/* 필지로 고른 부지는 목록이 곧 이름이다(같은 주소를 두 번 적지 않는다). 그려 넣은 부지 · 건물 지붕만 이름 한 줄 */}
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
                ['용도지역', !ctx ? '불러오는 중…' : ctx.zoning.length ? ctx.zoning.join(', ') : <Empty kind="wait" label="자료 없음" />],
                [
                  '둘레 건물',
                  !ctx
                    ? '불러오는 중…'
                    : `${fmt(ctx.buildings.length)}동${ctx.truncated ? '(일부만)' : ''} · ${ctx.buildingSource}${estimated ? ` · 높이 추정 ${fmt(estimated)}동` : ''}`,
                ],
                ['지형', ctx ? ctx.dem.label : '불러오는 중…'],
              ]}
            />
          </>
        )}
      </Block>

      <Block title="설계 조건">
        <div className="grid grid-cols-2 gap-x-3 gap-y-3">
          <Field label="경계 이격 (m)">
            <NumInput label="경계 이격" value={cfg.setback} min={0} max={100} onChange={(v) => set('setback', v)} />
          </Field>
          {cfg.siteType === 'rooftop' ? (
            <Field label="지붕 높이 (m)" hint="지면 기준 · 음영 높이">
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
          <Field label="방위 (°)" hint="정남 180 · 동 90 · 서 270">
            <NumInput label="방위" value={cfg.azimuth} min={0} max={359} onChange={(v) => set('azimuth', v)} />
          </Field>
          <Field label="모듈 경사각 (°)">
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
          <Field label="테이블 단수">
            <NumInput label="테이블 단수" value={cfg.rowsPerTable} min={1} max={8} int onChange={(v) => set('rowsPerTable', v)} />
          </Field>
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
          {cfg.spacingMode === 'gap' && (
            <Field label="열 사이 통로 (m)">
              <NumInput label="열 사이 통로" value={cfg.gap} min={0} max={50} onChange={(v) => set('gap', v)} />
            </Field>
          )}
          {cfg.spacingMode === 'coverage' && (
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
          <KV rows={[['설치 용량', <Empty key="kw" kind="wait" label="부지 고르기 전" />]]} />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Stat
                label="설치 용량"
                value={`${fmt(layout.capacityKw, 1)} kW`}
                sub={`모듈 ${fmt(layout.moduleCount)}장 · ${fmt(layout.rowCount)}열`}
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
                ['이격 뒤 면적', formatArea(layout.usableArea)],
                ['열 사이 거리(피치)', `${layout.pitch.toFixed(2)} m · 통로 ${(layout.pitch - layout.geom.depth).toFixed(2)} m`],
                ['투영 피복률', `${(layout.gcr * 100).toFixed(1)}%`],
                ['면적당 용량', layout.usableArea > 0 ? `${((layout.capacityKw / layout.usableArea) * 3305.785).toFixed(1)} kW/1,000평` : <Empty kind="wait" />],
                ['경사 · 방위 일사 보정', `${(orient * 100).toFixed(1)}% · 30° 정남 대비`],
                slope && ['지면 경사 평균 · 최대', `${slope.mean.toFixed(1)}° · ${slope.max.toFixed(1)}°`],
                slope && [`경사 ${cfg.maxSlope}° 넘는 면적`, formatArea(layout.steepArea)],
                slope && layout.steepDropped > 0 && ['경사로 뺀 모듈', `${fmt(layout.steepDropped)}장`],
              ]}
            />
            {layout.capacityKw === 0 && <Note tone="warn">배치된 모듈 0장 — 경계 이격 · 경사 조건을 낮추거나 부지를 넓힌다</Note>}
          </>
        )}
      </Block>
    </>
  );
}
