/**
 * 한 PDF 안의 여러 서류를 ★쪽대로 떼기 전에 고른다★ (순수 함수 · 2026-12-03 「모든 종류의 케이스에 대응」).
 *
 * 판독은 서류마다 쪽 번호를 적으라는 말을 듣지만(lib/prompts) 늘 그러지는 않는다:
 *  · 없는 쪽(파일보다 큰 번호 · 0 · 소수)을 적는다 — 떼다 실패해 그 서류 칸에 ★파일 전체★가 한 벌 더 올라갔다
 *  · 쪽을 하나도 적지 않는다 — 같은 꼴로 파일 전체가 그 칸에 올라갔다
 *  · 어떤 쪽을 어느 서류에도 적지 않는다 — 그 쪽이 올라간 서류 어디에도 없었다(소리 없이 사라졌다)
 *  · 떼지 않는 종류(계약서 · 건축물대장 …)를 둘로 적으며 쪽을 겹치거나 뒤섞는다
 * 그래서 고른다: ★모든 쪽은 어딘가에 들고, 떼지 못한 서류는 말한다.★
 *
 * 규칙
 *  1. 쪽은 파일 안의 것만 · 차례대로 · 한 번씩
 *  2. 떼지 않는 종류는 같은 파일 안에서 하나로 — 처음 나온 자리에(그전에는 맨 뒤로 갔다)
 *  3. 아무 서류에도 없는 쪽 — 쪽을 받지 못한 서류가 하나뿐이고 남은 쪽이 한 덩이로 이어지면 그 서류의 것이다.
 *     아니면 바로 앞 쪽을 가진 서류에 붙인다(앞이 없으면 첫 서류) — 사진대지의 다음 장은 대개 같은 서류다.
 *     이것은 짐작이라 말한다.
 *  4. 끝까지 쪽이 없는 서류는 떼지 않고 말한다 — 그 칸은 비어 「필수 서류 미첨부」로 보인다.
 */
import type { ClassifiedFileInfo, FileNote } from '@/types/intake';
import { pagesText } from './page-list';

/**
 * 여러 쪽이어도 한 파일로 두는 종류 — SK 별첨1 · 현대 운영서비스계약서와 약관처럼 계약 관련 쪽은 늘 한 파일이고,
 * 한전 청구서 · 건축물대장도 여러 장이 한 서류다(lib/prompts 가 같은 것을 판독에 말한다).
 */
export const NO_SPLIT_CATEGORIES = new Set<string>(['계약서', '한전 전기요금 청구서', '건축물대장']);

export interface SplitGroup {
  info: ClassifiedFileInfo;
  /** 1부터 · 차례대로 · 한 번씩 */
  pages: number[];
}

export interface SplitPlan {
  /** 떼어 낼 서류 — 판독이 적은 차례(떼지 않는 종류는 처음 나온 자리) */
  groups: SplitGroup[];
  notes: FileNote[];
}

const byPage = (a: number, b: number) => a - b;

export function planSplit(fileName: string, infos: readonly ClassifiedFileInfo[], pageCount: number): SplitPlan {
  const notes: FileNote[] = [];
  const clean = (pages: readonly number[] | undefined) =>
    [...new Set((pages ?? []).filter((p) => Number.isInteger(p) && p >= 1 && p <= pageCount))].sort(byPage);

  const groups: SplitGroup[] = [];
  const oneOf = new Map<string, SplitGroup>();
  for (const info of infos) {
    const pages = clean(info.pages);
    const same = NO_SPLIT_CATEGORIES.has(info.category) ? oneOf.get(info.category) : undefined;
    if (same) {
      same.pages = clean([...same.pages, ...pages]);
      continue;
    }
    const group: SplitGroup = { info, pages };
    groups.push(group);
    if (NO_SPLIT_CATEGORIES.has(info.category)) oneOf.set(info.category, group);
  }
  if (groups.length === 0) return { groups, notes };

  const owner = new Map<number, SplitGroup>();
  for (const g of groups) for (const p of g.pages) if (!owner.has(p)) owner.set(p, g);
  const left = Array.from({ length: pageCount }, (_, i) => i + 1).filter((p) => !owner.has(p));
  const bare = groups.filter((g) => g.pages.length === 0);
  const oneRun = left.length > 0 && left[left.length - 1] - left[0] === left.length - 1;

  if (left.length > 0 && bare.length === 1 && oneRun) {
    bare[0].pages = left;
  } else if (left.length > 0) {
    const hosts = new Set<SplitGroup>();
    for (const p of left) {
      let host: SplitGroup | undefined;
      for (let q = p - 1; q >= 1 && !host; q -= 1) host = owner.get(q);
      host ??= groups[0];
      host.pages = [...host.pages, p].sort(byPage);
      owner.set(p, host);
      hosts.add(host);
    }
    const names = [...new Set([...hosts].map((h) => h.info.category))];
    notes.push({
      file: fileName,
      ...(names.length === 1 ? { category: names[0] } : {}),
      message: `「${fileName}」 ${pagesText(left)} — 판독이 어느 서류인지 답하지 않아 앞 서류(${names.join(' · ')})에 붙였습니다.`,
    });
  }

  for (const g of groups) {
    if (g.pages.length > 0) continue;
    notes.push({
      file: fileName,
      category: g.info.category,
      message: `「${fileName}」의 「${g.info.category}」 — 판독이 쪽을 적지 않아 따로 떼지 못했습니다. 같은 파일에서 나온 다른 칸을 확인해 주세요.`,
    });
  }
  return { groups: groups.filter((g) => g.pages.length > 0), notes };
}
