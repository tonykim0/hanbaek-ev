/**
 * GET /api/cron/kepco — 한전 여유용량이 다시 조회되는가, 매일 아침 한 번 [Vercel 크론 — vercel.json crons · 22:30 UTC = 한국 오전 7시 30분]
 *
 * 한전 전력데이터 개방포털이 2026-11-24 오후부터 503 이다. 한백 2026-12-07 「한전 503은 매일 다시 시도해보고, 일단 확인 필요로 표시해두자」 —
 * 그동안 모햇 · 루모라 지붕임대 제안서의 한전 칸은 「한전 확인 필요」(빨강)로 짓고(proposal/fill-common GRID_CHECK), 이 크론이 매일 아침
 * 기록이 있는 동네 하나를 세 번까지 묻는다(sources/kepco probeKepco · 판정 lib/solar/kepco-health). 되던 것이 안 되거나 안 되던 것이 되면
 * 한백 관리자에게 태양광 알림 한 줄(lib/data/source-health) — 같은 상태면 적기만 한다.
 * 한전 사이버지점(sources/kepco-cyber — 송전망 여유 · 개방포털이 안 될 때의 배전 여유)도 같이 본다(「kepco-cyber」 줄 · 2026-12-11).
 *
 * 날마다 [kepco] 한 줄을 console.log 로 남긴다 — 이미 아는 끊김으로 감시(watch-prod)가 날마다 울리지 않게. 크론 자체가 깨지면 [cron] + 500.
 * ★CRON_SECRET 으로만 연다★ — /api/cron/agents 와 같다(값이 없으면 [cron] 500 · 미들웨어는 api 를 안 본다 · 넘기기도 비킨다).
 */
import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { recordSourceCheck } from '@/lib/data/source-health';
import { cyberNotice, healthOf, kepcoNotice } from '@/lib/solar/kepco-health';
import { probeKepco } from '@/lib/solar/sources/kepco';
import { probeCyber } from '@/lib/solar/sources/kepco-cyber';

export const dynamic = 'force-dynamic';
// 세 번 × (10초 + 빈 응답이면 한 번 더) + 사이 쉼 — 넉넉히
export const maxDuration = 120;

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error('[cron] CRON_SECRET 없음 — 한전 조회 확인이 돌지 않는다');
    return NextResponse.json({ error: '설정이 없습니다.' }, { status: 500 });
  }
  if (!same(request.headers.get('authorization') ?? '', `Bearer ${secret}`)) {
    return NextResponse.json({ error: '권한이 없습니다.' }, { status: 401 });
  }
  try {
    const at = new Date();
    const [openProbe, cyberProbe] = await Promise.all([probeKepco(), probeCyber()]);
    const now = healthOf(openProbe, process.env.KEPCO_KEY);
    const { changed, notified } = await recordSourceCheck('kepco', now, (prev) => kepcoNotice(now, prev.since, at), at);
    console.log('[kepco]', now.ok ? '됨' : '안 됨', now.detail, ...(changed ? [`— 바뀜 · 알림 ${notified}`] : []));
    const cyber = healthOf(cyberProbe);
    const c = await recordSourceCheck('kepco-cyber', cyber, (prev) => cyberNotice(cyber, prev.since, at), at);
    console.log('[kepco] 사이버지점', cyber.ok ? '됨' : '안 됨', cyber.detail, ...(c.changed ? [`— 바뀜 · 알림 ${c.notified}`] : []));
    return NextResponse.json({
      ok: true,
      up: now.ok,
      detail: now.detail,
      changed,
      notified,
      cyber: { up: cyber.ok, detail: cyber.detail, changed: c.changed, notified: c.notified },
    });
  } catch (err) {
    console.error('[cron] kepco', err);
    return NextResponse.json({ error: '한전 조회를 확인하지 못했습니다.' }, { status: 500 });
  }
}
