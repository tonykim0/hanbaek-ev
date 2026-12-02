/**
 * 현장 목록의 필터 축.
 *
 * ★한 곳에 모으는 이유★
 * 필터를 거는 자리가 둘이다 — 위쪽 필터 막대와 표의 열 머리글. 두 곳이 각자 상태를 쥐면
 * 「표에서 운영사를 걸고 보드로 넘어갔더니 풀려 있다」가 된다. 축과 값 뽑는 규칙을 여기 두고
 * 두 화면이 같은 상태를 쓴다.
 *
 * 값이 없는 현장(운영사 미지정 등)도 걸러야 한다 — 「수전방식이 안 적힌 현장만 보기」가
 * 실제로 필요한 질문이다. 그래서 빈 값에도 이름을 준다(EMPTY).
 */
import type { ProcessStatus, ProjectSummary } from '@/types/project';
import { bizLabel, bizTypeOf, subsidized } from '@/types/project';
import { BOARD_COLUMNS, boardColumnOf, columnLabelOf, constructionLabelOf, type BoardColumn } from './board';
/*
 * 날짜 열의 정의(무슨 값 · 언제 해당없음)는 표가 쥔다 — 날짜 축 · 최근 완료 축은 그것을 그대로 읽는다.
 * ★project-table 은 이 파일에서 타입만 가져간다★ — 값까지 서로 부르면 모듈이 서로를 기다려 ATTRS 를 짓다가 깨진다.
 */
import {
  DATE_COLS, DATE_KEYS, labelOf, PRESENCE, presenceOf, LAST_DONE_STEPS, lastDoneOf, type MilestoneKey, type TableTab,
} from './project-table';

/** 값이 비어 있는 현장을 고르는 이름. 실제 값과 겹치지 않게 괄호를 쓴다. */
export const EMPTY = '(없음)';

export type AttrKey =
  | 'col' | 'lastDone' | 'month' | 'cpo' | 'term' | 'biz' | 'bldg' | 'power' | 'sales' | 'gc' | 'queue'
  /** 날짜 열마다 하나 — 있음 · 없음 · 해당없음 */
  | MilestoneKey;

export interface Attr {
  key: AttrKey;
  label: string;
  /**
   * 이 현장이 갖는 값들. 여러 개일 수 있다 —
   * 계약연수는 라인마다 다를 수 있어서 「7년 3대 + 10년 4대」 현장은 7년·10년 양쪽에 걸린다.
   */
  valuesOf: (p: ProjectSummary) => string[];
  /** 값의 차례가 정해진 축 — 있음 · 없음 · 해당없음. 없으면 가나다 차례다 */
  order?: readonly string[];
}

const one = (v: string | null | undefined): string[] => [v?.trim() ? v : EMPTY];

/**
 * 접수일의 달 — `2026-08-17` → `26년 8월`.
 *
 * 글자를 쪼개서 센다(Date 로 읽지 않는다) — 저장된 값이 이미 한국 달력 날짜라
 * 시간대를 다시 태우면 자정 언저리가 앞 달로 밀린다(lib/date.ts 의 그 사고).
 */
const monthOf = (day: string): string => {
  const m = /^(\d{4})-(\d{2})/.exec(day);
  return m ? `${m[1].slice(2)}년 ${Number(m[2])}월` : EMPTY;
};

export const ATTRS: Attr[] = [
  /* 단계는 보드 칸의 차례로 고른다 — 가나다로 두면 「개통 및 통신확인」이 맨 위, 「행위신고」가 맨 밑이었다 */
  { key: 'col', label: '단계', valuesOf: (p) => [boardColumnOf(p)], order: BOARD_COLUMNS.map((c) => c.key) },
  /*
   * 최근 완료 — 날짜가 적힌 일 중 공정 순서상 가장 뒤의 일(lib/project-table lastDoneOf · 한백 2026-11-11). 일의 차례로 고른다.
   * 아무것도 안 적힌 현장은 「(없음)」 — 「기후부 승인 대기인데 승인일이 아직」을 거르는 값이다.
   */
  {
    key: 'lastDone',
    label: '최근 완료',
    valuesOf: (p) => [lastDoneOf(p)?.step ?? EMPTY],
    order: [...LAST_DONE_STEPS, EMPTY],
  },
  {
    key: 'month',
    label: '접수월',
    /*
     * 접수일은 곧 계약서수령일이다 — 이관 때 한백 지시로 그렇게 넣었다
     * (scripts/import-notion-2026.ts 의 「접수일은 계약서수령일이다」).
     * 「몇 월에 들어온 계약인가」가 실제 질문이라 날짜가 아니라 달로 묶는다 —
     * 날짜 하나하나를 고르는 목록은 140줄이 되어 아무것도 못 고른다.
     */
    valuesOf: (p) => [monthOf(p.createdAt)],
  },
  { key: 'cpo', label: '운영사', valuesOf: (p) => [p.cpo] },
  {
    key: 'term',
    label: '계약연수',
    valuesOf: (p) =>
      p.lines.length === 0 ? [EMPTY] : [...new Set(p.lines.map((l) => `${l.termYears}년`))],
  },
  { key: 'biz', label: '사업유형', valuesOf: (p) => one(p.bizType) },
  { key: 'bldg', label: '건축물', valuesOf: (p) => one(p.bldgType) },
  /*
   * 전력인입 = 현장의 수전방식 칸(한백은 결과서의 「전력인입」으로 부른다 — 2026-11-06 보드 · 필터 · 표에서 그 이름으로).
   * 겸용(한전불입+모자분리)은 ★제 값 하나★다 — 한전불입 · 모자분리 양쪽에 세우면 대시보드의 수전방식 막대가 그 현장의
   * 대수를 두 번 센다(같은 축을 대수로 묶는다). 한전불입이 든 현장을 다 보려면 두 값을 같이 고른다.
   */
  { key: 'power', label: '전력인입', valuesOf: (p) => one(p.powerType) },
  /*
   * 영업사와 시공사는 ★따로 묻는다★ (한백 지시 2026-08-26).
   *
   * 한 축으로 합쳐 「업체」를 뒀었는데 되돌린다 — 겸업이라 같은 회사가 양쪽에 서지만,
   * 물을 때는 「누가 영업했나」와 「누가 짓나」를 갈라서 묻는다. 합친 축은 그 둘을
   * 구분하지 못하고, 옆에 나란히 두면 셋이 같은 것을 세 벌로 묻게 된다.
   */
  { key: 'sales', label: '영업사', valuesOf: (p) => one(p.salesOrg) },
  { key: 'gc', label: '시공사', valuesOf: (p) => one(p.gcOrg) },
  {
    key: 'queue',
    label: '기후부 대기번호',
    /*
     * 번호 자체로 거를 일은 없다 — 「받았나 아직인가」가 실제 질문이다.
     *
     * 자체투자는 「없음」이 아니라 「해당없음」이다. 환경부 보조금을 받지 않으니 받을 번호가
     * 없다 — 둘을 같은 값으로 두면 「번호 아직 안 온 현장」을 걸러 볼 때 자체투자가 섞여
     * 들어오고, 그 목록으로는 독촉할 곳을 알 수 없다.
     */
    valuesOf: (p) =>
      !subsidized(p.bizType) ? ['해당없음'] : [p.envQueueNo?.trim() ? '있음' : '없음'],
    order: PRESENCE,
  },
  /*
   * 날짜 열마다 한 축 — 있음 · 없음 · 해당없음 (한백 2026-11-10 「계약관리 시공관리 표에서 필터를 걸고 해당 필터 값이
   * 있는지 없는지 해당없음인지 구분해서 또 한 번 보고싶어」). 운영사 · 시공사로 좁힌 뒤 「착공일 안 적힌 현장」 ·
   * 「개통 안 된 현장」을 한 번 더 거른다.
   *
   * 날짜 하나하나로 거를 일은 없다 — 대기번호와 같은 까닭으로 「적혔나 · 아직인가 · 이 현장에는 없는 일인가」가 묻는
   * 것이다. 해당없음을 없음과 가르는 것도 같은 까닭이다: 자체투자의 환경부 승인일이 「없음」에 섞이면 그 목록으로는
   * 챙길 곳을 알 수 없다. 판정은 표의 칸 · 엑셀과 한 정의다(lib/project-table presenceOf).
   * 거는 자리는 그 열의 머리글이다 — 판에는 펴 두지 않고(열일곱이다) 걸려 있을 때만 선다(panelAttrKeys).
   *
   * ★날짜가 적힌 칸은 그 달로도 거른다★ (한백 2026-11-11 「일정에 대해서도 필터를 걸 수 있을까?」) — 「10월에 착공한 현장」 ·
   * 「11월에 개통한 현장」. 접수월과 같은 까닭으로 날이 아니라 달로 묶고(날짜 하나하나를 고르는 목록은 아무것도 못 고른다)
   * 같은 이름을 쓴다(「26년 10월」). 그 칸은 있음과 그 달 둘에 같이 선다 — 한 축 안의 값끼리는 또는이라 「있음」을 고르면 달과
   * 상관없이 다 나온다. 날짜 없이 완료(✓)만 찍힌 옛 칸은 달이 없다(있음뿐).
   */
  ...DATE_KEYS.map((key): Attr => ({
    key,
    label: labelOf(key),
    valuesOf: (p) => {
      const presence = presenceOf(key, p);
      const day = presence === '있음' ? DATE_COLS[key]!.date(p) : null;
      return day ? [presence, monthOf(day)] : [presence];
    },
    order: PRESENCE,
  })),
];

export const ATTR_BY_KEY = new Map(ATTRS.map((a) => [a.key, a]));

/**
 * 필터 판에 펴 두는 축 — 여섯이다(한백 지시 2026-08-26 넷 · 2026-11-06 전력인입을 더했다 「보드랑 필터표에 전력인입도」 ·
 * 2026-11-11 단계를 더했다 「필터에 현재 단계 추가 해줘」). 적은 순서대로 나온다.
 *
 * ★단계가 맨 앞이다★ — 지금 서 있는 보드 칸(최근 완료가 아니다 — 같은 날 둘을 그렇게 갈랐다). 표의 머리글 ▾ 에만 있어서
 * 보드 보기에서는 걸 자리가 없었다. 값은 보드 칸의 차례로 서고(ATTRS 의 order), 시공관리에서는 보드와 같은 이름이다(valueLabelOf).
 * 보드에서 걸면 고르지 않은 칸이 빈 채로 선다 — 건수 줄이 「N건 / 전체」로 걸린 것을 말한다.
 *
 * 그다음은 어떤 사업이고, 누구 운영사이고, ★누가 영업했고 누가 짓는가★. 업체는 계약관리·시공관리
 * 양쪽에서 묻는다 — 계약은 영업사가 서류를 모으고 시공은 시공사가 도는데, 어느 쪽이든
 * 「이 업체 현장이 지금 어디까지 왔나」가 보드에서 물어야 할 질문이다.
 * 두 국면이 같은 판을 쓴다: 페이지마다 필터가 다르면 옮겨 다닐 때마다 다시 익혀야 한다.
 *
 * ★ATTRS 를 줄이지 않는다.★ 표의 열 머리글에서도 같은 축을 거는데(ProjectTable),
 * 거기서 걸 수 있는 것은 열이 있는 만큼이다 — 축을 지우면 그쪽에서도 사라진다.
 * 나머지 축(최근 완료 · 계약연수 · 건축물 · 대기번호 · 날짜 열마다의 있음/없음/해당없음)은 열 머리글에 남는다.
 * 거기서 걸어 둔 것은 판에도 나온다 — 걸려 있는데 보이지 않는 조건을 두지 않는다
 * (푸는 자리가 없으면 왜 이것만 나오는지 알 수 없다).
 */
export const PANEL_ATTR_KEYS: AttrKey[] = ['col', 'biz', 'cpo', 'power', 'sales', 'gc'];

/** 판에 그릴 축 — 정해 둔 여섯 + 지금 걸려 있는 나머지 */
export function panelAttrKeys(filters: AttrFilters): AttrKey[] {
  const extra = ATTRS
    .map((a) => a.key)
    .filter((k) => !PANEL_ATTR_KEYS.includes(k) && (filters[k]?.length ?? 0) > 0);
  return [...PANEL_ATTR_KEYS, ...extra];
}

/** 축별로 고른 값. 빈 배열이면 그 축은 안 걸린 것이다. */
export type AttrFilters = Partial<Record<AttrKey, string[]>>;

/**
 * 이름이 바뀐 칸의 옛 값 — 주소 · 브라우저에 남은 필터를 지금 이름으로 받는다.
 *
 * 거르는 열쇠가 칸 이름이라, 칸 이름을 바꾸면(2026-11-17 「운영사 계약서 제출」 → 「계약서 제출」) 걸어 둔 필터가 없는 값을
 * 가리킨다 — 「필터 1」이 걸린 채 0건이 뜨고, 그 값은 판에 없어 무엇이 걸렸는지도 안 보인다.
 */
const RENAMED_VALUES: Partial<Record<AttrKey, Record<string, string>>> = {
  col: { '운영사 계약서 제출': '계약서 제출' },
  /* 최근 완료의 값은 일 이름이다 — 「환경부 승인」을 「기후부 승인」으로 바꿨다(2026-11-17 한백 「기후부로 바꿔」 · lib/project-table DATE_COLS) */
  lastDone: { '환경부 승인': '기후부 승인' },
};

/** 읽어 온 필터(주소 · 저장분)의 옛 값 이름을 지금 이름으로 — 이름이 바뀐 적 없는 축은 그대로다 */
export function renameSavedValues(attrs: AttrFilters): AttrFilters {
  let out = attrs;
  for (const [key, renamed] of Object.entries(RENAMED_VALUES) as [AttrKey, Record<string, string>][]) {
    const picked = attrs[key];
    if (!picked?.some((v) => v in renamed)) continue;
    out = { ...out, [key]: [...new Set(picked.map((v) => renamed[v] ?? v))] };
  }
  return out;
}

/** 이 자료에 실제로 있는 값만 고를 수 있게 한다 — 없는 값을 고르는 자리를 두지 않는다 */
export function optionsOf(projects: ProjectSummary[], key: AttrKey): string[] {
  const attr = ATTR_BY_KEY.get(key);
  if (!attr) return [];
  const seen = new Set<string>();
  for (const p of projects) for (const v of attr.valuesOf(p)) seen.add(v);

  const list = [...seen];
  const byName = (a: string, b: string) => a.localeCompare(b, 'ko', { numeric: true });
  /*
   * 차례가 정해진 축은 그 차례로 — 가나다로 두면 「없음 · 있음 · 해당없음」이 된다. 차례 밖의 값(날짜 축의 달)은 그 뒤에
   * 이름 차례로 선다 — 「26년 2월」이 「26년 10월」 앞(숫자로 견준다).
   */
  const order = attr.order;
  if (order) {
    const rank = (v: string) => (order.includes(v) ? order.indexOf(v) : order.length);
    return list.sort((a, b) => rank(a) - rank(b) || byName(a, b));
  }
  // 「(없음)」은 늘 끝으로 — 값 목록 사이에 섞이면 눈에 걸린다
  return list.sort((a, b) => {
    if (a === EMPTY) return 1;
    if (b === EMPTY) return -1;
    return byName(a, b);
  });
}

/**
 * 고르는 값의 보이는 이름 — 거르는 값(주소 열쇠 · 저장분)은 그대로 두고 이름만 바꾼다. 필터 판과 표 머리글 ▾ 가 같이 쓴다.
 *
 * 시공관리의 단계는 맞물리는 칸을 「기후부 승인 대기」로 부른다(lib/board constructionLabelOf) — 보드 · 표의 단계 칸이 그
 * 이름인데 필터만 「계약서 제출」이면 둘이 다른 칸처럼 읽힌다(표의 칸은 감사 L3 에서 맞췄고 머리글 ▾ 는 남아 있었다).
 */
export function valueLabelOf(key: AttrKey, value: string, tab: TableTab): string {
  // 단계도 보드의 이름으로 — 「계약완료」는 「계약 확인 완료」(lib/board columnLabelOf). 거르는 열쇠 · 주소(?col=계약완료)는 저장값 그대로다
  if (key === 'col') return tab === 'construction' ? constructionLabelOf(value as ProcessStatus) : columnLabelOf(value as BoardColumn);
  // 사업유형은 화면 이름으로 — 거르는 열쇠 · 주소는 저장값(?biz=환경부) 그대로다(types/project bizLabel)
  if (key === 'biz') return bizLabel(bizTypeOf(value)) ?? value;
  return value;
}

/**
 * 정해 둔 차례 밖의 값이 시작하는 자리 — 날짜 축은 있음 · 없음 · 해당없음 다음부터가 달이다. 머리글 필터가 그 앞에 가는 선을
 * 긋는다(components/ProjectTable). 없으면 -1.
 */
export function restStartOf(key: AttrKey, options: readonly string[]): number {
  const order = ATTR_BY_KEY.get(key)?.order;
  if (!order) return -1;
  const at = options.findIndex((v) => !order.includes(v));
  return at > 0 ? at : -1;
}

/** 걸린 축을 모두 통과하는가. 축끼리는 AND, 한 축 안의 값끼리는 OR 다. */
export function passesAttrs(p: ProjectSummary, filters: AttrFilters): boolean {
  for (const attr of ATTRS) {
    const picked = filters[attr.key];
    if (!picked?.length) continue;
    const mine = attr.valuesOf(p);
    if (!mine.some((v) => picked.includes(v))) return false;
  }
  return true;
}

export const countActive = (filters: AttrFilters): number =>
  ATTRS.reduce((n, a) => n + (filters[a.key]?.length ?? 0), 0);
