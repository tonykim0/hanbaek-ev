/**
 * 플러그링크 기후부 승인일 — 플러그링크가 주는 구글 시트의 줄을 콘솔 현장과 짝짓고, 무엇을 넣을지 정한다. [순수]
 * 한백 2026-12-30 「매일 AI열을 보고 현장별로 승인일이 추가되면 … 현장별로 기후부 승인일을 업데이트 해줘」.
 * 읽어 오고 넣는 일은 lib/pluglink-approvals-run(매일 아침 크론 app/api/cron/pluglink).
 *
 * 시트의 한 줄: 프로젝트명 「26년기후부_○○아파트_1차(대기1234,승인12/29)」 · 주소 · 승인일(AI열, YYYY-MM-DD). 앞의 두 자리가 사업연도,
 * 「대기」 뒤가 기후부 대기번호, 「승인」 뒤가 승인한 날이다.
 *
 * ★짝은 사업연도 + 대기번호로 짓고 이름 · 주소로 확인한다★ — 두 쪽이 현장명을 다르게 적어(옛 이름 · 줄인 이름) 이름만으로는 못 짓는다.
 * 콘솔에 대기번호가 비어 있으면 같은 주소로 찾되, 시트에도 콘솔에도 하나뿐일 때만이다.
 *
 * ★빈 승인일만 채운다★ — 승인일은 단계 · 협력사 알림 · 기성 청구 조건을 함께 움직인다. 사람이 적은 날짜는 덮지 않고, 사람이 승인을
 * 취소한 그 날짜는 다시 넣지 않는다. 애매한 줄은 넣지 않고 까닭을 남긴다(ApprovalIssue → 플러그링크 담당의 할 일 · 알림).
 */
import { roadKeyOf } from './parking-check';
import { regionPrefixOf } from './region';
import { siteMatchOf } from './site-match';

export interface SheetRow {
  /** 현장 이름만 — 연도 · 차수 · 대기번호를 걷은 것 */
  name: string;
  addr: string;
  year: number;
  queueNo: string | null;
  /** 승인일 열의 글자 그대로 — 아직이면 '' */
  approvedOn: string;
  /** 프로젝트명의 「승인12/29」 → 「12-29」. 안 적혔으면 null */
  tagged: string | null;
}

/** 콘솔의 플러그링크 현장 하나 — lib/data/pluglink-approvals 가 읽는다 */
export interface ApprovalSite {
  id: string;
  name: string;
  addr: string | null;
  year: number | null;
  queueNo: string | null;
  bizType: string | null;
  holdState: string | null;
  approvedOn: string | null;
  /** 사람이 「승인 취소」로 지운 날짜들 */
  cancelled: string[];
}

export interface ApprovalIssue {
  /** 같은 일은 한 번만 알린다(store/agents agentRemind) */
  key: string;
  projectId: string | null;
  name: string;
  why: string;
}

export interface ApprovalPlan {
  set: Array<{ projectId: string; date: string }>;
  /** 이미 같은 날짜가 들어 있는 현장 수 */
  same: number;
  issues: ApprovalIssue[];
}

export const ISSUE_PREFIX = 'pluglink-approval:';

/** CSV — 따옴표 안의 쉼표 · 줄바꿈 · 겹따옴표(시트의 머리 줄에 줄바꿈이 있다) */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** 「26년기후부_」 — 부처 이름은 안 본다(25년까지는 「환경부」였다). 자투 · 옛 현장에는 이 앞머리가 없다 */
const TITLE_RE = /^(\d{2})년[^_]*_/;

/**
 * 시트를 읽는다 — 열은 자리(AI)가 아니라 머리 글로 찾는다. 앞에 열이 하나 끼면 자리는 밀리고 옆 칸의 날짜를 승인일로 읽는다.
 * 머리 글을 못 찾거나 읽을 줄이 없으면 던진다 — 「새 승인 없음」으로 조용히 지나가지 않게.
 */
export function readSheet(csv: string): SheetRow[] {
  const table = parseCsv(csv);
  const at = table.slice(0, 10).findIndex((r) => ['프로젝트명', '주소', '승인일'].every((h) => r.filter((c) => c.trim() === h).length === 1));
  if (at < 0) throw new Error('시트의 머리 줄에서 프로젝트명 · 주소 · 승인일 열을 찾지 못했습니다.');
  const col = (h: string) => table[at].findIndex((c) => c.trim() === h);
  const [title, addr, approved] = [col('프로젝트명'), col('주소'), col('승인일')];
  const rows = table.slice(at + 1).flatMap((r): SheetRow[] => {
    const t = (r[title] ?? '').normalize('NFC').trim();
    const year = TITLE_RE.exec(t)?.[1];
    if (!year) return [];
    const tag = /승인\s*(\d{1,2})\/(\d{1,2})/.exec(t);
    return [{
      name: t.replace(TITLE_RE, '').replace(/\(대기[^)]*\)\s*$/, '').replace(/_\d+차/, '').trim(),
      addr: (r[addr] ?? '').trim(),
      year: 2000 + Number(year),
      queueNo: /대기(?:번호)?\s*(\d+)/.exec(t)?.[1] ?? null,
      approvedOn: (r[approved] ?? '').trim(),
      tagged: tag ? `${tag[1].padStart(2, '0')}-${tag[2].padStart(2, '0')}` : null,
    }];
  });
  if (rows.length === 0) throw new Error('시트에서 기후부 사업 줄을 하나도 읽지 못했습니다.');
  return rows;
}

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** 지역 + 도로명 + 건물번호 — 「중앙로 12」는 도시마다 있다. 하나라도 못 읽으면 null */
const placeOf = (addr: string | null): string | null => {
  const [region, road] = [regionPrefixOf(addr), roadKeyOf(addr)];
  return region && road ? `${region} ${road}` : null;
};

/** 그 줄의 콘솔 현장 — 못 정했으면 why 에 까닭 */
function siteOf(row: SheetRow, rows: SheetRow[], sites: ApprovalSite[]): { site: ApprovalSite | null; why: string | null } {
  const byQueue = row.queueNo ? sites.filter((s) => s.year === row.year && s.queueNo === row.queueNo) : [];
  const queue = `${row.year}-${row.queueNo}`;
  if (byQueue.length > 1) {
    return { site: null, why: `대기번호(${queue})가 콘솔 현장 ${byQueue.length}곳에 적혀 있습니다 — ${byQueue.map((s) => s.id).join(' · ')}.` };
  }
  if (byQueue.length === 1) {
    const [site] = byQueue;
    /* 사람이 같은 날짜를 넣었으면 그 현장이 맞는 것이다 */
    if (siteMatchOf(site, row) === 'same' || site.approvedOn === row.approvedOn) return { site, why: null };
    return { site, why: `대기번호(${queue})는 같은데 이름 · 주소가 다릅니다 — 시트 「${row.name}」(${row.addr || '주소 없음'}) · 콘솔 「${
      site.name}」(${site.addr ?? '주소 없음'}). 같은 현장이면 승인일을 직접 넣어주세요.` };
  }
  /* 콘솔에 대기번호가 비었거나(같은 해 기후부 사업만) 사업연도가 다르게 적힌 현장 — 주소가 같고 양쪽에 하나뿐일 때만 */
  const place = placeOf(row.addr);
  const near = place ? sites.filter((s) => placeOf(s.addr) === place
    && (s.queueNo ? s.queueNo === row.queueNo : s.year === row.year && s.bizType === '환경부')) : [];
  const alone = rows.filter((r) => r.year === row.year && placeOf(r.addr) === place).length === 1;
  if (near.length === 1 && alone) return { site: near[0], why: null };
  return { site: null, why: `콘솔에서 이 현장을 찾지 못했습니다(시트 주소 ${row.addr || '없음'}). ${row.queueNo
    ? `콘솔 현장의 사업연도(${row.year}) · 기후부 대기번호(${row.queueNo})를 맞추면 다음 날 아침에 들어갑니다.`
    : '시트의 프로젝트명에 대기번호가 없습니다 — 승인일을 직접 넣어주세요.'}` };
}

/** 넣지 않을 까닭 — 넣어도 되면 null. kind 는 알림의 열쇠에 든다 */
function blockOf(row: SheetRow, site: ApprovalSite, today: string): { kind: string; why: string } | null {
  const day = row.approvedOn;
  if (!isDay(day)) return { kind: 'read', why: `시트의 승인일(${day})을 날짜로 읽지 못했습니다.` };
  if (day > today) return { kind: 'future', why: `시트의 승인일(${day})이 아직 오지 않은 날입니다.` };
  if (row.tagged && row.tagged !== day.slice(5)) {
    return { kind: 'tag', why: `시트 안에서 날짜가 다릅니다 — 승인일 열 ${day} · 프로젝트명 승인 ${row.tagged}.` };
  }
  if (site.approvedOn) return { kind: 'differ', why: `승인일이 다릅니다 — 콘솔 ${site.approvedOn} · 시트 ${day}. 콘솔 값을 그대로 두었습니다.` };
  if (site.holdState) return { kind: 'hold', why: `${site.holdState} 현장인데 시트에 승인일(${day})이 적혔습니다.` };
  if (site.bizType !== '환경부') return { kind: 'biz', why: `콘솔에서는 ${site.bizType ?? '사업구분 미지정'} 현장인데 시트에 승인일(${day})이 적혔습니다.` };
  if (site.cancelled.includes(day)) return { kind: 'cancelled', why: `콘솔에서 승인 취소한 날짜(${day})가 시트에 그대로 있습니다. 다시 넣지 않았습니다.` };
  return null;
}

/** 오늘 넣을 것과 사람이 볼 것 — 콘솔의 가장 오랜 사업연도부터 본다(그 앞 해의 현장은 콘솔에 없다) */
export function planApprovals(rows: SheetRow[], sites: ApprovalSite[], today: string): ApprovalPlan {
  const since = Math.min(...sites.map((s) => s.year ?? Infinity));
  const found = rows.filter((r) => r.approvedOn && r.year >= since).map((row) => ({ row, ...siteOf(row, rows, sites) }));
  const plan: ApprovalPlan = { set: [], same: 0, issues: [] };
  for (const { row, site, why } of found) {
    const issue = (kind: string, text: string) => plan.issues.push({
      key: `${ISSUE_PREFIX}${row.year}-${row.queueNo ?? row.name}:${kind}:${row.approvedOn}`,
      projectId: site?.id ?? null, name: site?.name ?? row.name, why: text,
    });
    if (!site || why) { issue('site', `${why} 시트의 승인일: ${row.approvedOn}`); continue; }
    if (site.approvedOn === row.approvedOn) { plan.same += 1; continue; }
    const twin = found.find((f) => f.site === site && f.row.approvedOn !== row.approvedOn);
    if (twin) { issue('two', `시트의 두 줄이 이 현장을 다른 날짜로 말합니다 — ${row.approvedOn} · ${twin.row.approvedOn}.`); continue; }
    const block = blockOf(row, site, today);
    if (block) issue(block.kind, block.why);
    else if (!plan.set.some((s) => s.projectId === site.id)) plan.set.push({ projectId: site.id, date: row.approvedOn });
  }
  return plan;
}
