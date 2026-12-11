/**
 * 태양광 현장의 상담 · 실사 체크리스트 (2026-12-09 한백 「상담과 실사 과정에서 많은 것들이 확인 필요해. 그거에 대한 체크리스트가 필요할듯 —
 * 개인인지 법인인지 · 보증보험 발급가능한지 · 건물일 경우에는 지붕에 대한 임대권한이 있는지 · 정관상 의사결정(보증서 발급 및 옥상 임대에 대한
 * 결정) 조항이 있는지 · 해당 의사결정에 개별 호수 분양자들의 동의가 필요한지」 → 12-10 항목 13개 · 막는 곳은 「제안」 하나 · 상담은
 * 담당 협력사 · 실사는 실사 협력사 · 플랫폼 상관없이 다 · 증빙은 계약서와 같이 → 12-11 실사 일곱 · 지붕 다섯은 지붕형에만).
 * 12-10 의 「더하거나 뺄거없음」은 12-11 사용자가 실사 항목을 골라 넣으며 바뀌었다(「실사 체크리스트가 지붕밖에 없을려나 훨씬 더 많을거같은데」).
 *
 * 항목은 한백이 꼽은 다섯(임대인 구분 · 보증 · 임대 권한 · 정관상 의사결정 · 구분소유자 동의)에, 지붕을 20년 빌리는 계약이 따로 묻는 것
 * (등기부의 부담 · 20년 안의 매각 · 증축 · 위반건축물 · 도면 · 화재보험)과 현장에서 보는 것(지붕 재질 · 상태 · 구조 · 누수 · 지붕 위 설비 ·
 * 한전 연계 · 전기 설비 자리 — 태양광 실사에서 흔히 보는 것 중 사용자가 고른 일곱)을 더했다. 구분소유자 동의는 「집합건물」(4)과
 * 「의사결정」(9 — 관리단 결의)으로 나눠 묻는다: 집합건물의 옥상은 공용부분이라 제3자에게 빌려주려면 관리단 결의가 필요하고, 법인은 이사회 ·
 * 비영리법인은 주무관청 허가가 그 자리다(정족수 · 허가 범위는 법무 확인 — 문구로 굳히지 않았다).
 *
 * ★답이 없는 것만 막는다★ — 그 형태에 서는 항목(지붕형 19 · 지상형 14)에 다 답해야 한백이 「제안」을 적는다(lib/solar/progress progressPatch · 화면은 「체크리스트 N개 남음 —
 *   제안 불가」). 걸리는 답(위반건축물 있음 · 의사결정 어려움 …)은 노랑 · 빨강으로 짚기만 하고 막지 않는다 — 진행할지는 한백이 정한다
 *   (설치 불가 · 계약 실패가 따로 있다).
 * ★막는 곳이 「제안」인 까닭★ — 제안은 고객에게 「이 사업자 · 이 조건」을 내미는 일이다. 지붕을 빌려줄 권한을 모르고 내밀면 계약에서 막혀
 *   계약 실패로 끝난다. 실사 협력사 배정 · 실사일은 막지 않는다 — 보증 가입처럼 상담 때 모르는 답이 있어(사업자가 조회해야 안다) 막으면
 *   실사만 늦어진다(2026-12-10 밤 사용자가 다시 골랐다 — 「막지 않음 · 차례만」).
 * ★누가 · 언제 적나 — 실사 전에 서류부터★(2026-12-10 밤 사용자 「실사체크리스트를 그냥 실사 전에 다 확보하는게 낫지않나」 → 「담당
 *   협력사」) — 상담 12개는 담당 협력사가 실사 전에(고객과 이야기하고 등기부 · 건축물대장을 뗀다), 실사 7개(지상형은 2개)는 실사 협력사가 현장에서,
 *   한백 관리자는 다. 처음(같은 날 낮)에는 등기부 · 의사결정 · 위반건축물 · 도면 · 화재보험도 실사 협력사의 「실사」였는데, 현장에 안 가도 아는
 *   것이라 실사를 다녀온 뒤에야 막힐 일(위반건축물 · 의사결정 어려움)을 알았다. 그래서 실사 전 차례가 「상담 체크리스트 채우기」다(progress
 *   turnOf — 막지는 않는다). 등기부 확인의 「상담 답과 같음」은 고객이 말한 소유자 · 부담을 등기부와 대 본다는 뜻이라 그대로 둔다(선택지 이름을
 *   바꾸면 답을 다시 묻는다). 따로 「한백 확인」 단계는 없다 — 한백이 「제안」을 누르는 것이 그 확인이다.
 * ★증빙 파일은 받지 않는다★ — 등기부 · 의사록 · 결의서 · 허가서는 계약할 때 계약서와 같이 내는 서류라 ③ 계약의 「계약 서류」에 올린다
 *   (한백 「증빙파일은 근데 계약서랑 같이 넣어야하는거 아닌가」). 여기는 답만이다.
 * ★사업자(플랫폼)와 상관없이 다 선다★ — 플랫폼은 진행 중에 바뀔 수 있다(한백 「나중에 a플랫폼으로 했다가 b로 바꿀 경우가 있으니
 *   다 열어두자」). 그 사업자가 안 묻는 항목은 「해당없음」이 아니라 그대로 답한다(보증만 「해당없음」이 있다).
 * ★설치 형태로는 가른다★(2026-12-11) — 지붕 다섯(재질 · 상태 · 구조 · 누수 · 지붕 위 설비)은 지붕형 현장에만 선다(CheckItem.kinds · fits).
 *   지상형에 세우면 답할 수 없는 줄이 제안을 막는다. 번호도 그 형태에 서는 것만 센다(지상형의 한전 연계는 13번). 지상형만의 항목(토목 ·
 *   배수 · 진입로)은 실제 지상형 현장이 들어올 때 정한다. 형태를 바꾸면 그 형태에 없는 답은 남아도 세지 않는다(되돌리면 다시 선다).
 *
 * ★제안 뒤에는 답을 지우지 못한다★(다른 답으로는 고친다 — 결의가 「진행 중」에서 「확보함」이 되듯) · ★사업자 접수 뒤에는 잠긴다★(사업자에게
 * 넘긴 그때의 기록). 무르는 길은 제안 · 사업자 접수를 무르는 것이다(화면 규칙 7).
 * 순수 모듈이다 — 화면(칩 · 단추 이름)과 저장소(lib/data/solar-sites check)가 같은 판정을 본다.
 */

import type { SiteKind } from './sites';

export type CheckGroup = 'consult' | 'survey';
export const CHECK_GROUPS: readonly CheckGroup[] = ['consult', 'survey'];
export const CHECK_GROUP_LABEL: Record<CheckGroup, string> = { consult: '상담 체크리스트', survey: '실사 체크리스트' };
/** 그 묶음을 적는 쪽 — 상담은 담당 협력사, 실사는 실사 협력사(한백 관리자는 둘 다 — lib/solar/progress sidesOf) */
export const CHECK_SIDE: Record<CheckGroup, 'owner' | 'surveyor'> = { consult: 'owner', survey: 'surveyor' };

/** 답의 뜻 — ok 통과(초록) · warn 봐야 함(노랑) · stop 걸림(빨강) · null 뜻 없음(임대인 구분처럼 고르는 값) */
export type CheckTone = 'ok' | 'warn' | 'stop' | null;
export type CheckOption = {
  label: string;
  tone: CheckTone;
  /** 메모 칸 이름 — 있으면 이 답을 고를 때 메모가 필수다(「있음」이면 무엇이 있는지) */
  note?: string;
  /**
   * 걸리는 답(warn · stop)이면 무엇을 확인 · 협의할지 — 답 뒤에 「— 토지 소유자 동의 확인」으로 선다(2026-12-11 사용자 「사업자등록, 토지,
   * 건물 소유자에서 확인필요라고 뜨는건 뭐야?」 — 그전 꼬리표는 「확인 필요」 · 「위험」뿐이라 무엇을 확인하라는지 안 읽혔다). 결론이 아니라
   * 할 일이다 — 동의 · 결의의 범위(정족수)는 법무가 정해서 「필요」라 적지 않는다(머리 주석).
   */
  check?: string;
};
export type CheckItem = {
  key: string;
  group: CheckGroup;
  label: string;
  /** 접힌 구간의 꼬리표에 서는 짧은 이름 — 「근저당 등 있음」 · 「지붕 보수 필요」(flagsOf) */
  short: string;
  options: readonly CheckOption[];
  /** 이 설치 형태의 현장에만 선다 — 없으면 지붕형 · 지상형 둘 다(지붕 항목을 지상형에 세우면 답할 수 없는 줄이 제안을 막는다) */
  kinds?: readonly SiteKind[];
};

const ok = (label: string, note?: string): CheckOption => ({ label, tone: 'ok', ...(note ? { note } : {}) });
/** 걸리는 답은 무엇을 확인할지(check)를 꼭 받는다 — 「확인 필요」만으로는 무엇을 하라는지 모른다 */
const warn = (label: string, check: string, note?: string): CheckOption => ({ label, tone: 'warn', check, ...(note ? { note } : {}) });
const stop = (label: string, check: string, note?: string): CheckOption => ({ label, tone: 'stop', check, ...(note ? { note } : {}) });
const plain = (label: string): CheckOption => ({ label, tone: null });

const ROOF: readonly SiteKind[] = ['roof'];

/**
 * 열아홉 항목(지상형은 열넷 — 지붕 다섯이 빠진다) — 차례가 번호다(화면 · 대화에서 「3번」으로 부른다 · 그 현장의 형태에 서는 것만 센다,
 * itemNo). 상담이 앞이라 실사는 13번부터다. 선택지 이름은 저장되는 값이라 ★바꾸면 그 답은 다시 묻는다★(answered — 지금 선택지에 없는
 * 답은 안 센다). 항목을 더하면 제안 전의 현장이 다시 막힌다(이미 제안한 현장은 막지 않는다 — progressPatch).
 */
export const CHECK_ITEMS: readonly CheckItem[] = [
  // 상담 — 담당 협력사가 고객에게 묻는다
  { key: 'lessorType', group: 'consult', label: '임대인 구분', short: '임대인', options: [plain('개인'), plain('개인사업자'), plain('법인'), warn('비영리법인', '주무관청 허가 확인')] },
  // 지붕 임대료는 세금계산서로 오가는 일이 많다 — 개인이면 임대업 사업자등록을 할지 묻는다
  { key: 'bizReg', group: 'consult', label: '사업자등록 (임대업)', short: '사업자등록', options: [ok('있음'), warn('등록 예정', '계약 전 등록 확인'), warn('안 함', '임대료 세금계산서 못 받음 · 사업자 확인')] },
  { key: 'sameOwner', group: 'consult', label: '토지 · 건물 소유자', short: '소유자', options: [ok('같음'), warn('다름', '토지 소유자 동의 확인'), warn('공동소유', '공유자 동의 확인')] },
  // 집합건물의 옥상은 공용부분 — 빌려주려면 관리단 결의가 필요하다(9번에서 확보했는지 본다)
  { key: 'collective', group: 'consult', label: '집합건물', short: '집합건물', options: [ok('아님'), warn('집합건물', '관리단 결의 확인')] },
  { key: 'encumbrance', group: 'consult', label: '신탁 · 근저당 · 가압류 · 통임차인', short: '근저당 등', options: [ok('없음'), warn('있음', '권리자(은행 · 수탁자 · 임차인) 동의 확인', '무엇이 있는지')] },
  { key: 'plan20', group: 'consult', label: '20년 안 매각 · 증축 · 재건축 계획', short: '매각 · 증축 계획', options: [ok('없음'), warn('있음', '계약 기간 · 철거 조건 협의', '어떤 계획인지')] },
  // 보증은 사업자가 조회해야 아는 일이 많다 — 상담 때 모르면 비워 두고 제안 전까지 채운다
  { key: 'guarantee', group: 'consult', label: '보증 가입', short: '보증', options: [ok('가능'), stop('불가', '보증 없이 진행되는지 사업자 확인'), plain('해당없음')] },
  // 서류 · 고객에게서 받는 다섯 — 현장에 안 가도 된다(2026-12-10 밤 실사에서 옮겼다 · 머리 주석). 등기부 · 건축물대장(위반건축물)은
  // 온라인으로 떼고, 의사결정 · 도면 · 화재보험은 고객에게 받는다
  { key: 'registry', group: 'consult', label: '등기부 확인 (토지 · 건물)', short: '등기부', options: [ok('상담 답과 같음'), warn('다름', '등기부대로 상담 답 다시 보기', '무엇이 다른지')] },
  {
    key: 'decision',
    group: 'consult',
    label: '의사결정 (이사회 · 관리단 · 주무관청)',
    short: '의사결정',
    options: [ok('필요 없음'), ok('확보함', '무슨 결의 · 허가인지'), warn('진행 중', '계약 전 확보', '무엇을 진행 중인지'), stop('어려움', '진행 여부 판단', '까닭')],
  },
  { key: 'illegal', group: 'consult', label: '위반건축물', short: '위반건축물', options: [ok('없음'), stop('있음', '해소 여부 · 사업자 접수 가능 여부 확인', '무엇이 위반인지')] },
  { key: 'drawing', group: 'consult', label: '도면', short: '도면', options: [ok('있음'), warn('없음', '실측으로 구조 검토')] },
  { key: 'insurance', group: 'consult', label: '건물 화재보험', short: '화재보험', options: [ok('있음'), warn('없음', '가입 협의')] },
  // 실사 — 실사 협력사가 현장에서 본다(2026-12-11 사용자 「실사 체크리스트가 지붕밖에 없을려나 … 훨씬 더 많을거같은데」 → 일곱 개를
  // 골랐다 · 음영 · 진입 · 양중 · 추락 방지 · 민원은 고르지 않았다). 지붕 다섯은 지붕형에만, 전기 둘은 두 형태 다.
  // 지붕 재질이 고정 방식(앵커 · 클램프)과 공사비를 가른다 — 콘크리트 · V형 판넬은 흔한 방식이고, 징크 · C형 판넬은 방식을 따로 정하고,
  // 슬레이트는 석면 · 밟을 수 없는 지붕이라 철거 · 교체나 안전 발판을 본다(그전에는 지붕 상태의 선택지였다 — migrations/0153 이 옮겼다)
  {
    key: 'roofType',
    group: 'survey',
    kinds: ROOF,
    label: '지붕 재질',
    short: '지붕 재질',
    options: [plain('철근콘크리트'), plain('V형 판넬'), warn('징크 · C형 판넬', '고정 방식 · 공사비 확인'), warn('슬레이트', '철거 · 교체 또는 안전 발판'), warn('기타', '고정 방식 확인', '어떤 재질인지')],
  },
  { key: 'roof', group: 'survey', kinds: ROOF, label: '지붕 상태', short: '지붕', options: [ok('양호'), warn('보수 필요', '설치 전 보수 · 비용 부담 협의', '무엇을 보수할지')] },
  // 처짐 · 부식 · 균열이 보이면 구조 검토 · 보강으로 이어진다 — 판정은 구조 기술자가 한다(실사는 본 것을 적는다)
  { key: 'structure', group: 'survey', kinds: ROOF, label: '구조 (처짐 · 부식 · 균열)', short: '구조 이상', options: [ok('없음'), warn('있음', '구조 검토 · 보강', '어디에 무엇이')] },
  { key: 'leak', group: 'survey', kinds: ROOF, label: '누수 · 방수', short: '누수 흔적', options: [ok('없음'), warn('있음', '설치 전 방수', '어디에')] },
  // AI 패널배치는 항공사진에서 지붕을 따서 지붕 위 설비를 다 못 뺀다 — 피해서 깔면 장수가 준다
  {
    key: 'rooftop',
    group: 'survey',
    kinds: ROOF,
    label: '지붕 위 설비 (실외기 · 물탱크 등)',
    short: '지붕 위 설비',
    options: [ok('없음'), plain('피해서 배치'), warn('이설 필요', '이설 · 비용 협의', '무엇을')],
  },
  // 연계할 전주가 없거나 땅속으로 끌어와야 하면 공사비 · 기간이 는다
  {
    key: 'grid',
    group: 'survey',
    label: '한전 연계 (전주 · 인입)',
    short: '한전 연계',
    options: [ok('가까운 전주 있음', '전주 번호 · 거리'), warn('전주 신설 필요', '공사비 · 기간 늘어남', '어디서 · 거리'), warn('지중 인입 필요', '공사비 · 기간 늘어남', '어디서 · 거리')],
  },
  { key: 'elecSpace', group: 'survey', label: '전기 설비 자리 (인버터 · 계량기)', short: '전기 설비 자리', options: [ok('확보'), warn('협의 필요', '자리 협의', '어디를')] },
];

/** 답 하나 — 고른 선택지 · 메모 · 적은 계정(로그인 ID) · 날(YYYY-MM-DD) */
export type CheckAnswer = { answer: string; note: string | null; by: string; at: string };
/** 항목 열쇠 → 답. 안 적은 항목은 열쇠가 없다 */
export type Checklist = Partial<Record<string, CheckAnswer>>;

export const CHECK_NOTE_MAX = 200;

/** 이 형태의 현장에 서는 항목인가 */
export const fits = (item: CheckItem, kind: SiteKind): boolean => !item.kinds || item.kinds.includes(kind);
/** 그 형태의 현장에 서는 항목 — 묶음을 주면 그 묶음만 */
export const itemsOf = (kind: SiteKind, group?: CheckGroup): CheckItem[] =>
  CHECK_ITEMS.filter((i) => fits(i, kind) && (!group || i.group === group));
/** 화면의 번호 — 1부터, 그 형태에 서는 항목의 차례(지상형은 지붕 다섯을 건너뛴다) */
export const itemNo = (item: CheckItem, kind: SiteKind): number => itemsOf(kind).indexOf(item) + 1;
export const optionOf = (item: CheckItem, answer: string | null | undefined): CheckOption | null =>
  item.options.find((o) => o.label === answer) ?? null;

/** 답이 있는가 — 지금 선택지에 있는 답만 센다(선택지 이름을 바꾸면 옛 답은 다시 묻는다) */
export const answered = (list: Checklist | null | undefined, item: CheckItem): boolean => !!optionOf(item, list?.[item.key]?.answer);

/** 아직 답이 없는 항목 — 묶음을 주면 그 묶음만 */
export const missingOf = (list: Checklist | null | undefined, kind: SiteKind, group?: CheckGroup): CheckItem[] =>
  itemsOf(kind, group).filter((i) => !answered(list, i));

/** 제안을 막는 까닭 — 답 없는 항목이 있으면 단추 이름(화면 규칙 3), 다 찼으면 null */
export function checkGate(list: Checklist | null | undefined, kind: SiteKind): string | null {
  const n = missingOf(list, kind).length;
  return n ? `체크리스트 ${n}개 남음 — 제안 불가` : null;
}

/** 잠긴 까닭 — 사업자 접수 뒤에는 그때의 기록이다. null 이면 고친다 */
export const checkLock = (p: { handedAt: string | null }): string | null => (p.handedAt ? '사업자 접수 뒤 잠김' : null);

/**
 * 서로 어긋나는 답 (2026-12-10 사용자 — 고도화 넷 중 「어긋난 답 짚기」를 골랐다). 한 답이 말하는 일을 다른 답이 「없다」고 하면
 * 그 「없다」 쪽 줄에 노란 「어긋남」과 상대 번호를 단다. ★막지 않는다★(걸리는 답과 같다 — 진행할지는 한백) · 어느 쪽이 틀렸는지는
 * 모른다 — 그래서 상대 번호를 같이 적는다. 지금은 의사결정(9)이 「필요 없음」인데 그 결정을 부르는 답이 있는 셋이다:
 * 집합건물(4) → 관리단 결의 · 법인(1) → 정관 · 이사회 · 비영리법인(1) → 주무관청 허가(기본재산 임대). 「필요」라 적지 않고 「확인」이라
 * 적는다 — 정족수 · 허가 범위는 정관 · 법무가 정한다(머리 주석).
 * 둘 다 저장된 답만 견준다 — 빈 답 · 지금 선택지에 없는 옛 답은 어긋날 것이 없다. 순수 판정이라 줄(SiteChecklist)과 접힌 한 줄(flagsOf)이
 * 같이 본다.
 */
type ClashRule = { at: string; is: string; other: string; otherIs: string; check: string };
export const CLASH_RULES: readonly ClashRule[] = [
  { at: 'decision', is: '필요 없음', other: 'collective', otherIs: '집합건물', check: '관리단 결의' },
  { at: 'decision', is: '필요 없음', other: 'lessorType', otherIs: '법인', check: '정관 · 이사회' },
  { at: 'decision', is: '필요 없음', other: 'lessorType', otherIs: '비영리법인', check: '주무관청 허가' },
];
/** 어긋남 하나 — key 는 꼬리표가 서는 항목, other 는 상대 항목 */
export type CheckClash = { key: string; other: string; text: string };

export function clashesOf(list: Checklist | null | undefined, kind: SiteKind): CheckClash[] {
  const has = (key: string, answer: string) => {
    const item = CHECK_ITEMS.find((i) => i.key === key);
    return !!item && fits(item, kind) && answered(list, item) && list?.[key]?.answer === answer;
  };
  return CLASH_RULES.filter((r) => has(r.at, r.is) && has(r.other, r.otherIs)).map((r) => {
    const other = CHECK_ITEMS.find((i) => i.key === r.other)!;
    return { key: r.at, other: r.other, text: `${itemNo(other, kind)}번 ${r.otherIs} — ${r.check} 확인` };
  });
}

/**
 * 걸리는 답(노랑 · 빨강) — 접힌 구간의 한 줄에 꼬리표로 선다(2026-12-10 「끝난 구간은 한 줄로 접기」). 접힌 동안에는 이 꼬리표가 그 답의
 * 하나뿐인 자리다 — 펼치면 줄마다의 답이 대신 선다(같은 값을 한 화면에 두 번 두지 않는다). 글은 「짧은 이름 + 답」, 답이 곧 이름이면 답만
 * (「집합건물」). 어긋남(clashesOf)도 그 줄이 든 묶음에 「의사결정 · 4번과 어긋남」으로 선다 — 접히면 줄의 꼬리표가 숨어서다.
 */
export function flagsOf(
  list: Checklist | null | undefined,
  kind: SiteKind,
  group: CheckGroup,
): { key: string; text: string; tone: 'warn' | 'stop' }[] {
  const answers = itemsOf(kind, group).flatMap((item) => {
    const o = optionOf(item, list?.[item.key]?.answer);
    if (o?.tone !== 'warn' && o?.tone !== 'stop') return [];
    return [{ key: item.key, text: o.label === item.short ? o.label : `${item.short} ${o.label}`, tone: o.tone }];
  });
  const clashes = clashesOf(list, kind).flatMap((c) => {
    const item = CHECK_ITEMS.find((i) => i.key === c.key)!;
    if (item.group !== group) return [];
    const other = CHECK_ITEMS.find((i) => i.key === c.other)!;
    return [{ key: `${c.key}:${c.other}`, text: `${item.short} · ${itemNo(other, kind)}번과 어긋남`, tone: 'warn' as const }];
  });
  return [...answers, ...clashes];
}

/** 한 묶음에서 답한 수 · 전체 수 — 보드 카드의 「상담 7/12」 */
export function countOf(list: Checklist | null | undefined, kind: SiteKind, group: CheckGroup): { done: number; total: number } {
  const total = itemsOf(kind, group).length;
  return { done: total - missingOf(list, kind, group).length, total };
}

/** 감사 기록 · 화면의 한 줄 — 「있음 · 근저당(○○은행)」 */
export const answerText = (a: CheckAnswer | null | undefined): string | null => (a ? (a.note ? `${a.answer} · ${a.note}` : a.answer) : null);

/** 받은 본문 — 항목 하나의 답. answer null 은 지우기 */
export type CheckInput = { key: string; answer: string | null; note: string | null };

const textOf = (v: unknown): string => (typeof v === 'string' ? v.normalize('NFC').trim() : '');

/** 본문 모양 — 틀리면 던진다(라우트가 400) */
export function checkInputOf(raw: unknown): CheckInput {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const key = textOf(r.key);
  if (!CHECK_ITEMS.some((i) => i.key === key)) throw new Error('체크리스트 항목을 찾지 못했습니다.');
  if (r.answer !== null && r.answer !== undefined && typeof r.answer !== 'string') throw new Error('답을 글자로 보내 주세요.');
  if (r.note !== null && r.note !== undefined && typeof r.note !== 'string') throw new Error('메모를 글자로 보내 주세요.');
  return { key, answer: textOf(r.answer) || null, note: textOf(r.note) || null };
}

/**
 * 답 하나 → 바뀐 체크리스트. 바뀐 것이 없으면 null(기록을 안 남긴다). 지금 할 수 없으면 그 까닭으로 던진다(저장소에서 422).
 * 누가 적는지(쪽)는 저장소가 본다(CHECK_SIDE · sidesOf) — 여기는 「지금 적을 수 있는 답인가」만.
 */
export function checkPatch(
  p: { kind: SiteKind; checklist: Checklist | null | undefined; proposedAt: string | null; handedAt: string | null },
  a: CheckInput,
  who: { by: string; at: string },
): Checklist | null {
  const item = CHECK_ITEMS.find((i) => i.key === a.key);
  if (!item) throw new Error('체크리스트 항목을 찾지 못했습니다.');
  // 지붕 항목을 지상형에 — 화면에 서지 않는 줄이다(설치 형태를 바꾼 뒤 옛 화면에서 누른 것)
  if (!fits(item, p.kind)) throw new Error(`${item.label} — ${p.kind === 'ground' ? '지상형' : '지붕형'} 현장에는 없는 항목입니다.`);
  if (checkLock(p)) throw new Error('사업자 접수 뒤에는 체크리스트가 잠깁니다 — 사업자 접수를 먼저 무릅니다.');
  const list = p.checklist ?? {};
  const before = list[item.key];
  if (a.answer === null) {
    if (!before) return null;
    if (p.proposedAt) throw new Error('제안 뒤에는 답을 지울 수 없습니다 — 다른 답을 고르거나 제안을 먼저 무릅니다.');
    const rest = { ...list };
    delete rest[item.key];
    return rest;
  }
  const option = optionOf(item, a.answer);
  if (!option) throw new Error(`${item.label} — 고를 수 있는 답이 아닙니다(${item.options.map((o) => o.label).join(' · ')}).`);
  // 메모는 메모 칸이 있는 답에만 — 칸이 없는 답으로 바꾸면 앞 메모는 걷힌다(「있음 · 근저당」 → 「없음」)
  const note = option.note ? a.note : null;
  if (option.note && !note) throw new Error(`${item.label} — ${option.note}을(를) 적어 주세요.`);
  if (note && note.length > CHECK_NOTE_MAX) throw new Error(`메모는 ${CHECK_NOTE_MAX}자까지입니다.`);
  if (before && before.answer === option.label && (before.note ?? null) === note) return null;
  return { ...list, [item.key]: { answer: option.label, note, by: who.by, at: who.at } };
}
