'use client';

/**
 * 「3 발전량 · 수익」 — 1년차 발전량과 판매 단가 · 매출.
 * 발전량 = 설치 용량 × 기준 일 발전시간 × 365 × 경사 · 방위 보정 × (1 − 연간 음영 손실). 기준 시간은 발전시간 검토의 설계 기준(3.6h)이 처음 값이다 —
 * 이 부지의 h 는 발전시간 검토가 잰다(고리).
 */
import { Btn, BtnLink, Empty } from '@/components/ui';
import type { DesignConfig, LayoutResult } from '@/lib/solar-map/layout';
import type { AnnualShading } from '@/lib/solar-map/shading';
import { unitPrice, won, type FinanceConfig } from '@/lib/solar-map/finance';
import type { InvestConfig } from '@/lib/solar-map/invest';
import { Block, Field, KV, NumInput, Pick, Stat, fmt } from './fields';

export default function RevenuePanel({
  layout,
  kwhY1,
  fin,
  setF,
  orient,
  annual,
  annualFailed,
  cfg,
  inv,
  autoW,
  weight,
  yieldHref,
}: {
  layout: LayoutResult | null;
  kwhY1: number;
  fin: FinanceConfig;
  setF: <K extends keyof FinanceConfig>(k: K, v: FinanceConfig[K]) => void;
  orient: number;
  annual: AnnualShading | null;
  /** 연간 음영 셈이 실패 — 음영 0% 로 셌다 */
  annualFailed: boolean;
  cfg: DesignConfig;
  inv: InvestConfig;
  autoW: { weight: number; basis: string } | null;
  weight: number;
  /** 같은 위치로 여는 발전시간 검토 — 주소를 모르면 null */
  yieldHref: string | null;
}) {
  const kw = layout?.capacityKw ?? 0;
  const price = unitPrice(fin, weight);
  return (
    <>
      <Block title="연간 발전량" action={yieldHref && <BtnLink href={yieldHref}>발전시간 검토에서 재기 →</BtnLink>}>
        {kw <= 0 ? (
          <KV rows={[['1년차 발전량', <Empty key="kwh" kind="wait" label="배치 전" />]]} />
        ) : (
          <>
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
            <Field label="기준 일 발전시간 (h)" hint="경사 30° · 정남 · 시스템 손실 포함">
              <NumInput label="기준 일 발전시간" value={fin.baseHours} min={0.5} max={8} width="w-24" unit="h" onChange={(v) => setF('baseHours', v)} />
            </Field>
            <KV
              rows={[
                ['기준 발전량', `${fmt((kw * fin.baseHours * 365) / 1000)} MWh`],
                ['× 경사 · 방위 보정', `${(orient * 100).toFixed(1)}% · 경사 ${cfg.tilt}° · 방위 ${cfg.azimuth}°`],
                [
                  '× (1 − 연간 음영 손실)',
                  annual
                    ? `${(100 - annual.loss * 100).toFixed(1)}% · 건물 ${(annual.lossBuilding * 100).toFixed(1)} · 지형 ${(annual.lossTerrain * 100).toFixed(1)}`
                    : annualFailed
                      ? '셈 못 함 — 100% 로 셈'
                      : '세는 중 — 아직 100% 로 셈',
                ],
                ['효율 저하(연차마다)', `${inv.degradation}%/년`],
              ]}
            />
          </>
        )}
      </Block>

      <Block title="판매 단가">
        <Pick
          label="판매 방식"
          value={fin.saleMode}
          onPick={(v) => setF('saleMode', v)}
          options={[
            { value: 'fixed', label: '고정가격계약 (SMP + 1REC)' },
            { value: 'spot', label: '현물 (SMP + REC)' },
          ]}
        />
        <div className="grid grid-cols-2 gap-x-3 gap-y-3">
          {fin.saleMode === 'fixed' ? (
            <Field label="계약 단가 (원/kWh)" hint="2026 상반기 낙찰 평균 146.92원">
              <NumInput label="계약 단가" value={fin.fixedPrice} min={0} max={1000} onChange={(v) => setF('fixedPrice', v)} />
            </Field>
          ) : (
            <Field label="REC (원/REC)" hint="1 REC = 1MWh">
              <NumInput label="REC 단가" value={fin.recPrice} min={0} max={1_000_000} onChange={(v) => setF('recPrice', v)} />
            </Field>
          )}
          <Field label="SMP (원/kWh)" hint={fin.saleMode === 'fixed' ? 'REC 몫 = 계약 단가 − SMP' : undefined}>
            <NumInput label="SMP" value={fin.smp} min={0} max={1000} onChange={(v) => setF('smp', v)} />
          </Field>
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
        </div>
        {kw > 0 && (
          <div className="grid grid-cols-2 gap-2">
            <Stat label="1년차 판매 단가" value={`${price.toFixed(1)}원/kWh`} sub={`SMP ${fin.smp} + REC ${(price - fin.smp).toFixed(1)}`} />
            <Stat label="1년차 매출" value={won(kwhY1 * price)} sub={`MW당 ${won((kwhY1 * price) / (kw / 1000))}`} />
          </div>
        )}
        <p className="text-tiny font-semibold text-slate-500">
          처음 값은 2026년 하반기 공개 자료 수준의 가정 — 고정가격 146.92원 · SMP 110원 · REC 71,000원. REC 가중치는 용량 구간 가중평균(일반부지 ~100kW 1.2 · ~3MW 1.0 · 넘으면 0.8 ·
          건축물 ~3MW 1.5 · 넘으면 1.0 · 수상 1.6 · 1.4 · 1.2 · 임야 0.5) — 최신 고시로 확인한다.
        </p>
      </Block>
    </>
  );
}
