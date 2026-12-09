/**
 * PATCH /api/solar/sites/[id]/checklist — 태양광 현장의 상담 · 실사 체크리스트 답 하나 (2026-12-10 · lib/solar/checklist)
 *
 *   { key, answer, note }   답 적기 · 고치기 — answer null 이면 지우기(제안 전까지)
 *
 * 상담 항목은 담당 협력사, 실사 항목은 실사 협력사, 한백 관리자는 다. 모르는 항목 · 모양이 틀리면 400, 쪽 · 차례가 아니면 422
 * (저장소가 줄을 잠그고 판정한다).
 */
import { BadRequest, sessionWrite } from '@/lib/api/write-route';
import { solarSiteStore } from '@/lib/data/solar-sites';
import { checkInputOf } from '@/lib/solar/checklist';

export const PATCH = sessionWrite<{ id: string }, unknown>(async ({ body, params, actor }) => {
  try {
    checkInputOf(body);
  } catch (err) {
    throw new BadRequest((err as Error).message);
  }
  await solarSiteStore.check(params.id, body, actor);
});
