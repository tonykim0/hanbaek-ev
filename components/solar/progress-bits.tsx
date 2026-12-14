/**
 * 태양광 진행의 작은 표시 — 보드 카드와 현장 상세가 같은 말 · 같은 색을 쓴다 (2026-12-07 · 실사관리 · 계약관리 · 시공관리).
 *
 * 색은 뜻이다(상태 색 — 사업 색이 아니다): 흐름 안의 칸은 하늘(단계) · 상업운전은 ok · 멈춘 칸(설치 불가 · 계약 실패)은 진한 회색(멈춤).
 * 실사 결과는 설치 가능 ok · 조건부 가능 노랑(조건이 붙는다) · 설치 불가 빨강, 부지 검토 판정도 같은 말투다(적합 · 조건부 적합 · 부적합 · 설치 불가).
 * 훅이 없는 부품이라 서버 화면(보드)과 화면 쪽(상세)이 같이 부른다.
 */
import { Fragment, type ReactNode } from 'react';
import { Badge, Tag, TEXT, type Tone } from '@/components/ui';
import type { Stage, SurveyResult } from '@/lib/solar/progress';
import type { KwSum } from '@/lib/solar/pipeline';
import { kwLabel } from './progress-labels';

export { dayLabel } from '@/components/site-survey/bits';
// 글자만 짓는 것은 JSX 없는 모듈에 있다(시험 · 서버의 줄 짓기가 부른다) — 부르던 자리는 그대로 여기서 받는다
export { capacityOf, kwLabel, platformLabel, whoOf } from './progress-labels';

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

/**
 * 용량 합 한 줄 — 「1,234 kW」 · 「1,234 kW · 미정 2」 · 「용량 미정」(그 현장들에 용량이 하나도 없음). 보드의 칸 머리와 표의 합계 줄이 쓴다.
 * 미정(넣어야 하는데 안 넣은 값)은 노랑이다(화면 규칙 10). 현장이 없으면 아무것도 안 그린다 — 칸의 「0건」이 그 말이다.
 */
export function KwSumText({ sum }: { sum: KwSum }) {
  if (sum.count === 0) return null;
  if (sum.unknown === sum.count) return <span className="font-bold text-amber-700">용량 미정</span>;
  return (
    <>
      <span className="tabular-nums">{kwLabel(sum.kw)}</span>
      {sum.unknown > 0 && (
        <>
          <span aria-hidden className="text-slate-500">
            {' · '}
          </span>
          <span className="font-bold text-amber-700">
            미정 <span className="tabular-nums">{sum.unknown}</span>
          </span>
        </>
      )}
    </>
  );
}

/**
 * 파이프라인 잠재물량 한 줄 — 보드 화면 셋의 머리(2026-12-14 사용자 「지금 파이프라인에 있는 총 잠재물량 (kW) 도 표시해줘」). 진행 중인 현장
 * (끝 칸 셋 빼고 — 실사 · 계약 · 시공 보드 전부)의 용량 합이고 셈은 lib/solar/pipeline pipelineOf 한 곳이다. 협력사에게는 그가 보는 현장만의 합이다.
 * 용량을 안 적은 현장은 합에 넣지 않고 「용량 미정 N곳」으로 따로 적는다(노랑 — 넣어야 하는데 안 넣은 값, 화면 규칙 10).
 */
export function PipelineStat({ sum }: { sum: KwSum }) {
  return (
    <p className="text-small font-semibold text-slate-500">
      파이프라인 잠재물량 <b className="text-lead font-black tabular-nums text-slate-900">{kwLabel(sum.kw)}</b>
      <span aria-hidden> · </span>
      진행 중 <span className="tabular-nums">{sum.count}</span>곳
      {sum.unknown > 0 && (
        <>
          <span aria-hidden> · </span>
          <span className="font-bold text-amber-700">
            용량 미정 <span className="tabular-nums">{sum.unknown}</span>곳
          </span>
        </>
      )}
    </p>
  );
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

