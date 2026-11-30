/**
 * 기설치 엑셀 ↔ 증빙 대조의 판정 — 판독이 읽어 온 숫자를 받아 코드가 가른다.
 *
 * 금천효성1차(충북 청주)가 실제 모양이다: 엑셀 세 줄(2018 신규 4 · 2021 신규 4 · 2025 신규 8 = 16기)과
 * 행위신고증명서 세 장(0→4 · 4→8 · 8→16).
 */
import { describe, expect, it } from 'vitest';
import type { LegacyRow, LegacySheet } from '@/lib/legacy-sheet';
import { actsOf } from '@/lib/legacy-evidence';
import {
  bundledAsPdf, checkedFilesOf, compareLegacy, issueCount, OUTDATED_REASON, outletUnits, PRECHECK_VERSION, preCheckBlocker, missingSeals,
  reviewCount, SEAL_FIX_REASON, sealOf, subsidyIdOf, subsidyOnly, whenOf, type EvidenceAct, type PreInstallCheck, type SheetScan,
} from '@/lib/preinstall-check';

const row = (r: number, date: string, d: number, kind = '신규 설치', evidence: string | null = null, note: string | null = null): LegacyRow =>
  ({ row: r, date, kind, d, e: null, f: null, g: null, evidence, note });
const sheetOf = (rows: LegacyRow[], standing: number, final = standing, sign: LegacySheet['sign'] = null): LegacySheet =>
  ({ rows, standing, final, badSplit: [], none: rows.length === 0, sign });
const act = (date: string, before: number | null, after: number | null, extra: Partial<EvidenceAct> = {}): EvidenceAct => ({
  file: `행위신고증명서(${date.slice(0, 4)}).pdf`, doc: '행위신고', title: '행위신고증명서', date,
  number: null, kind: '신규 설치', before, after, count: null, ...extra,
});

const 금천효성 = sheetOf([
  row(10, '2018-09-28', 4, '신규 설치', '1. 신규 설치_행위신고증명서(2018-09-28, 신고번호 2018-공동주택과-행위신고(증축)-4호)'),
  row(11, '2021-12-16', 4),
  row(12, '2025-11-21', 8),
], 16);
const 증명서 = [act('2018-09-28', 0, 4), act('2021-12-16', 4, 8), act('2025-11-21', 8, 16)];
const ctx = { since: '2026-09-11' };

/** 운영사 직인을 받는 운영사 — 직인이 주제가 아닌 시험의 기본값 */
const HEC = '현대엔지니어링';

const whole = (r: ReturnType<typeof compareLegacy>): PreInstallCheck =>
  ({ checkedAt: '', files: [], sheetFile: null, sheet: { standing: 0, final: 0, badSplit: [], none: false }, unread: [], problem: null, ...r });

describe('엑셀 줄 ↔ 증빙', () => {
  it('금천효성1차 — 세 줄 다 맞고, 항목마다 엑셀 값과 증빙 값을 나란히 남긴다', () => {
    const r = compareLegacy(금천효성, 증명서, ctx);
    expect(r.lines.map((l) => [l.row?.row, l.verdict, l.actCount])).toEqual([[10, 'ok', 4], [11, 'ok', 4], [12, 'ok', 8]]);
    expect(r.lines[1].fields).toEqual([
      { key: '서류', sheet: null, evidence: '행위신고증명서', verdict: 'ok', why: null },
      { key: '일자', sheet: '2021-12-16', evidence: '2021-12-16', verdict: 'ok' },
      { key: '구분', sheet: '신규 설치', evidence: '신규 설치', verdict: 'ok', why: null },
      { key: '기수', sheet: '4기', evidence: '4기 (4 → 8)', verdict: 'ok' },
    ]);
    // ★「지금 서 있는 수」를 행위신고의 행위 전 · 후로 받치지 않는다★ — 공단이 인정하지 않는다(2026-11-30)
    expect(r.standing).toBeNull();
    expect(issueCount(whole(r), HEC)).toBe(0);
  });

  it('★기수가 다르면 어긋남★ — 엑셀 2021 줄을 5기로 적은 경우', () => {
    const bad = sheetOf([금천효성.rows[0], { ...금천효성.rows[1], d: 5 }, 금천효성.rows[2]], 17);
    const r = compareLegacy(bad, 증명서, ctx);
    expect(r.lines[1]).toMatchObject({ verdict: 'diff', why: '기수 — 엑셀 5기 · 증빙 4기 (4 → 8)' });
    expect(issueCount(whole(r), HEC)).toBe(1);
  });

  it('신고번호가 J열에 있으면 날짜가 달라도 짝을 짓고, 날짜 어긋남을 말한다', () => {
    const acts = [act('2018-10-01', 0, 4, { number: '제2018-공동주택과-행위신고(증축)-4 호' }), ...증명서.slice(1)];
    const r = compareLegacy(금천효성, acts, ctx);
    expect(r.lines[0]).toMatchObject({ verdict: 'diff', why: '일자 — 엑셀 2018-09-28 · 증빙 2018-10-01', pairedBy: '신고번호 · 같은 해 · 서류 종류 · 기수' });
  });

  it('증빙이 없는 줄 — 보조사업 설치분(비고에 사업연도·대기번호)은 면제, 아니면 짚는다', () => {
    const s = sheetOf([row(8, '2020-03-01', 2, '신규 설치', null, '보조사업으로 설치한 충전시설(2020년 1111번)'), row(9, '2022-05-01', 3)], 5);
    const r = compareLegacy(s, [], ctx);
    expect(r.lines.map((l) => l.verdict)).toEqual(['exempt', 'no-evidence']);
    expect(r.lines[1].why).toBe('신규 설치 3기 (2022-05-01)의 증빙을 찾지 못함');
  });

  it('행위신고가 있는데 엑셀에 그 줄이 없으면 짚는다 — 그 줄의 뒤처리 서류(필증)는 그 줄에 붙는다', () => {
    const extra = [...증명서, act('2023-04-02', 8, 8, { doc: '행위신고', kind: '교체 설치', count: 2 }),
      act('2019-01-05', null, null, { doc: '필증', count: 4, file: '필증.pdf' })];
    const r = compareLegacy(금천효성, extra, ctx);
    expect(r.lines.filter((l) => !l.row).map((l) => l.verdict)).toEqual(['no-row']);
    // 2018-09-28 신고 4기의 필증 — 그 줄의 「같은 행위의 다른 증빙」이고 줄의 판정은 행위신고가 정한다
    expect(r.lines[0]).toMatchObject({ verdict: 'ok', more: [{ act: { file: '필증.pdf' } }] });
  });

  it('★이번 설치 건의 신고★(접수일 뒤)는 이력이 아니다', () => {
    const acts = [...증명서, act('2026-09-20', 16, 21)];
    const r = compareLegacy(금천효성, acts, ctx);
    expect(r.lines.at(-1)).toMatchObject({ verdict: 'current', why: '이번 설치 건의 신고 — 기설치 이력이 아님' });
    expect(issueCount(whole(r), HEC)).toBe(0);
  });

  it('★설계도면이 증빙인 줄은 「개별 검토 필요」★ — 증빙 없음으로 짚지 않고 따로 센다 (한백 2026-10-06)', () => {
    // 경기 수원 장안구 우성테크노파크의 실제 줄 — 준공 때 설치, 날짜는 사용승인일이라 도면과 짝이 안 맞는다
    const s = sheetOf([
      row(8, '2009-06-30', 2, '신규 설치', '준공 도면 (준공 시 설치했던 위치)'),
      row(9, '2012-01-01', 50, '신규 설치', '1. 신규 설치_설계도면'),
      row(10, '2015-01-01', 3, '신규 설치', null, '준공 당시 건설사 설치'),
    ], 55);
    const drawing = act('2008-11-02', null, null, { doc: '도면', file: '설계도면.pdf', title: '지하주차장 평면도', kind: null });
    const r = compareLegacy(s, [drawing], ctx);
    expect(r.lines.map((l) => [l.row?.row, l.verdict, l.act?.file ?? null])).toEqual([
      [8, 'review', '설계도면.pdf'],   // 증빙 칸의 도면을 그 줄에 붙인다
      [9, 'review', null],             // 도면은 하나뿐 — 두 번째 줄에는 「도면을 찾지 못함」
      [10, 'review', null],
    ]);
    expect(r.lines[1].why).toMatch(/도면을 찾지 못함/);
    const c = whole(r);
    expect(issueCount(c, HEC)).toBe(0);
    expect(reviewCount(c)).toBe(3);
  });

  it('도면 줄이 아닌데 증빙이 없으면 여전히 「증빙 없음」 — 「준공 이후」는 준공 시 설치가 아니다', () => {
    const s = sheetOf([row(8, '2020-03-01', 4, '신규 설치', '준공 이후 추가 설치')], 4);
    expect(compareLegacy(s, [], ctx).lines[0].verdict).toBe('no-evidence');
  });

  it('기수를 못 읽은 증빙은 확인 필요 — 맞다고 하지 않는다', () => {
    const acts = [act('2018-09-28', null, null, { doc: '계약서', title: '충전기 설치 계약서', file: '계약서.pdf' }), ...증명서.slice(1)];
    expect(compareLegacy(금천효성, acts, ctx).lines[0]).toMatchObject({ verdict: 'unsure', why: '기수 — 증빙에서 기수를 읽지 못함' });
  });

  it('★수량 없는 행위신고증명서는 공단이 인정하지 않는다★ (한백 2026-12-01) — 그것만 있으면 어긋남', () => {
    const acts = [act('2018-09-28', null, null), ...증명서.slice(1)];
    const r = compareLegacy(금천효성, acts, ctx);
    expect(r.lines[0]).toMatchObject({
      verdict: 'diff', why: '서류 — 수량 없는 행위신고증명서 — 공단 인정 안 됨 · 기수 — 엑셀 4기 · 증빙 없음',
    });
    expect(issueCount(whole(r), HEC)).toBe(1);
  });

  it('수량 없는 행위신고증명서 곁에 같은 행위의 계약서가 있으면 계약서가 증빙이고, 신고서는 그 줄에 붙는다', () => {
    const deal = act('2018-09-28', null, null, { doc: '계약서', title: '충전기 설치 계약서', count: 4, file: '계약서.pdf' });
    const r = compareLegacy(금천효성, [act('2018-09-28', null, null), deal, ...증명서.slice(1)], ctx);
    expect(r.lines[0]).toMatchObject({ verdict: 'ok', act: { doc: '계약서' }, more: [{ act: { doc: '행위신고' } }] });
    expect(r.lines[0].more?.[0].fields[0]).toMatchObject({ key: '서류', verdict: 'diff', why: '수량 없는 행위신고증명서 — 공단 인정 안 됨' });
    // 짝 없는 신고서로 남지 않는다 — 「엑셀에 없는 행위신고」로 짚지 않는다
    expect(r.lines.filter((l) => !l.row)).toEqual([]);
    expect(issueCount(whole(r), HEC)).toBe(0);
  });
});

/*
 * ★항목별 대조 · 공단 인정 범위★ (한백 2026-11-30 「실제 기설치 충전기 설치이력파일 내용과 증빙이 하나하나 다 일치하는지」 ·
 * 「자산양수도계약서 인정안됨」). 현장 · 운영사 · 주소는 지어낸 것이다 — 모양만 운영 설치이력에서 왔다.
 */
describe('엑셀 줄 ↔ 증빙 — 항목별', () => {
  /** 일자 칸에 날짜로 안 읽히는 글(「2021. 11」)이 있거나 빈 줄 */
  const loose = (r: number, dateText: string | null, d: number, evidence: string | null, note: string | null = null): LegacyRow =>
    ({ row: r, date: null, dateText, kind: '신규 설치', d, e: null, f: null, g: null, evidence, note });
  const contract = (extra: Partial<EvidenceAct> = {}): EvidenceAct => ({
    file: '설치계약서.pdf', doc: '계약서', title: '전기자동차 충전기 설치 계약서', date: '2022-09-01', number: null,
    kind: '신규 설치', before: null, after: null, count: 4, operator: '가나차저 주식회사', ...extra,
  });

  it('일자 칸이 비어도 자료명의 날짜로 짝을 짓고, 그 날짜로 견준다', () => {
    const r = compareLegacy(sheetOf([loose(8, null, 4, '계약서(2022.09.01)', '가나차저')], 4), [contract()], ctx);
    expect(whenOf(r.lines[0].row!)).toMatchObject({ date: '2022-09-01', from: '자료명' });
    expect(r.lines[0]).toMatchObject({ verdict: 'ok', pairedBy: '같은 날 · 서류 종류 · 기수 · 운영사' });
    expect(r.lines[0].fields?.find((f) => f.key === '일자')).toMatchObject({ sheet: '비어 있음 · 자료명에 2022-09-01', verdict: 'ok' });
  });

  it('달까지만 적은 줄(「2021. 11」)은 같은 달의 증빙이 맞음 · 다른 달이면 어긋남', () => {
    const s = sheetOf([loose(8, '2021. 11', 4, '계약서')], 4);
    expect(compareLegacy(s, [contract({ date: '2021-11-20' })], ctx).lines[0]).toMatchObject({ verdict: 'ok' });
    expect(compareLegacy(s, [contract({ date: '2021-12-20' })], ctx).lines[0])
      .toMatchObject({ verdict: 'diff', why: '일자 — 엑셀 2021. 11 · 증빙 2021-12-20' });
  });

  it('★자산양수도계약서는 공단이 인정하지 않는다★ — 그것만 있으면 어긋남, 설치 계약서가 같이 있으면 계약서가 증빙이다', () => {
    const s = sheetOf([loose(8, null, 2, '가나차저 -> 다라볼트 양수도계약서')], 2);
    const transfer: EvidenceAct = {
      ...contract({ count: 2 }), file: '양수도.pdf', doc: '양수도계약서', title: '자산 양수도 계약서', date: '2025-10-23', operator: '다라볼트',
    };
    expect(compareLegacy(s, [transfer], ctx).lines[0])
      .toMatchObject({ verdict: 'diff', why: '서류 — 자산양수도계약서 — 공단 인정 안 됨' });
    const both = compareLegacy(s, [transfer, contract({ count: 2, date: '2024-01-26' })], ctx);
    expect(both.lines[0]).toMatchObject({ verdict: 'ok', act: { doc: '계약서' } });
    expect(both.lines[1]).toMatchObject({ verdict: 'extra', why: '자산양수도계약서 — 공단 인정 안 됨 · 어느 줄에도 안 붙음' });
  });

  it('입대의 의결서는 자료명에 적혀 있어도 인정 서류(계약서)가 먼저다', () => {
    const s = sheetOf([loose(8, '2021. 10', 4, '가나차저 입대의 의결서')], 4);
    const minutes: EvidenceAct = { ...contract(), file: '의결서.jpg', doc: '의결서', title: null, date: '2021-05-12', count: null, operator: null };
    const r = compareLegacy(s, [minutes, contract({ date: null })], ctx);
    expect(r.lines[0]).toMatchObject({ verdict: 'unsure', act: { doc: '계약서' }, why: '일자 — 증빙에 일자 없음' });
    expect(r.lines[1]).toMatchObject({ verdict: 'extra', act: { doc: '의결서' } });
  });

  it('용량만 적힌 점검확인서는 기수로 나누지 않고 확인 필요', () => {
    const s = sheetOf([loose(8, null, 4, '전기안전점검필증')], 4);
    const check: EvidenceAct = { ...contract(), file: '점검.pdf', doc: '안전점검', title: '전기안전점검 확인서', date: '2025-08-11', count: null, kw: 28, kind: null };
    expect(compareLegacy(s, [check], ctx).lines[0])
      .toMatchObject({ verdict: 'unsure', why: '기수 — 증빙에 기수 없이 용량(28kW)만' });
  });

  it('★다른 단지의 증빙이면 어긋남★ — 길도 이름도 다른 도로명 주소', () => {
    const s = sheetOf([loose(8, null, 4, '계약서(2022.09.01)')], 4);
    const site = { name: '경기 가나 마바아파트', addr: '경기도 가나시 마바로 12' };
    const same = compareLegacy(s, [contract({ site: '마바아파트 입주자대표회의', addr: '가나시 마바로 14' })], { ...ctx, site });
    expect(same.lines[0].fields?.find((f) => f.key === '현장')).toMatchObject({ verdict: 'ok' });
    const other = compareLegacy(s, [contract({ site: '사아아파트', addr: '경기도 가나시 사아로 7' })], { ...ctx, site });
    expect(other.lines[0]).toMatchObject({ verdict: 'diff', why: '현장 — 엑셀 콘솔 경기 가나 마바아파트 · 경기도 가나시 마바로 12 · 증빙 사아아파트 · 경기도 가나시 사아로 7' });
  });

  it('★과금형 콘센트는 비고란의 실제 수량과 견준다★ — 산정란은 환산 수량(공단 작성 방법)', () => {
    const outlet = contract({ charger: '과금형 콘센트', count: 18 });
    const withNote = compareLegacy(sheetOf([loose(8, null, 5, '계약서(2022.09.01)', '과금형 콘센트 18기')], 5), [outlet], ctx);
    expect(withNote.lines[0].fields?.find((f) => f.key === '기수')).toMatchObject({
      sheet: '산정 5기 · 실제 18기(비고)', evidence: '18기 · 과금형 콘센트 → 산정 5기', verdict: 'ok',
    });
    // 비고에 실제 수량이 없으면 확인 필요 — 증빙의 수로 셈한 산정란은 맞아도
    const noNote = compareLegacy(sheetOf([loose(8, null, 1, '가나차저 계약서(2022.09.01)')], 1), [contract({ charger: '과금형 콘센트' })], ctx);
    expect(noNote.lines[0]).toMatchObject({ verdict: 'unsure', why: '기수 — 과금형 콘센트 — 비고란에 실제 수량 없음' });
  });

  it('★과금형 콘센트는 4기가 1기 — 남으면 올린다★ (한백 2026-12-01 「5기면 2기」)', () => {
    expect([1, 4, 5, 8, 9, 18].map(outletUnits)).toEqual([1, 1, 2, 2, 3, 5]);
    const five = (d: number, evidence: string | null = '계약서(2022.09.01)', note: string | null = '과금형 콘센트 5기') =>
      compareLegacy(sheetOf([loose(8, null, d, evidence, note)], d), [contract({ charger: '과금형 콘센트', count: 5 })], ctx).lines[0];
    expect(five(2)).toMatchObject({ verdict: 'ok' });
    // 산정란에 실제 수량을 그대로 적은 줄 — 콘센트 5기면 2기다
    expect(five(5).fields?.find((f) => f.key === '기수')).toMatchObject({
      verdict: 'diff', why: '산정란 — 콘센트 5기면 2기(4기당 1기 · 남으면 올림)',
    });
    // 비고 없이 자료명의 수가 산정란과 같으면 옮겨 적은 것 — 증빙의 수로 산정란을 본다
    const copied = compareLegacy(sheetOf([loose(8, null, 4, '가나차저 4기 계약서(2022.09.01)')], 4), [contract({ charger: '과금형 콘센트' })], ctx);
    expect(copied.lines[0]).toMatchObject({ verdict: 'diff', why: '기수 — 엑셀 산정 4기 · 증빙 4기 · 과금형 콘센트 → 산정 1기' });
    // 비고의 실제 수량과 증빙이 다르면 그것도 다름이다
    expect(five(2, '계약서(2022.09.01)', '과금형 콘센트 6기').fields?.find((f) => f.key === '기수'))
      .toMatchObject({ verdict: 'diff', why: '실제 수량이 다름' });
  });

  it('★운영사의 설치 완료 확인서는 확인 필요★ — 공단 목록에 없어 반려될 수 있다 (한백 2026-12-01 「이건 모호」)', () => {
    const done: EvidenceAct = { ...contract(), file: '확인서.pdf', doc: '설치확인서', title: '전기차 공용 완속충전시설 설치 완료 확인서' };
    const r = compareLegacy(sheetOf([loose(8, null, 4, '설치완료확인서(2022.09.01)')], 4), [done], ctx);
    expect(r.lines[0]).toMatchObject({ verdict: 'unsure', why: '서류 — 공단 인정 목록에 없음 — 반려될 수 있음' });
    // 같은 행위의 설치 계약서가 있으면 그것이 증빙이다
    const both = compareLegacy(sheetOf([loose(8, null, 4, '설치완료확인서(2022.09.01)')], 4), [done, contract()], ctx);
    expect(both.lines[0]).toMatchObject({ verdict: 'ok', act: { doc: '계약서' } });
  });

  it('남은 줄 하나 · 남은 증빙 하나면 그 둘이 짝이다', () => {
    const r = compareLegacy(sheetOf([loose(8, null, 3, '계약서류')], 3), [contract({ count: 3, date: '2020-04-01' })], ctx);
    expect(r.lines[0]).toMatchObject({ pairedBy: expect.stringContaining('서류 종류'), verdict: 'ok' });
    const lone = compareLegacy(sheetOf([loose(8, null, 3, null)], 3), [contract({ count: null, date: null, kind: null, operator: null })], ctx);
    expect(lone.lines[0]).toMatchObject({ pairedBy: '남은 증빙 하나', verdict: 'unsure' });
  });

  it('★같은 서류가 여러 파일에 겹치면 하나로 본다★ — 겹친 것이 「엑셀에 없는 행위신고」로 짚히지 않게', () => {
    const notice = act('2022-01-13', null, null, { count: 3, title: '행위신고 처리 알림', number: '가나과-1929', file: '묶음1.pdf' });
    const s = sheetOf([loose(8, '2022. 01-', 3, '행위신고 증명서')], 3);
    const r = compareLegacy(s, [notice, { ...notice, file: '묶음2.pdf' }], ctx);
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0].fields?.[0]).toMatchObject({ key: '서류', verdict: 'ok', why: '같은 서류가 1번 더 있음' });
    // 한 파일 안의 같은 모양은 다른 서류다(동마다 같은 양식) — 하나로 접지 않고 같은 줄의 다른 증빙으로 붙는다
    const twice = compareLegacy(s, [notice, { ...notice }], ctx);
    expect(twice.lines).toHaveLength(1);
    expect(twice.lines[0].more).toHaveLength(1);
    expect(twice.lines[0].fields?.[0].why).toBeNull();
  });

  it('행위 뒤의 사용검사 공문은 같은 줄에 붙고, 그것만 있으면 확인 필요(행위신고일과 다를 수 있다)', () => {
    const s = sheetOf([loose(8, '2025.08-', 3, '행위신고 증명서 및 필증')], 3);
    const inspect = act('2025-09-24', null, null, { doc: '사용검사', title: '사용검사 처리 알림', count: 3, file: '사용검사.pdf' });
    expect(compareLegacy(s, [inspect], ctx).lines[0])
      .toMatchObject({ verdict: 'unsure', why: '일자 — 사용검사 공문 일자가 엑셀 일자 뒤 — 같은 행위인지 확인' });
    const r = compareLegacy(s, [act('2025-08-11', 0, 3), inspect], ctx);
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]).toMatchObject({ verdict: 'ok', act: { doc: '행위신고' }, more: [{ act: { file: '사용검사.pdf' } }] });
  });

  it('★판 1(항목별 대조 전)의 결과는 계약 확인을 다시 막는다★ — 다시 대조하면 풀린다', () => {
    const r = compareLegacy(금천효성, 증명서, ctx);
    const old: PreInstallCheck = { ...whole(r), version: undefined, accepted: { by: '한백', at: '2026-10-07T02:00:00.000Z' } };
    const gate = (c: PreInstallCheck) => preCheckBlocker({ needed: true, check: c, currentFiles: [], cpo: HEC });
    expect(gate(old)).toBe(OUTDATED_REASON);
    expect(gate({ ...old, version: PRECHECK_VERSION })).toBeNull();
    // 기설치 없음 · 보조사업 이력은 판이 올라도 답이 같다 — 막지 않는다
    expect(gate({ ...whole({ lines: [], standing: null }), version: undefined })).toBeNull();
    expect(gate({ ...old, subsidyOnly: true })).toBeNull();
  });
});

/*
 * ★기설치가 없으면 운영사·아파트 직인이 둘 다 있어야 한다★ (한백 2026-10-07).
 * 모양은 실제 파일에서 왔다 — 「현엔 기설치이력없음_날인본.xlsx」(둘 다) · 「(양식)…미존재 (2).xlsx」(나이스만) ·
 * 경주국태그린빌 첫 스캔본(아파트만 — 보완요청됐다) · 옛 양식(서명 칸 없음).
 */
describe('기설치 없음 설치이력의 직인', () => {
  const side = (name: string | null, seal: boolean) => ({ name, seal });
  const scan = (file: string, applicant: boolean | null, operator: boolean | null, total: number | null = 0, form = true): SheetScan =>
    ({ file, form, applicant: { name: null, seal: applicant }, operator: { name: null, seal: operator }, total });
  const none = (sign: LegacySheet['sign']) => sheetOf([], 0, 0, sign);

  it('엑셀에 도장 그림이 둘 다 있으면 맞음', () => {
    const s = sealOf(none({ applicant: side('세경1차아파트관리사무소', true), operator: side('현대엔지니어링 주식회사', true) }), [], '날인본.xlsx');
    expect(s).toEqual({ applicant: true, operator: true, from: ['날인본.xlsx'], oldForm: false });
  });

  it('아파트 직인이 없으면 짚는다 — 보완요청 사유는 한 줄이다(한백 지시 2026-10-08)', () => {
    const s = sealOf(none({ applicant: side(null, false), operator: side('NICE인프라(주)', true) }), [], '미존재 (2).xlsx')!;
    expect(s.applicant).toBe(false);
    expect(missingSeals(s, HEC)).toEqual(['아파트(설치 신청자)']);
    expect(SEAL_FIX_REASON).toBe('기설치 없음 설치이력에 직인이 없습니다.');
    expect(issueCount({ ...whole({ lines: [], standing: null }), seal: s }, HEC)).toBe(1);
  });

  it('★엑셀은 이름만, 도장은 스캔본에★ — 어느 한 곳에 있으면 있는 것이다', () => {
    const s = sealOf(none({ applicant: side('하엘에스페이스 관리위원회', false), operator: side('주식회사 플러그링크', false) }),
      [scan('날인본.pdf', true, true)], '이력.xlsx');
    expect(s).toMatchObject({ applicant: true, operator: true, from: ['이력.xlsx', '날인본.pdf'] });
  });

  it('스캔본만 낸 현장 — 경주국태그린빌 첫 판(아파트만)은 운영사 직인 없음', () => {
    const s = sealOf(null, [scan('국태그린빌.pdf', true, false)], null)!;
    expect(s).toMatchObject({ applicant: true, operator: false });
    expect(missingSeals(s, HEC)).toEqual(['운영사(사업수행기관)']);
  });

  /*
   * ★플러그링크·SK일렉링크는 운영사 직인을 받지 않는다★ (한백 지시 2026-10-14). 모양은 글로스터호텔청주점(플러그링크)의
   * 설치이력 — 관리단 도장 그림 하나뿐이고 「주식회사 플러그링크 … (인)」 칸은 글자만이다.
   */
  it('플러그링크·SK일렉링크는 아파트 직인만 본다 — 운영사 칸이 비어도 짚지 않는다', () => {
    const s = sealOf(none({ applicant: side('글로스터호텔청주점 관리단', true), operator: side('주식회사 플러그링크', false) }),
      [], '청주 글로스터호텔_기설치수량 미존재_플러그링크.xlsx')!;
    expect(s).toMatchObject({ applicant: true, operator: false });
    const check = { ...whole({ lines: [], standing: null }), seal: s };
    for (const cpo of ['플러그링크', 'SK일렉링크']) {
      expect(missingSeals(s, cpo)).toEqual([]);
      expect(issueCount(check, cpo)).toBe(0);
      expect(preCheckBlocker({ needed: true, check, currentFiles: [], cpo })).toBeNull();
    }
    // 다른 운영사는 그대로 둘 다 받는다
    for (const cpo of ['현대엔지니어링', '나이스인프라', '에버온']) {
      expect(missingSeals(s, cpo)).toEqual(['운영사(사업수행기관)']);
      expect(preCheckBlocker({ needed: true, check, currentFiles: [], cpo })).toBe('기설치 대조 1건 미확인');
    }
  });

  it('플러그링크·SK일렉링크도 아파트 직인은 받는다', () => {
    const s = sealOf(none({ applicant: side(null, false), operator: side('SK일렉링크', false) }), [], '이력.xlsx')!;
    expect(missingSeals(s, 'SK일렉링크')).toEqual(['아파트(설치 신청자)']);
    expect(missingSeals(s, '플러그링크')).toEqual(['아파트(설치 신청자)']);
  });

  it('서명 칸 없는 옛 양식뿐이면 둘 다 없음', () => {
    const s = sealOf(none(null), [], '옛양식.xlsx')!;
    expect(s).toMatchObject({ applicant: false, operator: false, oldForm: true });
  });

  it('기설치가 있으면 직인을 보지 않는다 — 증빙이 수량을 받친다', () => {
    expect(sealOf(금천효성, [], '이력.xlsx')).toBeNull();
    // 양식 예시 줄을 지우지 않고 0기로 둔 엑셀(경주국태그린빌 보완판)은 「없음」이다
    expect(sealOf(sheetOf([row(8, '2012-01-01', 0), row(9, '2019-01-01', 0, '교체 설치')], 0), [], 'x.xlsx')).not.toBeNull();
  });

  it('엑셀이 없고 스캔본의 합계가 0 보다 크거나 안 보이면 보지 않는다 — 모르는 것을 보완요청하지 않는다', () => {
    expect(sealOf(null, [scan('미리샘.pdf', null, null, 17, false)], null)).toBeNull();
    expect(sealOf(null, [scan('흐림.pdf', true, false, null)], null)).toBeNull();
  });

  it('기설치 없는 현장은 줄이 없고 짚을 것도 없다', () => {
    const r = compareLegacy(none(null), [], ctx);
    expect(r).toEqual({ lines: [], standing: null });
  });
});

describe('계약 확인을 막는 대조 — 검증 필수 (한백 지시 2026-10-07)', () => {
  const files = ['https://x/log.xlsx', 'https://x/ev.pdf'];
  const base: PreInstallCheck = {
    checkedAt: '2026-10-07T01:00:00.000Z', files, sheetFile: 'log.xlsx',
    sheet: { standing: 0, final: 0, badSplit: [], none: true }, lines: [], standing: null,
    unread: [], problem: null,
  };
  const gate = (check: PreInstallCheck | null, currentFiles = files, needed = true) =>
    preCheckBlocker({ needed, check, currentFiles, cpo: HEC });

  it('보조사업이 아니거나 이관 현장이면 보지 않는다', () => {
    expect(gate(null, files, false)).toBeNull();
  });

  it('대조를 안 했으면 막는다', () => {
    expect(gate(null)).toBe('기설치 대조 전');
  });

  it('남은 것이 없으면 통과 — 파일 순서는 상관없다', () => {
    expect(gate(base, [...files].reverse())).toBeNull();
  });

  it('대조 뒤 칸의 파일이 바뀌면 막는다 — 넘긴 것도 같이 무효다', () => {
    const accepted = { ...base, problem: '시험', accepted: { by: '한백', at: '2026-10-07T02:00:00.000Z' } };
    expect(gate(base, [...files, 'https://x/ev2.pdf'])).toBe('기설치 서류 바뀜 — 다시 대조');
    expect(gate(accepted, [files[0]])).toBe('기설치 서류 바뀜 — 다시 대조');
  });

  it('짚을 것·개별 검토가 남으면 그 수를 적어 막고, 한백이 넘기면 통과', () => {
    const left: PreInstallCheck = {
      ...base,
      lines: [
        { verdict: 'diff', row: null, act: null, actCount: null, why: null },
        { verdict: 'review', row: null, act: null, actCount: null, why: null },
      ],
    };
    expect(gate(left)).toBe('기설치 대조 2건 미확인');
    expect(gate({ ...left, accepted: { by: '한백', at: '2026-10-07T02:00:00.000Z' } })).toBeNull();
  });

  it('★설치이력을 PDF 로도 냈으면 대조하지 않는다★ — 대조 전이어도·남은 것이 있어도 막지 않는다 (한백 2026-10-07)', () => {
    const docs = (names: string[]) => [{ kind: 'legacylog', files: names.map((name) => ({ name })) }];
    expect(bundledAsPdf(docs(['설치이력.xlsx', '설치이력_날인본.pdf']))).toBe(true);
    expect(bundledAsPdf(docs(['세경1차_기설치이력없음_날인본.PDF']))).toBe(true);
    expect(bundledAsPdf(docs(['설치이력.xlsx']))).toBe(false);
    // 증빙 칸의 PDF 는 셈하지 않는다 — 설치이력 칸에 낸 것만이 「한 묶음으로 다 냄」이다
    expect(bundledAsPdf([{ kind: 'legacyev', files: [{ name: '행위신고증명서.pdf' }] }])).toBe(false);

    const left: PreInstallCheck = { ...base, lines: [{ verdict: 'diff', row: null, act: null, actCount: null, why: null }] };
    expect(preCheckBlocker({ needed: true, check: null, currentFiles: files, bundled: true, cpo: HEC })).toBeNull();
    expect(preCheckBlocker({ needed: true, check: left, currentFiles: files, bundled: true, cpo: HEC })).toBeNull();
  });

  it('★한백이 대조 없이 넘기면 보지 않는다★ — 대조 전 · 서류 바뀜 · 남은 것이 있어도 (한백 2026-11-26 「force 버튼」)', () => {
    const left: PreInstallCheck = { ...base, lines: [{ verdict: 'diff', row: null, act: null, actCount: null, why: null }] };
    const skip = (check: PreInstallCheck | null, currentFiles = files) =>
      preCheckBlocker({ needed: true, check, currentFiles, skipped: true, cpo: HEC });
    expect(skip(null)).toBeNull();
    expect(skip(left, [...files, 'https://x/ev2.pdf'])).toBeNull();
    expect(skip(left)).toBeNull();
    // 넘기지 않았으면 그대로 막는다
    expect(preCheckBlocker({ needed: true, check: null, currentFiles: files, skipped: false, cpo: HEC })).toBe('기설치 대조 전');
  });

  it('지금 파일은 설치이력·증빙 두 칸만 본다', () => {
    expect(checkedFilesOf([
      { kind: 'contract', files: [{ url: 'https://x/c.pdf' }] },
      { kind: 'legacyev', files: [{ url: 'https://x/ev.pdf' }] },
      { kind: 'legacylog', files: [{ url: 'https://x/log.xlsx' }] },
    ])).toEqual(['https://x/log.xlsx', 'https://x/ev.pdf']);
  });
});

describe('★순수 보조사업 이력 — 사업연도·대기번호가 있으면 검수하지 않는다★ (한백 지시 2026-10-08)', () => {
  it('실제 엑셀의 적은 모양을 읽는다', () => {
    const cases: [string, { year: number; no: number } | null][] = [
      ['사업연도: 2023년, 대기번호: 5710', { year: 2023, no: 5710 }],
      ['사업연도 2025 대기번호 1829 플러그링크 9기', { year: 2025, no: 1829 }],
      ['사업연도 : 2021 대기번호 : 373', { year: 2021, no: 373 }],
      ['2022 보조금 사업 대기번호2914', { year: 2022, no: 2914 }],
      ['2022.09_대기번호2914', { year: 2022, no: 2914 }],
      ['대기번호 2022년 252번 이력 추', { year: 2022, no: 252 }],
      ['대기번호 1704 2023년 보조금 사업', { year: 2023, no: 1704 }],
      ['사업연도 2018, 대기번호 170 2기, 대기번호 171 2기 · 완속충전기', { year: 2018, no: 170 }],
      ['사업연도 2019년 · 대기번호 4995 · 공사완료 2019-08-09', { year: 2019, no: 4995 }],
      ['보조사업으로 설치한 충전시설(2024년 1111번)', { year: 2024, no: 1111 }],
      ['보조금 신청번호 2024-1111', { year: 2024, no: 1111 }],
    ];
    for (const [text, want] of cases) expect(subsidyIdOf(text), text).toEqual(want);
  });

  it('사업연도나 대기번호가 빠지면 보조사업 표기가 아니다', () => {
    for (const text of [
      '완속보조금', '환경부 보조금 이력 존재', '사업연도 2021년 대기번호 한국전기차충전서비스',
      '대기번호 2014', '세움터 접수번호 2022-4210000-0063363[2022-07-08]호', '2024년 2번 교체', '공사완료 2023-02-21', null,
    ]) expect(subsidyIdOf(text), String(text)).toBeNull();
  });

  it('모든 줄이 보조사업이어야 순수 보조사업 이력이다 — 한 줄이라도 자부담이면 평소대로 대조한다', () => {
    const pure = sheetOf([
      row(8, '2019-11-01', 4, '신규 설치', '사업연도: 2019년, 대기번호: 16932'),
      row(9, '2022-11-01', 3, '신규 설치', null, '2022년 보조사업 대기번호 777'),
    ], 7);
    expect(subsidyOnly(pure)).toBe(true);
    expect(subsidyOnly(sheetOf([...pure.rows, row(10, '2024-05-01', 1)], 8))).toBe(false);
    expect(subsidyOnly(sheetOf([row(8, '2020-01-01', 2, '신규 설치', '완속보조금')], 2))).toBe(false);
    expect(subsidyOnly(sheetOf([], 0))).toBe(false);
  });

  it('줄은 읽은 번호를 곁글로 단 면제 — 지금 서 있는 수는 견줄 증빙이 없어 짚지 않는다', () => {
    const s = sheetOf([row(8, '2019-11-01', 4, '신규 설치', '사업연도: 2019년, 대기번호: 16932')], 4);
    const r = compareLegacy(s, [], ctx);
    expect(r.lines).toMatchObject([{ verdict: 'exempt', why: '보조사업 2019년 16932번 · 증빙 면제' }]);
    expect(r.standing).toBeNull();
    expect(issueCount(whole(r), HEC)).toBe(0);
  });

  it('보조라고만 적고 번호가 없으면 그 까닭으로 짚는다', () => {
    const r = compareLegacy(sheetOf([row(8, '2020-01-01', 2, '신규 설치', '완속보조금')], 2), [], ctx);
    expect(r.lines[0]).toMatchObject({ verdict: 'no-evidence', why: '보조사업 표기에 사업연도·대기번호가 없어 면제 불가' });
  });

  it('계약 확인을 막지 않는다 — 수가 어긋나도 검수 대상이 아니다. 서류가 바뀌면 다시 대조', () => {
    const files = ['a.xlsx'];
    const check: PreInstallCheck = {
      ...whole({ lines: [], standing: { sheet: 16, evidence: 8, from: null, verdict: 'diff' } }), files, subsidyOnly: true,
    };
    expect(preCheckBlocker({ needed: true, check, currentFiles: files, cpo: HEC })).toBeNull();
    expect(preCheckBlocker({ needed: true, check, currentFiles: [...files, 'b.pdf'], cpo: HEC })).toBe('기설치 서류 바뀜 — 다시 대조');
  });
});


/*
 * 판독의 답 — 운영사의 설치 완료 확인서를 판독이 기타 · 계약서 · 공문으로 고르는 일이 있다(운영 설치이력의 실제 제목).
 * 계약서로 두면 공단 인정으로 넘어가 제목으로 바로잡는다.
 */
describe('판독 답 다듬기 — 설치 완료 확인서', () => {
  it('제목이 설치 (완료) 확인서면 설치확인서 — 계약서는 그대로', () => {
    const names = ['a.pdf'];
    const one = (doc: string, title: string) => actsOf({ acts: [{ originalName: 'a.pdf', doc, title }] }, names)[0].doc;
    expect(one('기타', '전기차 공용 완속충전시설 설치 완료 확인서')).toBe('설치확인서');
    expect(one('계약서', '충전기 설치확인서')).toBe('설치확인서');
    expect(one('계약서', '전기자동차 충전기 설치 계약서')).toBe('계약서');
    expect(one('안전점검', '전기안전점검 확인서')).toBe('안전점검');
    expect(one('설치확인서', '설치 완료 확인서')).toBe('설치확인서');
    expect(one('모르는 것', '사진')).toBe('기타');
  });
});
