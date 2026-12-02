/**
 * 글자는 읽혀야 한다 — 가장 옅은 글자는 slate-500, 가장 작은 글자는 11px(tiny).
 * (2026-12-02 「전체적인 UI 개선」 · 「글자부터」 — 그날 남아 있던 slate-400 글자 209곳 · gray-400 16곳 · 10px 72곳을 올렸다.
 *  규칙은 components/ui.tsx 의 TEXT 머리말에 2026-10-07 부터 있었는데 기계가 안 봐서 자리마다 다시 옅어졌다.)
 *
 * 여기서 보는 것:
 *  ① 글자에 slate-400 · gray-400 · gray-300 을 쓰지 않는다 — 흰 바탕 대비 2.6:1 이하라 11~12px 에서 안 읽힌다.
 *     ★못 누르는 단추(disabled:)도★ — 못 하는 이유가 그 단추 이름이다(화면 규칙 3). 입력칸 안내(placeholder:)만 그대로 둔다.
 *  ② slate-300 은 자리 표시(「—」 · 「·」)와 화면 읽기가 건너뛰는 기호(aria-hidden), 못 누르는 칸에만 —
 *     「해당없음」 · 「비어 있음」 · 「0」 같은 글자는 slate-500 이다(화면 규칙 10 — 빈 값도 읽혀야 정보다).
 *  ③ 10px 이하 활자가 없다 — tailwind 의 fontSize 와 손으로 적은 text-[Npx] 둘 다.
 */
import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { findSources } from './fs';

const FILES = ['components', 'app', 'lib'].flatMap(findSources);
const LINES = FILES.flatMap((file) =>
  readFileSync(file, 'utf8').split('\n').map((text, i, all) => ({ file, line: i + 1, text, next: all.slice(i + 1, i + 3).join('\n') })),
);

/** 그 색 — 앞에 아무 변형도 없거나 disabled: 만 붙은 것(placeholder: · hover: … 는 빼고) */
const bare = (cls: string) => new RegExp(`(^|[^:\\w-])(disabled:)?${cls}\\b`);

describe('글자 대비', () => {
  it('① 글자에 slate-400 · gray-400 · gray-300 을 쓰지 않는다', () => {
    const bad = LINES.filter(({ text }) => ['text-slate-400', 'text-gray-400', 'text-gray-300'].some((c) => bare(c).test(text)))
      .map(({ file, line, text }) => `${file}:${line}  ${text.trim().slice(0, 120)}`);
    expect(bad).toEqual([]);
  });

  it('② slate-300 글자는 「—」 · 「·」 · 기호 · 못 누르는 칸에만', () => {
    const ok = /—|·|×|aria-hidden|cursor-not-allowed/;
    const bad = LINES.filter(({ text, next }) => bare('text-slate-300').test(text) && !ok.test(text) && !ok.test(next))
      .map(({ file, line, text }) => `${file}:${line}  ${text.trim().slice(0, 120)}`);
    expect(bad).toEqual([]);
  });
});

describe('글자 크기', () => {
  it('③ tailwind 활자 단계에 11px 보다 작은 것이 없다', () => {
    const config = readFileSync('tailwind.config.js', 'utf8');
    const sizes = [...config.matchAll(/^\s*(\w+):\s*\['(\d+)px'/gm)].map(([, name, px]) => ({ name, px: Number(px) }));
    expect(sizes.length).toBeGreaterThan(0);
    expect(sizes.filter((s) => s.px < 11)).toEqual([]);
  });

  it('③ text-micro · text-[Npx](10px 이하)를 쓰지 않는다', () => {
    const bad = LINES.filter(({ text }) => /\btext-micro\b|\btext-\[(?:[0-9]|10)px\]/.test(text))
      .map(({ file, line, text }) => `${file}:${line}  ${text.trim().slice(0, 120)}`);
    expect(bad).toEqual([]);
  });
});
