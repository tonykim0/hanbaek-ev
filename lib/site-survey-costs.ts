/**
 * 실사 결과의 비용 내역 — 추가공사비 · 자재비의 줄과 공사 단가(기본값). 순수 모듈(시험 test/site-survey.test.ts).
 *
 * 에코일렉 앱의 「비용 내역」(품목 · 수량 · 단가 · 금액)을 옮겼다(한백 지시 2026-12-01 「에코일렉 앱처럼 추가공사비 및 자재비 품목별로
 * 설정해서 세부 추가공사비 내역을 웹에서 바로 볼 수있게」). 시공팀이 실사 결과를 올릴 때 줄을 더하고(품목을 고르면 공사 단가의 기본값이
 * 단가 칸에 들어간다 · 고칠 수 있다), 영업사는 그 내역을 그대로 본다 — 관리사무소에 조건을 설명할 근거다.
 *
 * ★단가 값은 여기 없다★ — 저장소가 공개라서다. 품목의 이름 · 단위 · 굵기만 코드에 두고, 단가는 한백 관리자가 「공사 단가」
 * (/admin/survey-costs)에서 넣어 DB(survey_cost_rules)에 남는다. 넣기 전의 단가는 0(미입력)이고 줄의 단가 칸이 비어 선다.
 *
 * ★정산에는 아직 안 든다★ — 지금은 보는 내역이다(에코일렉 앱은 영업비에서 뺀다 — 콘솔은 정해지면 붙인다).
 */

export type CostKind = 'extra' | 'material';
export const COST_KIND_LABEL: Record<CostKind, string> = { extra: '추가공사비', material: '자재비' };

/** 배선 굵기(㎟) — 50 까지는 4C 한 가닥, 70 부터는 1C 네 가닥 */
export const WIRE_SIZES = [6, 10, 16, 25, 35, 50, 70, 95, 120, 150] as const;
/** 배관(아연도 강제전선관) 굵기(mm) */
export const PIPE_SIZES = [16, 22, 28, 36, 42, 54, 70, 82, 104] as const;

const isFourCore = (sq: number) => sq <= 50;
export const wireName = (sq: number) => (isFourCore(sq) ? `0.6/1kv F-CV 4C×${sq}㎟` : `0.6/1kv F-CV 1C×${sq}㎟ (4ea)`);
export const pipeName = (mm: number) => `아연도 ${mm}mm`;

/** 실사 결과의 비용 한 줄 — 금액 = 수량 × 단가(원 · 부가세 별도) */
export interface CostLine {
  id: string;
  /** 품목 — 공사 단가의 이름(「분전반」) 또는 직접 적은 것 */
  name: string;
  qty: number;
  /** 단가(원) */
  unit: number;
  /** 수량의 단위 — 식 · m · 개 */
  per?: string;
}

/** 공사 단가의 품목 하나 */
export interface CostItem {
  id: string;
  kind: CostKind;
  name: string;
  /** 수량의 단위 */
  per: string;
  /** 기본 단가(원) — 0 은 미입력 */
  unit: number;
  /** 수량의 기본 — 'site' 는 실사 요청의 설치 희망 대수 */
  qty?: number | 'site';
  /** 처음부터 있던 품목 — 빼지 못하고 이름 · 단위를 못 고친다 */
  builtin?: boolean;
}

/** 공사 단가 한 벌 */
export interface CostRules {
  /** 기본 전기공사에 드는 배선 · 배관 길이(m) — 넘은 만큼이 추가공사비. 비우면 이름에 길이를 적지 않는다 */
  freeM: number | null;
  /** 배선 m당 단가 — 열쇠는 굵기(㎟) */
  wire: Record<string, number>;
  /** 배관 m당 단가 — 열쇠는 굵기(mm) */
  pipe: Record<string, number>;
  /** 그 밖의 공사 · 자재 */
  items: CostItem[];
}

/**
 * 처음부터 있는 품목 — 에코일렉 실사보고서 견적서의 줄(터파기 · 분전반은 공사, 스탠드 · 캐노피 · 볼라드는 자재).
 * ★단가는 0(미입력)이다★ — 값은 공사 단가 화면에서(머리말).
 */
export const BUILTIN_ITEMS: readonly CostItem[] = [
  { id: 'dig', kind: 'extra', name: '인력 터파기 및 되메우기', per: 'm', unit: 0, builtin: true },
  { id: 'panel', kind: 'extra', name: '분전반', per: '개', unit: 0, builtin: true },
  { id: 'stand', kind: 'material', name: '스탠드', per: '개', unit: 0, qty: 'site', builtin: true },
  { id: 'canopy', kind: 'material', name: '캐노피', per: '개', unit: 0, qty: 'site', builtin: true },
  { id: 'bollard', kind: 'material', name: '볼라드', per: '개', unit: 0, qty: 'site', builtin: true },
];

export const EMPTY_COST_RULES: CostRules = { freeM: null, wire: {}, pipe: {}, items: [...BUILTIN_ITEMS] };

export const COST_LIMITS = { lines: 40, name: 60, per: 4, items: 60, qty: 100_000, unit: 1_000_000_000 } as const;

const won = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= COST_LIMITS.unit ? v : 0);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.normalize('NFC').trim().slice(0, max) : '');

/**
 * DB 에서 읽은 공사 단가 — 모양이 어긋난 값은 버리고, 처음부터 있는 품목이 빠졌으면 채운다(단가 0).
 * 굵기 열쇠는 아는 굵기만 남긴다.
 */
export function costRulesOf(raw: unknown): CostRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof CostRules, unknown>>;
  const sizes = (src: unknown, keys: readonly number[]) => {
    const o = (src && typeof src === 'object' ? src : {}) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const k of keys) {
      const v = won(o[String(k)]);
      if (v > 0) out[String(k)] = v;
    }
    return out;
  };
  const items: CostItem[] = [];
  for (const x of Array.isArray(r.items) ? r.items : []) {
    const it = x as Partial<CostItem>;
    const id = text(it.id, 40);
    const name = text(it.name, COST_LIMITS.name);
    if (!id || !name || items.some((y) => y.id === id)) continue;
    const builtin = BUILTIN_ITEMS.find((b) => b.id === id);
    if (builtin) {
      items.push({ ...builtin, unit: won(it.unit) });
      continue;
    }
    if (it.kind !== 'extra' && it.kind !== 'material') continue;
    items.push({
      id,
      kind: it.kind,
      name,
      per: text(it.per, COST_LIMITS.per) || '개',
      unit: won(it.unit),
      ...(it.qty === 'site' ? { qty: 'site' as const } : typeof it.qty === 'number' && it.qty > 0 ? { qty: it.qty } : {}),
    });
  }
  for (const b of BUILTIN_ITEMS) if (!items.some((y) => y.id === b.id)) items.push({ ...b });
  const freeM = typeof r.freeM === 'number' && Number.isInteger(r.freeM) && r.freeM > 0 && r.freeM <= 1000 ? r.freeM : null;
  return { freeM, wire: sizes(r.wire, WIRE_SIZES), pipe: sizes(r.pipe, PIPE_SIZES), items };
}

/** 저장 전에 — 화면이 보낸 공사 단가를 본다. 이름 없는 품목 · 같은 이름 · 너무 많은 품목은 말로 막는다 */
export function cleanCostRules(raw: unknown): CostRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { items?: unknown };
  const sent = Array.isArray(r.items) ? r.items : [];
  if (sent.length > COST_LIMITS.items) throw new Error(`품목은 ${COST_LIMITS.items}개까지입니다.`);
  for (const x of sent) {
    const it = (x ?? {}) as Partial<CostItem>;
    if (!text(it.name, COST_LIMITS.name) && !BUILTIN_ITEMS.some((b) => b.id === it.id)) throw new Error('이름이 빈 품목이 있습니다.');
  }
  const rules = costRulesOf(raw);
  const names = rules.items.map((x) => x.name);
  const dup = names.find((n, i) => names.indexOf(n) !== i);
  if (dup) throw new Error(`같은 이름의 품목이 둘입니다 — ${dup}`);
  return rules;
}

/** 공사 단가 저장을 막는 것 — 단추 이름에 그대로(화면 규칙 3) */
export function costRulesBlocker(rules: CostRules): string | null {
  const names = rules.items.map((x) => x.name.trim());
  if (names.some((x) => !x)) return '품목 이름 미입력 — 저장 불가';
  if (names.some((x, i) => names.indexOf(x) !== i)) return '같은 이름의 품목 — 저장 불가';
  return null;
}

/** 「＋ 품목 더하기」의 고를 것 — 공사 · 배선 · 배관 · 자재로 묶는다 */
export interface CostPick {
  key: string;
  group: string;
  name: string;
  per: string;
  unit: number;
  /** 'site' 는 설치 희망 대수 */
  qty: number | 'site';
}

export function costPicks(kind: CostKind, rules: CostRules): CostPick[] {
  const items: CostPick[] = rules.items
    .filter((x) => x.kind === kind)
    .map((x) => ({ key: `i:${x.id}`, group: kind === 'extra' ? '공사' : '자재', name: x.name, per: x.per, unit: x.unit, qty: x.qty ?? 1 }));
  if (kind === 'material') return items;
  const over = rules.freeM ? `기본 ${rules.freeM}m 초과분` : '기본 길이 초과분';
  return [
    ...items,
    ...WIRE_SIZES.map((s) => ({ key: `w:${s}`, group: `배선 — ${over}`, name: `배선 초과분 — ${wireName(s)}`, per: 'm', unit: rules.wire[String(s)] ?? 0, qty: 0 })),
    ...PIPE_SIZES.map((s) => ({ key: `p:${s}`, group: `배관 — ${over}`, name: `배관 초과분 — ${pipeName(s)}`, per: 'm', unit: rules.pipe[String(s)] ?? 0, qty: 0 })),
  ];
}

/** 그 줄의 금액 — 수량에 소수(m)가 있어 원 단위로 반올림한다 */
export const lineAmount = (l: Pick<CostLine, 'qty' | 'unit'>) => Math.round(l.qty * l.unit);
export const linesTotal = (lines: ReadonlyArray<Pick<CostLine, 'qty' | 'unit'>>) => lines.reduce((a, l) => a + lineAmount(l), 0);

/** 수량 — 0 보다 크고 소수 둘째 자리까지(배선 12.5m) */
const qtyOf = (v: unknown): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > COST_LIMITS.qty) return 0;
  return Math.round(v * 100) / 100;
};

/**
 * 저장 전에 — 화면이 보낸 비용 줄을 다듬는다. 모양이 틀린 줄은 버리지 않고 값 0 으로 남겨 막는 말(resultBlocker)이 짚게 한다 —
 * 조용히 버리면 시공팀이 적은 줄이 사라진다.
 */
export function cleanCostLines(raw: unknown): CostLine[] {
  if (!Array.isArray(raw)) return [];
  if (raw.length > COST_LIMITS.lines) throw new Error(`비용 줄은 ${COST_LIMITS.lines}개까지입니다.`);
  return raw.map((x, i) => {
    const l = (x ?? {}) as Partial<CostLine>;
    const per = text(l.per, COST_LIMITS.per);
    return {
      id: text(l.id, 40) || `l${i + 1}`,
      name: text(l.name, COST_LIMITS.name),
      qty: qtyOf(l.qty),
      unit: won(l.unit),
      ...(per ? { per } : {}),
    };
  });
}
