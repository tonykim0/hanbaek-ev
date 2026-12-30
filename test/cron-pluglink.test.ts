/**
 * 크론 문(app/api/cron/pluglink) — CRON_SECRET 으로만 열리고, 한 곳이라도 넣지 못하면 소리 나게 500. 맞추는 일은 흉내 낸다
 * (실제로 넣는 것은 test/db/pluglink-approvals 가 본다).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const done = { set: ['HB-2026-901'], failed: [] as string[], same: 3, issues: [], closed: 0 };
const run = vi.hoisted(() => vi.fn());
vi.mock('@/lib/pluglink-approvals-run', () => ({ syncPluglinkApprovals: run }));

import { GET } from '@/app/api/cron/pluglink/route';

const SECRET = 'secret-for-test-0123456789';
const get = (auth?: string) => GET(new Request('http://test.local/api/cron/pluglink', auth ? { headers: { authorization: auth } } : {}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  run.mockReset();
});

describe('크론 — 플러그링크 승인일', () => {
  it('CRON_SECRET 이 없으면 500, 값이 다르면 401 — 돌지 않는다', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('CRON_SECRET', '');
    expect((await get(`Bearer ${SECRET}`)).status).toBe(500);
    expect(String(said.mock.calls[0]?.[0])).toMatch(/^\[cron\] CRON_SECRET 없음/);
    vi.stubEnv('CRON_SECRET', SECRET);
    for (const auth of [undefined, 'Bearer wrong', SECRET]) expect((await get(auth)).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it('돌면 200 — 못 넣은 현장이 있거나 깨지면 500', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    run.mockResolvedValueOnce(done);
    const ok = await get(`Bearer ${SECRET}`);
    expect([ok.status, await ok.json()]).toEqual([200, { ok: true, ...done }]);
    run.mockResolvedValueOnce({ ...done, failed: ['HB-2026-902'] });
    expect((await get(`Bearer ${SECRET}`)).status).toBe(500);
    run.mockRejectedValueOnce(new Error('sheet closed'));
    expect((await get(`Bearer ${SECRET}`)).status).toBe(500);
    expect(said.mock.calls.at(-1)?.[0]).toBe('[cron] pluglink');
  });
});
