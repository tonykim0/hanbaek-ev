/**
 * 실사관리의 작은 표시 — 보드 카드와 상세 머리말이 같은 말 · 같은 색을 쓴다.
 *
 * 결과의 색은 뜻의 색이다(화면 규칙 · 상태 색): 설치 가능은 ok · 조건부 가능은 노랑(조건이 붙는다) · 설치 불가와 실사 거부는 빨강.
 * 단계의 색: 흐름 안은 하늘(단계) · 접수 완료는 ok · 멈춘 실사(설치 불가 · 계약 실패)는 진한 회색(멈춤 — 어느 단계도 아니다).
 */
import { Badge, Tag, type Tone } from '@/components/ui';
import type { Stage, SurveyResult } from '@/lib/site-survey';

export const RESULT_TONE: Record<SurveyResult, Tone> = {
  '설치 가능': 'ok',
  '조건부 가능': 'warn',
  '설치 불가': 'stop',
  '실사 거부': 'stop',
};

export const stageTone = (s: Stage): Tone => (s === '접수 완료' ? 'ok' : s === '설치 불가' || s === '계약 실패' ? 'hold' : 'stage');

export function ResultTag({ result }: { result: SurveyResult | null }) {
  return result ? <Tag tone={RESULT_TONE[result]}>{result}</Tag> : null;
}

export function StageBadge({ stage, size = 'md' }: { stage: Stage; size?: 'md' | 'lg' }) {
  return (
    <Badge tone={stageTone(stage)} size={size}>
      {stage}
    </Badge>
  );
}

/** 「12월 3일 (수)」 — 실사일 · 체결일처럼 날만 적는 자리 */
export function dayLabel(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${'일월화수목금토'[d.getUTCDay()]})`;
}
