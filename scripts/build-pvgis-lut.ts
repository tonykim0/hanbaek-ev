/**
 * 태양광 발전시간 — 경사 · 방위별 발전량 표(PVGIS LUT)를 짓는다.
 * 기획서 「태양광 부지검토 — 발전시간·입사각 …」 v3.0(한백 신재생사업처 2026-12-14) 6.3 · 쓰는 곳은 lib/pv-yield(경사 · 방위 보정 F · 월별).
 *
 *   npx tsx scripts/build-pvgis-lut.ts [--cache <jsonl>] [--concurrency 5] [--force]
 *
 * 18 대표점(data/pv/sido_points.json — 시도 17곳 중 경기를 남부 · 북부로, 「경기」 줄은 경기남부와 같은 점이라 뺀다)마다
 * β 0 한 번 + β 13가지 × γ 24가지 = 313번, 모두 5,634번 PVcalc 를 부른다(한 번 2~3초 · 동시 5개면 약 45분).
 * ★콘솔은 실행 중에 PVGIS 를 부르지 않는다★ — 브라우저는 못 부르고(CORS) 기획서가 「런타임에 외부 API 를 부르지 않는다」라서,
 * 이 스크립트로 한 번 짓고 결과 data/pv/pvgis_lut.json 을 커밋한다. 받은 것은 cache(줄마다 한 번)에 적어 끊겨도 이어 받는다.
 * 다 받으면 점검하고(모든 지역 15|0 · β 0 이 γ 와 무관 · ±γ 대칭 5% · ΣE_m ≈ E_y 1% · 기획서 검산값 셋) 통과해야 쓴다(--force 면 그래도 쓴다).
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '..');
const POINTS = resolve(ROOT, 'data/pv/sido_points.json');
const OUT = resolve(ROOT, 'data/pv/pvgis_lut.json');
const API = 'https://re.jrc.ec.europa.eu/api/v5_3/PVcalc';

export const LUT_BETAS = [0, 5, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60];
export const LUT_GAMMAS = Array.from({ length: 24 }, (_, i) => -180 + i * 15);

type Point = { lat: number; lon: number };
type Got = { ey: number; em: number[]; laoi: number | null };

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const CACHE = resolve(arg('--cache') ?? resolve(ROOT, '.pvgis-lut-cache.jsonl'));
const CONCURRENCY = Math.max(1, Math.min(5, Number(arg('--concurrency') ?? 5)));
const FORCE = process.argv.includes('--force');

const keyOf = (region: string, beta: number, gamma: number) => `${region}|${beta}|${gamma}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function call(p: Point, beta: number, gamma: number): Promise<Got> {
  const qs = new URLSearchParams({
    lat: String(p.lat), lon: String(p.lon), peakpower: '1', loss: '14', angle: String(beta), aspect: String(gamma),
    usehorizon: '0', raddatabase: 'PVGIS-ERA5', outputformat: 'json',
  });
  let last: unknown = null;
  for (let attempt = 0; attempt <= 4; attempt++) {
    if (attempt > 0) await sleep(1000 * 2 ** (attempt - 1));
    try {
      const res = await fetch(`${API}?${qs}`, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) { last = new Error(`HTTP ${res.status}`); continue; }
      const body = (await res.json()) as {
        outputs: { totals: { fixed: { E_y: number; l_aoi?: number } }; monthly: { fixed: { month: number; E_m: number }[] } };
      };
      const fixed = body.outputs.totals.fixed;
      const em = [...body.outputs.monthly.fixed].sort((a, b) => a.month - b.month).map((m) => m.E_m);
      if (!Number.isFinite(fixed.E_y) || em.length !== 12) { last = new Error('모양이 다른 응답'); continue; }
      return { ey: fixed.E_y, em, laoi: Number.isFinite(fixed.l_aoi) ? (fixed.l_aoi as number) : null };
    } catch (err) {
      last = err;
    }
  }
  throw new Error(`PVGIS ${p.lat},${p.lon} β${beta} γ${gamma}: ${last instanceof Error ? last.message : String(last)}`);
}

function loadCache(): Map<string, Got> {
  const got = new Map<string, Got>();
  if (!existsSync(CACHE)) return got;
  for (const line of readFileSync(CACHE, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const row = JSON.parse(line) as { key: string } & Got;
    got.set(row.key, { ey: row.ey, em: row.em, laoi: row.laoi });
  }
  return got;
}

async function main() {
  const points = JSON.parse(readFileSync(POINTS, 'utf8')) as Record<string, Point>;
  const regions = Object.keys(points).filter((r) => r !== '경기');
  if (regions.length !== 18) throw new Error(`대표점이 18곳이 아니다: ${regions.length}`);

  const jobs: { region: string; beta: number; gamma: number }[] = [];
  for (const region of regions) {
    jobs.push({ region, beta: 0, gamma: 0 });
    for (const beta of LUT_BETAS.slice(1)) for (const gamma of LUT_GAMMAS) jobs.push({ region, beta, gamma });
  }
  const got = loadCache();
  const todo = jobs.filter((j) => !got.has(keyOf(j.region, j.beta, j.gamma)));
  console.log(`[pvgis] 전체 ${jobs.length} · 받아 둔 것 ${jobs.length - todo.length} · 남은 것 ${todo.length} (동시 ${CONCURRENCY})`);

  const started = Date.now();
  let done = 0;
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const j = todo[next++];
      const r = await call(points[j.region], j.beta, j.gamma);
      got.set(keyOf(j.region, j.beta, j.gamma), r);
      appendFileSync(CACHE, `${JSON.stringify({ key: keyOf(j.region, j.beta, j.gamma), ...r })}\n`);
      done++;
      if (done % 100 === 0 || done === todo.length) {
        const per = (Date.now() - started) / done;
        console.log(`[pvgis] ${done}/${todo.length} · 남은 시간 약 ${Math.round((per * (todo.length - done)) / 60000)}분`);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const at = (region: string, beta: number, gamma: number): Got => {
    const r = got.get(keyOf(region, beta, beta === 0 ? 0 : gamma));
    if (!r) throw new Error(`빠진 칸 ${keyOf(region, beta, gamma)}`);
    return r;
  };
  const out = {
    source: 'PVGIS v5.3 PVcalc · PVGIS-ERA5 · peakpower 1 · loss 14 · usehorizon 0 — scripts/build-pvgis-lut.ts',
    generated: new Date().toISOString().slice(0, 10),
    betas: LUT_BETAS,
    gammas: LUT_GAMMAS,
    /** 지역마다 ey[β][γ] 연간 kWh/kWp · em[β][γ][월] · laoi[β][γ] 입사각 손실 % — β 0 은 한 번 받아 γ 마다 같은 값 */
    regions: Object.fromEntries(regions.map((region) => [region, {
      lat: points[region].lat,
      lon: points[region].lon,
      ey: LUT_BETAS.map((b) => LUT_GAMMAS.map((g) => at(region, b, g).ey)),
      em: LUT_BETAS.map((b) => LUT_GAMMAS.map((g) => at(region, b, g).em)),
      laoi: LUT_BETAS.map((b) => LUT_GAMMAS.map((g) => at(region, b, g).laoi)),
    }])),
  };

  const problems: string[] = [];
  const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
  for (const region of regions) {
    const ey = (b: number, g: number) => at(region, b, g).ey;
    if (!got.has(keyOf(region, 15, 0))) problems.push(`${region} 15|0 없음`);
    for (const b of LUT_BETAS.slice(1)) {
      for (const g of LUT_GAMMAS) {
        const mirror = g === -180 || g === 0 ? g : -g;
        const diff = Math.abs(ey(b, g) - ey(b, mirror)) / ey(b, g);
        if (diff >= 0.05) problems.push(`${region} ${b}|${g} 대칭 어긋남 ${(diff * 100).toFixed(1)}%`);
        const r = at(region, b, g);
        const sum = r.em.reduce((s, v) => s + v, 0);
        if (Math.abs(sum - r.ey) / r.ey > 0.01) problems.push(`${region} ${b}|${g} ΣE_m ${sum.toFixed(1)} ≠ E_y ${r.ey}`);
      }
    }
  }
  const checks: [string, number, number, number][] = [['대전', 15, 0, 1333.5], ['대전', 20, 0, 1366.0], ['경기북부', 12, 0, 1303.1]];
  for (const [region, b, g, want] of checks) {
    const v = at(region, b, g).ey;
    if (!near(v, want, 0.5)) problems.push(`검산 ${region} ${b}|${g} = ${v} (기획서 ${want})`);
  }
  if (problems.length) {
    console.error(`[pvgis] 점검 ${problems.length}건\n${problems.slice(0, 40).join('\n')}`);
    if (!FORCE) process.exit(1);
  }
  writeFileSync(OUT, `${JSON.stringify(out)}\n`);
  console.log(`[pvgis] 씀 ${OUT} (${Math.round(readFileSync(OUT).length / 1024)}KB) · 점검 ${problems.length ? `${problems.length}건 — --force` : '통과'}`);
}

main().catch((err) => {
  console.error('[pvgis]', err instanceof Error ? err.message : err);
  process.exit(1);
});
