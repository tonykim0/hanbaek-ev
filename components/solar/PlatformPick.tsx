'use client';

import { Choice, TEXT } from '@/components/ui';
import { PROPOSAL_PRODUCTS } from '@/lib/solar/progress';

export type PlatformValue = { partner: string | null; product: string | null };

/** 사업자마다 한 줄 — 제안서 생성의 상품 이름 그대로(lib/solar/progress PROPOSAL_PRODUCTS) */
const ROWS: [string, string[]][] = [...new Set(PROPOSAL_PRODUCTS.map((p) => p.company))].map((c) => [
  c,
  PROPOSAL_PRODUCTS.filter((p) => p.company === c).map((p) => p.label),
]);

/** 사업자 이름 칸 — 칩 앞의 폭. 제안 칸의 「제안일」도 이 폭이라 칩 · 달력 · 단추가 한 세로줄에 선다 */
export const PICK_LABEL = 'w-24 shrink-0';

/**
 * 진행 플랫폼 고르기 — 사업자마다 한 줄, 상품이 칩이다(2026-12-07 한백 「실사관리에서 용량이랑 어디 플랫폼으로 진행하는지 적어줘야
 * 할거같은데」 · 「상품까지」). 부지 검토의 상담 접수 · 상담 고치기는 비워도 되고(optional — 고른 칩을 다시
 * 누르면 비운다), 제안은 꼭 고른다. 세 자리가 같은 칩을 쓴다 — 제안은 상담 때 고른 것이 미리 골라져 있다(이어받는다).
 */
export default function PlatformPick({
  value,
  onChange,
  disabled,
  optional = false,
  label = '진행 플랫폼',
}: {
  value: PlatformValue;
  onChange: (next: PlatformValue) => void;
  disabled?: boolean;
  /** 비울 수 있는가 — 고른 칩을 다시 누르면 비운다 */
  optional?: boolean;
  /** 화면 읽기의 묶음 이름 */
  label?: string;
}) {
  return (
    <div role="group" aria-label={label} className="grid gap-1.5">
      {ROWS.map(([company, products]) => (
        <div key={company} role="group" aria-label={company} className="flex flex-wrap items-center gap-1.5">
          <span className={`${PICK_LABEL} ${TEXT.label}`}>{company}</span>
          {products.map((product) => {
            const on = value.partner === company && value.product === product;
            return (
              <Choice
                key={product}
                on={on}
                disabled={disabled}
                onClick={() => onChange(on && optional ? { partner: null, product: null } : { partner: company, product })}
              >
                {product}
              </Choice>
            );
          })}
        </div>
      ))}
    </div>
  );
}
