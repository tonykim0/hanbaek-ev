/** 바깥 API 한 번 — 시간 제한을 두고, 실패는 이유가 보이는 Error 로 바꾼다. */
export class SourceError extends Error {
  constructor(
    public source: string,
    message: string,
    /** 응답은 왔는데 200 이 아닐 때의 HTTP 상태 — 「기록 없음(404)」과 고장을 가르려고 */
    public status?: number,
    /** 답이 없었다(시간 초과 · 연결 실패) — 그 순간만 몰린 것일 수 있어 한 번 더 물을 만하다(onceMoreOnTimeout) */
    public timedOut = false,
  ) {
    super(`[${source}] ${message}`);
  }
}

/** 잠깐 쉬기 — 바깥 자료가 헛 응답을 줄 때 한 번 더 묻기 전에 */
export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * 시간 초과면 잠깐 쉬고 한 번 더 — 다른 실패는 그대로 던진다. 한전이 한 번 10초 안에 답하지 않아 계통 칸과 모햇 제안서 8쪽의
 * 한전 여유용량 표가 통째로 빠진 일이 있었다(2026-11-24 운영).
 */
export function onceMoreOnTimeout<T>(f: () => Promise<T>, pauseMs = 500): Promise<T> {
  return retryOnTimeout(f, 1, pauseMs);
}

/** 시간 초과면 잠깐 쉬고 more 번까지 더 묻는다 — 마지막 실패를 던진다. 다른 실패는 바로 던진다. */
export async function retryOnTimeout<T>(f: () => Promise<T>, more: number, pauseMs = 500): Promise<T> {
  for (let left = more; ; left--) {
    try {
      return await f();
    } catch (err) {
      if (left <= 0 || !(err instanceof SourceError && err.timedOut)) throw err;
      await sleep(pauseMs);
    }
  }
}

/**
 * 실패한 응답의 본문을 한 줄로 — 오류 글은 부지 검토의 사실 칸에 그대로 서고, 상담 접수 때 현장의 부지 검토 모습에도 적힌다.
 * HTML 쪽(한전 개방포털의 503 「Service Temporarily Unavailable」 쪽 — 2026-11-24 부터)은 제목만 남긴다: 태그째 「한전 자료」 칸에 섰다.
 * HTML 이 아니면 앞 200자 그대로다 — 건축물대장의 오류 JSON 은 bldg portalErrorOf 가 그 글에서 칸을 읽는다.
 */
export function bodyLine(text: string, status?: number): string {
  if (!/^\s*<(!doctype\s+html|html)/i.test(text)) return text.slice(0, 200);
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text)?.[1] ?? text.replace(/<[^>]*>/g, ' ');
  const line = title.replace(/\s+/g, ' ').trim();
  // 제목이 상태 번호로 시작하면(「503 Service …」) 앞의 「HTTP 503」과 겹친다
  return (status !== undefined && line.startsWith(`${status} `) ? line.slice(String(status).length + 1) : line).slice(0, 200);
}

export async function getJson<T = unknown>(
  source: string,
  url: string,
  timeoutMs = 10_000,
  headers?: Record<string, string>,
): Promise<T> {
  return fetchJson<T>(source, url, { headers }, timeoutMs, (res) => res.text());
}

/**
 * 폼을 보내고 JSON 을 받는다 — 한전 사이버지점(lib/solar/sources/kepco-cyber)의 JSP 는 폼을 EUC-KR 로 읽어서 글자를 EUC-KR 로 적어
 * 보낸다(UTF-8 로 보내면 「광덕면」이 깨진 채 묻고 빈 목록이 온다 — 2026-12-11 실측). 답은 쪽마다 UTF-8 · EUC-KR 이 갈려 둘 다 받는다.
 */
export async function postFormJson<T = unknown>(source: string, url: string, form: Record<string, string>, timeoutMs = 10_000): Promise<T> {
  return fetchJson<T>(
    source,
    url,
    { method: 'POST', body: eucKrForm(form), headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=EUC-KR' } },
    timeoutMs,
    async (res) => decodeEither(new Uint8Array(await res.arrayBuffer())),
  );
}

/** GET 으로 JSON — 답이 EUC-KR 일 수 있는 쪽(사이버지점의 송전망 여유 현황 지도) */
export async function getJsonAnyEncoding<T = unknown>(source: string, url: string, timeoutMs = 10_000): Promise<T> {
  return fetchJson<T>(source, url, {}, timeoutMs, async (res) => decodeEither(new Uint8Array(await res.arrayBuffer())));
}

async function fetchJson<T>(
  source: string,
  url: string,
  init: RequestInit,
  timeoutMs: number,
  read: (res: Response) => Promise<string>,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === 'TimeoutError';
    // 연결 실패(fetch 의 TypeError — 연결 시간 초과 · 끊김)도 그 순간만의 일일 수 있어 같이 한 번 더 묻는다(운영 2026-11-24 「fetch failed」)
    const noAnswer = timedOut || err instanceof TypeError;
    throw new SourceError(source, timedOut ? `응답 없음 (${timeoutMs / 1000}초)` : String(err), undefined, noAnswer);
  }
  const text = await read(res);
  if (!res.ok) throw new SourceError(source, `HTTP ${res.status} ${bodyLine(text, res.status)}`, res.status);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new SourceError(source, `JSON 아님: ${bodyLine(text)}`);
  }
}

/** UTF-8 로 읽히면 그것, 아니면 EUC-KR */
export function decodeEither(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('euc-kr').decode(bytes);
  }
}

/**
 * EUC-KR 바이트 표 — 꾸러미를 더하지 않으려고 TextDecoder('euc-kr')(WHATWG 의 EUC-KR = CP949)를 거꾸로 돌려 한 번 짓는다
 * (두 바이트 글자 약 2.4만 개 · 처음 부를 때만).
 */
let eucKrTable: Map<string, [number, number]> | null = null;
function eucKrOf(ch: string): [number, number] | null {
  if (!eucKrTable) {
    const table = new Map<string, [number, number]>();
    const dec = new TextDecoder('euc-kr');
    for (let lead = 0x81; lead <= 0xfe; lead++)
      for (let trail = 0x41; trail <= 0xfe; trail++) {
        const c = dec.decode(new Uint8Array([lead, trail]));
        if (c.length === 1 && c !== '�' && !table.has(c)) table.set(c, [lead, trail]);
      }
    eucKrTable = table;
  }
  return eucKrTable.get(ch) ?? null;
}

const hex = (b: number) => `%${b.toString(16).toUpperCase().padStart(2, '0')}`;

/** 폼 본문을 EUC-KR 퍼센트 인코딩으로 — EUC-KR 에 없는 글자는 「?」 */
export function eucKrForm(form: Record<string, string>): string {
  const enc = (s: string) => {
    let out = '';
    for (const ch of s) {
      const code = ch.codePointAt(0)!;
      if (code < 0x80) out += /[A-Za-z0-9\-_.*]/.test(ch) ? ch : ch === ' ' ? '+' : hex(code);
      else out += (eucKrOf(ch) ?? [0x3f]).map(hex).join('');
    }
    return out;
  };
  return Object.entries(form)
    .map(([k, v]) => `${enc(k)}=${enc(v)}`)
    .join('&');
}

export function qs(params: Record<string, string | number | undefined | null>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.set(k, String(v));
  return u.toString();
}
