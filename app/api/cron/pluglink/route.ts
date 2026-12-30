/**
 * GET /api/cron/pluglink — 플러그링크 시트의 기후부 승인일을 콘솔에, 매일 아침 한 번 [Vercel 크론 — vercel.json crons · 23:10 UTC = 한국 오전 8시 10분]
 *
 * 한백 2026-12-30 「매일 AI열을 보고 현장별로 승인일이 추가되면 … 기후부 승인일을 업데이트 해줘」. 하는 일은 lib/pluglink-approvals-run.
 * 시트를 못 읽거나 한 곳이라도 넣지 못하면 500 — 감시(watch-prod)가 본다. 날마다 [pluglink] 한 줄을 console.log 로 남긴다.
 * ★CRON_SECRET 으로만 연다★ — /api/cron/agents 와 같다(값이 없으면 [cron] 500 · 미들웨어는 api 를 안 본다 · 넘기기도 비킨다).
 */
import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { syncPluglinkApprovals } from '@/lib/pluglink-approvals-run';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error('[cron] CRON_SECRET 없음 — 플러그링크 승인일을 맞추지 않는다');
    return NextResponse.json({ error: '설정이 없습니다.' }, { status: 500 });
  }
  if (!same(request.headers.get('authorization') ?? '', `Bearer ${secret}`)) {
    return NextResponse.json({ error: '권한이 없습니다.' }, { status: 401 });
  }
  try {
    const r = await syncPluglinkApprovals();
    console.log(`[pluglink] 승인일 넣음 ${r.set.length} · 못 넣음 ${r.failed.length} · 같음 ${r.same} · 확인 필요 ${r.issues.length}`, r.set.join(' '));
    return NextResponse.json({ ok: r.failed.length === 0, ...r }, { status: r.failed.length ? 500 : 200 });
  } catch (err) {
    console.error('[cron] pluglink', err);
    return NextResponse.json({ error: '플러그링크 승인일을 맞추지 못했습니다.' }, { status: 500 });
  }
}
