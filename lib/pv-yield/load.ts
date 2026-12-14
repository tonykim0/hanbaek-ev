/**
 * 태양광 발전시간 — data/pv 를 서버에서 한 번 읽어 둔다(함수가 뜰 때마다 한 번).
 * ★서버 전용★(node:fs) — 화면 부품은 types.ts 만 부른다. 배포 묶음에는 next.config 의 outputFileTracingIncludes 가 data/pv 를 싣는다.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parsePvData, PV_FILES, type PvData } from './data';

let cached: PvData | null = null;

export function loadPvData(dir = join(process.cwd(), 'data', 'pv')): PvData {
  if (cached) return cached;
  const files = Object.fromEntries(PV_FILES.map((name) => {
    const p = join(dir, name);
    return [name, existsSync(p) ? readFileSync(p, 'utf8') : undefined];
  }));
  cached = parsePvData(files);
  return cached;
}
