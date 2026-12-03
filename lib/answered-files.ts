/**
 * 판독이 돌려준 서류 목록을 받을 수 있는 꼴로 고른다 (순수 함수 · 2026-12-03 「모든 종류의 케이스에 대응」).
 *
 * 판독의 답은 JSON 글이라 모양을 믿을 수 없다. 그전에는 고르지 않아:
 *  · ★모르는 종류 이름★(「회의록」 · 「설치신청서」 · 「사업자등록증 사본」)이 오면 그 서류는 칸을 못 찾아
 *    ★어디에도 올라가지 않았다★(lib/intake-auto 가 칸 없는 것을 건너뛴다) — 소리 없이 사라졌다
 *  · 파일 이름이 없거나 글이 아닌 줄, 목록이 배열이 아닌 답은 접수를 통째로 넘어뜨렸다(.normalize 에서 던진다)
 * 그래서 고른다: 이름이 가까우면 그 종류로(띄어쓰기 · 대소문자 · 「사본」 같은 꼬리), 아니면 「기타」 — 판독이 적은 이름은
 * 제목으로 남겨 「기타」 파일 이름에 실린다(buildStandardName). 파일 이름이 없는 줄은 버린다 — 이을 파일이 없다.
 * 쪽 번호는 숫자 · 「3」 · 「3-5」를 받고 나머지는 떼기 전에 lib/split-plan 이 고른다.
 */
import { CATEGORY_TO_KIND } from './doc-category-map';
import type { ClassifiedFileInfo, FileCategory } from '@/types/intake';

const KNOWN = Object.keys(CATEGORY_TO_KIND) as FileCategory[];
const keyOf = (s: string) => s.normalize('NFC').replace(/\s+/g, '').toLowerCase();
const BY_KEY = new Map(KNOWN.map((c) => [keyOf(c), c] as const));

/** 판독이 적은 종류 이름 → 아는 종류. 정할 수 없으면 null */
export function categoryOfAnswer(answer: unknown): FileCategory | null {
  if (typeof answer !== 'string') return null;
  const key = keyOf(answer);
  if (!key) return null;
  const exact = BY_KEY.get(key);
  if (exact) return exact;
  if (key.length < 2) return null;
  // 한쪽이 다른 쪽을 품는 것이 하나뿐일 때만 — 「회의록」은 회의록 두 종류를 다 품어 정할 수 없다
  const near = KNOWN.filter((c) => {
    const k = keyOf(c);
    return k.includes(key) || key.includes(k);
  });
  // 「기타서류」처럼 기타를 품은 이름도 기타다 — 다른 것과 같이 걸리면 그쪽이 맞다
  const named = near.filter((c) => c !== '기타');
  if (named.length === 1) return named[0];
  return named.length === 0 && near.length === 1 ? near[0] : null;
}

function pagesOfAnswer(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: number[] = [];
  for (const p of raw) {
    if (typeof p === 'number') out.push(p);
    else if (typeof p === 'string') {
      const range = /^\s*(\d+)\s*[-~]\s*(\d+)\s*$/.exec(p);
      if (range) {
        const [a, b] = [Number(range[1]), Number(range[2])];
        for (let n = Math.min(a, b); n <= Math.max(a, b) && out.length < 10_000; n += 1) out.push(n);
      } else if (/^\s*\d+\s*$/.test(p)) {
        out.push(Number(p));
      }
    }
  }
  return out;
}

const textOrNull = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);

export interface AnsweredFiles {
  files: ClassifiedFileInfo[];
  /** 이을 파일 이름이 없어 버린 줄 수 */
  dropped: number;
  /** 아는 종류로 정하지 못해 「기타」로 받은 이름 */
  unknown: string[];
}

export function cleanAnsweredFiles(raw: unknown): AnsweredFiles {
  const out: AnsweredFiles = { files: [], dropped: 0, unknown: [] };
  if (!Array.isArray(raw)) return out;
  for (const entry of raw) {
    const e = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const originalName = textOrNull(e.originalName);
    if (!originalName) {
      out.dropped += 1;
      continue;
    }
    const known = categoryOfAnswer(e.category);
    const label = textOrNull(e.category);
    if (!known && label) out.unknown.push(label);
    const title = textOrNull(e.title) ?? (known ? null : label);
    const pages = pagesOfAnswer(e.pages);
    const stamp = textOrNull(e.stamp);
    out.files.push({
      originalName,
      category: known ?? '기타',
      date: typeof e.date === 'string' ? e.date : typeof e.date === 'number' ? String(e.date) : '',
      ...(pages ? { pages } : {}),
      ...(title ? { title } : {}),
      ...(stamp ? { stamp } : {}),
    });
  }
  return out;
}

/**
 * 운영사 목록 — 배열이어야 한다. 글 하나로 오면(「플러그링크」 · 「SK일렉링크, 플러그링크」) 나눠 받는다. 그전에는 글자 그대로
 * 펼쳐져(묶음을 합칠 때 [...CPO]) 「플」 「러」 …가 운영사가 됐다.
 */
export function cposOfAnswer(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[,·/]/) : [];
  return [...new Set(list.filter((c): c is string => typeof c === 'string').map((c) => c.trim()).filter(Boolean))];
}
