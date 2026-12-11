/**
 * 크론 문(app/api/cron/kepco) — CRON_SECRET 으로만 열리고, 값이 없으면 소리 나게 멈춘다. 한전에 묻는 것 · 적는 것은 흉내 낸다
 * (판정은 test/solar/kepco-health, 기록 · 알림은 test/db/source-health 가 본다).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const probe = vi.hoisted(() => vi.fn(async (): Promise<{ rows: number } | { error: unknown }> => ({ rows: 9 })));
const record = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => ({ changed: false, notified: 0 })));
const probeCyber = vi.hoisted(() => vi.fn(async (): Promise<{ rows: number } | { error: unknown }> => ({ rows: 4 })));
vi.mock('@/lib/solar/sources/kepco', () => ({ probeKepco: probe }));
vi.mock('@/lib/solar/sources/kepco-cyber', () => ({ probeCyber }));
vi.mock('@/lib/data/source-health', () => ({ recordSourceCheck: record }));

import { GET } from '@/app/api/cron/kepco/route';

const get = (auth?: string) => GET(new Request('http://test.local/api/cron/kepco', auth ? { headers: { authorization: auth } } : {}));
const SECRET = 'secret-for-test-0123456789';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  probe.mockClear();
  probeCyber.mockClear();
  record.mockClear();
});

describe('크론 — 한전 여유용량 조회 확인', () => {
  it('CRON_SECRET 이 없으면 [cron] 을 남기고 500 — 조용히 안 도는 일이 없게', async () => {
    vi.stubEnv('CRON_SECRET', '');
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await get('Bearer anything');
    expect(res.status).toBe(500);
    expect(said.mock.calls[0]?.[0]).toBe('[cron] CRON_SECRET 없음 — 한전 조회 확인이 돌지 않는다');
    expect(probe).not.toHaveBeenCalled();
  });

  it('값이 다르거나 없으면 401 — 한전에 묻지 않는다', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);
    expect((await get()).status).toBe(401);
    expect((await get('Bearer wrong')).status).toBe(401);
    expect((await get(SECRET)).status).toBe(401);
    expect(probe).not.toHaveBeenCalled();
  });

  it('되면 「kepco」 에 됨을 적고 [kepco] 한 줄 — console.log 라 감시가 울리지 않는다', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const res = await get(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true, up: true, detail: '9줄', changed: false, notified: 0,
      cyber: { up: true, detail: '4줄', changed: false, notified: 0 },
    });
    expect(record.mock.calls[0]?.[0]).toBe('kepco');
    expect(record.mock.calls[0]?.[1]).toEqual({ ok: true, detail: '9줄' });
    expect(log.mock.calls[0]?.[0]).toBe('[kepco]');
  });

  it('한전 사이버지점도 「kepco-cyber」 줄로 따로 적는다 — 개방포털이 안 돼도 사이버지점은 될 수 있다', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    probe.mockResolvedValueOnce({ error: new Error('[한전] HTTP 503 Service Temporarily Unavailable') });
    probeCyber.mockResolvedValueOnce({ error: new Error('[한전 사이버지점] 응답 없음 (10초)') });
    record.mockResolvedValueOnce({ changed: false, notified: 0 }).mockResolvedValueOnce({ changed: true, notified: 3 });
    const body = (await (await get(`Bearer ${SECRET}`)).json()) as { up: boolean; cyber: { up: boolean; detail: string; changed: boolean; notified: number } };
    expect(body.up).toBe(false);
    expect(body.cyber).toEqual({ up: false, detail: '응답 없음 (10초)', changed: true, notified: 3 });
    expect(record.mock.calls.map((c) => c[0])).toEqual(['kepco', 'kepco-cyber']);
    expect(log.mock.calls[1]?.slice(0, 2)).toEqual(['[kepco] 사이버지점', '안 됨']);
  });

  it('안 되면 그 까닭을 적는다 — 바뀌었으면 알린 수를 돌려준다 · 키는 까닭에 없다', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);
    vi.stubEnv('KEPCO_KEY', 'key-abcdef-123');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    probe.mockResolvedValueOnce({ error: new Error('failed https://x/?apiKey=key-abcdef-123') });
    record.mockResolvedValueOnce({ changed: true, notified: 2 });
    const res = await get(`Bearer ${SECRET}`);
    const body = (await res.json()) as { up: boolean; detail: string; changed: boolean; notified: number };
    expect(body.up).toBe(false);
    expect(body.detail).not.toContain('key-abcdef-123');
    expect([body.changed, body.notified]).toEqual([true, 2]);
  });

  it('적다가 깨지면 [cron] 을 남기고 500', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    record.mockRejectedValueOnce(new Error('db down'));
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await get(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(said.mock.calls[0]?.[0]).toBe('[cron] kepco');
  });
});
