/**
 * 한전 여유용량이 지금 조회되는가 — 매일 아침 크론(app/api/cron/kepco)이 한 번 묻고, 되던 것이 안 되거나 안 되던 것이 되면 한백 관리자에게
 * 태양광 알림 한 줄을 남긴다(lib/data/source-health).
 *
 * 한전 전력데이터 개방포털이 2026-11-24 오후부터 접속을 받지 않는다(처음엔 시간 초과 · 연결 실패, 12-07 에는 /503.html 로 넘긴 뒤 HTTP 503).
 * 한백 2026-12-07 「한전 503은 매일 다시 시도해보고, 일단 확인 필요로 표시해두자」 — 그동안 제안서의 한전 칸은 「한전 확인 필요」로 짓고
 * (proposal/fill-common GRID_CHECK), 돌아오면 알린다. 제안서는 저장하지 않아 다시 만들면 한전 칸이 찬다.
 *
 * 묻는 곳은 기록이 있는 동네 하나다(KEPCO_PROBE) — 줄이 오면 된다. 몰린 순간 한 번의 실패로 알림이 오가지 않게 세 번까지 묻는다
 * (sources/kepco probeKepco). 이 파일은 순수하다 — 시험 test/solar/kepco-health.
 */
import { dayOf, daysSince } from '@/lib/date';
import { SourceError } from './sources/http';

/** 묻는 곳 — 부천 심곡본동(부천시 41/190 · 동 전체). 2026-11-03 실측 9줄(sources/kepco kepcoCodes 의 주석) */
export const KEPCO_PROBE = {
  code: { sido: '41', sigungu: '190' },
  where: { dong: '심곡본동', ri: null, jibun: null },
} as const;

/** 한 번 물은 결과 — 받은 줄 수, 또는 던진 것 */
export type ProbeResult = { rows: number } | { error: unknown };

/** 그날 본 것 — 되는가와 그 까닭(짧게 — 로그 · 알림 글에 그대로 선다) */
export type Health = { ok: boolean; detail: string };

/** 까닭 머리의 「[한전] 」은 뗀다 — 알림 머리가 이미 「한전 여유용량」이다 */
const bare = (m: string) => m.replace(/^\[[^\]]*\]\s*/, '');

/**
 * 물은 결과 → 되는가. 줄이 와야 된다 — 답은 왔는데 줄이 없으면(404 · 401) 기록이 있던 동네라 키나 자료가 바뀐 것이다.
 * 키는 까닭에 남기지 않는다(getJson 은 주소를 싣지 않지만, 바깥 오류의 글은 모른다).
 */
export function healthOf(r: ProbeResult, secret?: string | null): Health {
  if ('rows' in r) return r.rows > 0 ? { ok: true, detail: `${r.rows}줄` } : { ok: false, detail: '시험 동네 기록 없음 — 키 · 자료 확인' };
  const e = r.error;
  let detail: string;
  if (e instanceof SourceError) {
    detail = e.timedOut
      ? /응답 없음/.test(e.message) ? '응답 없음' : '연결 실패'
      : e.status !== undefined ? `HTTP ${e.status}`
        : /JSON 아님/.test(e.message) ? '본문이 JSON 아님' : bare(e.message);
  } else {
    detail = e instanceof Error ? bare(e.message) : String(e);
  }
  if (secret) detail = detail.split(secret).join('***');
  return { ok: false, detail: detail.slice(0, 120) };
}

/** 알림의 갈래 — 돌아옴(초록) · 끊김(노랑). types/project NotificationKind */
export type KepcoNotice = { kind: 'kepcoUp' | 'kepcoDown'; title: string; body: string };

const monthDay = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`;

/**
 * 상태가 바뀌었을 때의 알림 — 지금 본 것(now)과 그때까지의 상태가 시작된 때(prevSince). 돌아왔으면 언제부터 며칠 안 됐는지,
 * 끊겼으면 그 까닭. 머리(「한전 여유용량」) · 누르면 가는 곳(제안서 생성)은 알림 목록이 단다(components/NotificationList).
 */
export function kepcoNotice(now: Health, prevSince: Date, at: Date): KepcoNotice {
  if (now.ok) {
    const from = dayOf(prevSince);
    const days = daysSince(from, at);
    const since = days === 0 ? '오늘 잠시' : `${monthDay(from)}부터 ${days}일 동안`;
    return {
      kind: 'kepcoUp',
      title: '다시 조회됨',
      body: `${since} 안 되던 한전 여유용량 조회가 됩니다. 「한전 확인 필요」로 나간 모햇 · 루모라 지붕임대 제안서는 다시 만들면 한전 칸이 찹니다.`,
    };
  }
  return {
    kind: 'kepcoDown',
    title: '조회 안 됨',
    body: `한전 개방포털에서 여유용량이 조회되지 않습니다(${now.detail}). 그동안 부지 검토의 계통 자료는 한전 사이버지점에서 받고, 그것도 안 되면 모햇 · 루모라 지붕임대 제안서의 한전 칸은 「한전 확인 필요」로 나갑니다. 매일 아침 다시 확인합니다.`,
  };
}

/**
 * 한전 사이버지점(sources/kepco-cyber — 웹 화면의 JSP)이 바뀌었을 때의 알림. 송전망 여유는 거기에만 있고, 개방포털이 안 될 때의 배전 여유도
 * 거기서 받는다. 화면을 긁는 길이라 한전이 화면을 바꾸면 소리 없이 깨진다 — 그래서 크론이 같이 본다(2026-12-11).
 */
export function cyberNotice(now: Health, prevSince: Date, at: Date): KepcoNotice {
  if (now.ok) {
    const from = dayOf(prevSince);
    const days = daysSince(from, at);
    const since = days === 0 ? '오늘 잠시' : `${monthDay(from)}부터 ${days}일 동안`;
    return { kind: 'kepcoUp', title: '사이버지점 다시 조회됨', body: `${since} 안 되던 한전 사이버지점 조회(송전망 여유 · 배전 여유)가 됩니다.` };
  }
  return {
    kind: 'kepcoDown',
    title: '사이버지점 조회 안 됨',
    body: `한전 사이버지점에서 계통 자료가 조회되지 않습니다(${now.detail}). 부지 검토에 송전망 여유가 빠지고, 개방포털도 안 되면 배전 여유도 못 받습니다. 한전이 화면을 바꿨으면 받는 코드(sources/kepco-cyber)를 고쳐야 합니다.`,
  };
}
