/**
 * PATCH /api/solar/sites/[id]/progress — 태양광 현장의 진행 한 걸음 (2026-12-07 · 실사관리 · 계약관리 · 시공관리)
 *
 *   { action: 'assign', org }                     실사 협력사 배정 · 지정 취소(org null) — 한백 관리자
 *   { action: 'schedule', date }                  실사일 — 실사 협력사
 *   { action: 'result', result, kw, note }        실사 결과 · 무르기(result null) — 실사 협력사
 *   { action: 'propose', partner, product, date } 제안 · 무르기(partner null) — 한백 관리자
 *   { action: 'contract', date, kw }              계약 체결 · 무르기(date null) — 담당 협력사
 *   { action: 'fail', reason }                    계약 실패 · 다시 진행(reason null) — 담당 협력사
 *   { action: 'handover', date }                  사업자 접수 · 무르기 — 한백 관리자
 *   { action: 'build', key, date }                시공 날짜 하나 · 지우기 — 담당 협력사
 *
 * 무슨 일인지 모르면 400, 차례 · 쪽이 아니면 422(저장소가 줄을 잠그고 lib/solar/progress 로 판정한다).
 */
import { BadRequest, sessionWrite } from '@/lib/api/write-route';
import { solarSiteStore } from '@/lib/data/solar-sites';
import { actionOf } from '@/lib/solar/progress';

export const PATCH = sessionWrite<{ id: string }, unknown>(async ({ body, params, actor }) => {
  try {
    actionOf(body);
  } catch (err) {
    throw new BadRequest((err as Error).message);
  }
  await solarSiteStore.progress(params.id, body, actor);
});
