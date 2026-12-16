'use client';

/**
 * 「3 발전량 · 수익」 — 1년차 발전량과 판매 단가 · 매출.
 * 발전량 = 설치 용량 × 기준 일 발전시간 × 365 × 경사 · 방위 보정 × (1 − 연간 음영 손실). 기준 시간은 발전시간 검토의 설계 기준(3.6h)이 처음 값이다 —
 * 이 부지의 h 는 발전시간 검토가 잰다(고리).
 * 판매 방식은 셋이다(finance SaleMode) — 2027년부터 신규 설비는 계약시장이 기본이고 REC 가중치는 기존 RPS 설비에만 선다. 계약시장에서는 입찰가가
 * 사업성을 정하므로 「최저 입찰가」(목표 프로젝트 IRR 에 닿는 가장 낮은 입찰가 — invest minBidPrice)를 입찰가 곁에 둔다.
 * ★발전량 · 단가를 정하는 칸은 다 이 탭이다★(2026-12-16) — 효율 저하 · SMP · REC 상승률이 「4 비용」의 분석 가정에 있었다(효율 저하는 이 탭에도
 * 글자로 한 번 더). 처음 값의 근거(RPS 마지막 입찰 상한 · SMP 110 · 고정가격 146.92 · REC 71,000 · REC 가중치 표)는 finance 의 처음 값 주석에 있다.
 */
import { Btn, BtnLink, Empty } from '@/components/ui';
import type { DesignConfig, LayoutResult } from '@/lib/solar-map/layout';
import type { AnnualShading } from '@/lib/solar-map/shading';
import { unitPrice, won, type FinanceConfig } from '@/lib/solar-map/finance';
import type { InvestConfig } from '@/lib/solar-map/invest';
type SetInv = (f: (c: InvestConfig) => InvestConfig) => void;
import { Block, Field, KV, NumInput, Pick, Stat, fmt } from './fields';

export default function RevenuePanel({
  layout,
  kwhY1,
  fin,
  setF,
  orient,
  azimuth,
  annual,
  annualFailed,
  cfg,
  inv,
  setInv,
  autoW,
  weight,
  minBid,
  yieldHref,
}: {
  layout: LayoutResult | null;
  kwhY1: number;
  fin: FinanceConfig;
  setF: <K extends keyof FinanceConfig>(k: K, v: FinanceConfig[K]) => void;
  orient: number;
  /** 모듈 방위 — 옥상은 배치에서 나온 값(roof-layout) · 나머지는 칸의 값 */
  azimuth: number;
  annual: AnnualShading | null;
  /** 연간 음영 셈이 실패 — 음영 0% 로 셌다 */
  annualFailed: boolean;
  cfg: DesignConfig;
  inv: InvestConfig;
  setInv: SetInv;
  autoW: { weight: number; basis: string } | null;
  weight: number;
  /** 계약시장의 최저 입찰가(원/kWh) — 배치 전이면 undefined · 1,000원 안에서 목표 IRR 에 못 닿으면 null */
  minBid: number | null | undefined;
  /** 같은 위치로 여는 발전시간 검토 — 주소를 모르면 null */
  yieldHref: string | null;
}) {
  const kw = layout?.capacityKw ?? 0;
  const price = unitPrice(fin, weight);
  const term = Math.max(0, Math.round(fin.termYears));
  const mode = fin.saleMode;
  return (
    <>
      <Block title="연간 발전량" action={yieldHref && <BtnLink href={yieldHref}>발전시간 검토에서 재기 →</BtnLink>}>
        {kw <= 0 ? (
          <KV rows={[['1년차 발전량', <Empty key="kwh" kind="wait" label="배치 전" />]]} />
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Stat
              label="1년차 발전량"
              value={`${fmt(kwhY1 / 1000)} MWh`}
              sub={`설비 ${fmt(kw, 1)} kWp`}
              tag={annual ? null : annualFailed ? { tone: 'stop', text: '음영 셈 못 함' } : { tone: 'warn', text: '음영 반영 전' }}
            />
            <Stat
              label="이용률"
              value={`${((kwhY1 / (kw * 8760)) * 100).toFixed(2)}%`}
              sub={`하루 ${(kwhY1 / kw / 365).toFixed(2)}h · ${fmt(kwhY1 / kw)} kWh/kWp`}
            />
          </div>
        )}
        <div className="grid grid-cols-2 gap-x-3 gap-y-3">
          <Field label="기준 일 발전시간 (h)" hint="경사 30° · 정남 · 시스템 손실 포함">
            <NumInput label="기준 일 발전시간" value={fin.baseHours} min={0.5} max={8} onChange={(v) => setF('baseHours', v)} />
          </Field>
          <Field label="효율 저하 (%/년)" hint="2년차부터 해마다">
            <NumInput label="효율 저하" value={inv.degradation} min={0} max={5} onChange={(v) => setInv((c) => ({ ...c, degradation: v }))} />
          </Field>
        </div>
        {kw > 0 && (
          <KV
            rows={[
              ['기준 발전량', `${fmt((kw * fin.baseHours * 365) / 1000)} MWh`],
              ['× 경사 · 방위 보정', `${(orient * 100).toFixed(1)}% · 경사 ${cfg.tilt}° · 방위 ${azimuth}°`],
              [
                '× (1 − 연간 음영 손실)',
                annual
                  ? `${(100 - annual.loss * 100).toFixed(1)}% · 건물 ${(annual.lossBuilding * 100).toFixed(1)} · 지형 ${(annual.lossTerrain * 100).toFixed(1)}`
                  : annualFailed
                    ? '셈 못 함 — 100% 로 셈'
                    : '세는 중 — 아직 100% 로 셈',
              ],
            ]}
          />
        )}
      </Block>

      <Block title="판매 단가" meta="처음 값은 공개 자료 수준 가정">
        <Pick
          label="판매 방식"
          value={mode}
          onPick={(v) => setF('saleMode', v)}
          options={[
            { value: 'contract', label: '계약시장 (2027년~ 신규)' },
            { value: 'smp', label: 'SMP만' },
            { value: 'rps', label: '기존 RPS 설비 (REC)' },
          ]}
        />
        {mode === 'rps' && (
          <Pick
            label="기존 RPS 판매"
            value={fin.rpsMode}
            onPick={(v) => setF('rpsMode', v)}
            options={[
              { value: 'fixed', label: '고정가격계약 (SMP + 1REC)' },
              { value: 'spot', label: '현물 (SMP + REC)' },
            ]}
          />
        )}
        <div className="grid grid-cols-2 gap-x-3 gap-y-3">
          {mode === 'contract' && (
            <>
              <Field label="입찰가 (원/kWh)" hint="2026년 2차 입찰 상한 146.915원 · 계약시장 상한가는 고시 전">
                <NumInput label="입찰가" value={fin.contractPrice} min={0} max={1000} onChange={(v) => setF('contractPrice', v)} />
              </Field>
              <Field label="우대가격 (원/kWh)" hint="탄소검증 모듈 1등급 +16 · 2등급 +7">
                <NumInput label="우대가격" value={fin.bonusPrice} min={0} max={500} onChange={(v) => setF('bonusPrice', v)} />
              </Field>
            </>
          )}
          {mode === 'rps' &&
            (fin.rpsMode === 'fixed' ? (
              <Field label="계약 단가 (원/kWh)" hint="SMP + 1REC 기준">
                <NumInput label="계약 단가" value={fin.fixedPrice} min={0} max={1000} onChange={(v) => setF('fixedPrice', v)} />
              </Field>
            ) : (
              <Field label="REC (원/REC)" hint="1 REC = 1MWh · 현물시장은 2029년 말에 닫힌다">
                <NumInput label="REC 단가" value={fin.recPrice} min={0} max={1_000_000} onChange={(v) => setF('recPrice', v)} />
              </Field>
            ))}
          {mode !== 'smp' && (
            <Field
              label={mode === 'contract' ? '계약 기간 (년)' : 'REC 남은 해 (년)'}
              hint={term < inv.years ? `${term + 1}년차부터 SMP 로 판다` : mode === 'contract' ? '원칙 20년' : '처음 REC 를 받은 날부터 최대 20년'}
            >
              <NumInput
                label={mode === 'contract' ? '계약 기간' : 'REC 남은 해'}
                value={fin.termYears}
                min={0}
                max={40}
                int
                onChange={(v) => setF('termYears', v)}
              />
            </Field>
          )}
          {mode === 'contract' && (
            <Field label="목표 프로젝트 IRR (%)" hint="최저 입찰가를 세는 기준">
              <NumInput label="목표 프로젝트 IRR" value={fin.targetIrr} min={0} max={30} onChange={(v) => setF('targetIrr', v)} />
            </Field>
          )}
          <Field
            label="SMP (원/kWh)"
            hint={
              mode === 'contract'
                ? term < inv.years
                  ? '계약 기간 뒤 — 기간 안에는 SMP 와 상관없이 입찰가'
                  : '계약 기간 안에는 쓰지 않는다'
                : mode === 'rps' && fin.rpsMode === 'fixed'
                  ? 'REC 몫 = 계약 단가 − SMP'
                  : undefined
            }
          >
            <NumInput label="SMP" value={fin.smp} min={0} max={1000} onChange={(v) => setF('smp', v)} />
          </Field>
          <Field label="SMP 상승률 (%/년)" hint={mode === 'contract' && term >= inv.years ? '계약 기간 안에는 쓰지 않는다' : '2년차부터 해마다'}>
            <NumInput label="SMP 상승률" value={inv.smpEscalation} min={-20} max={20} onChange={(v) => setInv((c) => ({ ...c, smpEscalation: v }))} />
          </Field>
          {mode === 'rps' && fin.rpsMode === 'spot' && (
            <Field label="REC 상승률 (%/년)" hint="2년차부터 해마다">
              <NumInput label="REC 상승률" value={inv.recEscalation} min={-20} max={20} onChange={(v) => setInv((c) => ({ ...c, recEscalation: v }))} />
            </Field>
          )}
          {mode === 'rps' && (
            <Field
              label="REC 가중치"
              hint={
                fin.recWeightOverride != null ? (
                  <span className="inline-flex flex-wrap items-center gap-x-2">
                    직접 넣음{autoW ? ` · 자동이면 ${autoW.weight.toFixed(4)}` : ''}
                    <Btn kind="quiet" size="sm" onClick={() => setF('recWeightOverride', null)}>
                      자동으로
                    </Btn>
                  </span>
                ) : autoW ? (
                  `자동 · ${autoW.basis}`
                ) : undefined
              }
            >
              <NumInput label="REC 가중치" value={Number(weight.toFixed(4))} min={0} max={5} onChange={(v) => setF('recWeightOverride', v)} />
            </Field>
          )}
        </div>
        {kw > 0 && (
          <div className={`grid grid-cols-2 gap-2 ${mode === 'contract' ? 'sm:grid-cols-3' : ''}`}>
            {mode === 'contract' && (
              <Stat
                label="최저 입찰가"
                value={minBid == null ? (minBid === null ? '못 닿음' : '—') : `${minBid.toFixed(1)}원/kWh`}
                sub={
                  minBid == null
                    ? minBid === null
                      ? `1,000원으로도 IRR ${fin.targetIrr}% 미만`
                      : undefined
                    : `IRR ${fin.targetIrr}% · 우대가격 별도 · 입찰가 ${fin.contractPrice >= minBid ? `−${(fin.contractPrice - minBid).toFixed(1)}원까지` : `+${(minBid - fin.contractPrice).toFixed(1)}원 필요`}`
                }
                tag={
                  !annual && !annualFailed
                    ? { tone: 'warn', text: '음영 반영 전' }
                    : minBid != null && minBid > fin.contractPrice
                      ? { tone: 'warn', text: '입찰가로는 미달' }
                      : null
                }
              />
            )}
            <Stat
              label="1년차 판매 단가"
              value={`${price.toFixed(1)}원/kWh`}
              sub={
                mode === 'contract'
                  ? `입찰가 ${fin.contractPrice} + 우대가격 ${fin.bonusPrice}`
                  : mode === 'smp'
                    ? 'SMP'
                    : `SMP ${fin.smp} + REC ${(price - fin.smp).toFixed(1)}`
              }
            />
            <Stat label="1년차 매출" value={won(kwhY1 * price)} sub={`MW당 ${won((kwhY1 * price) / (kw / 1000))}`} />
          </div>
        )}
      </Block>
    </>
  );
}
