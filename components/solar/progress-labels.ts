/**
 * 태양광 진행의 글자 — JSX 없는 모듈(2026-12-14). 보드 카드 · 현장 상세는 progress-bits 가 다시 내보내는 것을 쓰고, 진행 표의 줄을 짓는
 * 서버 쪽(site-rows)과 시험은 여기서 바로 부른다(시험 러너는 JSX 를 못 읽는다 — tsconfig jsx preserve).
 */
import type { SolarSite } from '@/lib/solar/sites';
import type { TurnWho } from '@/lib/solar/progress';
import { siteKwOf } from '@/lib/solar/pipeline';

/** 「120.5 kW」 */
export const kwLabel = (kw: number): string => `${kw.toLocaleString('ko-KR')} kW`;

/** 진행 플랫폼 한 줄 — 「에이치에너지 · 모햇」. 미정이면 null */
export const platformLabel = (s: Pick<SolarSite, 'partner' | 'product'>): string | null => (s.partner ? `${s.partner} · ${s.product}` : null);

/**
 * 지금 볼 용량 한 줄 — 가장 뒤에 정해진 것 하나: 계약 → 실사 → 예상(상담 때 적은 것 · 부지 검토에서 넣었으면 그때의 용량). 보드 카드가
 * 쓴다 — 같은 값을 두 번 적지 않는다(2026-12-07 「상담 때 예상 용량도 적음」). 차례는 lib/solar/pipeline siteKwOf 한 곳이다(잠재물량과 같은 셈).
 */
export function capacityOf(s: Pick<SolarSite, 'contractKw' | 'surveyKw' | 'expectedKw'>): string | null {
  const k = siteKwOf(s);
  return k && `${k.basis} ${kwLabel(k.kw)}`;
}

/** 차례의 임자를 이름으로 — 한백 · 실사 협력사의 소속 · 담당 협력사의 소속 */
export function whoOf(who: TurnWho, s: Pick<SolarSite, 'org' | 'surveyOrg'>): string {
  if (who === 'hanbaek') return '한백';
  if (who === 'surveyor') return s.surveyOrg ?? '실사 협력사';
  return s.org ?? '담당 협력사';
}
