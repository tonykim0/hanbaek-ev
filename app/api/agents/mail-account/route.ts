/**
 * POST   /api/agents/mail-account { email, password, biz?, agent? } — 보내는 메일 연결 [한백 관리자]
 * DELETE /api/agents/mail-account { biz?, agent? }                  — 연결 끊기 [한백 관리자]
 *
 * ★사업마다 한 줄이다★(biz — 빼면 전기차, 2026-11-04): 태양광 AI에이전트는 전기차와 따로라 보내는 메일도 따로 연결한다(store/agent-mail).
 * ★제 메일을 쥐는 담당은 그 담당의 줄이다★(agent — 시공비 정산 담당, 2026-12-07 · lib/agents/settle-desk): 다른 담당은 agent 를 줘도 사업의 줄이다.
 *
 * 한백의 다음(카카오) 메일 주소와 카카오 앱 비밀번호로 연결한다(한백 2026-11-03 「내 다음카카오 이메일로만 보내면 되는거고」).
 * ★저장하기 전에 다음 메일 서버에 실제로 로그인해 본다★(lib/agents/smtp verifySmtp — 메일은 보내지 않는다). 안 되면 그 까닭이
 * 「연결」 단추 옆에 뜨고 아무것도 저장하지 않는다 — 틀린 비밀번호가 저장돼 승인할 때에야 실패하는 일이 없다.
 * 앱 비밀번호는 잠가서 둔다(store/agent-mail). 끊어도 초안은 그대로다 — 다시 연결하면 보낸다(화면 규칙 7).
 */
import { adminWrite, BadRequest } from '@/lib/api/write-route';
import { getRepository } from '@/lib/data';
import { addressesOf } from '@/lib/agents/mime';
import { DAUM_SMTP, verifySmtp } from '@/lib/agents/smtp';
import { asBiz } from '@/lib/biz';

/** 보낸 사업 — 'solar' 만 태양광, 나머지(빠짐 포함)는 전기차 */
const bizOf = (v: unknown) => asBiz(typeof v === 'string' ? v : null);
/** 담당 id — 글이 아니면 없음(사업의 줄) */
const agentOf = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

export const maxDuration = 60;

export const POST = adminWrite<Record<string, never>, { email?: unknown; password?: unknown; biz?: unknown; agent?: unknown }>(
  '보내는 메일은 한백 관리자만 연결할 수 있습니다.',
  async ({ body, actor }) => {
    if (typeof body?.email !== 'string' || typeof body?.password !== 'string') throw new BadRequest('메일 주소 · 앱 비밀번호가 글이 아닙니다.');
    const [email, ...more] = addressesOf(body.email, '메일');
    if (!email || more.length) throw new Error('메일 주소를 하나 적어주세요.');
    const secret = body.password.replace(/\s+/g, '');
    if (!secret) throw new Error('앱 비밀번호를 적어주세요.');
    await verifySmtp({ user: email, pass: secret });
    const server = `${DAUM_SMTP.host}:${DAUM_SMTP.port}`;
    return {
      account: await getRepository().saveMailAccount({ email, secret, server, biz: bizOf(body.biz), agentId: agentOf(body.agent) }, actor),
    };
  }
);

export const DELETE = adminWrite<Record<string, never>, { biz?: unknown; agent?: unknown } | undefined>(
  '보내는 메일은 한백 관리자만 끊을 수 있습니다.',
  async ({ body, actor }) => {
    await getRepository().deleteMailAccount(actor, bizOf(body?.biz), agentOf(body?.agent));
  }
);
