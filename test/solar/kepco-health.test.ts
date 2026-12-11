/**
 * 한전 여유용량이 지금 조회되는가(lib/solar/kepco-health · sources/kepco probeKepco) — 매일 아침 크론이 묻고 바뀌면 알린다
 * (한백 2026-12-07 「한전 503은 매일 다시 시도해보고, 일단 확인 필요로 표시해두자」). 기록 · 알림은 test/db/source-health 가 본다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cyberNotice, healthOf, KEPCO_PROBE, kepcoNotice } from '@/lib/solar/kepco-health';
import { probeKepco } from '@/lib/solar/sources/kepco';
import { SourceError } from '@/lib/solar/sources/http';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('healthOf — 물은 결과 → 되는가', () => {
  it('줄이 오면 된다 — 그 줄 수', () => {
    expect(healthOf({ rows: 9 })).toEqual({ ok: true, detail: '9줄' });
  });
  it('답은 왔는데 줄이 없으면 안 된다 — 기록이 있던 동네라 키나 자료가 바뀐 것이다', () => {
    expect(healthOf({ rows: 0 })).toEqual({ ok: false, detail: '시험 동네 기록 없음 — 키 · 자료 확인' });
  });
  it('한전이 던진 것은 짧게 — 상태 번호 · 응답 없음 · 연결 실패 · JSON 아님', () => {
    expect(healthOf({ error: new SourceError('한전', 'HTTP 503 <html>…</html>', 503) })).toEqual({ ok: false, detail: 'HTTP 503' });
    expect(healthOf({ error: new SourceError('한전', '응답 없음 (10초)', undefined, true) }).detail).toBe('응답 없음');
    expect(healthOf({ error: new SourceError('한전', 'TypeError: fetch failed', undefined, true) }).detail).toBe('연결 실패');
    expect(healthOf({ error: new SourceError('한전', 'JSON 아님: <html>') }).detail).toBe('본문이 JSON 아님');
    expect(healthOf({ error: new Error('[한전] KEPCO_KEY 없음') }).detail).toBe('KEPCO_KEY 없음');
  });
  it('키는 까닭에 남기지 않는다', () => {
    const h = healthOf({ error: new Error('bad url https://x/?apiKey=key-1234567 failed') }, 'key-1234567');
    expect(h.detail).not.toContain('key-1234567');
    expect(h.detail).toContain('***');
  });
});

describe('kepcoNotice — 상태가 바뀌었을 때의 알림', () => {
  const since = new Date('2026-11-24T00:00:00+09:00');
  it('돌아오면 초록 「다시 조회됨」 — 언제부터 며칠 안 됐는지와 다시 만들면 된다는 것', () => {
    const n = kepcoNotice({ ok: true, detail: '9줄' }, since, new Date('2026-12-08T07:30:00+09:00'));
    expect(n.kind).toBe('kepcoUp');
    expect(n.title).toBe('다시 조회됨');
    expect(n.body).toBe('11월 24일부터 14일 동안 안 되던 한전 여유용량 조회가 됩니다. 「한전 확인 필요」로 나간 모햇 · 루모라 지붕임대 제안서는 다시 만들면 한전 칸이 찹니다.');
  });
  it('같은 날 끊겼다 돌아오면 「오늘 잠시」', () => {
    const at = new Date('2026-12-08T07:30:00+09:00');
    expect(kepcoNotice({ ok: true, detail: '9줄' }, new Date('2026-12-08T00:10:00+09:00'), at).body.startsWith('오늘 잠시 안 되던')).toBe(true);
  });
  it('끊기면 노랑 「조회 안 됨」 — 그 까닭과, 그동안 제안서의 한전 칸이 「한전 확인 필요」라는 것', () => {
    const n = kepcoNotice({ ok: false, detail: 'HTTP 503' }, since, new Date('2026-12-20T07:30:00+09:00'));
    expect(n.kind).toBe('kepcoDown');
    expect(n.title).toBe('조회 안 됨');
    expect(n.body).toContain('(HTTP 503)');
    expect(n.body).toContain('한전 사이버지점에서 받고');
    expect(n.body).toContain('「한전 확인 필요」');
  });
});

describe('cyberNotice — 한전 사이버지점(화면을 긁는 길)이 바뀌었을 때', () => {
  const since = new Date('2026-12-11T00:00:00+09:00');
  it('끊기면 「사이버지점 조회 안 됨」 — 송전망 여유가 빠진다는 것과 고칠 자리', () => {
    const n = cyberNotice({ ok: false, detail: 'JSON 아님' }, since, new Date('2026-12-12T07:30:00+09:00'));
    expect([n.kind, n.title]).toEqual(['kepcoDown', '사이버지점 조회 안 됨']);
    expect(n.body).toContain('(JSON 아님)');
    expect(n.body).toContain('송전망 여유가 빠지고');
    expect(n.body).toContain('sources/kepco-cyber');
  });
  it('돌아오면 「사이버지점 다시 조회됨」 — 며칠 안 됐는지', () => {
    const n = cyberNotice({ ok: true, detail: '4줄' }, since, new Date('2026-12-14T07:30:00+09:00'));
    expect([n.kind, n.title]).toEqual(['kepcoUp', '사이버지점 다시 조회됨']);
    expect(n.body.startsWith('12월 11일부터 3일 동안')).toBe(true);
  });
});

describe('probeKepco — 기록이 있는 동네를 세 번까지', () => {
  const okBody = JSON.stringify({ data: [1, 2, 3].map((i) => ({ substNm: '부천', mtrNo: '1', dlNm: `선로${i}`, vol1: 1000, vol2: 900, vol3: 800 })) });

  it('부천 심곡본동(41/190) 동 전체를 묻는다 — 키를 싣고', async () => {
    vi.stubEnv('KEPCO_KEY', 'k-test');
    const seen: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      seen.push(url);
      return new Response(okBody, { status: 200 });
    }));
    expect(await probeKepco(3, 0)).toEqual({ rows: 3 });
    const q = new URL(seen[0]).searchParams;
    expect([q.get('metroCd'), q.get('cityCd'), q.get('addrLidong'), q.get('addrJibun'), q.get('apiKey')]).toEqual(['41', '190', '심곡본동', null, 'k-test']);
    expect(KEPCO_PROBE.where.dong).toBe('심곡본동');
    expect(seen).toHaveLength(1);
  });

  it('503 이 두 번 와도 세 번째에 줄이 오면 된다 — 한 번의 실패로 알림이 오가지 않게', async () => {
    vi.stubEnv('KEPCO_KEY', 'k-test');
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn(async () => (++calls < 3 ? new Response('<html>503</html>', { status: 503 }) : new Response(okBody, { status: 200 }))));
    expect(await probeKepco(3, 0)).toEqual({ rows: 3 });
    expect(calls).toBe(3);
  });

  it('세 번 다 못 받으면 마지막에 던진 것 — 더 묻지 않는다', async () => {
    vi.stubEnv('KEPCO_KEY', 'k-test');
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      calls++;
      return new Response('<html>503</html>', { status: 503 });
    }));
    const r = await probeKepco(3, 0);
    expect(calls).toBe(3);
    expect(healthOf(r)).toEqual({ ok: false, detail: 'HTTP 503' });
  });

  it('답은 오는데 기록이 없으면(404) 0줄', async () => {
    vi.stubEnv('KEPCO_KEY', 'k-test');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"message":"NotFound"}', { status: 404 })));
    expect(await probeKepco(2, 0)).toEqual({ rows: 0 });
  });
});
