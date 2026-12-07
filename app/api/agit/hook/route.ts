/**
 * PATCH /api/agit/hook { assignees, agent? } — 아지트 요청 글 담당자(아지트 ID, 쉼표 · 띄어쓰기로 여럿 · 빈 글이면 비움) [한백 관리자]
 * agent — 어느 정산 담당의 글에 붙일 담당자인가(2026-12-07 — 빼면 영업비 및 기타 · lib/agents/settle-desk).
 *
 * 한 번 정해 두고 모든 열린구매 글에 붙인다(store/agit · migrations/0126). ★아지트 계정 연결과 따로다★ — 연결 전에도 넣고 끊어도 남는다
 * (한백 2026-11-08 「담당자는 미리 넣어둘수없나」). 계정 연결은 /api/agit/account(2026-11-10). 11-08 의 웹훅 연결(PUT · DELETE)은 걷었다 —
 * 봇 글은 한백이 고칠 수 없고 파일을 못 붙였다. 위탁운영수수료의 플러그링크 계좌(agit_hooks.fee_payee)는 여기서 안 받는다 — 고정값이라
 * 화면 · API 없이 DB 에만 둔다(한백 2026-11-11 「이건 UI에 안넣고 그냥 DB에 넣어서 고정으로」 · lib/agit/fee).
 */
import { adminWrite, BadRequest } from '@/lib/api/write-route';
import { getRepository } from '@/lib/data';

export const PATCH = adminWrite<Record<string, never>, { assignees?: unknown; agent?: unknown }>(
  '아지트 담당자는 한백 관리자만 정할 수 있습니다.',
  async ({ body, actor }) => {
    if (typeof body?.assignees !== 'string') throw new BadRequest('담당자가 글이 아닙니다.');
    const agentId = typeof body.agent === 'string' && body.agent.trim() ? body.agent.trim() : undefined;
    return { hook: await getRepository().saveAgitAssignees({ assignees: body.assignees, agentId }, actor) };
  }
);
