'use client';

/**
 * 검토 보고서 — 지금 화면의 부지 · 설계 · 수익 · 투자를 한 장으로. 인쇄(PDF 로 저장)해서 건넨다. 서버에 아무것도 안 남긴다.
 * body 밑에 붙여(portal) 인쇄할 때 이 장만 나간다 — globals.css 의 [data-print-only] 규칙. 배치도는 지도 화면을 그대로 찍는다.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Map as MlMap } from 'maplibre-gl';
import { Btn, Td, Th, TEXT } from '@/components/ui';
import { saleSummary, won, type FinanceConfig } from '@/lib/solar-map/finance';
import { formatArea } from '@/lib/solar-map/geo';
import type { InvestConfig, InvestResult } from '@/lib/solar-map/invest';
import { SITE_TYPES, type DesignConfig, type LayoutResult, type ModuleSpec } from '@/lib/solar-map/layout';
import type { AnnualShading } from '@/lib/solar-map/shading';
import type { ParcelFeature } from '@/lib/solar-map/vworld-data';
import { fmt, pct } from './fields';
import { snapshot } from './layers';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function Report(props: {
  onClose: () => void;
  map: MlMap | null;
  site: string;
  parcels: ParcelFeature[];
  zoning: string[];
  /** 부지(필지) 면적 */
  area: number;
  /** 설치 구역 면적(옥상은 지붕 면적) */
  installArea: number | null;
  /** 지상 — 필지 − 건물의 처음 값 */
  rough: boolean;
  /** 모듈 방위(옥상은 배치에서 나온 값) */
  azimuth: number;
  cfg: DesignConfig;
  module: ModuleSpec;
  layout: LayoutResult;
  annual: AnnualShading | null;
  annualFailed: boolean;
  orient: number;
  invest: InvestResult | null;
  inv: InvestConfig;
  fin: FinanceConfig;
  weight: number;
  /** 계약시장의 최저 입찰가 — RevenuePanel 과 같은 값 */
  minBid: number | null | undefined;
  buildingSource: string;
}) {
  const { cfg, layout, invest, annual, inv, fin, onClose } = props;
  const [img, setImg] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (props.map) void snapshot(props.map).then(setImg);
    else setImg('');
  }, [props.map]);
  useEffect(() => {
    boxRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pf = inv.financing.mode === 'pf';
  const payback = pf ? invest?.equityPayback : invest?.projectPayback;
  const y1 = invest?.rows[0];
  const site: [string, string][] = [
    ['부지', props.site],
    ['부지 유형', SITE_TYPES.find((t) => t.key === cfg.siteType)?.label ?? cfg.siteType],
    ['부지 면적', formatArea(props.area)],
    cfg.siteType === 'rooftop'
      ? ['지붕 면적', formatArea(props.installArea ?? 0)]
      : ['설치 구역', `${formatArea(props.installArea ?? 0)}${props.rough ? ' · 필지 − 경계 이격 − 건물(개략)' : ' · 경계 이격 뒤'}`],
    ['용도지역', props.zoning.length ? props.zoning.join(' · ') : '—'],
    [
      '설계',
      cfg.siteType === 'rooftop'
        ? `방위 ${props.azimuth}°(건물 변) · 경사 ${cfg.tilt}° · 부지 검토와 같은 배치 · 지붕 ${fmt(layout.roofs ?? 0)}곳`
        : `방위 ${props.azimuth}° · 경사 ${cfg.tilt}° · ${cfg.rowsPerTable}단 ${cfg.orientation === 'portrait' ? '세로' : '가로'} · 피치 ${layout.pitch.toFixed(2)}m`,
    ],
    ['모듈', `${props.module.label} × ${fmt(layout.moduleCount)}장`],
    ['설치 용량', `${fmt(layout.capacityKw, 1)} kW`],
    ['연간 음영 손실', annual ? `${pct(annual.loss)} (건물 ${pct(annual.lossBuilding)} · 지형 ${pct(annual.lossTerrain)})` : props.annualFailed ? '셈하지 못함 — 0% 로 셈' : '셈하는 중'],
    ['경사 · 방위 보정', pct(props.orient)],
  ];
  const money: [string, string][] = invest
    ? [
        ['판매 방식', saleSummary(fin, props.weight, inv.years)],
        ...(fin.saleMode === 'contract'
          ? ([
              [
                `최저 입찰가 (프로젝트 IRR ${fin.targetIrr}%)`,
                props.minBid == null ? `1,000원으로도 못 닿음` : `${props.minBid.toFixed(1)}원/kWh · 우대가격 별도`,
              ],
            ] as [string, string][])
          : []),
        ['1년차 판매 단가', `${(y1?.price ?? 0).toFixed(1)}원/kWh`],
        ['1년차 발전량 · 매출', `${fmt((y1?.kwh ?? 0) / 1000)} MWh · ${won(invest.revenueY1)}`],
        ['EPC 공사비', `${won(invest.costs.epc)} (${fmt(invest.costs.epc / Math.max(1, layout.capacityKw) / 10000, 1)}만원/kW)`],
        ['계통연계 · 토지', `${won(invest.costs.grid)} · ${won(invest.costs.landPurchase + invest.costs.landTax)}`],
        ['총투자비', won(invest.capex)],
        ['자금조달', pf ? `대출 ${inv.financing.debtRatio}% (${inv.financing.rate}% · ${inv.financing.tenor}년 · 거치 ${inv.financing.grace}년)` : '자기자본 100%'],
        ['1년차 운영비', won((y1?.opex ?? 0) + (y1?.lease ?? 0))],
        [`프로젝트 IRR (${inv.tax.enabled ? '세후' : '세전'})`, pct(invest.projectIrr, 2)],
        ['자기자본 IRR', pct(invest.equityIrr, 2)],
        [`NPV (${inv.discountRate}%)`, won(invest.npv)],
        ['투자 회수', payback == null ? '회수 못 함' : `${payback.toFixed(1)}년`],
        ['DSCR 최소 · 평균', invest.minDscr != null && invest.avgDscr != null ? `${invest.minDscr.toFixed(2)} · ${invest.avgDscr.toFixed(2)}` : '—'],
        ['LCOE', `${invest.lcoe.toFixed(1)}원/kWh`],
      ]
    : [];
  const m = (v: number) => fmt(Math.round(v / 1e6));

  return createPortal(
    <div
      data-print-only
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/40 p-4 print:static print:overflow-visible print:bg-white print:p-0"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="feasibility-report-title"
        ref={boxRef}
        tabIndex={-1}
        className="mx-auto outline-none max-w-[52rem] rounded-panel border border-slate-200 bg-white p-6 shadow-xl print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className={TEXT.meta}>한백 신재생사업처 · 태양광 사업성 검토</p>
            <h2 id="feasibility-report-title" className="mt-1 text-h2 font-black text-slate-900">
              {props.site}
            </h2>
            <p className={`mt-0.5 ${TEXT.meta}`}>{today()} 작성 · 사내 검토용 추정치</p>
          </div>
          <div className="flex shrink-0 gap-2 print:hidden">
            <Btn kind="do" size="sm" onClick={() => window.print()}>
              인쇄 · PDF
            </Btn>
            <Btn kind="side" size="sm" onClick={onClose}>
              닫기
            </Btn>
          </div>
        </div>
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element -- 지도 화면을 찍은 data URL 이다(최적화할 원본이 없다)
          <img src={img} alt="부지 배치도" className="mb-4 max-h-[22rem] w-full rounded-box border border-slate-200 bg-slate-100 object-contain print:max-h-[9cm]" />
        ) : (
          <div className="mb-4 grid h-40 place-items-center rounded-box border border-slate-200 bg-slate-50 text-small text-slate-500">
            {img === null ? '배치도 그리는 중…' : '배치도 못 그림 — 지도를 한 번 움직인 뒤 다시 열기'}
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-2 print:grid-cols-2">
          <Pairs title="부지 · 설계" rows={site} />
          <Pairs title="수익 · 투자" rows={money} />
        </div>
        {invest && (
          <section className="mt-5 break-inside-avoid-page">
            <h3 className={`mb-1 ${TEXT.group}`}>연도별 현금흐름 (백만원)</h3>
            <table className="w-full text-tiny">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <Th left tight>
                    연차
                  </Th>
                  {['매출', '운영비 + 임대', 'EBITDA', '법인세', '원리금', '자기자본 CF', '누적'].map((h) => (
                    <Th key={h} money tight>
                      {h}
                    </Th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invest.rows.map((r) => (
                  <tr key={r.year}>
                    <Td left tight className="py-0.5">
                      {r.year}
                    </Td>
                    {[r.revenue, r.opex + r.lease, r.ebitda, r.tax, r.interest + r.principal, r.equityCf, r.equityCum].map((v, i) => (
                      <Td key={i} money tight className="py-0.5">
                        {m(v)}
                      </Td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        {props.parcels.length > 0 && (
          <section className="mt-5">
            <h3 className={`mb-1 ${TEXT.group}`}>필지 {props.parcels.length}개</h3>
            <table className="w-full text-small">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <Th left tight>
                    주소
                  </Th>
                  <Th tight>지목</Th>
                  <Th money tight>
                    공시지가(원/㎡)
                  </Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {props.parcels.map((p) => (
                  <tr key={p.properties.pnu}>
                    <Td left tight className="py-1">
                      {p.properties.addr || p.properties.jibun}
                    </Td>
                    <Td tight className="py-1">
                      {p.properties.jimok ?? '—'}
                    </Td>
                    <Td money tight className="py-1">
                      {p.properties.jiga ? fmt(p.properties.jiga) : '—'}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        <p className={`mt-5 leading-relaxed ${TEXT.meta}`}>
          계산 기준: 태양 위치는 천문식, 둘레 건물은 바닥면 × 높이 기둥({props.buildingSource}), 지형은 공개 DEM(Terrarium)의 수평선, 음영은 직달 일사만 가린다고 본다(산란 45%).
          발전량 = 용량 × 일 {fin.baseHours}h × 365 × 경사 · 방위 보정 × (1 − 음영 손실), 효율 저하 연 {inv.degradation}%. 투자비 · 운영비 단가는 「4 비용」의 가정치이고 VAT 별도. 지자체
          개발행위 이격 조례와 계통 접속은 따로 확인한다.
        </p>
      </div>
    </div>,
    document.body,
  );
}

function Pairs({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <section>
      <h3 className={`mb-1 ${TEXT.group}`}>{title}</h3>
      {rows.length ? (
        <dl className="divide-y divide-slate-100 text-small">
          {rows.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[38%_minmax(0,1fr)] gap-2 py-1.5">
              <dt className="font-semibold text-slate-600">{k}</dt>
              <dd className="font-bold text-slate-900">{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className={TEXT.meta}>배치 전 — 해당없음</p>
      )}
    </section>
  );
}
