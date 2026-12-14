'use client';

/**
 * 발전시간 검토 — 결과(기획서 v3.0 4장 「결과 영역」). 계산은 서버가 하고(/api/solar/yield) 여기는 그리기만 한다.
 *
 * 차례는 기획서 그대로다: 발전시간 · 설치 지표 → 3.6h 설계안(매입 평가면 매입 발전시간) → 모듈 배치 → 배치안 비교 → 지자체 기준 →
 * 정오 입사각 → 월별 → 시간대별 → 계산 근거. 매입 · 기존 설비 평가에서는 머리 숫자가 매입 적용값이고, 설계 기준 h 는 계산 근거로만 내린다(5.16).
 *
 * 기획서의 「주황」(작업발판 필요 · 회사 기준 밖 · 평가 모드 띠)은 콘솔의 확인할 것(warn · 노랑)이다 — 콘솔에는 주황의 뜻이 없다.
 * 3.6h 충족 · 미달은 점 하나로 말하지 않는다 — 점 곁에 글자가 같이 선다.
 *
 * 같은 값은 한 곳에만 둔다(화면 규칙 5): 지자체 기준의 출처 · 확인일은 지자체 기준 판에만(기획서는 계산 근거에도 적는다), 설치 보정 S 와 그
 * 분해(그늘 · 양면)는 계산 근거에만(기획서는 설치 지표에도 적는다 — h = h_base × F × S × k 의 한 항이라 식 곁이 제자리다), 줄 간격은 설치
 * 지표에만(모듈 배치 판에는 없다 — 기획서 4장 4번도 그렇다. 배치는 동지 그림자로 잰 간격으로 깔아 설치 지표의 표 값과 0.02m 안에서 다르고,
 * 매입 평가는 설치 지표가 LUT 모듈 길이 2.28m 로 재서 더 다르다).
 */
import { useState, type ReactNode } from 'react';
import { Badge, Btn, Empty, HR, PANEL, SectionHead, Tag, Td, Th, TEXT } from '@/components/ui';
import type { LocalRuleCheck } from '@/lib/pv-yield/rules';
import type { InstallType } from '@/lib/pv-yield/types';
import type { PvResult } from '@/lib/pv-yield/calc';
import type { DesignCandidate } from '@/lib/pv-yield/recommend';
import {
  albedoLabel,
  angleLine,
  BAND_LABEL,
  candidateLine,
  faceLabel,
  fmtDeg,
  fmtH,
  fmtInt,
  fmtKw,
  fmtPct,
  heightJudge,
  INSTALL_LABEL,
  kpxBasis,
  regionName,
  RULE_LEVEL,
  RULE_STATUS_LABEL,
  ruleWhere,
  SEASON_LABEL,
  shortfallOf,
  SOURCE_LABEL,
  sParts,
} from '@/lib/pv-yield/view';
import LayoutPlan from './LayoutPlan';
import { MonthBars } from './YieldCharts';

const NUM = 'text-h1 font-black tabular-nums text-slate-900';
const FACTS = 'grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3';
const TABLE = 'w-full text-small';
const THEAD = 'bg-slate-50 text-slate-600';

export function Panel({ title, meta, action, children }: { title: string; meta?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={`${PANEL} space-y-3 p-4 sm:p-5`} aria-label={title}>
      <SectionHead title={title} meta={meta} action={action} />
      {children}
    </section>
  );
}

export function Fact({ label, children, sub }: { label: string; children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className={TEXT.label}>{label}</dt>
      <dd className={`mt-0.5 ${TEXT.body} font-bold tabular-nums text-slate-900`}>{children}</dd>
      {sub != null && <dd className={`${TEXT.meta} tabular-nums`}>{sub}</dd>}
    </div>
  );
}

/** 3.6h 충족 · 미달 — 초록 · 회색 점과 글자(4장 1번) */
function TargetMark({ h }: { h: number }) {
  const short = shortfallOf(h);
  return (
    <span className="inline-flex items-center gap-1.5 text-base font-bold text-slate-700">
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${short === 0 ? 'bg-ok-500' : 'bg-slate-400'}`} aria-hidden />
      {short === 0 ? '3.6h 충족' : `3.6h 미달 −${short.toFixed(2)}h`}
    </span>
  );
}

// ---------------------------------------------------------------- 1 · 2 발전시간 · 설치 지표
function Indicators({ r }: { r: PvResult }) {
  const t = r.design.installType;
  const triangle = t === 'roof_tilted' || t === 'roof_leveled';
  const judge = heightJudge(t, r.input.roofPitchDeg ?? 0, r.topHeightM);
  return (
    <dl className={FACTS}>
      <Fact label="줄 간격">{r.pitchM.toFixed(2)} m</Fact>
      <Fact label="설치용량">{Math.round(r.capacityRatio * 100)}%</Fact>
      <Fact label="포스트">
        {triangle && r.postBackM != null ? `앞 ${r.input.postHeightM.toFixed(2)} / 뒤 ${r.postBackM.toFixed(2)} m` : `${r.input.postHeightM.toFixed(2)} m`}
      </Fact>
      <Fact label="모듈 상단">
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {r.topHeightM.toFixed(2)} m<Tag tone={judge.tone}>{judge.label}</Tag>
        </span>
      </Fact>
    </dl>
  );
}

function HoursCard({ r, busy }: { r: PvResult; busy: boolean }) {
  return (
    <Panel title="발전시간" meta={busy ? '계산 중…' : r.input.mode === 'conservative' ? '보수(실적 기준)' : '설계(3.6h 기준)'}>
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <p className="flex items-baseline gap-1.5">
          <span className={NUM}>{fmtH(r.hoursPerDay)}</span>
          <span className="text-lead font-bold text-slate-600">h/일</span>
        </p>
        <TargetMark h={r.hoursPerDay} />
      </div>
      <p className={`${TEXT.body} font-bold tabular-nums text-slate-700`}>
        연 {fmtInt(r.annualKwhPerKw)} kWh/kW
        {r.annualKwh != null && r.capacityKw != null && (
          <>
            {' · '}연 {fmtInt(r.annualKwh)} kWh
            <span className={`ml-1 ${TEXT.meta}`}>
              {fmtKw(r.capacityKw)} kW {r.capacityFrom === 'layout' ? '배치' : '입력'}
            </span>
          </>
        )}
      </p>
      <HR />
      <Indicators r={r} />
    </Panel>
  );
}

// ---------------------------------------------------------------- 10 매입 발전시간(평가 모드)
function AcquisitionCard({ r, busy }: { r: PvResult; busy: boolean }) {
  const a = r.acquisition!;
  const total = r.capacityKw != null ? a.kwhPerKwYearAcq * r.capacityKw : null;
  const gap = a.sellerGapPct;
  return (
    <Panel title="매입 발전시간" meta={busy ? '계산 중…' : '매입 · 기존 설비 평가'}>
      <div className="space-y-1">
        <p className={TEXT.label}>매입 적용값</p>
        <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className="flex items-baseline gap-1.5">
            <span className={NUM}>{fmtH(a.hAcq)}</span>
            <span className="text-lead font-bold text-slate-600">h/일</span>
          </span>
          <span className={`${TEXT.body} font-bold tabular-nums text-slate-700`}>
            연 {fmtInt(a.kwhPerKwYearAcq)} kWh/kW
            {total != null && ` · 연 ${fmtInt(total)} kWh`}
          </span>
        </p>
        {/* 지역 PR 은 이 줄에만 적는다(기획서 5.16 의 근거 문구 그대로 — 사실 칸에 다시 두지 않는다) */}
        <p className={TEXT.meta}>{kpxBasis(a)}</p>
        {a.sellerHours != null && gap != null && (
          <p className="text-base font-bold tabular-nums text-red-700">
            매도인 제시 {fmtH(a.sellerHours)}h/일 — 적용값보다 {gap >= 0 ? '+' : '−'}
            {Math.abs(gap).toFixed(1)}%
          </p>
        )}
      </div>
      <HR />
      <dl className={FACTS}>
        <Fact label="기대값" sub="시도 중앙값 중 큰 쪽">
          {fmtH(a.hExpect)} h/일
        </Fact>
        <Fact label="하한" sub={`${a.lastYear}년 실적 · 양면 미반영`}>
          {fmtH(a.hLow)} h/일
        </Fact>
        <Fact label="참고 상한" sub="일사량 × 신규 설비 PR">
          {fmtH(a.hPotential)} h/일
        </Fact>
        <Fact label="수평면 일사량">{a.ghiSite.toFixed(2)} kWh/m²·일</Fact>
        <Fact label="경사면 일사량">{a.poa.toFixed(2)} kWh/m²·일</Fact>
      </dl>
      <HR />
      <Indicators r={r} />
    </Panel>
  );
}

// ---------------------------------------------------------------- 3 3.6h 설계안
const sameSpec = (a: DesignCandidate, b: DesignCandidate) =>
  a.installType === b.installType && a.tiltDeg === b.tiltDeg && a.faceDeg === b.faceDeg && a.albedo === b.albedo && a.tiers === b.tiers && a.platformSlopeDeg === b.platformSlopeDeg;

function DesignCard({ r, onApply }: { r: PvResult; onApply: (c: DesignCandidate) => void }) {
  const [open, setOpen] = useState(false);
  const rec = r.recommendation;
  if (!rec) return null;
  const pick = rec.pick;
  // 지금 계산한 안이 고른 안과 같으면 「이 안으로 계산」을 세우지 않는다(단수 · 가대 기울기 · 반사율까지 견준다 — 같은 각도의 다른 안도 있다)
  const current = sameSpec(r.design, pick);
  return (
    <Panel
      title="3.6h 설계안"
      action={
        rec.candidates.length > 0 ? (
          <Btn kind="quiet" size="sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? '후보 접기' : `후보 ${rec.candidates.length}개`}
          </Btn>
        ) : undefined
      }
    >
      {rec.blocked ? (
        <p className="text-base font-bold text-red-700">후보 모두 지자체 기준과 충돌 — 3.6h 설계안 없음</p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Tag tone={rec.status === 'OK' ? 'ok' : 'mute'} size="value">
            {rec.status === 'OK' ? '충족' : '미달'}
          </Tag>
          <span className={`${TEXT.body} font-bold tabular-nums text-slate-900`}>
            {rec.status === 'OK' ? candidateLine(pick) : `최대 ${candidateLine(pick)} (−${(rec.shortfallH ?? shortfallOf(pick.hoursPerDay)).toFixed(2)}h)`}
          </span>
          {!current && (
            <Btn kind="side" size="sm" onClick={() => onApply(pick)}>
              이 안으로 계산
            </Btn>
          )}
        </div>
      )}
      {!rec.blocked && <p className={`${TEXT.body} tabular-nums text-slate-700`}>{angleLine(pick, r.input.lat, r.input.roofAzimuthDeg)}</p>}
      {rec.checkedHint && (
        <p className={`${TEXT.body} tabular-nums text-slate-500`}>
          [{rec.checkedHint.label}] 체크 시 {fmtH(rec.checkedHint.pick.hoursPerDay)}h{rec.checkedHint.status === 'OK' ? ' · 충족' : ''}
        </p>
      )}
      {open && (
        <div className="overflow-x-auto">
          <table className={TABLE}>
            <thead className={THEAD}>
              <tr>
                <Th left>형태</Th>
                <Th>경사</Th>
                <Th>모듈 방위</Th>
                <Th>반사율</Th>
                <Th>h/일</Th>
                <Th>설치용량</Th>
                <Th>비고</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rec.candidates.map((c, i) => (
                <tr key={i} className={sameSpec(c, pick) ? 'bg-brand-50' : ''}>
                  <Td left>
                    {INSTALL_LABEL[c.installType]}
                    {c.tiers > 1 && ` ${c.tiers}단`}
                    {c.platformSlopeDeg > 0 && ` · 가대 ${c.platformSlopeDeg}°`}
                  </Td>
                  <Td num>{c.tiltDeg}°</Td>
                  <Td>{faceLabel(c.faceDeg)}</Td>
                  <Td>{albedoLabel(c.installType, c.albedo)}</Td>
                  <Td num>{fmtH(c.hoursPerDay)}</Td>
                  <Td num>{Math.round(c.capacityRatio * 100)}%</Td>
                  <Td>
                    {c.excluded ? (
                      <span className="font-bold text-red-700">{c.excluded}</span>
                    ) : sameSpec(c, pick) ? (
                      <Tag tone="stage">고른 안</Tag>
                    ) : (
                      <Empty kind="wait" />
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- 4 모듈 배치
function LayoutCard({ r }: { r: PvResult }) {
  const L = r.layout;
  if (!L) return null;
  const draw = L.draw ?? [];
  return (
    <Panel title="모듈 배치">
      <dl className={FACTS}>
        <Fact label="장수">
          {fmtInt(L.modules)}장(세로 {fmtInt(L.portrait)} + 가로 {fmtInt(L.landscape)})
        </Fact>
        <Fact label="용량">{fmtKw(L.kw)} kW</Fact>
        <Fact label="줄">
          {L.rows.length}줄{L.tiers > 1 ? ` · ${L.tiers}단` : ''}
        </Fact>
        {L.maxHeightM != null && <Fact label="모듈 최고 높이">{L.maxHeightM.toFixed(2)} m</Fact>}
        {L.depthLimitM != null && <Fact label="가대 깊이 한도">{L.depthLimitM.toFixed(2)} m</Fact>}
      </dl>
      {draw.length > 0 && (
        <div className="space-y-2">
          <LayoutPlan draw={draw} />
          <p className={`flex flex-wrap items-center gap-x-4 gap-y-1 ${TEXT.meta}`} aria-hidden>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-4 border border-slate-400 bg-slate-50" />면
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-4 border border-dashed border-slate-400" />이격 뒤
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-4 bg-sky-600" />모듈
            </span>
            <span>숫자 = 변 이격(m)</span>
          </p>
        </div>
      )}
      {L.warnings.length > 0 && (
        <ul className="space-y-0.5">
          {L.warnings.map((w) => (
            <li key={w} className="text-base font-semibold text-amber-800">
              {w}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- 5 배치안 비교(5.13 · 5.14 · 5.14b)
function PickMark() {
  return <Tag tone="stage">고름</Tag>;
}

function CompareCard({ r }: { r: PvResult }) {
  const { facing, leveledPlan, ewPlan } = r;
  const [allPlans, setAllPlans] = useState(false);
  if (!facing?.candidates.length && !leveledPlan?.candidates.length && !ewPlan?.candidates.length) return null;
  // 수평 가대형 — 0장인 안(경사지붕은 모듈 상단 한도에 걸린 2 · 3단이 대부분이다)은 접어 둔다. 고른 안은 늘 보인다
  const lv = leveledPlan?.candidates ?? [];
  const zero = (c: DesignCandidate) => c.layout?.modules === 0 && !sameSpec(c, leveledPlan!.pick);
  const hidden = lv.filter(zero).length;
  const lvRows = allPlans ? lv : lv.filter((c) => !zero(c));
  return (
    <Panel
      title="배치안 비교"
      action={
        hidden > 0 && (
          <Btn kind="quiet" size="sm" aria-pressed={allPlans} onClick={() => setAllPlans((v) => !v)}>
            {allPlans ? '0장인 안 접기' : `0장인 안 ${hidden}개 보기`}
          </Btn>
        )
      }
    >
      {facing && facing.candidates.length > 0 && (
        <div className="space-y-2">
          <div className="overflow-x-auto">
            <table className={TABLE}>
              <thead className={THEAD}>
                <tr>
                  <Th left>모듈 방위</Th>
                  <Th>장수</Th>
                  <Th>kW</Th>
                  <Th>h/일</Th>
                  <Th>연 kWh</Th>
                  <Th>차이</Th>
                  <Th />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {facing.candidates.map((c) => (
                  <tr key={c.faceDeg} className={c.faceDeg === facing.pick ? 'bg-brand-50' : ''}>
                    <Td left>{faceLabel(c.faceDeg)}</Td>
                    <Td num>{fmtInt(c.modules)}</Td>
                    <Td num>{fmtKw(c.kw)}</Td>
                    <Td num>{fmtH(c.hoursPerDay)}</Td>
                    <Td num>{fmtInt(c.annualKwh)}</Td>
                    <Td num>{c.deltaPct === 0 ? '0%' : `${c.deltaPct > 0 ? '+' : '−'}${Math.abs(c.deltaPct).toFixed(1)}%`}</Td>
                    <Td>{c.faceDeg === facing.pick && <PickMark />}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={`${TEXT.body} text-slate-700`}>{facing.reason}</p>
        </div>
      )}
      {leveledPlan && leveledPlan.candidates.length > 0 && (
        <div className="space-y-2">
          <div className="overflow-x-auto">
            <table className={TABLE}>
              <thead className={THEAD}>
                <tr>
                  <Th left>모듈 방위</Th>
                  <Th>경사</Th>
                  <Th>가대 경사</Th>
                  <Th>단수</Th>
                  <Th>장수</Th>
                  <Th>kW</Th>
                  <Th>h/일</Th>
                  <Th>연 kWh</Th>
                  <Th>최고 높이</Th>
                  <Th />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lvRows.map((c) => {
                  const picked = sameSpec(c, leveledPlan.pick);
                  const top = c.layout?.maxHeightM ?? c.rule.topHeightM;
                  return (
                    <tr
                      key={`${c.faceDeg}:${c.tiltDeg}:${c.platformSlopeDeg}:${c.tiers}`}
                      className={picked ? 'bg-brand-50' : zero(c) ? 'text-slate-500' : ''}
                    >
                      <Td left>{faceLabel(c.faceDeg)}</Td>
                      <Td num>{c.tiltDeg}°</Td>
                      <Td num>{c.platformSlopeDeg}°</Td>
                      <Td num>{c.tiers}단</Td>
                      <Td num>{c.layout ? fmtInt(c.layout.modules) : <Empty kind="wait" />}</Td>
                      <Td num>{c.layout ? fmtKw(c.layout.kw) : <Empty kind="wait" />}</Td>
                      <Td num>{fmtH(c.hoursPerDay)}</Td>
                      <Td num>{c.annualKwh != null ? fmtInt(c.annualKwh) : <Empty kind="wait" />}</Td>
                      <Td num>{top.toFixed(2)} m</Td>
                      <Td>{c.excluded ? <span className="font-bold text-red-700">{c.excluded}</span> : picked && <PickMark />}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className={`${TEXT.body} text-slate-700`}>{leveledPlan.reason}</p>
        </div>
      )}
      {ewPlan && ewPlan.candidates.length > 0 && (
        <div className="space-y-2">
          <p className={TEXT.group}>동·서 박공 두 면</p>
          <div className="overflow-x-auto">
            <table className={TABLE}>
              <thead className={THEAD}>
                <tr>
                  <Th left>용마루</Th>
                  <Th>단수</Th>
                  <Th>경사</Th>
                  <Th>장수</Th>
                  <Th>kW</Th>
                  <Th>h/일</Th>
                  <Th>연 kWh</Th>
                  <Th />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ewPlan.candidates.map((c, i) => {
                  const picked = c === ewPlan.pick || (c.tiers === ewPlan.pick.tiers && c.tiltDeg === ewPlan.pick.tiltDeg && c.crossRidge === ewPlan.pick.crossRidge);
                  return (
                    <tr key={i} className={picked ? 'bg-brand-50' : ''}>
                      <Td left>{c.crossRidge ? '넘김' : '면마다 따로'}</Td>
                      <Td num>{c.tiers}단</Td>
                      <Td num>{c.tiltDeg}°</Td>
                      <Td num>{fmtInt(c.modules)}</Td>
                      <Td num>{fmtKw(c.kw)}</Td>
                      <Td num>{fmtH(c.hoursPerDay)}</Td>
                      <Td num>{fmtInt(c.annualKwh)}</Td>
                      <Td>{c.excluded ? <span className="font-bold text-red-700">{c.excluded}</span> : picked && <PickMark />}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className={`${TEXT.body} text-slate-700`}>{ewPlan.reason}</p>
        </div>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- 6 지자체 기준(5.11)
/**
 * 주거지 이격(정보 표시만 — 5.11 7번). 지붕 태양광은 이격거리를 적용하지 않는다(재생에너지법 시행령 2026.9.18 — 전국 행의 메모) → 해당없음.
 * 전국 행의 200m 는 법 상한이라 「최대」로 적는다(그 지역 조례 값은 모른다). 조례 값이 법 상한을 넘으면(충주 300m) 그대로 적고 짚는다
 */
function SetbackFact({ sb, installType }: { sb: LocalRuleCheck['residentialSetback']; installType: InstallType }) {
  if (installType !== 'ground')
    return (
      <Fact label="주거지 이격" sub="지붕 태양광 — 이격거리 미적용">
        <Empty kind="na" />
      </Fact>
    );
  if (!sb)
    return (
      <Fact label="주거지 이격">
        <Empty kind="wait" />
      </Fact>
    );
  if (sb.from === 'law')
    return (
      <Fact label="주거지 이격" sub="법 상한 · 조례 값 미확인 · 계산에 넣지 않음">
        최대 {fmtInt(sb.m)} m
      </Fact>
    );
  return (
    <Fact label="주거지 이격" sub={sb.overLawM != null ? '조례 정비 대상 · 계산에 넣지 않음' : '조례 · 계산에 넣지 않음'}>
      <span className="inline-flex flex-wrap items-center gap-1.5">
        {fmtInt(sb.m)} m{sb.overLawM != null && <Tag tone="warn">법 상한 {fmtInt(sb.overLawM)} m 초과</Tag>}
      </span>
    </Fact>
  );
}

function RuleCard({ r }: { r: PvResult }) {
  const rule = r.design.rule;
  const lv = RULE_LEVEL[rule.level];
  return (
    <Panel title="지자체 기준" meta={regionName(r.region)}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={lv.tone}>{lv.label}</Badge>
        {rule.sourceCheck && <Tag tone="warn">근거 확인 필요</Tag>}
      </div>
      {rule.reasons.length > 0 && (
        <ul className="space-y-0.5">
          {rule.reasons.map((x) => (
            <li key={x} className={`${TEXT.body} text-slate-800`}>
              {x}
            </li>
          ))}
        </ul>
      )}
      <dl className={FACTS}>
        <Fact label="구조물 최상단">{rule.topHeightM.toFixed(2)} m</Fact>
        {rule.maxTiltByHeightDeg != null && <Fact label="높이 기준 최대 경사">{fmtDeg(rule.maxTiltByHeightDeg)}</Fact>}
        <SetbackFact sb={rule.residentialSetback} installType={r.design.installType} />
        {rule.compliantAlternative && (
          <Fact label="조례대로 밀착 평행">
            {fmtDeg(rule.compliantAlternative.tiltDeg)} · {fmtH(rule.compliantAlternative.hoursPerDay)}h
          </Fact>
        )}
      </dl>
      {rule.appliedRows.length > 0 && (
        <div className="overflow-x-auto">
          <table className={TABLE}>
            <thead className={THEAD}>
              <tr>
                <Th left>지역</Th>
                <Th>근거 등급</Th>
                <Th left>출처</Th>
                <Th>확인일</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rule.appliedRows.map((x, i) => (
                <tr key={i}>
                  <Td left className="whitespace-nowrap">
                    {ruleWhere(x)}
                  </Td>
                  <Td>{RULE_STATUS_LABEL[x.status] ?? x.status}</Td>
                  <Td left>{x.source}</Td>
                  <Td num className="whitespace-nowrap">
                    {x.checked}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- 7 정오 입사각(5.8)
function NoonCard({ r }: { r: PvResult }) {
  return (
    <Panel title="정오 입사각">
      <div className="overflow-x-auto">
        <table className={TABLE}>
          <thead className={THEAD}>
            <tr>
              <Th left>시기</Th>
              <Th>태양 적위</Th>
              <Th>태양 고도</Th>
              <Th>모듈 입사각</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {r.noon.map((n) => (
              <tr key={n.season}>
                <Td left>{SEASON_LABEL[n.season]}</Td>
                <Td num>{fmtDeg(n.declinationDeg)}</Td>
                <Td num>{fmtDeg(n.sunAltitudeDeg)}</Td>
                <Td num>
                  {n.behindModule || n.incidenceDeg == null ? <span className="font-bold text-amber-800">직달광 없음(모듈 뒷면)</span> : fmtDeg(n.incidenceDeg)}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------- 8 월별 발전시간
function MonthlyCard({ hours, avg }: { hours: number[]; avg: number }) {
  const [table, setTable] = useState(false);
  return (
    <Panel
      title="월별 발전시간"
      meta="h/일 · 월평균 하루"
      action={
        <Btn kind="quiet" size="sm" aria-pressed={table} onClick={() => setTable((v) => !v)}>
          {table ? '그래프로 보기' : '표로 보기'}
        </Btn>
      }
    >
      <MonthBars hours={hours} avg={avg} table={table} />
    </Panel>
  );
}

// ---------------------------------------------------------------- 9 계산 근거
function BasisCard({ r }: { r: PvResult }) {
  const i = r.design.install;
  const acq = r.acquisition != null;
  return (
    <Panel title="계산 근거">
      <dl className={FACTS}>
        <Fact label="판정 지역" sub={`${SOURCE_LABEL[r.region.source]} 기준`}>
          {regionName(r.region)}
        </Fact>
        <Fact label="h_base" sub="정남 15° · 지역 실적">
          {fmtH(r.hBase)} h/일
        </Fact>
        <Fact label="권역" sub="부지 위도에 가까운 대표점 · 시간대별 · 설치 보정 표">
          {BAND_LABEL[r.region.band]}
        </Fact>
        <Fact label="F(β, γ)" sub={`최적 ${fmtDeg(r.optimal.tiltDeg)} ${faceLabel(r.optimal.azimuthDeg)} 대비 ${fmtPct(r.vsOptimal)}`}>
          {r.factor.toFixed(3)}
        </Fact>
        <Fact label="설치 보정 S" sub={sParts(i)}>
          {i.S.toFixed(3)}
        </Fact>
        <Fact label="k" sub={r.input.mode === 'conservative' ? '보수 1/1.125' : '설계 1'}>
          {r.modeFactor.toFixed(3)}
        </Fact>
        <Fact label="LUT 대표점" sub="PVGIS">
          {r.lut.region} ({r.lut.lat.toFixed(2)}°N, {r.lut.lon.toFixed(2)}°E)
        </Fact>
        <Fact label="반사율">
          {albedoLabel(r.design.installType, r.design.albedo)} {r.design.albedo.toFixed(1)}
        </Fact>
      </dl>
      {/* 매입 평가는 머리 숫자가 매입 적용값이라 설계 기준 h 는 여기에만 선다(5.16) — 이름을 앞에 붙인다 */}
      <p className={`${TEXT.body} tabular-nums text-slate-700`}>
        {acq ? '설계 기준 h' : 'h'} = h_base × F × S × k = {fmtH(r.hBase)} × {r.factor.toFixed(3)} × {i.S.toFixed(3)} × {r.modeFactor.toFixed(3)} ={' '}
        <b className="text-slate-900">{fmtH(r.hoursPerDay)} h/일</b>
      </p>
      <p className={TEXT.meta}>월별 값은 연간 S 를 그대로 곱함</p>
      {r.notes.length > 0 && (
        <div className="space-y-1 border-t border-slate-100 pt-3">
          <p className={TEXT.label}>계산 가정</p>
          <ul className="space-y-0.5">
            {r.notes.map((n) => (
              <li key={n} className={`${TEXT.body} text-slate-700`}>
                {n}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- 묶음
export default function YieldResult({ r, busy, onApply, hourly }: { r: PvResult; busy: boolean; onApply: (c: DesignCandidate) => void; hourly: ReactNode }) {
  const a = r.acquisition;
  // 매입 평가는 머리 숫자가 매입 적용값이다 — 월별 모양은 그대로 두고 크기만 그 값에 맞춘다(시간대별도 hAcq 로 맞춘다 · 5.17)
  const scale = a && r.hoursPerDay > 0 ? a.hAcq / r.hoursPerDay : 1;
  const avg = a ? a.hAcq : r.hoursPerDay;
  return (
    <div className="space-y-4" aria-busy={busy}>
      {a ? <AcquisitionCard r={r} busy={busy} /> : <HoursCard r={r} busy={busy} />}
      {!a && <DesignCard r={r} onApply={onApply} />}
      <LayoutCard r={r} />
      <CompareCard r={r} />
      <RuleCard r={r} />
      <NoonCard r={r} />
      <MonthlyCard hours={r.monthlyHours.map((v) => v * scale)} avg={avg} />
      {hourly}
      <BasisCard r={r} />
    </div>
  );
}
