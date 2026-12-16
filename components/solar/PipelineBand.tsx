/**
 * 보드 머리의 숫자 띠 — 실사관리는 영업 파이프라인(영업 중 · 계약 체결 · 챙길 것), 시공관리는 시공 중 · 상업운전 (2026-12-16 사용자 「지금
 * 파이프라인 총 용량이 표시되는걸 오른쪽 구석에 박아놓으니 잘 안보여. 중요한건 영업 파이프라인이 지속되고 이걸 클로징 하는게 일단 실사관리에서의
 * 목적이야」 → 「응」). 그전에는 제목 줄 오른쪽 끝의 한 줄(「파이프라인 잠재물량」 — 영업과 시공을 한 수로 더했다)이었다.
 *
 * 셈은 lib/solar/pipeline 한 곳이다(salesBandOf · buildBandOf). 협력사에게는 그가 보는 현장만의 수다(목록이 이미 걸렀다).
 * ★보류의 현장 수는 띠에 적지 않는다★ — 보드 위의 「보류 N」 고르기가 말한다(같은 값을 두 번 적지 않는다 · 화면 규칙 5). 띠는 보류의 용량
 * (영업 중에서 뺀 것)과 재접촉일이 지난 수만 말한다. 0 은 회색 「0곳」(세었고 없다 · 규칙 10), 있으면 빨강(날이 지남) · 노랑(조용).
 * 훅이 없어 서버 화면이 그대로 그린다. 상자 한 겹 · 칸 사이는 얇은 선(규칙 1).
 */
import type { ReactNode } from 'react';
import { TEXT } from '@/components/ui';
import { QUIET_DAYS, type BuildBand, type KwSum, type SalesBand } from '@/lib/solar/pipeline';
import { kwLabel } from './progress-labels';

const BAND = 'mb-4 grid divide-y divide-slate-100 rounded-panel border border-slate-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0';

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0 px-4 py-3">
      <h2 className={TEXT.group}>{title}</h2>
      <div className="mt-1">{children}</div>
    </div>
  );
}

/** 큰 용량 — 「12,340 kW」 */
function Big({ sum }: { sum: KwSum }) {
  return <p className="text-h1 font-black tabular-nums text-slate-900">{kwLabel(sum.kw)}</p>;
}

/** 곳 수 · 용량 미정 — 미정은 노랑(넣어야 하는데 안 넣은 값) */
function Count({ sum, children }: { sum: KwSum; children?: ReactNode }) {
  return (
    <p className="mt-0.5 text-small font-semibold text-slate-500">
      <span className="tabular-nums">{sum.count}</span>곳
      {sum.unknown > 0 && (
        <>
          <span aria-hidden> · </span>
          <span className="font-bold text-amber-700">
            용량 미정 <span className="tabular-nums">{sum.unknown}</span>곳
          </span>
        </>
      )}
      {children}
    </p>
  );
}

const Dot = () => <span aria-hidden> · </span>;

/** 챙길 것 한 줄 — 이름 · 수(있으면 그 색) */
function Watch({ label, n, tone }: { label: string; n: number; tone: 'stop' | 'warn' }) {
  const color = n === 0 ? 'text-slate-500' : tone === 'stop' ? 'text-red-700' : 'text-amber-700';
  return (
    <li className="flex items-baseline justify-between gap-3">
      <span className="text-small font-semibold text-slate-700">{label}</span>
      <span className={`text-lead font-black tabular-nums ${color}`}>
        {n}
        <span className="ml-0.5 text-small font-bold">곳</span>
      </span>
    </li>
  );
}

export function SalesBandView({ band, year }: { band: SalesBand; year: string }) {
  return (
    <section aria-label="영업 파이프라인" className={BAND}>
      <Block title="영업 중">
        <Big sum={band.sales} />
        <Count sum={band.sales}>
          {band.held.count > 0 && (
            <>
              <Dot />
              보류 <span className="tabular-nums">{kwLabel(band.held.kw)}</span> 별도
            </>
          )}
        </Count>
      </Block>
      <Block title={`계약 체결 · ${year.slice(2)}년`}>
        <Big sum={band.wonYear} />
        <Count sum={band.wonYear}>
          <Dot />
          이번 달 <span className="tabular-nums">{kwLabel(band.wonMonth.kw)}</span> · <span className="tabular-nums">{band.wonMonth.count}</span>곳
        </Count>
      </Block>
      <Block title="챙길 것">
        <ul className="mt-1 grid gap-1">
          <Watch label="확인일 지남" n={band.late} tone="stop" />
          <Watch label={`${QUIET_DAYS}일 넘게 조용`} n={band.quiet} tone="warn" />
          <Watch label="보류 · 재접촉일 지남" n={band.holdDue} tone="stop" />
        </ul>
      </Block>
    </section>
  );
}

export function BuildBandView({ band, year }: { band: BuildBand; year: string }) {
  return (
    <section aria-label="시공 현황" className={BAND}>
      <Block title="시공 중">
        <Big sum={band.building} />
        <Count sum={band.building} />
      </Block>
      <Block title={`상업운전 · ${year.slice(2)}년`}>
        <Big sum={band.runYear} />
        <Count sum={band.runYear} />
      </Block>
      <Block title="상업운전 · 모두">
        <Big sum={band.runAll} />
        <Count sum={band.runAll} />
      </Block>
    </section>
  );
}
