'use client';

import { useState } from 'react';
import { Btn, Choice, Err, FIELD, GroupHead, TEXT } from '@/components/ui';
import {
  extraWorkLabel, isNoGo, isRefused, resultBlocker, SURVEY_LIMITS, SURVEY_RESULTS, type ResultInput, type SiteSurvey, type SurveyResult,
} from '@/lib/site-survey';
import type { CostRules } from '@/lib/site-survey-costs';
import { useAction } from '@/lib/use-action';
import { POWER_TYPES, type PowerType } from '@/types/project';
import CostTable from './CostTable';

/**
 * 실사 결과 올리기 · 고치기 — 시공팀(과 한백 관리자). 차례는 에코일렉 앱의 실사 결과와 같다: 결과 → 전력인입 → 조건 · 사유 · 메모 → 비용 내역.
 *
 *   설치 가능     전력인입 · 메모(선택) · 비용 내역
 *   조건부 가능   전력인입 · 조건(필수) · 비용 내역 · 실사보고서 한 장 이상(위 「실사보고서 · 사진」에서 올린다)
 *   설치 불가     불가 사유(필수) · 비용 내역(있으면) — 전력인입은 없다
 *   실사 거부     거부 사유(필수) — 본 것이 없어 전력인입 · 비용 내역이 없다. 재실사 일정을 잡으면 실사 예정으로 돌아간다
 *
 * 막는 것은 단추 이름에(화면 규칙 3) — 판정은 서버와 같은 resultBlocker 다.
 */
export default function ResultForm({ survey, rules, reportCount, onDone }: { survey: SiteSurvey; rules: CostRules; reportCount: number; onDone?: () => void }) {
  const [d, setD] = useState<ResultInput>(() => ({
    result: survey.result,
    powerType: survey.powerType,
    extraWork: survey.extraWork ?? '',
    extraLines: survey.extraLines,
    materialLines: survey.materialLines,
  }));
  const act = useAction();
  const set = <K extends keyof ResultInput>(k: K, v: ResultInput[K]) => setD((x) => ({ ...x, [k]: v }));
  const blocker = resultBlocker(d, reportCount);
  const again = !!survey.surveyedAt;

  async function submit() {
    if (blocker) return;
    if (await act.run({ url: `/api/site-surveys/${survey.id}`, method: 'PATCH', body: { op: 'result', ...d }, fail: '실사 결과를 올리지 못했습니다.' })) onDone?.();
  }

  const pickResult = (r: SurveyResult) => setD((x) => ({ ...x, result: r, powerType: isNoGo(r) ? null : x.powerType }));
  const label = extraWorkLabel(d.result);
  const needText = !!d.result && d.result !== '설치 가능';

  return (
    <div className="grid gap-4">
      <div role="group" aria-label="실사 결과" className="grid gap-1.5">
        <FieldName label="실사 결과" need />
        <div className="flex flex-wrap gap-1.5">
          {SURVEY_RESULTS.map((r) => (
            <Choice key={r} on={d.result === r} onClick={() => pickResult(r)}>
              {r}
            </Choice>
          ))}
        </div>
      </div>
      {d.result && !isNoGo(d.result) && (
        <div role="group" aria-label="전력인입" className="grid gap-1.5">
          <FieldName label="전력인입" need />
          <div className="flex flex-wrap gap-1.5">
            {POWER_TYPES.map((p: PowerType) => (
              <Choice key={p} on={d.powerType === p} onClick={() => set('powerType', p)}>
                {p}
              </Choice>
            ))}
          </div>
        </div>
      )}
      {d.result && (
        <label className="grid gap-1.5">
          <FieldName label={label} need={needText} />
          <textarea className={`${FIELD} min-h-[5rem]`} value={d.extraWork} maxLength={SURVEY_LIMITS.extraWork} onChange={(e) => set('extraWork', e.target.value)} />
        </label>
      )}
      {d.result && !isRefused(d.result) && (
        <div className="grid gap-2">
          <GroupHead title="비용 내역" meta="부가세 별도" />
          <CostTable
            mode="edit"
            extraLines={d.extraLines}
            materialLines={d.materialLines}
            rules={rules}
            siteQty={survey.qty}
            onExtra={(v) => set('extraLines', v)}
            onMaterial={(v) => set('materialLines', v)}
          />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Btn disabled={!!blocker} busy={act.busy} busyLabel="저장 중…" onClick={() => void submit()}>
          {blocker ?? (again ? '결과 저장' : '실사 완료')}
        </Btn>
        {onDone && (
          <Btn kind="quiet" disabled={act.busy} onClick={onDone}>
            취소
          </Btn>
        )}
        <Err>{act.error}</Err>
      </div>
    </div>
  );
}

function FieldName({ label, need = false }: { label: string; need?: boolean }) {
  return (
    <span className={TEXT.label}>
      {label}
      {need && <span className="ml-1 text-red-700">*</span>}
    </span>
  );
}
