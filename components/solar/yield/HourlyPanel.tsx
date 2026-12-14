'use client';

/**
 * 시간대별 발전량(기획서 5.17) — 설비용량이 있을 때(입력 · 배치 kW). 월평균 하루의 시간대별 kW · 월별 하루 발전량 · 연간 발전량 ·
 * 최대 출력 · 인버터 한도로 잘리는 발전량, DC/AC 비율 슬라이더 · 12×24 표 · CSV.
 *
 * 비율 · 기준 발전시간은 칸의 값이라(YieldForm) 바꾸면 위(YieldTool)가 서버에 다시 묻는다 — 셈은 서버 한 곳이다.
 * 월평균 하루의 1시간 평균이라 맑은 날 · 순간 출력은 표보다 높다 — 계통연계 · 인버터 검토는 「최대 출력」 칸(상위 1% · 최대)을 본다.
 */
import { useState } from 'react';
import { Btn, FIELD_BASE, GroupHead, Td, Th, TEXT } from '@/components/ui';
import type { PvHourly } from '@/lib/pv-yield/calc';
import { fmt1, fmtH, fmtInt, fmtKw, hourlyCsv, numOf } from '@/lib/pv-yield/view';
import { Fact, Panel } from './YieldResult';
import { HourlyChart } from './YieldCharts';

function download(text: string, name: string) {
  // 엑셀이 한글을 깨지 않게 BOM 을 붙인다
  const url = URL.createObjectURL(new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export default function HourlyPanel({
  h,
  ratio,
  hTarget,
  onRatio,
  onHTarget,
}: {
  h: PvHourly;
  ratio: number;
  /** 칸의 글 — 비우면 서버가 설계 h(매입 평가면 매입 적용값)로 */
  hTarget: string;
  onRatio: (v: number) => void;
  onHTarget: (v: string) => void;
}) {
  const [month, setMonth] = useState<number | 'all'>('all');
  const [table, setTable] = useState(false);
  const clipped = h.clipKwh > 0.5;
  const ht = numOf(hTarget);
  return (
    <Panel
      title="시간대별 발전량"
      meta="월평균 하루 · 1시간 평균"
      action={
        <Btn
          kind="quiet"
          size="sm"
          onClick={() => download(hourlyCsv(h.kwTable, h.dailyKwhByMonth), `시간대별출력_${Math.round(h.dcKwp * 100) / 100}kWp.csv`)}
        >
          CSV 받기
        </Btn>
      }
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <Fact label="연간 발전량">{fmtInt(h.annualKwh)} kWh</Fact>
        <Fact label="잘리는 발전량" sub="인버터 한도 위">
          {fmtInt(h.clipKwh)} kWh · {h.clipPct.toFixed(1)}%
        </Fact>
        <Fact label="최대 출력" sub="상위 1% · 최대">
          {fmt1(h.peakKwP99)} / {fmt1(h.peakKwMax)} kW
        </Fact>
        <Fact label="DC 용량">{fmtKw(h.dcKwp)} kWp</Fact>
        <Fact label="AC 한도">{fmtKw(h.acKw)} kW</Fact>
      </dl>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className="flex items-center gap-2">
          <span className={TEXT.label}>DC/AC 비율</span>
          <input
            type="range"
            min={1}
            max={1.5}
            step={0.05}
            value={ratio}
            onChange={(e) => onRatio(Number(e.target.value))}
            className="w-36 accent-brand-600"
          />
          <span className={`${TEXT.body} w-9 font-bold tabular-nums text-slate-900`}>{ratio.toFixed(2)}</span>
        </label>
        <label className="flex items-center gap-2">
          <span className={TEXT.label}>기준 발전시간</span>
          <input
            type="text"
            inputMode="decimal"
            value={hTarget}
            placeholder={fmtH(h.hTarget)}
            onChange={(e) => onHTarget(e.target.value)}
            className={`${FIELD_BASE} w-20 tabular-nums`}
          />
          <span className={TEXT.meta}>{ht != null && Number.isNaN(ht) ? '숫자 아님' : 'h/일'}</span>
        </label>
      </div>
      <HourlyChart kw={h.kwTable} acKw={h.acKw} clipped={clipped} month={month} onMonth={setMonth} />
      <GroupHead
        title="월별 하루 발전량"
        meta={table ? 'kWh · 시간대별 kW' : 'kWh'}
        action={
          <Btn kind="quiet" size="sm" aria-pressed={table} onClick={() => setTable((v) => !v)}>
            {table ? '표 접기' : '12×24 표로 보기'}
          </Btn>
        }
      />
      {table ? (
        <div className="overflow-x-auto">
          <table className="w-full text-small">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <Th left>월</Th>
                <Th>하루 kWh</Th>
                {Array.from({ length: 24 }, (_, i) => (
                  <Th key={i}>{i}시</Th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {h.kwTable.map((row, m) => (
                <tr key={m}>
                  <Td left>{m + 1}월</Td>
                  <Td num className="font-bold">
                    {fmt1(h.dailyKwhByMonth[m])}
                  </Td>
                  {row.map((v, i) => (
                    <Td key={i} num className={v === 0 ? 'text-slate-500' : ''}>
                      {fmt1(v)}
                    </Td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-small">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                {h.dailyKwhByMonth.map((_, m) => (
                  <Th key={m}>{m + 1}월</Th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {h.dailyKwhByMonth.map((v, m) => (
                  <Td key={m} num>
                    {fmt1(v)}
                  </Td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
