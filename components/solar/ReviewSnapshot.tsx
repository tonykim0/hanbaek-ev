import Link from 'next/link';
import type { ReactNode } from 'react';
import { Empty, GroupHead, Tag, TEXT } from '@/components/ui';
import { dayOf } from '@/lib/date';
import { areaLabel } from '@/lib/solar/estimate';
import { sameSiteQuery } from '@/lib/solar/parcels';
import { isFullReview, type ReviewCheck } from '@/lib/solar/site-review';
import type { SolarSite } from '@/lib/solar/sites';
import type { Fact, GridView } from '@/lib/solar/types';
import { FACT_FLOW, Facts, Row } from './facts';
import GridDetail from './GridDetail';
import { kwLabel, reviewTone } from './progress-bits';
import { checkStatusOf, FLAGGED } from './ui';

/** 부지 검토로 가는 고리 — 글자 고리(그전에는 ① 맨 밑의 큰 단추라 이 묶음과 떨어져 있었고, 화면에서 가장 큰 단추였다) */
export function ReviewLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="ml-2 text-small font-semibold text-brand-800 underline decoration-brand-300 underline-offset-2 hover:text-brand-900">
      {children}
    </Link>
  );
}

/**
 * 부지 검토에서 넣은 현장 — 그때 검토 화면에 선 것(lib/solar/site-review SiteReview). 검토는 DB 에 안 남아 넣을 때(또는 「SL-… 에 반영」할 때)
 * 적어 둔 것이다 — 지금 다시 보려면 머리의 「다시 검토 →」가 그 주소로 다시 돈다.
 * ★검토 화면에 선 것을 다 그린다★(2026-12-14 사용자 「부지검토 내용이 너무 부실해 부지검토에 나온 내용을 다 알려줘」 — 그전에는 판정 · 용량 ·
 * 항목마다 결론 한 줄과 두 줄로 자른 사실뿐이었다): 판정 · 검토한 필지 · 설치 가능 용량(지붕 면적) · 대장 기준 용량 · 계산 가정, 그리고 항목마다
 * 결론 · 근거 법령(걸린 항목만 — 검토 화면과 같다) · 사실 전부, 계통 연계는 단계별 막대 · 기준 번지 · 같은 동의 다른 선로(GridDetail — 검토 화면의
 * 그 부품 그대로). 지도(항공사진 · 패널 배치)만 없다.
 * 값 줄은 상세의 한 틀이다(./facts — 이름 칸 13rem). 상태는 걸리는 것만 꼬리표다(조건부 · 미달 · 불가 · 확인 못함 · 해당없음).
 * 그전 모양(v 없음 — 12-11 전은 항목도 없다)은 받은 칸만 그리고 곁글에 「요약만 저장됨」 — 「다시 검토 →」에서 반영하면 다 선다.
 */
export default function ReviewSnapshot({ site, href }: { site: SolarSite; href: string }) {
  const r = site.review!;
  const full = isFullReview(r);
  // 검토한 필지(지번) — 머리말의 주소와 같은 글이면(여러 필지는 지번을 늘어놓은 한 줄이 곧 주소다) 다시 적지 않는다(화면 규칙 5)
  const parcels = r.parcels && !sameSiteQuery(r.parcels, site.address) ? r.parcels : null;
  const areaName = site.kind === 'roof' ? '지붕 면적' : '면적';
  return (
    <div>
      <GroupHead title="부지 검토" meta={`${dayOf(new Date(r.checkedAt))} 검토${full ? '' : ' · 요약만 저장됨'}`}>
        <ReviewLink href={href}>다시 검토 →</ReviewLink>
      </GroupHead>
      <div className="mt-1">
        <Facts>
          <Row label="판정" flow>
            <Tag size="value" tone={reviewTone(r.verdict)}>
              {r.verdict}
            </Tag>
            {r.because.length > 0 && <span className="ml-2">{r.because.join(' · ')}</span>}
          </Row>
          {parcels && (
            <Row label="검토한 필지" flow>
              {parcels}
            </Row>
          )}
          <Row label="설치 가능 용량" flow>
            {r.capacityKw !== null ? <b className="font-bold tabular-nums">{kwLabel(r.capacityKw)}</b> : <Empty kind="wait" />}
            <Meta parts={[r.basis, r.areaM2 !== null && `${areaName} ${areaLabel(r.areaM2)}`]} />
          </Row>
          {r.register && (
            <Row label={r.register.label} flow>
              <b className="font-bold tabular-nums">{kwLabel(r.register.capacityKw)}</b>
              <Meta parts={[r.register.areaM2 !== null && `${areaName} ${areaLabel(r.register.areaM2)}`, r.register.note]} />
            </Row>
          )}
          {r.assumptions && r.assumptions.length > 0 && (
            <Row label="계산 가정">
              <div className={`${FACT_FLOW} w-full`}>
                <FactList facts={r.assumptions} />
              </div>
            </Row>
          )}
          {r.checks.length === 0 ? (
            <Row label="계통" flow>
              {r.grid ?? <Empty kind="wait" />}
            </Row>
          ) : (
            r.checks.map((c, i) => <CheckLine key={`${c.key}-${i}`} check={c} grid={c.key === 'grid' ? (r.gridView ?? null) : null} />)
          )}
        </Facts>
      </div>
    </div>
  );
}

/** 값 뒤의 곁글 — 근거 · 넓이 */
function Meta({ parts }: { parts: (string | null | false | undefined)[] }) {
  const text = parts.filter(Boolean).join(' · ');
  return text ? <span className={`ml-2 break-keep ${TEXT.meta}`}>{text}</span> : null;
}

/** 검토 항목 한 줄 — 검토 화면의 항목과 같은 차례: 결론 · 상태 → 근거 법령(걸렸을 때) → 계통 표(계통 연계) → 사실 */
function CheckLine({ check: c, grid }: { check: ReviewCheck; grid: GridView | null }) {
  const st = c.status === 'ok' ? null : checkStatusOf(c.status);
  return (
    <Row label={c.title}>
      <div className={`${FACT_FLOW} w-full`}>
        <p className="break-keep">
          {c.summary || <Empty kind="wait" />}
          {st && (
            <span className="ml-2 align-middle">
              <Tag tone={st.tone}>{st.label}</Tag>
            </span>
          )}
        </p>
        {c.law && FLAGGED.has(c.status) && <p className={`mt-0.5 break-keep ${TEXT.meta}`}>근거 {c.law}</p>}
        {grid && <GridDetail grid={grid} summary={c.summary} />}
        {c.facts.length > 0 && <FactList facts={c.facts} className={grid ? 'mt-3' : 'mt-1'} />}
      </div>
    </Row>
  );
}

/** 사실 · 가정 목록 — 이름 | 값(검토 화면과 같은 두 칸 · 자르지 않는다) */
function FactList({ facts, className = '' }: { facts: readonly Fact[]; className?: string }) {
  return (
    <dl className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 ${className}`}>
      {facts.map((f, i) => (
        <div key={`${f.label}-${i}`} className="contents">
          <dt className="text-slate-500">{f.label}</dt>
          <dd className="break-keep">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}
