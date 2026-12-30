/**
 * 플러그링크 승인일 맞추기 — 시트 줄을 콘솔 현장과 짝짓고 무엇을 넣을지 (lib/pluglink-approvals).
 * 현장 · 주소 · 대기번호는 지어낸 것이다 — 시트의 실제 줄을 여기 적지 않는다(저장소가 공개다).
 */
import { describe, expect, it } from 'vitest';
import { parseCsv, planApprovals, readSheet, type ApprovalSite } from '@/lib/pluglink-approvals';

const TODAY = '2026-12-30';
const HEAD = ',,,\n"작업지시서\n경과일",프로젝트명,주소,승인일';
const sheet = (...lines: string[]) => readSheet([HEAD, ...lines].join('\n'));
const site = (over: Partial<ApprovalSite> = {}): ApprovalSite => ({
  id: 'HB-2026-901', name: '경기 가람 푸른숲아파트', addr: '경기도 가람시 솔밭로 12', year: 2026, queueNo: '1234',
  bizType: '환경부', holdState: null, approvedOn: null, cancelled: [], ...over,
});
const ROW = ',"26년기후부_푸른숲아파트_1차(대기1234,승인12/29)",경기 가람시 솔밭로 12,2026-12-29';
const kinds = (rows: ReturnType<typeof sheet>, sites: ApprovalSite[]) =>
  planApprovals(rows, sites, TODAY).issues.map((i) => i.key.split(':')[2]);

describe('시트 읽기', () => {
  it('따옴표 안의 쉼표 · 줄바꿈 · 겹따옴표', () => {
    expect(parseCsv('a,"b,1\n2","c ""d"""\r\ne,,')).toEqual([['a', 'b,1\n2', 'c "d"'], ['e', '', '']]);
  });

  it('프로젝트명에서 연도 · 대기번호 · 승인 날짜 · 현장 이름을 가른다', () => {
    expect(sheet(
      ROW,
      ',"26년기후부_하늘2차아파트_1차 (204동~205동)(대기번호77)",전남 나루시 강변로 3,',
      ',26년기후부_별빛아파트(충남 가람)_2차(대기88),충남 가람시 별빛로 1,2026-12-01',
      ',자투_바다아파트_1차,부산 해변로 1,2026-12-01',
    )).toEqual([
      { name: '푸른숲아파트', addr: '경기 가람시 솔밭로 12', year: 2026, queueNo: '1234', approvedOn: '2026-12-29', tagged: '12-29' },
      { name: '하늘2차아파트 (204동~205동)', addr: '전남 나루시 강변로 3', year: 2026, queueNo: '77', approvedOn: '', tagged: null },
      { name: '별빛아파트(충남 가람)', addr: '충남 가람시 별빛로 1', year: 2026, queueNo: '88', approvedOn: '2026-12-01', tagged: null },
    ]);
  });

  it('열이 밀려도 머리 글로 찾고, 머리 글이 없거나 줄이 없으면 멈춘다', () => {
    const moved = readSheet('승인일,새 열,주소,프로젝트명\n2026-12-29,x,경기 가람시 솔밭로 12,26년기후부_푸른숲아파트_1차(대기1234)');
    expect(moved[0]).toMatchObject({ approvedOn: '2026-12-29', queueNo: '1234' });
    expect(() => readSheet('<html>로그인</html>')).toThrow('머리 줄');
    expect(() => readSheet('프로젝트명,주소,승인일,승인일\na,b,c,d')).toThrow('머리 줄');
    expect(() => sheet(',#REF!,,')).toThrow('하나도 읽지 못했습니다');
  });
});

describe('짝짓기 — 사업연도 + 대기번호, 이름 · 주소로 확인', () => {
  it('★빈 승인일을 채운다★ — 이름이 달라도 대기번호와 길이 같으면 그 현장이다', () => {
    const s = site({ name: '경기 가람 솔밭한아름아파트' });
    expect(planApprovals(sheet(ROW), [s], TODAY)).toEqual({
      set: [{ projectId: s.id, date: '2026-12-29' }], same: 0, issues: [],
    });
  });

  it('승인일이 아직 없는 줄 · 콘솔이 시작하기 전 해의 줄은 지나간다', () => {
    const rows = sheet(
      ',26년기후부_푸른숲아파트_1차(대기1234),경기 가람시 솔밭로 12,',
      ',"25년환경부_옛아파트_1차(대기1234,접수7/1)",경기 가람시 솔밭로 12,2025-07-01',
    );
    expect(planApprovals(rows, [site()], TODAY)).toEqual({ set: [], same: 0, issues: [] });
  });

  it('대기번호는 같은데 이름 · 주소로 확인되지 않으면 넣지 않는다 — 사람이 같은 날짜를 넣으면 풀린다', () => {
    const far = { name: '부산 바다맨션', addr: '부산광역시 해운구 해변로 7' };
    expect(kinds(sheet(ROW), [site(far)])).toEqual(['site']);
    expect(kinds(sheet(ROW), [site({ name: '바다맨션', addr: null })])).toEqual(['site']);
    expect(planApprovals(sheet(ROW), [site(far)], TODAY).issues[0].projectId).toBe('HB-2026-901');
    expect(planApprovals(sheet(ROW), [site({ ...far, approvedOn: '2026-12-29' })], TODAY)).toEqual({ set: [], same: 1, issues: [] });
  });

  it('콘솔에 대기번호가 비면 주소로 — 시트에도 콘솔에도 하나뿐일 때만', () => {
    const blank = site({ queueNo: null });
    expect(planApprovals(sheet(ROW), [blank], TODAY).set).toHaveLength(1);
    // 자체투자 · 다른 대기번호가 적힌 현장은 후보가 아니다
    expect(kinds(sheet(ROW), [site({ queueNo: null, bizType: '자체투자' })])).toEqual(['site']);
    expect(kinds(sheet(ROW), [site({ queueNo: '999' })])).toEqual(['site']);
    // 길 이름과 번호가 같아도 다른 도시면 아니다
    expect(kinds(sheet(ROW), [site({ queueNo: null, addr: '충청남도 나루시 솔밭로 12' })])).toEqual(['site']);
    // 같은 주소가 둘이면 어느 쪽인지 모른다
    expect(kinds(sheet(ROW), [blank, site({ id: 'HB-2026-902', queueNo: null })])).toEqual(['site']);
    expect(kinds(sheet(ROW, ',26년기후부_푸른숲아파트_2차(대기1235),경기 가람시 솔밭로 12,'), [blank])).toEqual(['site']);
  });

  it('다음 해 사업의 줄도 본다 — 연말에 접수해 콘솔 사업연도가 한 해 앞서도 대기번호와 주소가 같으면 그 현장이다', () => {
    const next = sheet(',"27년기후부_푸른숲아파트_1차(대기1234)",경기 가람시 솔밭로 12,2026-12-29');
    expect(planApprovals(next, [site()], TODAY).set).toEqual([{ projectId: 'HB-2026-901', date: '2026-12-29' }]);
    expect(kinds(next, [site({ queueNo: null })])).toEqual(['site']);
  });
});

describe('넣지 않는 것 — 사람이 적은 값과 애매한 줄', () => {
  it('같은 날짜면 할 것이 없고, 다르면 콘솔 값을 두고 알린다', () => {
    expect(planApprovals(sheet(ROW), [site({ approvedOn: '2026-12-29' })], TODAY)).toEqual({ set: [], same: 1, issues: [] });
    const plan = planApprovals(sheet(ROW), [site({ approvedOn: '2026-12-22' })], TODAY);
    expect(plan.set).toEqual([]);
    expect(plan.issues).toEqual([{
      key: 'pluglink-approval:2026-1234:differ:2026-12-29', projectId: 'HB-2026-901', name: '경기 가람 푸른숲아파트',
      why: '승인일이 다릅니다 — 콘솔 2026-12-22 · 시트 2026-12-29. 콘솔 값을 그대로 두었습니다.',
    }]);
  });

  it('승인 취소한 그 날짜는 다시 넣지 않는다 — 다른 날짜면 넣는다', () => {
    expect(kinds(sheet(ROW), [site({ cancelled: ['2026-12-29'] })])).toEqual(['cancelled']);
    expect(planApprovals(sheet(ROW), [site({ cancelled: ['2026-12-01'] })], TODAY).set).toHaveLength(1);
  });

  it('계약중단 · 자체투자 · 오지 않은 날 · 못 읽는 날짜 · 시트 안에서 날짜가 갈린 줄', () => {
    expect(kinds(sheet(ROW), [site({ holdState: '계약중단' })])).toEqual(['hold']);
    expect(kinds(sheet(ROW), [site({ bizType: '자체투자' })])).toEqual(['biz']);
    const on = (day: string, tag = '') => sheet(`,"26년기후부_푸른숲아파트_1차(대기1234${tag})",경기 가람시 솔밭로 12,${day}`);
    expect(kinds(on('2026-12-31'), [site()])).toEqual(['future']);
    expect(kinds(on('12/29'), [site()])).toEqual(['read']);
    expect(kinds(on('2026-12-29', ',승인12/22'), [site()])).toEqual(['tag']);
  });

  it('두 줄이 한 현장을 다른 날짜로 말하면 둘 다 넣지 않는다 — 한 줄이 비었으면 적힌 것을 넣는다', () => {
    const second = (day: string) => `,26년기후부_푸른숲아파트_2차(대기1234),경기 가람시 솔밭로 12,${day}`;
    const two = planApprovals(sheet(ROW, second('2026-12-01')), [site()], TODAY);
    expect(two.set).toEqual([]);
    expect(two.issues).toHaveLength(2);
    expect(planApprovals(sheet(ROW, second('')), [site()], TODAY).set).toHaveLength(1);
    expect(planApprovals(sheet(ROW, second('2026-12-29')), [site()], TODAY).set).toHaveLength(1);
  });
});
