/**
 * 플러그링크 기후부 승인일 맞추기 (서버 전용) — 매일 아침 크론(app/api/cron/pluglink)이 부른다. 짝짓기 · 판정은 lib/pluglink-approvals.
 *
 * 넣는 것은 사람이 적을 때와 같은 길(updateProcess)이다 — 「계약서 제출」의 현장은 「기후부 승인」으로 가고, 그 현장의 협력사와 한백
 * 관리자에게 승인 알림이 가고, 감사기록에 「플러그링크 담당(system)」이 남는다. 넣지 못한 줄은 플러그링크 담당의 할 일 · 대화 · 한백
 * 관리자 알림으로 한 번 남고(agentRemind), 풀리면 다음 날 할 일이 저절로 끝난다. 몇 번 불려도 된다.
 *
 * ★시트 주소는 저장소에 적지 않는다★ — 링크만 알면 누구나 여는 시트이고(플러그링크의 현장 · 주소 전부) 저장소는 공개다. 시트 id 는
 * Vercel 운영 환경변수 PLUGLINK_SHEET_ID 다. 오류 글에도 싣지 않는다.
 */
import { AUTO } from '@/lib/check-kit';
import { getRepository } from '@/lib/data';
import type { Actor } from '@/lib/data/repository';
import { closeApprovalTasks, pluglinkSites } from '@/lib/data/pluglink-approvals';
import { today } from '@/lib/date';
import { planApprovals, readSheet } from './pluglink-approvals';

const AGENT = 'op-pluglink';
const ACTOR: Actor = { ...AUTO, name: '플러그링크 담당' };

/** 「raw_프로젝트 목록」 탭 — 플러그링크가 날마다 자정 무렵 새로 채운다 */
async function fetchSheet(id: string): Promise<string> {
  const res = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=0`, {
    cache: 'no-store', signal: AbortSignal.timeout(30_000),
  });
  /* 링크 공유가 닫히면 오류가 아니라 로그인 화면(HTML 200)이 온다 */
  if (!res.ok || !res.headers.get('content-type')?.includes('text/csv')) {
    throw new Error(`플러그링크 시트를 받지 못했습니다(HTTP ${res.status}) — 링크 공유가 닫혔는지 봅니다.`);
  }
  return res.text();
}

export async function syncPluglinkApprovals(now: Date = new Date()): Promise<{
  set: string[]; failed: string[]; same: number; issues: string[]; closed: number;
}> {
  const sheetId = process.env.PLUGLINK_SHEET_ID;
  if (!sheetId) throw new Error('PLUGLINK_SHEET_ID 없음');
  const csv = await fetchSheet(sheetId).catch(() => fetchSheet(sheetId)); // 한 번 더 — 구글이 가끔 끊는다
  const plan = planApprovals(readSheet(csv), await pluglinkSites(), today(now));

  const repo = getRepository();
  const set: string[] = [];
  const failed: string[] = [];
  for (const s of plan.set) {
    try {
      await repo.updateProcess(s.projectId, { envApprovalDate: s.date }, ACTOR);
      set.push(s.projectId);
    } catch (e) {
      failed.push(s.projectId);
      console.error('[pluglink] 승인일을 넣지 못함', s.projectId, e instanceof Error ? e.message : String(e));
    }
  }
  for (const i of plan.issues) {
    const title = `기후부 승인일 확인 — ${i.name}`;
    await repo.agentRemind({
      agentId: AGENT, key: i.key, task: { title, note: i.why, due: null }, say: `${title}\n${i.why}`, alarm: { title, body: i.why },
      ...(i.projectId ? { link: { href: `/projects/${i.projectId}?tab=construction`, label: '현장 보기 →' } } : {}),
    }, ACTOR);
  }
  const closed = await closeApprovalTasks(AGENT, plan.issues.map((i) => i.key), ACTOR);
  return { set, failed, same: plan.same, issues: plan.issues.map((i) => i.key), closed };
}
