/**
 * 태양광 담당이 읽을 자료 (순수) — 전기차의 lib/agents/brief 와 같은 자리다(한백 지시 2026-11-04 「태양광도 AI 에이전트 붙여줘」).
 *
 * 태양광 콘솔에 있는 것은 현장과 그 진행(실사 · 계약 · 시공 — lib/solar/progress, 2026-12-07)이다 — 운영사 · 단가 · 기성 · 지급이 없다.
 *   전략·기획   상담 접수 흐름(달마다 · 지붕형/지상형 · 담당 협력사)과 단계별 현장 수
 *   사업자 담당  현장 목록 — ★사업자(진행 플랫폼)는 상담 때부터 적힐 수 있다★(2026-12-07 — 담당 협력사가 상담 접수 때 고른다 · 제안이
 *               이어받는다). 비어 있으면 「플랫폼 미정」 — 아직 어느 사업자의 것도 아니다. 전체 목록을 주고 그렇다고 밝힌다(미정인
 *               현장은 대화 · 업무 정의 · 넘긴 파일로 안다 — 모르면 묻는다)
 *   정산        「태양광의 기성 · 지급 기록이 콘솔에 없다」 — 한백이 대화로 주는 것과 넘긴 파일로 일한다
 * 저장하지 않는다 — 부를 때마다 현장관리와 같은 정본을 읽는다(lib/agents/scope loadSolarScope).
 */
import { dayOf } from '@/lib/date';
import { isHeld, stageOf, SURVEY_BOARD, BUILD_BOARD, type Stage } from '@/lib/solar/progress';
import { SITE_KIND_LABEL, type SolarSite } from '@/lib/solar/sites';
import type { Agent, AgentHeadline } from '@/types/agents';

export interface SolarScopeData {
  today: string;
  /** 상담 접수한 태양광 현장 — 최근 접수부터(저장소의 순서) */
  sites: SolarSite[];
  /**
   * 현장마다의 「지금 상황」 글(진행현황 맨 위 · lib/data/solar-site-notes nows) — 상담 메모가 진행현황의 첫 글이 된 뒤(2026-12-11) 현장 한 줄에
   * 싣는 사정은 이것이다. 없는 현장은 빠진다
   */
  nows?: Record<string, { body: string }>;
}

/** 한 번에 싣는 현장 — 넘으면 최근 것부터 이만큼과 남은 수 */
export const SOLAR_SITE_LIMIT = 120;
/** 지금 상황은 앞부분만 — 긴 글이 자료를 덮지 않게 */
const NOW_CHARS = 80;

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

function siteLine(s: SolarSite, nowBody: string | undefined): string {
  const now = nowBody ? oneLine(nowBody) : '';
  return [
    `- ${s.id} ${s.name}`,
    s.address,
    SITE_KIND_LABEL[s.kind] ?? s.kind,
    `담당 협력사 ${s.org ?? '미지정'}`,
    `단계 ${stageOf(s)}`,
    ...(isHeld(s) ? [`보류 — 재접촉 ${s.holdUntil} · ${oneLine(s.holdReason ?? '')}`] : []),
    s.partner ? `사업자 ${s.partner} ${s.product ?? ''}`.trim() : '플랫폼 미정',
    ...(s.contractKw !== null
      ? [`계약 ${s.contractKw}kW`]
      : s.surveyKw !== null
        ? [`실사 ${s.surveyKw}kW`]
        : s.expectedKw !== null
          ? [`예상 ${s.expectedKw}kW`]
          : []),
    `접수 ${dayOf(new Date(s.createdAt))}`,
    `파일 ${s.files.length}`,
    ...(now ? [`지금 상황 ${now.length > NOW_CHARS ? `${now.slice(0, NOW_CHARS)}…` : now}`] : []),
  ].join(' | ');
}

/** 상담 접수 흐름 — 달마다 · 형태 · 담당 협력사 */
function flowOf(sites: SolarSite[]) {
  const months = new Map<string, number>();
  const kinds = new Map<string, number>();
  const orgs = new Map<string, number>();
  for (const s of sites) {
    const m = dayOf(new Date(s.createdAt)).slice(0, 7);
    months.set(m, (months.get(m) ?? 0) + 1);
    const k = SITE_KIND_LABEL[s.kind] ?? s.kind;
    kinds.set(k, (kinds.get(k) ?? 0) + 1);
    const o = s.org ?? '미지정';
    orgs.set(o, (orgs.get(o) ?? 0) + 1);
  }
  return { months, kinds, orgs };
}

/** 단계마다 현장 수 — 보드의 차례대로, 0 인 칸은 뺀다 */
function stageCounts(sites: SolarSite[]): string {
  const n = new Map<Stage, number>();
  for (const s of sites) n.set(stageOf(s), (n.get(stageOf(s)) ?? 0) + 1);
  const order = [...new Set<Stage>([...SURVEY_BOARD, ...BUILD_BOARD])];
  return order.filter((st) => n.get(st)).map((st) => `${st} ${n.get(st)}곳`).join(' · ') || '없음';
}

const counted = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'))
  .map(([k, n]) => `${k} ${n}곳`).join(' · ') || '없음';

function sitesBrief(data: SolarScopeData, company: string | null): string {
  const shown = data.sites.slice(0, SOLAR_SITE_LIMIT);
  const rest = data.sites.length - shown.length;
  return [
    `[태양광 현장 — ${data.today} 콘솔 기준 · 상담 접수한 현장 전체 ${data.sites.length}곳]`,
    `현장의 사업자(진행 플랫폼)는 상담 때 담당 협력사가 고르고 제안이 이어받는다 — 이 목록은 전체 현장이다. 사업자가 ${company ?? '이 사업자'}인 `
      + '줄이 이 사업자의 현장이고, 「플랫폼 미정」 현장은 아직 사업자가 없다(대화 · 업무 정의 · 넘긴 파일로 안다 — 모르면 어느 현장인지 묻는다). '
      + '용량은 계약 → 실사 → 예상(상담 때 적은 값) 중 가장 뒤에 정해진 것이다.',
    '번호 | 현장 | 주소 | 형태 | 담당 협력사 | 단계 | 사업자 · 상품 | 용량 | 접수일 | 파일 수 | 지금 상황(진행현황 맨 위 글)',
    ...(shown.length ? shown.map((s) => siteLine(s, data.nows?.[s.id]?.body)) : ['- 없음']),
    ...(rest > 0 ? [`… 그 밖에 ${rest}곳(오래된 접수)`] : []),
  ].join('\n');
}

function strategyBrief(data: SolarScopeData): string {
  const { months, kinds, orgs } = flowOf(data.sites);
  const recent = [...months.keys()].sort().slice(-12);
  return [
    `[한백 태양광 수주 흐름 — ${data.today} 콘솔 기준 (상담 접수일)]`,
    `월별 상담 접수 (최근 12개월): ${recent.map((m) => `${m} ${months.get(m)}곳`).join(' · ') || '없음'}`,
    `누적 ${data.sites.length}곳 — 형태: ${counted(kinds)} · 담당 협력사: ${counted(orgs)}`,
    `단계별(실사관리 · 계약관리 · 시공관리): ${stageCounts(data.sites)}`,
    '정산(기성 · 지급)은 콘솔에 기록이 없다.',
  ].join('\n');
}

const SETTLEMENT_BRIEF = '[태양광 정산 — 콘솔에는 아직 태양광의 기성 · 지급 기록이 없다. 한백이 대화로 주는 내용과 넘긴 파일로 일한다]';

/** 그 담당이 읽을 자료 한 덩이 — 태양광 */
export function solarBriefOf(agent: Agent, data: SolarScopeData): string {
  switch (agent.kind) {
    case 'strategy': return strategyBrief(data);
    case 'settlement': return SETTLEMENT_BRIEF;
    case 'owner':
    case 'operator': return sitesBrief(data, agent.company);
  }
}

/**
 * 카드와 머리말의 한 줄 — 태양광. 전략·기획만 센다(이번 달 · 누적 상담 접수). 사업자 담당은 아직 세지 않는다 — 진행 플랫폼은 상담 때
 * 비워도 되어(2026-12-07) 미정인 현장이 많다. 전체 수를 사업자마다 적으면 그 사업자의 현장으로 읽힌다. 정산도 기록이 없다.
 */
export function solarHeadlineOf(agent: Agent, data: SolarScopeData): AgentHeadline {
  if (agent.kind !== 'strategy') return { counts: [] };
  const month = data.today.slice(0, 7);
  const now = data.sites.filter((s) => dayOf(new Date(s.createdAt)).startsWith(month)).length;
  return {
    counts: [
      { label: '이번 달 상담', value: `${now}곳` },
      { label: '누적', value: `${data.sites.length}곳` },
    ],
  };
}
