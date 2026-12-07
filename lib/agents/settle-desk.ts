/**
 * 정산 담당 둘 — 「영업비 및 기타」와 「시공비」 [순수]
 * (한백 2026-12-07 「정산담당을 2개로 나눠줄수있어? 보내는 메일이 지금은 나혼자만 설정되어있는데, 이걸 다른 사람도 써야해서. 나는 영업비랑
 * 마더 EPC, 위탁운영수수료를 올리고있고, (직원 한 명)이 시공비 관련된걸 다 올리고있거든. 그래서 … 업무가 섞이지 않게 정산담당자를 한 명 더
 * 만들어줘. 시공비관련해서 지금껀 영업비 및 기타로 해놓고」 — migrations/0146)
 *
 * ★사람 하나가 담당 하나를 맡는다 — 그래서 담당마다 손이 따로다★: 보내는 메일(store/agent-mail) · 아지트 계정 · 요청 담당(store/agit — 아지트 글은
 * 연결한 사람의 이름으로 올라간다) · 상신 알림(lib/agents/remind-run) · 아지트 글 짓기 · 올리기(답 라우트 · lib/agit/publish) · 지급관리 자료
 * (lib/agents/brief). 글이 어느 담당의 것인지는 글의 구분이 정한다(deskOfAgitKind) — 카드의 「승인하고 올리기」로 올려도 그 구분의 담당 계정으로 간다.
 *   영업비 및 기타  지금까지의 정산 담당('settlement' — 이름만 바꿨다): 영업비 지급 · 영업비 글 · 기성관리 · 플러그링크 위탁운영수수료 · 패스스루 글.
 *                  보내는 메일은 전기차 팀의 것('mail' — 운영사 담당 · 전략·기획과 같이 쓴다), 아지트 연결은 처음부터의 한 줄('agit').
 *   시공비          시공비 지급 · 시공비 글 · 그 상신 알림. 보내는 메일 · 아지트 연결을 따로 쥔다 — 비어 있으면 「연결 전」이다(다른 담당의 것을
 *                  빌리지 않는다 — 빌리면 그 사람의 이름으로 나간다).
 * 담당을 더 가르려면 SETTLE_DESKS 에 한 줄 · 마이그레이션에 agents 한 줄.
 */
import { AGIT_FEE_KIND, AGIT_PASSTHRU_KIND, type AgitKind } from '@/lib/agit/post';
import type { PayoutKind } from '@/types/project';

export type SettleDeskId = 'settlement' | 'settlement-cons';

export interface SettleDesk {
  id: SettleDeskId;
  /** 담당 이름 — migrations/0146 이 agents 에 적은 것과 같다(크론이 감사기록에 이 이름으로 선다) */
  name: string;
  /** 맡은 지급 구분 — 지급관리 자료 · 열린구매 글 · 상신 알림이 이것만 본다 */
  payout: readonly PayoutKind[];
  /** 맡은 아지트 글 구분 — 지급 구분 + 그 밖의 글 */
  agit: readonly AgitKind[];
  /** 기성관리(운영사에게서 받을 돈)를 맡는가 */
  receivables: boolean;
  /** 보내는 메일 줄(mail_accounts.id) · 감사기록의 칸 이름 — null 이면 그 사업의 메일을 같이 쓴다 */
  mailBox: { id: string; field: string } | null;
  /** 아지트 연결 줄(agit_hooks.id) · 감사기록의 칸 이름 */
  agitHook: { id: string; field: string };
}

export const SETTLE_MAIN: SettleDeskId = 'settlement';
export const SETTLE_CONS: SettleDeskId = 'settlement-cons';

export const SETTLE_DESKS: readonly SettleDesk[] = [
  {
    id: SETTLE_MAIN, name: '영업비 및 기타 정산 담당',
    payout: ['영업비'], agit: ['영업비', AGIT_FEE_KIND, AGIT_PASSTHRU_KIND], receivables: true,
    mailBox: null, agitHook: { id: 'agit', field: '아지트' },
  },
  {
    id: SETTLE_CONS, name: '시공비 정산 담당',
    payout: ['시공비'], agit: ['시공비'], receivables: false,
    mailBox: { id: 'mail-settlement-cons', field: '보내는 메일(시공비 정산)' }, agitHook: { id: 'agit:settlement-cons', field: '아지트(시공비 정산)' },
  },
];

const MAIN_DESK = SETTLE_DESKS[0];

/** 그 담당이 정산 담당이면 그 자리 — 전기차만(태양광 정산 담당은 아지트 · 지급 기록이 아직 없다) */
export function settleDeskOf(agent: { id: string; biz?: string | null }): SettleDesk | null {
  if (agent.biz && agent.biz !== 'ev') return null;
  return SETTLE_DESKS.find((d) => d.id === agent.id) ?? null;
}

/** 아지트 글을 맡은 담당 — 글의 구분이 정한다. 모르는 구분은 영업비 및 기타(지금까지의 정산 담당) */
export const deskOfAgitKind = (kind: AgitKind): SettleDesk => SETTLE_DESKS.find((d) => d.agit.includes(kind)) ?? MAIN_DESK;

/** 아지트 연결 줄의 담당 — 빼면(옛 부름) 영업비 및 기타. 정산 담당이 아니면 던진다 */
export function deskOfHook(agentId: string | null | undefined): SettleDesk {
  if (!agentId) return MAIN_DESK;
  const desk = SETTLE_DESKS.find((d) => d.id === agentId);
  if (!desk) throw new Error('아지트 계정은 정산 담당만 연결합니다.');
  return desk;
}

/** 그 담당의 화면 이름 — 사람 말에 「○○ 정산 담당 화면」으로 쓴다 */
export const deskScreen = (desk: SettleDesk): string => `${desk.name} 화면`;
