/**
 * 누적 지급 — 지금까지 나간 돈을 지급처마다 영업비 · 시공비로 (한백 2026-12-12 「거래명세서에서 시공비 영업비 각각 누적별로
 * 얼마나 나갔는지도 파악필요」).
 *
 * 그전에는 이 화면에 누적이 없었다 — 월별 지급표의 머리는 ★고른 해★의 두 구분을 합친 한 숫자였고, 배치 표의 합계는 거른
 * 배치의 합이라 지급일 전(가확정 · 확정)까지 섞였다. 셈은 lib/payout-board paidTotalsOf 한 곳이다(나간 것 = 지급일이 지난 줄).
 *
 * 맨 위에 둔다 — 「모두 얼마 나갔나(여기) → 달마다(월별 지급) → 배치 하나하나(아래)」, 큰 것에서 낱낱으로.
 * 금액은 원 단위 그대로다(월별 지급표는 견주는 자리라 줄여 적지만, 여기는 맞춰 보는 자리다).
 *
 * 협력사는 제 것 하나라 지급처 열 · 합계 줄 없이 한 줄이다(저장소가 제 원장만 내려준다). 원장에 없는 구분은 열을 세우지 않고,
 * 구분이 하나면 합계 열도 없다 — 같은 값이 두 열에 선다(화면 규칙 5).
 */
import { PAYOUT_KINDS, type PayoutKind, type PayoutRow } from '@/types/project';
import { paidTotalsOf, type PaidTotal } from '@/lib/payout-board';
import { today } from '@/lib/date';
import { Blank, Empty, Td, Th } from '@/components/ui';
import { won } from '@/lib/format';
import { Frame } from './parts';

const NO_ORG = '받는 곳 미지정';
const amountOf = (t: Omit<PaidTotal, 'org'>, k: PayoutKind) => (k === '영업비' ? t.sales : t.cons);

/** 지급일이 지난 마지막 날 — 오늘의 전날 */
function dayBefore(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
const md = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`;

export default function PaidTotals({
  history, seesAll, now = today(),
}: {
  history: PayoutRow[];
  /** 한백의 눈인가 — 지급처마다 한 줄과 합계 줄. 협력사는 제 것 한 줄이다 */
  seesAll: boolean;
  now?: string;
}) {
  const { rows, total, upcoming } = paidTotalsOf(history, now);
  const kinds = PAYOUT_KINDS.filter((k) => history.some((r) => r.kind === k));
  const sum = kinds.length > 1;
  /* 한백이어도 지급처가 하나면 합계 줄은 그 줄과 같다 */
  const lines: PaidTotal[] = seesAll ? rows : [total];
  const foot = seesAll && rows.length > 1;

  /* 0 은 옅게 — 월별 지급표와 같은 모양이다(받은 돈이 있는 칸이 먼저 읽히게) · 회수로 음수면 노랑(배치 표와 같다) */
  const money = (n: number, strong = false) => (n === 0 ? <span className="text-slate-500">0</span> : (
    <span className={`${strong ? 'font-black' : 'font-bold'} ${n < 0 ? 'text-amber-800' : strong ? 'text-slate-900' : 'text-slate-800'}`}>
      {won(n)}
    </span>
  ));

  return (
    <section aria-label="누적 지급">
      <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-h3 font-black text-slate-900">누적 지급</h2>
        <span className="text-tiny font-bold tabular-nums text-slate-500">
          지급일 {md(dayBefore(now))}까지 · {total.count}건
          {upcoming.count > 0 && ` · 예정 ${won(upcoming.sales + upcoming.cons)}원 별도`}
        </span>
      </div>
      {total.count === 0 ? (
        <Blank>0건</Blank>
      ) : (
        <Frame min={seesAll ? '560px' : '400px'}>
          <thead className="border-b border-slate-100 bg-slate-50 text-tiny font-bold tracking-[0.06em] text-slate-500">
            <tr>
              {seesAll && <Th>지급처</Th>}
              {kinds.map((k) => (
                <Th key={k} money className={k === kinds[0] && seesAll ? 'border-l border-slate-200' : ''}>{k}</Th>
              ))}
              {sum && <Th money>합계</Th>}
              <Th num className="border-l border-slate-200">건수</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((t) => (
              <tr key={t.org ?? ''}>
                {seesAll && (
                  <Td className="text-slate-700">{t.org ?? <Empty kind="miss" label={NO_ORG} />}</Td>
                )}
                {kinds.map((k) => (
                  <Td key={k} money className={`whitespace-nowrap ${k === kinds[0] && seesAll ? 'border-l border-slate-100' : ''}`}>
                    {money(amountOf(t, k))}
                  </Td>
                ))}
                {sum && <Td money className="whitespace-nowrap">{money(t.sales + t.cons, true)}</Td>}
                <Td num className="whitespace-nowrap border-l border-slate-100 text-slate-500">{t.count}건</Td>
              </tr>
            ))}
          </tbody>
          {foot && (
            <tfoot className="border-t-2 border-slate-200 bg-slate-50/60">
              <tr>
                <Td className="text-tiny font-bold tracking-[0.06em] text-slate-500">합계 · {rows.length}곳</Td>
                {kinds.map((k) => (
                  <Td key={k} money className={`whitespace-nowrap text-lead ${k === kinds[0] ? 'border-l border-slate-200' : ''}`}>
                    {money(amountOf(total, k), true)}
                  </Td>
                ))}
                {sum && <Td money className="whitespace-nowrap text-lead">{money(total.sales + total.cons, true)}</Td>}
                <Td num className="whitespace-nowrap border-l border-slate-200 text-slate-500">{total.count}건</Td>
              </tr>
            </tfoot>
          )}
        </Frame>
      )}
    </section>
  );
}
