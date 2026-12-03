/**
 * 깨진 워드 거르기(lib/docx-check) · 글자 파일 읽기(lib/file-kind) — 2026-12-03.
 *
 * 깨진 꼴은 HB-2026-328 계약서 초안 그대로다: 다른 편집기가 다시 저장하며 체크박스 칸을 두 번 닫았다
 * (`</w:sdtContent></w:sdt>` 겹침). 실제 파일은 운영 서류라 싣지 않고, 같은 양식(public/nice)에 같은 꼴을 만든다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { DOCX_BROKEN, docxProblem, docxRefusal, xmlTagProblem } from '@/lib/docx-check';
import { decodeText, isDocxName, isTextFile, TEXT_PREVIEW_MAX } from '@/lib/file-kind';

const template = (name: string) => readFileSync(join(process.cwd(), 'public/nice', name));

/** 양식의 첫 체크박스 칸을 두 번 닫은 사본 — HB-2026-328 의 꼴 */
async function doubleClosed(): Promise<Buffer> {
  const zip = await JSZip.loadAsync(template('template_invest.docx'));
  const xml = await zip.file('word/document.xml')!.async('string');
  const close = '</w:sdtContent></w:sdt>';
  const at = xml.indexOf(close);
  expect(at).toBeGreaterThan(0);
  zip.file('word/document.xml', xml.slice(0, at) + close + xml.slice(at));
  return zip.generateAsync({ type: 'nodebuffer' });
}

describe('xmlTagProblem', () => {
  it('짝이 맞으면 null — 자기 닫힘 · 주석 · 처리 지시 · 따옴표 안의 > 를 지나간다', () => {
    expect(xmlTagProblem('<?xml version="1.0"?><!-- <x> --><a b=">" c=\'/>\'><b/><c d="1" /><![CDATA[<z>]]></a>')).toBeNull();
  });

  it('두 번 닫힌 칸을 짚는다', () => {
    const xml = '<w:p><w:sdt><w:sdtContent><w:r/></w:sdtContent></w:sdt></w:sdtContent></w:sdt></w:p>';
    expect(xmlTagProblem(xml)).toBe('</w:sdtContent> 앞에서 <w:p> 가 닫히지 않음');
  });

  it('닫히지 않은 태그 · 여는 짝 없는 닫힘 · 끝나지 않은 태그', () => {
    expect(xmlTagProblem('<a><b></b>')).toBe('<a> 가 닫히지 않음');
    expect(xmlTagProblem('</a>')).toBe('여는 짝 없는 </a>');
    expect(xmlTagProblem('<a b="1"')).toBe('<a> 가 끝나지 않음');
  });
});

describe('docxProblem', () => {
  it('나이스 양식 둘은 열린다', async () => {
    expect(await docxProblem(template('template.docx'))).toBeNull();
    expect(await docxProblem(template('template_invest.docx'))).toBeNull();
  });

  it('체크박스 칸을 두 번 닫은 워드는 거른다 — 어느 부분인지 같이', async () => {
    const got = await docxProblem(await doubleClosed());
    expect(got?.reason).toBe(DOCX_BROKEN);
    expect(got?.detail).toMatch(/^word\/document\.xml: /);
  });

  it('워드가 아닌 것', async () => {
    expect((await docxProblem(new TextEncoder().encode('빈파일')))?.reason).toBe('워드 파일이 아닙니다(압축을 풀지 못함)');
    const zip = new JSZip();
    zip.file('a.txt', 'x');
    expect((await docxProblem(await zip.generateAsync({ type: 'uint8array' })))?.reason).toBe('워드 파일이 아닙니다(본문이 없음)');
  });

  it('거절 말 — 계약서 초안 칸은 계약서 작성에서 다시 만드는 길을 말한다(워드는 깨진 파일을 열지 못한다)', () => {
    expect(docxRefusal('초안.docx', DOCX_BROKEN, 'contractDraft')).toBe(
      `초안.docx — ${DOCX_BROKEN}. 계약서 작성에서 다시 만든 파일을 그대로 올려 주세요.`,
    );
    expect(docxRefusal('기타.docx', DOCX_BROKEN, 'etc')).toBe(`기타.docx — ${DOCX_BROKEN}. 만든 프로그램에서 다시 저장해 올려 주세요.`);
  });
});

describe('file-kind — txt · docx', () => {
  it('이름으로 가른다', () => {
    expect(isTextFile({ name: '청구서.TXT' })).toBe(true);
    expect(isTextFile({ name: '청구서.pdf' })).toBe(false);
    expect(isDocxName('초안.DOCX ')).toBe(true);
    expect(isDocxName('초안.doc')).toBe(false);
  });

  it('UTF-8 이 아니면 CP949 로 읽는다 · 길면 자른다', () => {
    expect(decodeText(new TextEncoder().encode('빈파일'))).toBe('빈파일');
    // 「한글」의 CP949 바이트
    expect(decodeText(new Uint8Array([0xc7, 0xd1, 0xb1, 0xdb]))).toBe('한글');
    expect(decodeText(new Uint8Array(0))).toBe('');
    const long = decodeText(new TextEncoder().encode('가'.repeat(TEXT_PREVIEW_MAX + 5)));
    expect(long.endsWith('\n…')).toBe(true);
    expect(long.length).toBe(TEXT_PREVIEW_MAX + 2);
  });
});
