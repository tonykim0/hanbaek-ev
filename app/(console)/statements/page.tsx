import { getRepository } from '@/lib/data';
import { actorOf, getSessionUser, viewerOf } from '@/lib/auth/session';
import { isHanbaek, seesPay } from '@/lib/roles';
import { redirect } from 'next/navigation';
import { thisMonth as seoulMonth } from '@/lib/date';
import PayChart, { type MonthBar } from '@/components/settlement/PayChart';
import StatementsBoard from '@/components/settlement/StatementsBoard';
import PaidTotals from '@/components/settlement/PaidTotals';

export const metadata = { title: '협력사 거래명세서' };
export const dynamic = 'force-dynamic';

/**
 * 협력사 거래명세서 — 배치 목록과 상태(가확정 → 확정 → 지급완료).
 *
 * 가확정은 협력사 지급관리 표에서 체크로 만든다(한백 확인 2026-08-24 — 전 현장
 * 현황을 보며 추리는 자리가 그쪽이다). 여기는 만들어진 배치를 따라간다: 협력사가
 * 가확정 합계로 세금계산서를 발행하고(1~2일 회전 — 할 일에 뜬다), 계산서가 오면
 * 배치 줄에서 바로 첨부·확정한다. 명세서(상세)는 검토·인쇄·예외 처리(빼기·지급일
 * 변경·해제)의 자리다.
 *
 * ★협력사도 본다★ — 자기 배치만 내려오므로(저장소가 가른다) 「이번 달 가확정분 =
 * 발행할 계산서」와 확정분을 여기서 눈으로 확인한다. 확정 배지는 listBatchFinals 에서
 * 나온다(협력사는 자기 것만). 협력사가 누르는 것은 없다 — 확정도 첨부도 한백의 일이다.
 *
 * ★지급 내역(/payments)이 여기로 합쳐졌다 (한백 2026-08-28).★ 두 화면이 같은 원장을
 * 각자 읽고 있었다 — 같은 줄을 한쪽은 「나간 지급 4.68억」으로, 한쪽은 「확정 누락 17건」
 * 으로 불렀다(같은 값을 두 곳에 두지 않는다, 화면 규칙 5). 월별 그래프만 맨 위로 올린다:
 * 「달마다 얼마 나갔나(위) → 그 배치를 확정했나(아래)」가 한 화면의 한 흐름이 된다.
 * 줄 단위 명세(어느 현장 몫인가)는 명세서 장이 그대로 갖고 있다.
 *
 * ★그 위에 누적 지급★ (한백 2026-12-12) — 지금까지 나간 돈을 지급처마다 영업비 · 시공비로(components/settlement/PaidTotals).
 */
export default async function StatementsPage() {
  const session = await getSessionUser();
  if (!session) redirect('/login?next=/statements');
  // 「정산 안 보기」 계정(users.hide_pay)에게는 이 화면이 없다 — 지급은 같은 소속의 턴키 계정이 맡는다(lib/roles seesPay)
  if (!seesPay(session)) redirect('/projects');

  const seesAll = isHanbaek(session.role);
  const [{ history }, finals, invoices] = await Promise.all([
    getRepository().listPayoutOverview(viewerOf(session)),
    // 가확정/확정 배지의 정본 — 협력사는 자기 지급처 것만 받는다
    getRepository().listBatchFinals(actorOf(session)),
    /*
     * 계산서 — 한백은 전부, ★협력사는 자기 지급처 것만★ (저장소가 가른다, 2026-08-30).
     * 협력사가 직접 올리게 되면서 자기가 올린 것을 화면에서 봐야 한다.
     */
    getRepository().listTaxInvoices(actorOf(session)),
  ]);

  /*
   * 지급이 있는 달만 접어 넘긴다 — 빈 달을 여기서 채우지 않는다.
   * 그래프가 고른 해의 1~12월을 스스로 세우므로(PayChart), 없는 달은 거기서 0원이 된다.
   * 예전에는 여기서 첫 지급 달부터 이번 달까지 이어 붙이고 24개월로 잘랐다 — 해를 고르게
   * 되면서 그 자름이 오히려 지난 해를 못 보게 막았다.
   */
  const thisMonth = seoulMonth();
  const barBy = new Map<string, MonthBar>();
  for (const r of history) {
    const key = r.paidAt.slice(0, 7);
    const bar = barBy.get(key) ?? { month: key, sales: 0, cons: 0, has: true, count: 0 };
    if (r.kind === '영업비') bar.sales += r.amount;
    else bar.cons += r.amount;
    bar.count += 1;
    barBy.set(key, bar);
  }
  const series = [...barBy.values()].sort((a, b) => a.month.localeCompare(b.month));

  return (
    <div className="flex flex-col gap-6">
      {/*
        ★지급 합계를 머리말에 두지 않는다 (한백 지적 2026-08-31 「하나만해」).★ 바로 아래
        월별 지급의 연도 옆에 같은 값이 또 있었다 — 지급이 다 올해라 두 숫자가 글자까지
        같았고, 같은 값이 두 곳에 있으면 어느 것이 무엇의 합인지 눈이 짝지어야 한다
        (화면 규칙 5). 남길 자리는 그래프 쪽이다: 거기 있는 것은 ★고른 해★의 합이라
        보고 있는 열두 줄과 짝이 맞고, 여기 있던 것은 어느 해와도 짝이 맞지 않았다.
      */}
      <div>
        <h1 className="text-h1 font-black text-slate-900">협력사 거래명세서</h1>
        <p className="mt-1.5 text-base text-slate-500">
          {seesAll
            ? '가확정 → 세금계산서 첨부 → 최종 확정 — 배치 하나가 명세서 한 장입니다'
            : '가확정된 배치의 합계로 세금계산서를 발행해 주세요 — 첨부되면 확정으로 바뀝니다'}
        </p>
      </div>

      {/*
        지급이 한 건도 없으면 그래프를 세우지 않는다(2026-12-02 전체 UI 개선 #3) — 0원이 찍힌 열두 달이 서 있었다.
        「없음」은 밑의 배치 목록이 「0건」으로 말한다.
      */}
      {/*
        누적 지급이 맨 위다 — 모두 얼마 나갔나(지급처 × 영업비 · 시공비) → 달마다 → 배치 하나하나 (2026-12-12).
        그래프처럼 지급이 한 건도 없으면 세우지 않는다.
      */}
      {history.length > 0 && <PaidTotals history={history} seesAll={seesAll} />}

      {series.length > 0 && <PayChart months={series} thisMonth={thisMonth} />}

      <StatementsBoard
        history={history}
        finals={finals}
        invoices={invoices}
        seesAll={seesAll}
        canEdit={session.role === 'admin'}
        /* 계산서를 붙일 수 있는 배치인지 줄마다 가리려면 보는 사람이 누구인지가 필요하다 */
        role={session.role}
        myOrg={session.org}
      />
    </div>
  );
}
