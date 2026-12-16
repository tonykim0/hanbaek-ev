'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Badge, Btn, BtnLink, Err } from '@/components/ui';
import { AREA_PER_KW, LAYOUT, MODULE, TILT_DEG } from '@/lib/solar/assumptions';
import { withCapacity } from '@/lib/solar/capacity-checks';
import { areaLabel, estimateCapacity, roofBasisOf, roofBasisParts } from '@/lib/solar/estimate';
import { REVIEW_V, type SiteReview } from '@/lib/solar/site-review';
import type { SiteKind } from '@/lib/solar/sites';
import type { Check, Estimate, GridView, Level, Report, Verdict } from '@/lib/solar/types';
import { LEVEL_LABEL } from '@/lib/solar/verdict';
import { sameSiteQuery, siteQueryOf, traceKeyOf } from '@/lib/solar/parcels';
import GridDetail from './GridDetail';
import SourceRetry from './SourceRetry';
import ParcelBar from './ParcelBar';
import QuickAdd, { AddedLink, type Added } from './QuickAdd';
import SiteMap from './SiteMap';
import { FLAGGED, LEVEL_TONE, PANEL, StatusPill, TEXT } from './ui';
import { useGroundZones } from './useGroundZones';
import { useRoofPlan } from './useRoofPlan';

/** 판정 밑 한 줄의 머리 — 판정을 정한 항목이 무엇을 뜻하나 */
const BECAUSE: Record<Level, string> = {
  ok: '',
  conditional: '확인할 것',
  hard: '미달',
  banned: '막는 것',
};

/**
 * 결과 — 판 셋을 위에서 아래로: ① 결과(장소 · 판정 · 용량 · 계산 가정) ② 지도(배치) ③ 검토 항목. 부지 검토만 한다 — 제안서는
 * 「제안서 생성」 화면에서 짓는다(한백 2026-11-08 「부지검토는 부지검토용으로만 제안서생성은 제안서 생성용으로만」). 결과 머리의 고리가 그리로 간다.
 * 답(판정과 용량)이 맨 위에 한 판으로 서고, 그 근거가 밑으로 간다. 같은 값은 한 자리에만 둔다 —
 * 용량은 결과 판, 계통 사정 문장은 검토 항목(판정 밑에는 항목 이름만).
 */
export default function ReportView({
  report,
  mapKey,
  canRegister = false,
  orgs,
  canPropose = false,
  busy = false,
  onParcels,
  target = null,
}: {
  report: Report;
  mapKey: string | null;
  /**
   * 현장 상세의 「다시 검토 →」가 데려온 현장(?site=) — 같은 부지 · 같은 형태를 검토하면 「상담 접수」 대신 「SL-… 에 반영」이 선다(2026-12-11).
   * 그 현장의 상담 값을 고치는 사람에게만 온다(page 가 가린다 · 저장소가 한 번 더 본다)
   */
  target?: ReviewTarget | null;
  /** 결과에 「상담 접수」를 세우는가 — 상담 접수를 하는 계정(한백 관리자 · 태양광 참여 협력사) */
  canRegister?: boolean;
  /** 한백 관리자에게만 — 넣을 때 고를 담당 협력사(태양광 참여 협력사의 소속) */
  orgs?: readonly string[];
  /** 지붕형 결과에 「이 부지로 제안서 만들기」를 세우는가 — 한백의 눈(관리자 · 열람 전용). 사업자 자료라 협력사에게는 없다 */
  canPropose?: boolean;
  /** 다른 검토가 도는 중 — 필지 더하기 · 빼기를 막는다 */
  busy?: boolean;
  /** 필지를 더하고 빼서 다시 불러온다(ParcelBar) — 못 하면 그 까닭 */
  onParcels?: (q: string) => Promise<string | null>;
}) {
  // 지붕형은 지도에서 고른 지붕의 패널 장수가 용량이다 — 고를 때마다 용량·계통·허가·종합 판정을 다시 센다
  const plan = useRoofPlan(report.mode === 'roof' ? report.map : null);
  // 지상형은 지도에 그려 확정한 구역의 넓이가 용량이다 — 구역이 없으면 필지 면적으로 센다
  const ground = useGroundZones(report.mode === 'ground' && report.map ? report.map.point.lat : null);
  const byLayout = plan?.basis === 'layout';
  const zoneCount = ground?.zones.length ?? 0;
  const zonesArea = ground?.area ?? 0;
  const carport = ground?.use === 'carport';
  const zonePanels = ground?.count ?? 0;
  const byZones = zoneCount > 0;
  const capacityKw = byLayout
    ? Math.round(plan.kw * 10) / 10
    : byZones
      ? (ground?.capacityKw ?? 0)
      : (report.estimate?.capacityKw ?? null);
  const estimate = useMemo(
    () =>
      byLayout
        ? estimateCapacity({
            capacityKw: capacityKw ?? 0,
            capacityNote: `지도 배치 — ${MODULE.watt}W 모듈(${MODULE.lengthM} × ${MODULE.widthM}m) ${plan.count.toLocaleString()}장, ${
              plan.style === 'flush'
                ? '지붕면 부착형'
                : `경사고정형 ${TILT_DEG.roof}° · 동지 ${12 - LAYOUT.shadeHours}~${12 + LAYOUT.shadeHours}시 그림자 간격 · ${LAYOUT.aisleEvery}장마다 통로 ${LAYOUT.aisleM}m`
            }, 지붕 가장자리 ${LAYOUT.setbackM}m · 채광창·설비는 모름`,
            usableArea: plan.area,
          })
        : byZones
          ? estimateCapacity({
              capacityKw: capacityKw ?? 0,
              capacityNote: carport
                ? `주차장 캐노피 — 설치면적 ${zoneCount}곳(${Math.round(zonesArea).toLocaleString()}㎡)을 캐노피 지붕으로 보고 ${MODULE.watt}W 모듈 ${zonePanels.toLocaleString()}장을 빈틈없이(낮은 경사 한 면이라 줄 간격 없음) · 주차면 1면(2.5 × 5m)에 약 ${(((capacityKw ?? 0) / Math.max(zonesArea, 1)) * 12.5).toFixed(1)}kW`
                : `땅에 세움 — 설치면적 ${zoneCount}곳 · 넓이 합 ${Math.round(zonesArea).toLocaleString()}㎡ · 땅 ${AREA_PER_KW.ground}㎡ 당 1kW`,
              usableArea: zonesArea,
            })
          : report.estimate,
    [byLayout, byZones, capacityKw, plan?.count, plan?.style, plan?.area, zoneCount, zonesArea, carport, zonePanels, report],
  );
  const { checks, verdict, grid } = useMemo(
    () =>
      byLayout || byZones
        ? withCapacity(report, capacityKw, byZones ? { m2: zonesArea, basis: `설치면적 ${zoneCount}곳` } : undefined)
        : report,
    [byLayout, byZones, capacityKw, zonesArea, zoneCount, report],
  );
  const basis = byLayout
    ? `AI 지붕 배치 · 패널 ${plan.count.toLocaleString()}장`
    : byZones
      ? carport
        ? `주차장 캐노피 · 설치면적 ${zoneCount}곳 · 패널 ${zonePanels.toLocaleString()}장`
        : `땅에 세움 · 설치면적 ${zoneCount}곳 · ${Math.round(zonesArea).toLocaleString()}㎡`
      : report.mode === 'roof'
        ? roofBasisOf(report.roofArea) // 대장을 못 받았으면 「건축물대장 못 받음 — 건물 윤곽 기준」(2026-12-07)
        : '땅 면적 기준';
  /*
   * 건축물대장 면적으로 센 용량 — AI 지붕 배치가 용량을 정한 뒤에도 따로 세운다(한백 2026-11-04 「건축물대장 면적상
   * 가능용량도 따로 적어줘」). 배치 전에는 그 값이 곧 설치 가능 용량이라 두 번 적지 않는다(화면 규칙 5).
   */
  const register = byLayout && report.estimate ? report.estimate : null;

  return (
    <section className="mt-6 space-y-4">
      <Summary
        report={report}
        verdict={verdict}
        checks={checks}
        estimate={estimate}
        basis={basis}
        register={register}
        grid={grid}
        canRegister={canRegister}
        orgs={orgs}
        canPropose={canPropose && report.mode === 'roof'}
        busy={busy}
        onParcels={onParcels}
        target={target}
      />

      {/* 검토마다 새로 그린다 — 앞 결과의 도형이 남지 않게 */}
      {report.map && (
        <SiteMap
          key={report.checkedAt}
          data={report.map}
          appKey={mapKey}
          plan={plan}
          ground={ground}
          pnu={report.mode === 'roof' ? traceKeyOf(report.place.parcels.map((x) => x.pnu)) : null}
        />
      )}

      <div className={PANEL}>
        <h2 className={`border-b border-slate-100 px-5 py-3 ${TEXT.head}`}>검토 항목 {checks.length}개</h2>
        <ul className="divide-y divide-slate-100">
          {checks.map((c) => (
            <CheckRow
              key={c.key}
              check={c}
              grid={c.key === 'grid' ? grid : null}
              busy={busy}
              onRetry={
                // 한전 · 건축물대장에 물었는데 못 받았다(필지는 있다) — 그 칸에서 다시 묻는다
                report.place.pnu && onParcels && ((c.key === 'grid' && report.grid === null) || (c.key === 'roof' && report.roofArea === 'failed'))
                  ? () => onParcels(siteQueryOf(report.place))
                  : null
              }
            />
          ))}
        </ul>
      </div>
    </section>
  );
}

/** ① 결과 판 — 어디 · 되나 · 얼마나. 판정을 정한 항목은 이름만 적고 누르면 그 항목으로 간다 */
function Summary({
  report,
  verdict,
  checks,
  estimate,
  basis,
  register,
  grid,
  canRegister,
  orgs,
  canPropose,
  busy,
  onParcels,
  target,
}: {
  report: Report;
  verdict: Verdict;
  checks: Check[];
  estimate: Estimate | null;
  basis: string;
  /** AI 지붕 배치로 용량을 정했을 때만 — 건축물대장 면적으로 센 용량(견줘 보는 값) */
  register: Estimate | null;
  /** 계통 칸의 본문(지금 용량으로 다시 센 것) — 현장에 적어 두는 검토 모습에 싣는다 */
  grid: GridView | null;
  canRegister: boolean;
  orgs?: readonly string[];
  /** 「이 부지로 제안서 만들기」 — 지붕형 · 한백의 눈 */
  canPropose: boolean;
  busy: boolean;
  onParcels?: (q: string) => Promise<string | null>;
  target: ReviewTarget | null;
}) {
  const { place } = report;
  // 다음 화면으로 들고 가는 주소 — 여러 필지면 지번을 늘어놓은 한 줄(lib/solar/parcels — 받는 쪽이 다시 필지마다 나눈다)
  const address = siteQueryOf(place);
  // 데려온 현장과 같은 부지 · 같은 형태를 검토했나 — 아니면(다른 주소를 찾았거나 필지를 더했다) 평소처럼 상담 접수다
  const forTarget = target && target.kind === report.mode && [address, place.query].some((a) => sameSiteQuery(a, target.address)) ? target : null;
  const tone = LEVEL_TONE[verdict.level];
  // 자료를 못 받아 조건부가 된 판정은 「확인 못한 것」 — 사유가 다르다
  const head = verdict.level === 'conditional' && verdict.because.every((c) => c.status === 'unknown') ? '확인 못한 것' : BECAUSE[verdict.level];
  const judged = checks.filter((c) => c.status !== 'skip').length;
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<Added | null>(null);
  // 견줘 보는 용량 칸의 이름 · 까닭 — 대장을 못 받았으면 「건물 윤곽 기준」(estimate roofBasisParts)
  const registerName = roofBasisParts(report.roofArea);
  const registerNote = [registerName.why, `건축면적 ${AREA_PER_KW.roof}㎡당 1kW`].filter(Boolean).join(' · ');
  /*
   * 넣을 때 들고 가는 검토 모습 — 화면에 보이는 그대로(지도에서 지붕 · 설치면적을 고르면 용량 · 판정이 따라 바뀐다). ★이 화면에 선 것을 다★
   * (2026-12-14 사용자 「부지검토 내용이 너무 부실해 부지검토에 나온 내용을 다 알려줘」 — lib/solar/site-review v 2): 항목마다 근거 법령 · 사실
   * 전부 · 해당없음 항목, 계통의 단계별 막대, 대장 기준 용량, 계산 가정, 필지. 지도만 안 싣는다(현장 상세의 「다시 검토 →」가 다시 그린다).
   */
  const review: SiteReview = {
    v: REVIEW_V,
    verdict: LEVEL_LABEL[verdict.level],
    because: verdict.because.map((c) => c.title),
    capacityKw: estimate?.capacityKw ?? null,
    basis: estimate ? basis : null,
    areaM2: estimate ? Math.round(estimate.usableArea) : null,
    grid: checks.find((c) => c.key === 'grid')?.summary ?? null,
    checks: checks.map((c) => ({ key: c.key, title: c.title, status: c.status, summary: c.summary, facts: c.facts ?? [], ...(c.law ? { law: c.law } : {}) })),
    parcels: siteQueryOf({ ...place, roadAddress: null }),
    register: register
      ? { label: registerName.name, capacityKw: register.capacityKw, areaM2: Math.round(register.usableArea), note: registerNote }
      : null,
    assumptions: estimate?.assumptions ?? [],
    gridView: grid,
    checkedAt: report.checkedAt,
  };

  return (
    <div className={`${PANEL} p-5`}>
      {/* 검색창이 둘이라(지붕형 · 지상형) 어느 쪽 검토인지 이름 앞에 단다 — 동글면 상태(누르지 않는다) */}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h2 className={`flex flex-wrap items-center gap-2 ${TEXT.place}`}>
          <Badge>{report.mode === 'roof' ? '지붕형' : '지상형'}</Badge>
          {place.buildingName ?? place.roadAddress ?? place.query}
        </h2>
        {/*
         * 다음 걸음 — 검토한 부지를 그대로 상담 접수(실사관리의 첫 칸) · 제안서 생성으로. 상담 접수는 이 자리에서만 한다(2026-12-09
         * 한백 「상담접수 하는 것도 부지검토로 넘겨서」 — 따로 있던 접수 폼은 걷었다). 접수한 뒤에는 그 현장으로 가는 고리가 단추 자리에 선다.
         */}
        {(canRegister || canPropose || forTarget) && (
          <div className="flex flex-wrap items-center gap-2">
            {forTarget && <ApplyReview siteId={forTarget.id} review={review} />}
            {canRegister &&
              !forTarget &&
              (added ? (
                <>
                  <AddedLink added={added} />
                  {/* 이미 진행 중인 부지 — 그 현장에 지금 검토를 반영할 수 있다(손이 없으면 저장소가 그 까닭으로 막는다) */}
                  {added.existing && <ApplyReview siteId={added.id} review={review} />}
                </>
              ) : (
                !adding && (
                  <Btn kind="side" size="sm" onClick={() => setAdding(true)}>
                    상담 접수
                  </Btn>
                )
              ))}
            {canPropose && (
              <BtnLink kind="side" size="sm" href={`/solar/proposals?${new URLSearchParams({ q: address })}`}>
                이 부지로 제안서 만들기
              </BtnLink>
            )}
          </div>
        )}
      </div>
      {/* 도로명(대표 필지) · 지번 — 지번 자리는 필지를 더하고 빼는 자리다(여러 필지면 필지마다 칩) */}
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        {/* 도로명이 이미 제목이면(건물명 없음) 다시 적지 않는다(화면 규칙 5) */}
        {place.buildingName && place.roadAddress && <span className={TEXT.label}>{place.roadAddress} ·</span>}
        {onParcels ? (
          <ParcelBar place={place} busy={busy} onChange={onParcels} />
        ) : (
          <span className={TEXT.label}>{siteQueryOf({ ...place, roadAddress: null })}</span>
        )}
      </div>

      {/* 상담 접수 — 제목 · 주소 바로 밑(무엇을 접수하는지 위에 보인다) */}
      {canRegister && adding && !added && (
        <QuickAdd
          initialName={place.buildingName ?? place.roadAddress ?? place.query}
          address={address}
          kind={report.mode}
          review={review}
          orgs={orgs}
          onDone={(a) => {
            setAdded(a);
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      )}

      <div className="mt-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 border-t border-slate-100 pt-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2">
            <span className={`h-3 w-3 shrink-0 rounded-full ${tone.dot}`} />
            <span className={`text-h2 font-black ${tone.text}`}>{LEVEL_LABEL[verdict.level]}</span>
          </p>
          <p className={`mt-1 ${TEXT.body}`}>
            {verdict.because.length ? (
              <>
                {head} —{' '}
                {verdict.because.map((c, i) => (
                  <span key={c.key}>
                    {i > 0 && ' · '}
                    <a href={`#check-${c.key}`} className="font-semibold text-slate-900 underline decoration-slate-300 underline-offset-2 hover:decoration-slate-900">
                      {c.title}
                    </a>
                  </span>
                ))}
              </>
            ) : (
              `검토 항목 ${judged}개 모두 통과`
            )}
          </p>
        </div>
        {/*
         * 지붕형은 용량마다 그 용량을 낸 지붕 면적을 값 밑에 적는다(한백 2026-11-04 「건축물대장 면적 기준이랑 AI로 지붕찾기로
         * 했을 때 지붕면적도 같이」) — AI 배치면 고른 지붕의 넓이 합(지도에서 지붕을 빼고 넣으면 같이 바뀐다), 아니면
         * 건축물대장 건축면적. 지상형은 근거 줄이 넓이를 말한다.
         */}
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          <Num
            label="설치 가능 용량"
            value={estimate ? `${estimate.capacityKw.toLocaleString()} kW` : '—'}
            roofArea={report.mode === 'roof' && estimate ? estimate.usableArea : undefined}
            sub={estimate ? basis : undefined}
          />
          {/* 연 발전량은 걷었다(한백 2026-11-08 「부지검토랑 제안서 생성결과에 연 발전량은 필요없어」) — 견줘 보는 값이 곁에 선다 */}
          {/* 대장을 못 받았으면 이름이 「건물 윤곽 기준」이고 그 까닭이 밑 줄 앞에 선다(estimate roofBasisParts) */}
          {register && (
            <Num label={registerName.name} value={`${register.capacityKw.toLocaleString()} kW`} roofArea={register.usableArea} sub={registerNote} />
          )}
        </dl>
      </div>

      {estimate && (
        <details className="mt-4 border-t border-slate-100 pt-3">
          <summary className={`cursor-pointer ${TEXT.label}`}>계산 가정</summary>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            {estimate.assumptions.map((a) => (
              <div key={a.label} className="contents">
                <dt className={TEXT.label}>{a.label}</dt>
                <dd className={TEXT.body}>{a.value}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </div>
  );
}

/** 부지 검토를 반영할 현장 — 번호 · 주소 · 설치 형태 */
export type ReviewTarget = { id: string; address: string; kind: SiteKind };

/**
 * 부지 검토 반영 — 지금 보이는 검토(판정 · 용량 · 계통 표 · 검토 항목 — 지도 빼고 다)를 그 현장에 적는다. 예상 용량도 이 검토의 설치 가능 용량으로
 * 바뀐다(보드 카드의 용량 — 2026-12-11 「부지검토하면서 나오는 설치가능용량이 실사관리에 떠야하는데」). 반영한 뒤에는 그 현장으로 가는 고리가
 * 단추 자리에 선다(화면 규칙 9). 지도에서 지붕을 고르면 용량이 바뀌므로 누르는 순간의 값을 보낸다.
 */
function ApplyReview({ siteId, review }: { siteId: string; review: SiteReview }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (done) {
    return (
      <Link href={`/solar/sites/${siteId}`} className="text-small font-bold text-brand-800 underline decoration-brand-300 underline-offset-2">
        {siteId} 에 반영함 — 보기 →
      </Link>
    );
  }
  async function apply() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/solar/sites/${encodeURIComponent(siteId)}/review`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ review }),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        setError(b.error ?? '반영하지 못했습니다.');
        return;
      }
      setDone(true);
    } catch {
      setError('네트워크 오류입니다. 다시 시도해주세요.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Btn kind="side" size="sm" busy={busy} busyLabel="반영 중…" onClick={() => void apply()}>
        {siteId} 에 반영{review.capacityKw ? ` · ${review.capacityKw.toLocaleString('ko-KR')}kW` : ''}
      </Btn>
      <Err>{error}</Err>
    </>
  );
}

/** 큰 숫자 한 칸 — 이름 · 값 · (지붕형 용량이면) 그 지붕 면적 · 근거 한 줄 */
function Num({ label, value, roofArea, sub }: { label: string; value: string; roofArea?: number; sub?: string }) {
  return (
    <div>
      <dt className={TEXT.numLabel}>{label}</dt>
      <dd className={`mt-0.5 ${TEXT.num}`}>{value}</dd>
      {roofArea !== undefined && (
        <dd className={`mt-0.5 tabular-nums ${TEXT.body}`}>
          <span className={TEXT.label}>지붕 면적</span> <span className="font-semibold">{areaLabel(roofArea)}</span>
        </dd>
      )}
      {/* 밑 줄이 없는 칸도 자리를 지켜 두 숫자의 높이가 맞는다 */}
      <dd className={`${TEXT.meta} tabular-nums`}>{sub ?? ' '}</dd>
    </div>
  );
}

/** ③ 검토 항목 한 줄 — 이름 · 상태 · 결론 한 줄 · (걸렸으면) 근거 · 사실 */
function CheckRow({
  check,
  grid,
  busy = false,
  onRetry = null,
}: {
  check: Check;
  grid: GridView | null;
  busy?: boolean;
  /** 한전 여유용량을 못 받은 계통 칸 · 건축물대장을 못 받은 건물 칸 — 「다시 받기」 */
  onRetry?: (() => Promise<string | null>) | null;
}) {
  return (
    <li id={`check-${check.key}`} className="scroll-mt-4 px-5 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className={TEXT.item}>{check.title}</h3>
          <p className={`mt-0.5 ${TEXT.body}`}>{check.summary}</p>
          {check.law && FLAGGED.has(check.status) && <p className={`mt-0.5 ${TEXT.meta}`}>근거 {check.law}</p>}
        </div>
        <StatusPill status={check.status} />
      </div>
      {grid && <GridDetail grid={grid} summary={check.summary} />}
      {onRetry && <SourceRetry busy={busy} onRetry={onRetry} />}
      {check.facts && check.facts.length > 0 && (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
          {check.facts.map((f) => (
            <div key={f.label} className="contents">
              <dt className={TEXT.label}>{f.label}</dt>
              <dd className={TEXT.body}>{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}
