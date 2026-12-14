import { NextResponse } from 'next/server';
import { isHanbaek } from '@/lib/roles';
import { solarGate } from '@/lib/solar/api-gate';
import { calcPvYield, wireResult } from '@/lib/pv-yield/calc';
import { loadPvData } from '@/lib/pv-yield/load';
import { parsePvInput } from '@/lib/pv-yield/parse';

/**
 * POST /api/solar/yield — 태양광 발전시간 계산 한 번(한백 신재생사업처 기획서 v3.0 · lib/pv-yield).
 * 몸은 PvInput(위치 · 설치형태 · 각도 · 포스트 · 난간 · 도형 …). 답은 { ok: true, result } 또는 규칙 위반 { ok: false, errors, warnings, notes }.
 *
 * ★DB 에 아무것도 안 쓰고 바깥 자료를 부르지 않는다★ — 데이터는 저장소의 data/pv(PVGIS 보정표는 미리 지어 둔 것)를 함수가 뜰 때 한 번 읽는다.
 * 계산을 서버에서 하는 까닭은 보정표(약 550KB)를 브라우저 묶음에 싣지 않으려는 것이다. 열람 전용도 쓴다(조회 도구) —
 * 그래서 POST 지만 쓰기 껍데기가 아니라 한백의 눈(isHanbaek)이 문이다(제안서 생성과 같이 한백 안의 도구 — 2026-12-14).
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(req: Request) {
  const { session, denied } = await solarGate();
  if (denied) return denied;
  if (!isHanbaek(session.role)) return NextResponse.json({ error: '발전시간 계산은 한백만 씁니다.' }, { status: 403 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: '몸이 JSON 이 아님' }, { status: 400 });
  }
  const parsed = parsePvInput(body);
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const out = calcPvYield(loadPvData(), parsed.input);
    if (!out.ok) return NextResponse.json(out, { status: 422 });
    return NextResponse.json({ ok: true, result: wireResult(out.result) });
  } catch (err) {
    console.error('[solar-yield]', err);
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: `계산하지 못했습니다 — ${msg}` }, { status: 500 });
  }
}
