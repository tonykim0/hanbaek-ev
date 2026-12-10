/**
 * 태양광 진행의 작은 표시 — 보드 카드와 현장 상세가 같은 말 · 같은 색을 쓴다 (2026-12-07 · 실사관리 · 계약관리 · 시공관리).
 *
 * 색은 뜻이다(상태 색 — 사업 색이 아니다): 흐름 안의 칸은 하늘(단계) · 상업운전은 ok · 멈춘 칸(설치 불가 · 계약 실패)은 진한 회색(멈춤).
 * 실사 결과는 설치 가능 ok · 조건부 가능 노랑(조건이 붙는다) · 설치 불가 빨강, 부지 검토 판정도 같은 말투다(적합 · 조건부 적합 · 부적합 · 설치 불가).
 * 훅이 없는 부품이라 서버 화면(보드)과 화면 쪽(상세)이 같이 부른다.
 */
import { Fragment, type ReactNode } from 'react';
import { Badge, Tag, TEXT, type Tone } from '@/components/ui';
import type { SolarSite } from '@/lib/solar/sites';
import type { Stage, SurveyResult, TurnWho } from '@/lib/solar/progress';

export { dayLabel } from '@/components/site-survey/bits';

export const RESULT_TONE: Record<SurveyResult, Tone> = { '설치 가능': 'ok', '조건부 가능': 'warn', '설치 불가': 'stop' };

export const stageTone = (s: Stage): Tone => (s === '상업운전' ? 'ok' : s === '설치 불가' || s === '계약 실패' ? 'hold' : 'stage');

/** 부지 검토 판정의 색 — lib/solar/verdict LEVEL_LABEL 의 글로 가른다(스냅숏에는 글만 남는다) */
export function reviewTone(verdict: string): Tone {
  if (verdict === '적합') return 'ok';
  if (verdict.startsWith('조건부')) return 'warn';
  return 'stop';
}

export function StageBadge({ stage, size = 'md' }: { stage: Stage; size?: 'md' | 'lg' }) {
  return (
    <Badge tone={stageTone(stage)} size={size}>
      {stage}
    </Badge>
  );
}

/** size value — 값 칸(② 실사 결과)에 설 때. 머리말 · 접힌 한 줄 · 보드 카드는 tiny */
export function ResultTag({ result, size }: { result: SurveyResult | null; size?: 'value' }) {
  return result ? (
    <Tag tone={RESULT_TONE[result]} size={size}>
      {result}
    </Tag>
  ) : null;
}

/** 「120.5 kW」 */
export const kwLabel = (kw: number): string => `${kw.toLocaleString('ko-KR')} kW`;

/** 진행 플랫폼 한 줄 — 「에이치에너지 · 모햇」. 미정이면 null */
export const platformLabel = (s: Pick<SolarSite, 'partner' | 'product'>): string | null => (s.partner ? `${s.partner} · ${s.product}` : null);

/**
 * 지금 볼 용량 한 줄 — 가장 뒤에 정해진 것 하나: 계약 → 실사 → 예상(상담 때 적은 것 · 부지 검토에서 넣었으면 그때의 용량). 보드 카드가
 * 쓴다 — 같은 값을 두 번 적지 않는다(2026-12-07 「상담 때 예상 용량도 적음」).
 */
export function capacityOf(s: Pick<SolarSite, 'contractKw' | 'surveyKw' | 'expectedKw'>): string | null {
  if (s.contractKw !== null) return `계약 ${kwLabel(s.contractKw)}`;
  if (s.surveyKw !== null) return `실사 ${kwLabel(s.surveyKw)}`;
  if (s.expectedKw !== null) return `예상 ${kwLabel(s.expectedKw)}`;
  return null;
}

/**
 * 접힌 구간의 요약 — 값 몇 개를 「 · 」로 잇고, 걸리는 체크리스트 답을 꼬리표로 단다(Fold summary · 2026-12-10). 빈 값은 건너뛴다.
 * 접힌 동안에는 이 줄이 그 값들의 하나뿐인 자리다(펼치면 구역의 몸이 대신 선다).
 */
export function FoldSummary({ lead, parts, flags = [] }: {
  /** 맨 앞 꼬리표 — 실사 결과 */
  lead?: ReactNode;
  parts: (ReactNode | null | false | undefined)[];
  flags?: readonly { key: string; text: string; tone: 'warn' | 'stop' }[];
}) {
  const shown = parts.filter((p) => p !== null && p !== false && p !== undefined && p !== '');
  return (
    <>
      {lead}
      {shown.length > 0 && (
        <span className={TEXT.body}>
          {shown.map((p, i) => (
            <Fragment key={i}>
              {i > 0 && (
                <span aria-hidden className="text-slate-500">
                  {' · '}
                </span>
              )}
              {p}
            </Fragment>
          ))}
        </span>
      )}
      {flags.map((f) => (
        <Tag key={f.key} tone={f.tone}>
          {f.text}
        </Tag>
      ))}
    </>
  );
}

/** 긴 글의 앞부분 — 접힌 줄에 한 줄로 */
export const clip = (text: string, max = 40): string => (text.length > max ? `${text.slice(0, max)}…` : text);

/** 차례의 임자를 이름으로 — 한백 · 실사 협력사의 소속 · 담당 협력사의 소속 */
export function whoOf(who: TurnWho, s: Pick<SolarSite, 'org' | 'surveyOrg'>): string {
  if (who === 'hanbaek') return '한백';
  if (who === 'surveyor') return s.surveyOrg ?? '실사 협력사';
  return s.org ?? '담당 협력사';
}
