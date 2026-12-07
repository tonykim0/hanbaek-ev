/** 바깥 자료의 시간 초과 한 번 더(lib/solar/sources/http onceMoreOnTimeout) — 한전이 한 번 10초 안에 답하지 않아 제안서의 한전 표가 빠졌다 */
import { describe, expect, it } from 'vitest';
import { getJson, onceMoreOnTimeout, retryOnTimeout, SourceError } from '@/lib/solar/sources/http';
import { portalErrorOf, registerTitles } from '@/lib/solar/sources/bldg';
import { parsePnu } from '@/lib/solar/pnu';

const timeout = () => new SourceError('한전', '응답 없음 (10초)', undefined, true);

describe('onceMoreOnTimeout', () => {
  it('시간 초과 뒤 두 번째에 답하면 그 답', async () => {
    let calls = 0;
    const r = await onceMoreOnTimeout(async () => {
      if (++calls === 1) throw timeout();
      return 'rows';
    }, 0);
    expect(r).toBe('rows');
    expect(calls).toBe(2);
  });

  it('두 번 다 시간 초과면 그 실패를 던진다 — 세 번은 묻지 않는다', async () => {
    let calls = 0;
    await expect(
      onceMoreOnTimeout(async () => {
        calls++;
        throw timeout();
      }, 0),
    ).rejects.toThrow('[한전] 응답 없음 (10초)');
    expect(calls).toBe(2);
  });

  it('연결 실패(fetch 의 TypeError)도 「답 없음」으로 한 번 더 묻는다', async () => {
    const real = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      if (++calls === 1) throw new TypeError('fetch failed');
      return new Response('{"data":[]}', { status: 200 });
    }) as typeof fetch;
    try {
      expect(await onceMoreOnTimeout(() => getJson('한전', 'https://example.invalid/'), 0)).toEqual({ data: [] });
      expect(calls).toBe(2);
    } finally {
      globalThis.fetch = real;
    }
  });

  it('시간 초과가 아닌 실패(키 없음 · HTTP 500)는 다시 묻지 않는다', async () => {
    for (const err of [new Error('[한전] KEPCO_KEY 없음'), new SourceError('한전', 'HTTP 500', 500)]) {
      let calls = 0;
      await expect(
        onceMoreOnTimeout(async () => {
          calls++;
          throw err;
        }, 0),
      ).rejects.toBe(err);
      expect(calls).toBe(1);
    }
  });
});

describe('retryOnTimeout', () => {
  it('more 번까지 더 묻는다 — 세 번째에 답하면 그 답', async () => {
    let calls = 0;
    const r = await retryOnTimeout(async () => {
      if (++calls < 3) throw timeout();
      return 'rows';
    }, 2, 0);
    expect(r).toBe('rows');
    expect(calls).toBe(3);
  });
  it('끝까지 답이 없으면 마지막 실패 — 더 묻지 않는다', async () => {
    let calls = 0;
    await expect(
      retryOnTimeout(async () => {
        calls++;
        throw timeout();
      }, 2, 0),
    ).rejects.toThrow('[한전] 응답 없음 (10초)');
    expect(calls).toBe(3);
  });
});

/** 공공데이터포털이 뒤의 국토교통부 서버를 5초 안에 못 받아 끊은 응답 — 2026-12-07 실제 본문 모양 */
const PORTAL_TIMEOUT = JSON.stringify({
  OpenAPI_ServiceResponse: { cmmMsgHeader: { errMsg: 'SERVICETIMEOUT_ERROR', returnAuthMsg: '서비스 연결실패 에러', returnReasonCode: '05' } },
});

describe('건축물대장 — 포털의 오류 봉투(sources/bldg portalErrorOf)', () => {
  it('SERVICETIMEOUT_ERROR(포털이 끊음)만 「답 없음」으로 — 사유는 짧게', () => {
    const cut = portalErrorOf(new SourceError('건축물대장', `HTTP 503 ${PORTAL_TIMEOUT}`, 503));
    expect(cut).toBeInstanceOf(SourceError);
    expect((cut as SourceError).timedOut).toBe(true);
    expect((cut as SourceError).message).toBe('[건축물대장] 서버 응답 없음 — 공공데이터포털이 5초 만에 끊음');
  });
  it('키 · 한도 같은 다른 포털 오류는 다시 묻지 않고 글만 짧게 — 봉투가 아니면 그대로', () => {
    const key = JSON.stringify({
      OpenAPI_ServiceResponse: { cmmMsgHeader: { errMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR', returnAuthMsg: '등록되지 않은 서비스키', returnReasonCode: '30' } },
    });
    const bad = portalErrorOf(new SourceError('건축물대장', `HTTP 403 ${key}`, 403)) as SourceError;
    expect(bad.message).toBe('[건축물대장] 공공데이터포털 오류 30 — 등록되지 않은 서비스키');
    expect(bad.timedOut).toBe(false);
    for (const other of [new SourceError('건축물대장', 'HTTP 503 <html>점검</html>', 503), new Error('x')]) expect(portalErrorOf(other)).toBe(other);
  });

  it('끊긴 뒤 다시 물어 받는다 — 표제부를 그대로', async () => {
    const real = globalThis.fetch;
    const key = process.env.DATA_GO_KR_KEY;
    process.env.DATA_GO_KR_KEY = 'test-key';
    let calls = 0;
    globalThis.fetch = (async () => {
      if (++calls < 3) return new Response(PORTAL_TIMEOUT, { status: 503 });
      const item = { dongNm: '1동', mainAtchGbCdNm: '주건축물', archArea: '1200.5', mainPurpsCdNm: '공장' };
      return new Response(JSON.stringify({ response: { header: { resultCode: '00' }, body: { items: { item }, totalCount: 1 } } }), { status: 200 });
    }) as typeof fetch;
    try {
      const rows = await retryOnTimeout(() => registerTitles(parsePnu('4313012345100010000')!), 2, 0);
      expect(rows).toMatchObject([{ dong: '1동', main: true, archArea: 1200.5, use: '공장' }]);
      expect(calls).toBe(3);
    } finally {
      globalThis.fetch = real;
      if (key === undefined) delete process.env.DATA_GO_KR_KEY;
      else process.env.DATA_GO_KR_KEY = key;
    }
  });
});
