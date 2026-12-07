/**
 * PUT    /api/agit/account { login, password, agent? } — 한백의 아지트 계정 연결 [한백 관리자]
 * DELETE /api/agit/account { agent? }                  — 연결 끊기 [한백 관리자]
 * (한백 2026-11-10 「에이전트가 직접 하게끔 하고싶어」 — 정산 담당이 이 계정으로 열린구매 글을 올린다 · lib/agit/publish)
 * agent — 어느 정산 담당의 계정인가(2026-12-07 둘로 나눔 — 영업비 및 기타 'settlement' · 시공비 'settlement-cons', lib/agents/settle-desk).
 * 빼면 영업비 및 기타(그전 화면). 정산 담당이 아니면 422.
 *
 * 연결: 서버 브라우저가 아지트 로그인 화면에 넣어 로그인해 보고(열린구매 그룹의 쓰는 칸이 열리는지까지 — lib/agit/agit-web agitLogin), 되면
 * 그 로그인 쿠키만 잠가 둔다(store/agit · secret-box — 메일 연결과 같은 열쇠). ★비밀번호는 남기지 않는다★ — 로그인에 한 번 쓰고 버린다
 * (DB · 응답 · 감사기록 · 로그 어디에도). 아지트 로그인은 석 달쯤 간다(로그인 쿠키 _uac_v1 의 만료 — lib/agit/session) — 풀리면 올리다가
 * 알고 「다시 연결」로 선다. 틀리면 아지트가 로그인 화면에 띄운 글을 그대로 전한다.
 * 끊기: 로그인만 비운다(요청 담당은 남는다 — 화면 규칙 7). 아지트 쪽 로그인은 그대로라, 그 계정의 다른 기기 로그아웃은 아지트에서 한다.
 */
import { adminWrite, BadRequest } from '@/lib/api/write-route';
import { getRepository } from '@/lib/data';
import { agitLogin } from '@/lib/agit/agit-web';
import { agitLoginOf, agitPasswordOf } from '@/lib/agit/session';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const agentOf = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

export const PUT = adminWrite<Record<string, never>, { login?: unknown; password?: unknown; agent?: unknown }>(
  '아지트 계정은 한백 관리자만 연결할 수 있습니다.',
  async ({ body, actor }) => {
    const login = agitLoginOf(body?.login);
    if (!login) throw new BadRequest('아지트 ID(영문 · 숫자 · 점) 나 이메일을 넣어 주세요.');
    const password = agitPasswordOf(body?.password);
    if (!password) throw new BadRequest('비밀번호를 넣어 주세요.');
    const agentId = agentOf(body?.agent);
    /* 정산 담당이 아닌 담당이면 아지트에 로그인해 보기 전에 거절한다 — 저장소도 같은 판정이다(deskOfHook) */
    await getRepository().getAgitHook(actor, agentId);
    const { cookies } = await agitLogin({ login, password });
    return { hook: await getRepository().saveAgitSession({ login, cookies, agentId }, actor) };
  }
);

export const DELETE = adminWrite<Record<string, never>, { agent?: unknown } | undefined>(
  '아지트 연결은 한백 관리자만 끊을 수 있습니다.',
  async ({ body, actor }) => {
    const agentId = agentOf(body?.agent);
    await getRepository().deleteAgitSession(actor, agentId);
    return { hook: await getRepository().getAgitHook(actor, agentId) };
  }
);
