/**
 * 설치 가능 대수 (보조금 사업 기준) — 실사 요청 칸(새 요청 · 고치기)과 요청 보기가 같이 쓴다. 에코일렉 앱의 같은 표를 콘솔 부품으로 옮겼다
 * (한백 2026-12-01 「실사요청 할 때 에코일렉 앱에서 처럼 몇 기 설치가능한지도 보여줘야지」 — 그전에는 기설치 칸을 다 채웠을 때만 곁글 한 줄이었다).
 *
 *                       2% 기준   5% 기준
 *   의무 대수              24기      60기      주차면의 2% · 5%
 *   − 기설치 인정            5기       5기      급속 1 + 완속 2 + 과금형 5기 → 2
 *   설치 가능 대수          19기      55기
 *
 * 아는 것부터 찬다 — 주차면만 넣으면 의무 대수 줄이, 기설치 셋을 다 넣으면 인정 줄과 맨 밑 줄이 선다(그 전에는 「—」).
 * 주차면 수는 바로 위 칸 · 「주차면」 줄에 있어 표에 다시 적지 않는다(화면 규칙 5). 대수는 가운데(화면 규칙 13).
 * 셈은 lib/site-survey mandatoryOf · recognizedOf · installableOf.
 */
import type { ReactNode } from 'react';
import { Empty, GroupHead, Td, Th, TEXT } from '@/components/ui';
import { installableOf, mandatoryOf, recognizedOf, recognizedText, type Existing } from '@/lib/site-survey';

const count = (n: number) => `${n.toLocaleString('ko-KR')}기`;
/**
 * 줄 머리(scope=row) — 칸 여백은 Th · Td 와 같고, 곁글이 붙어 접힐 수 있어 Th 를 쓰지 않는다(Th 는 한 줄로 고정한다 —
 * 좁은 화면에서 「급속 1 + 완속 2 + 과금형 5기 → 2」가 표를 밀어낸다).
 */
const ROW_HEAD = 'px-3 py-2.5 text-left align-top';

export default function InstallableTable({ parking, existing, className = '' }: { parking: number | null; existing: Existing; className?: string }) {
  const due = mandatoryOf(parking);
  const k = recognizedOf(existing);
  const r = installableOf(parking, existing);
  const wait = <Empty kind="wait" />;
  return (
    <section aria-label="설치 가능 대수" className={`flex max-w-xl flex-col gap-1.5 ${className}`}>
      <GroupHead title="설치 가능 대수" meta="보조금 사업 기준" />
      <table className="w-full text-base">
        <thead>
          <tr className={`border-b border-slate-200 ${TEXT.label}`}>
            <Th left>
              <span className="sr-only">항목</span>
            </Th>
            <Th className="w-24">2% 기준</Th>
            <Th className="w-24">5% 기준</Th>
          </tr>
        </thead>
        <tbody>
          <Row
            label="의무 대수"
            sub={due ? '주차면의 2% · 5%' : undefined}
            cells={
              due
                ? due.map((d) => (
                    <>
                      {count(d.count)}
                      {d.raw !== d.count && <span className={`block ${TEXT.meta}`}>{d.raw.toLocaleString('ko-KR', { maximumFractionDigits: 2 })} 올림</span>}
                    </>
                  ))
                : [wait, wait]
            }
          />
          <Row label="− 기설치 인정" sub={k ? recognizedText(k) : undefined} cells={k ? [count(k.total), count(k.total)] : [wait, wait]} />
        </tbody>
        <tfoot>
          <tr className="border-t border-slate-200">
            <th scope="row" className={`${ROW_HEAD} font-black text-slate-900`}>
              설치 가능 대수
            </th>
            {(r ? r.rows.map((x) => count(x.count)) : [wait, wait]).map((c, i) => (
              <Td key={i} num className="font-black text-slate-900">
                {c}
              </Td>
            ))}
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

function Row({ label, sub, cells }: { label: string; sub?: string; cells: ReactNode[] }) {
  return (
    <tr className="border-b border-slate-100 last:border-b-0">
      <th scope="row" className={`${ROW_HEAD} font-bold text-slate-800`}>
        {label}
        {sub && <span className={`mt-0.5 block ${TEXT.meta}`}>{sub}</span>}
      </th>
      {cells.map((c, i) => (
        <Td key={i} num className="font-semibold text-slate-900">
          {c}
        </Td>
      ))}
    </tr>
  );
}
