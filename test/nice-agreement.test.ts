/**
 * 나이스 계약서 — 요금제별 별첨 합의서 · 제2조 단가(2026-12-18).
 *
 * 합의서의 단가 줄은 틀(public/nice/template*.docx)의 SDT 넷(900000049~052)이고, 문구는 lib/schema-nice 한 곳이다.
 * 고정요금제의 합의서는 나이스 원본(공동주택 · 고정요금 · 보조/투자)의 줄 차례 그대로여야 한다.
 * 채우기(fillNiceTemplate)는 브라우저 DOM 이 필요해 여기서는 같은 규칙(첫 글자 칸에 값 · 나머지 비움 · null 은 문단째 걷음)을
 * 글자로 흉내 낸다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  computeNiceContractAmount,
  NICE_AGREEMENT_IDS,
  niceAgreementLines,
  niceRemovedSdtIds,
  type NiceFormData,
} from '@/lib/schema-nice';

type Terms = Pick<NiceFormData, 'rateType' | 'contractTerm'>;

async function documentXml(name: string): Promise<string> {
  const zip = await JSZip.loadAsync(readFileSync(join(process.cwd(), 'public/nice', name)));
  return zip.file('word/document.xml')!.async('string');
}

const textOf = (xml: string) =>
  [...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('');
// 빈 문단은 스스로 닫힌다(<w:p …/>) — 그것부터 가려야 다음 문단과 붙지 않는다
const paragraphsOf = (xml: string) => xml.match(/<w:p(?:\s[^>]*)?\/>|<w:p[ >][\s\S]*?<\/w:p>/g) ?? [];
const sdtIdOf = (para: string) => para.match(/<w:id w:val="(9000000\d\d)"\/>/)?.[1];

/** 합의서 「[프로모션]」부터 서명 확인 줄 앞까지 — 빈 줄은 하나로 접고 끝의 빈 줄은 뗀다 */
function agreementOf(xml: string, terms: Terms): string[] {
  const lines = niceAgreementLines(terms);
  const out: string[] = [];
  for (const para of paragraphsOf(xml)) {
    const id = sdtIdOf(para);
    if (id && id in lines) {
      if (lines[id] != null) out.push(lines[id]!);
      continue;
    }
    out.push(textOf(para));
  }
  const start = out.indexOf('[프로모션]');
  const end = out.indexOf('본 계약이 적용되는 별첨 합의서에 대하여 상호 확인 하였습니다.', start);
  const section = out.slice(start, end).filter((t, i, all) => t !== '' || all[i - 1] !== '');
  while (section.at(-1) === '') section.pop();
  return section;
}

const HEAD = [
  '[프로모션]',
  '“공급자”는 “신청자”와 본 계약이 정상적으로 체결 · 운영될 시 프로모션을 제공한다.',
  '',
  '▶ 제공 기간 / 단가 (kwh, vat포함, 당사 회원 기준) ',
];

describe('niceAgreementLines', () => {
  // 원본 계약서의 단가는 280원이지만 한백 지시로 265원(2026-12-18) — 찍히는 글자를 그대로 못 박는다
  it('고정요금제 — 계약기간 내 265원 한 줄 · 조정 단서 한 줄, 기간과 상관없다', () => {
    for (const contractTerm of ['7', '10'] as const) {
      expect(niceRemovedSdtIds({ rateType: 'fixed', contractTerm })).toEqual(
        new Set([NICE_AGREEMENT_IDS.promoTail, NICE_AGREEMENT_IDS.note2])
      );
      expect(niceAgreementLines({ rateType: 'fixed', contractTerm })[NICE_AGREEMENT_IDS.rate]).toBe(
        '본 계약 제 3조 계약기간 내 / 265원'
      );
    }
  });

  it('표준요금 + 프로모션 — ② 220원 줄은 10년 계약에만', () => {
    expect(niceRemovedSdtIds({ rateType: 'promo', contractTerm: '7' })).toEqual(
      new Set([NICE_AGREEMENT_IDS.promoTail])
    );
    expect(niceRemovedSdtIds({ rateType: 'promo', contractTerm: '10' })).toEqual(new Set());
  });
});

describe('합의서 — 두 틀에 채운 모습', () => {
  for (const name of ['template.docx', 'template_invest.docx']) {
    it(`${name} — 고정요금제는 나이스 원본 합의서의 줄 차례 그대로(단가만 265원)`, async () => {
      const xml = await documentXml(name);
      for (const contractTerm of ['7', '10'] as const) {
        expect(agreementOf(xml, { rateType: 'fixed', contractTerm })).toEqual([
          ...HEAD,
          '본 계약 제 3조 계약기간 내 / 265원',
          '',
          '※ 단, 한국전력 전기요금 인상, 정부 정책변경, 법령 개정 등 이에 준하는 불가피한 사유가 발생하는 경우 인상분 적용 조정',
        ]);
      }
    });

    it(`${name} — 프로모션은 틀에 적힌 그대로(코드의 문구 = 틀의 문구)`, async () => {
      const xml = await documentXml(name);
      const inTemplate = Object.fromEntries(
        paragraphsOf(xml).flatMap((p) => {
          const id = sdtIdOf(p);
          return id && Object.values(NICE_AGREEMENT_IDS).includes(id as never) ? [[id, textOf(p)]] : [];
        })
      );
      expect(Object.keys(inTemplate).sort()).toEqual(Object.values(NICE_AGREEMENT_IDS).sort());
      expect(niceAgreementLines({ rateType: 'promo', contractTerm: '10' })).toEqual(inTemplate);
      expect(agreementOf(xml, { rateType: 'promo', contractTerm: '7' })).toEqual([
        ...HEAD,
        '① 정식 사용 개시일로부터 180일 / 149원 적용',
        '',
        '※ 종료 후 나이스차저 홈페이지에 게시된 공시요금 적용',
        '(공시 요금은 한전 전기료 및 기후부 공공요금 인상 등 사정에 따라 변동될 수 있음)',
      ]);
    });
  }
});

describe('제2조 단가 · 본문 — 나이스 원본(고정요금 · 보조/투자)', () => {
  it('계약금액 = 수량 × 단가(보조 360만 · 자체투자 450만)', () => {
    expect(computeNiceContractAmount('3', 'subsidy')).toBe('10,800,000');
    expect(computeNiceContractAmount('3', 'invest')).toBe('13,500,000');
    expect(computeNiceContractAmount('', 'invest')).toBe('');
  });

  it('자체투자 틀 — 나이스 원본(고정요금 · 투자)의 제2조 단가 · 제4조 ② · 제6조 ①', async () => {
    const text = paragraphsOf(await documentXml('template_invest.docx')).map(textOf);
    expect(text).toContain('4,500,000');
    expect(text).not.toContain('3,600,000');
    expect(text).toContain(
      '② “신청자”는 충전시설 설치장소를 무상제공하고, “공급자”는 자신의 투자로 충전시설을 설치하고 계약기간 동안 충전시설을 운영하며 충전 서비스를 제공한다.'
    );
  });

  it('보조 틀 — 단가 360만 · 제4조 ② 「및 환경부 보조」는 그대로', async () => {
    const text = paragraphsOf(await documentXml('template.docx')).map(textOf);
    expect(text).toContain('3,600,000');
    expect(text.some((t) => t.replace(/\s/g, '').includes('자신의투자및환경부보조로충전시설을설치하고'))).toBe(true);
  });

  for (const name of ['template.docx', 'template_invest.docx']) {
    it(`${name} — 제6조 ① 복구비용은 「신청자 또는 책임있는 사용자」`, async () => {
      const text = paragraphsOf(await documentXml(name)).map(textOf);
      expect(text.some((t) => t.endsWith('그 복구비용은 “신청자＂또는 책임있는 사용자가 부담한다.'))).toBe(true);
      expect(text.some((t) => t.endsWith('그 복구비용은 “신청자＂가 부담한다.'))).toBe(false);
    });
  }
});
