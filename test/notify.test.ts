import { describe, expect, it } from 'vitest';
import { approvalNotice, noteAudience, queueNotice, siteNoteAudience, TAB_OF_SCOPE } from '@/lib/notify';

describe('진행현황 글은 그 현장의 기록을 같이 쓰는 사람 모두에게 알림으로 간다', () => {
  const p = { salesOrg: '네이비인프라', gcOrg: '대상전력' };
  it('계약·시공 탭 — 한백과 그 현장의 협력사 둘 다(누가 썼든 같다 — 쓴 사람만 펼칠 때 뺀다)', () => {
    expect(noteAudience({ scope: '계약', ...p })).toEqual({ hanbaek: true, orgs: ['네이비인프라', '대상전력'] });
    expect(noteAudience({ scope: '시공', ...p })).toEqual({ hanbaek: true, orgs: ['네이비인프라', '대상전력'] });
  });
  it('턴키(영업·시공이 한 회사)는 한 번 · 협력사가 없으면 한백만', () => {
    expect(noteAudience({ scope: '시공', salesOrg: '에코일렉', gcOrg: '에코일렉' })).toEqual({ hanbaek: true, orgs: ['에코일렉'] });
    expect(noteAudience({ scope: '계약', salesOrg: null, gcOrg: null })).toEqual({ hanbaek: true, orgs: [] });
  });
  it('기성 탭 글은 한백끼리 — 협력사에게는 그 탭이 없다', () => {
    expect(noteAudience({ scope: '기성', ...p })).toEqual({ hanbaek: true, orgs: [] });
  });
  it('갈래마다 그 글이 서는 탭', () => {
    expect(TAB_OF_SCOPE).toEqual({ 계약: 'intake', 시공: 'construction', 기성: 'receivable' });
  });
});

describe('태양광 현장의 진행현황 글은 그 현장을 같이 쓰는 사람 모두에게 간다(2026-12-08)', () => {
  it('한백과 담당 협력사 · 실사 협력사 — 갈래가 없다(현장 하나에 한 줄기)', () => {
    expect(siteNoteAudience({ org: '에코일렉', surveyOrg: '보승이앤씨' })).toEqual({ hanbaek: true, orgs: ['에코일렉', '보승이앤씨'] });
  });
  it('담당과 실사가 같은 회사면 한 번 · 실사 협력사 배정 전이면 담당만 · 담당이 빈 옛 현장이면 한백만', () => {
    expect(siteNoteAudience({ org: '에코일렉', surveyOrg: '에코일렉' })).toEqual({ hanbaek: true, orgs: ['에코일렉'] });
    expect(siteNoteAudience({ org: '에코일렉', surveyOrg: null })).toEqual({ hanbaek: true, orgs: ['에코일렉'] });
    expect(siteNoteAudience({ org: null, surveyOrg: null })).toEqual({ hanbaek: true, orgs: [] });
  });
});

describe('환경부 승인 알림의 글', () => {
  it('승인일과 승인 완료 한 줄뿐이다 — 기성은 말하지 않는다', () => {
    expect(approvalNotice('2026-10-12')).toEqual({ title: '기후부 승인', body: '승인일 2026-10-12 — 기후부 승인 완료' });
  });
});

describe('기후부 대기번호 알림의 글', () => {
  it('번호와 접수 완료 한 줄뿐이다', () => {
    expect(queueNotice('2026-595')).toEqual({ title: '기후부 대기번호', body: '대기번호 2026-595 — 기후부 접수 완료' });
  });
});
