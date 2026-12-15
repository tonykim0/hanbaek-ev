/**
 * 콘솔 화면 부품 — 모양을 정하는 곳은 여기 하나다.
 *
 * ★왜 만드는가★
 * 「디자인 기준」 페이지(/design)에 단추·배지·띠 모양을 적어 뒀는데도 코드가 갈렸다.
 * 세어 보니 배지 18 모양, 주 단추 10 모양, 입력칸 8 모양(테두리가 slate-200 과 300 두 벌),
 * 띠 7 모양, 실패 문구 4 모양이었다. 페이지가 클래스를 손으로 베껴 적은 그림이라서,
 * 코드가 어긋나도 페이지는 어긋난 줄 모른다.
 *
 * 그래서 규칙을 문장이 아니라 부품으로 둔다(화면 규칙 2번과 같은 이유 — 규칙은 동작으로
 * 보이게 만든다). /design 페이지도 이 부품을 그린다. 두 벌을 유지하지 않는다.
 *
 * ★없는 모양이 필요하면★
 * 자리에서 클래스를 적지 말고 여기에 추가한다. 그래야 다음 화면이 같은 것을 고르고,
 * 값을 바꿀 때 한 곳만 고친다.
 */
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import { IcChevronDown, IcPencil } from '@/components/icons';

/* ── 말투(tone) ────────────────────────────────────────────────────────────
 * 색은 뜻이다. 빨강은 막는 것·틀린 것, 노랑은 사람이 봐야 하는 것, 초록은 진행·확인,
 * 하늘은 계약 단계, 진한 회색은 멈춤, 그냥 회색은 그 밖의 전부.
 * /design 의 색 규칙과 같다 — 일곱 번째 뜻을 만들지 않는다.
 *
 * ★상태 색은 사업과 무관하다★ (2026-11-04) — 초록(ok)은 tailwind 의 ok 로 칠한다. 사업 색(brand — 전기차 그린 ·
 * 태양광 귤색)은 단추 · 고른 칩 · 초점 · 링크처럼 「조작」에만 쓴다. 전기차에서는 둘이 같은 초록이라 구별이 안 보였는데,
 * 태양광에서 brand 로 칠한 「통과」는 귤색이 되어 「봐야 함」(노랑)과 섞인다.
 */
export type Tone = 'stop' | 'warn' | 'ok' | 'mute' | 'stage' | 'hold';

const BADGE: Record<Tone, string> = {
  stop: 'bg-red-100 text-red-800',
  warn: 'bg-amber-100 text-amber-900',
  ok: 'bg-ok-100 text-ok-900',
  mute: 'bg-slate-100 text-slate-500',
  stage: 'bg-sky-100 text-sky-900',
  /* 멈춤은 진한 회색이다 — 색이 아니라 무게로 말한다. 멈춤은 어느 단계도 아니기 때문이다 */
  hold: 'bg-slate-800 text-white',
};

const NOTE: Record<Tone, string> = {
  stop: 'border-red-500 bg-red-50 text-red-800 font-semibold',
  warn: 'border-amber-500 bg-amber-50/70 text-amber-900',
  ok: 'border-ok-500 bg-ok-50/60 text-ok-900',
  mute: 'border-slate-300 bg-slate-50 text-slate-600',
  stage: 'border-sky-500 bg-sky-50 text-sky-900',
  hold: 'border-slate-800 bg-slate-100 text-slate-800',
};

/* ── 글자 역할 ──────────────────────────────────────────────────────────────
 * ★크기·굵기·색을 역할로 한 벌씩 묶는다★ (한백 지적 2026-10-07 「필수·조건부·선택·이력 조회·엑셀 ↔ 증빙 대조
 * 같은 글자가 회색이라 잘 안 보인다 · 텍스트 디자인 시스템 없니?」).
 *
 * 크기 단계(tailwind fontSize 여덟)는 있었지만 굵기·색은 자리마다 손으로 골랐다 — 세어 보니 글자 조합이 148가지,
 * 「작은 회색 라벨」만 27가지(256자리)였고 대부분 11px · slate-400 이었다. slate-400 은 흰 바탕 대비 2.6:1 이라
 * 11px 에서 안 읽힌다. 그래서:
 *   ★가장 옅은 글자는 slate-500 이다★ — 그보다 옅은 회색은 글자에 쓰지 않는다(빈 값 「—」 같은 자리 표시만).
 *   2026-12-02 에 남아 있던 slate-400 글자 209곳 · gray-400 16곳을 한 단계 올리고 10px 를 걷었다 — 시험이 본다
 *   (test/conventions/text-contrast.test.ts). 입력칸 안내(placeholder:)와 못 누르는 단추(disabled:)는 그대로다.
 *   ★묶음 제목은 12px · 굵게 · slate-700★ — 구역 안의 갈래가 본문보다 먼저 눈에 걸려야 한다.
 *
 * 자리에서 text-·font-·text-slate- 를 조합하지 말고 이 역할을 쓴다. 없는 역할이 필요하면 여기 더한다.
 * 그려 보는 자리는 /design 의 「글자 역할」이다.
 */
export const TEXT = {
  /** 구역 제목 — 「서류」·「기설치 조사」·「진행현황 및 메모」 */
  section: 'text-h3 font-black text-slate-900',
  /** 묶음 제목 — 구역 안의 갈래: 「필수」·「조건부」·「1 이력 조회」·「2 서류 · 대조」 */
  group: 'text-small font-black text-slate-700',
  /** 칸 이름 — 값 앞에 붙는 이름(dt) */
  label: 'text-small font-bold text-slate-600',
  /** 본문·값 */
  body: 'text-base text-slate-800',
  /** 곁글 — 건수·시각·단위·출처·묶음의 한마디. 가장 옅은 글자 */
  meta: 'text-tiny font-semibold text-slate-500',
} as const;

/**
 * 묶음 머리 — 묶음 제목 + 곁글(건수·한마디) + 그 묶음의 상태·단추.
 * 「필수 · 조건부 · 선택」과 기설치 조사의 걸음이 같은 모양을 쓴다 — 두 화면에서 같은 층이 다르게 보이지 않게.
 */
export function GroupHead({ step, title, action, meta, children }: {
  /** 걸음 번호 — 순서가 있는 묶음(기설치 조사의 1·2·3) */
  step?: number;
  title: ReactNode;
  /**
   * 그 묶음에서 하는 일의 단추 — ★제목 바로 뒤★에 선다(곁글·꼬리표보다 앞).
   * 꼬리표 뒤에 두면 꼬리표의 하나로 읽히고, 줄 오른쪽 끝(ml-auto)에 두면 넓은 화면에서 눈이 거기까지 안 간다 —
   * 대조 단추가 이틀 사이에 둘 다 겪었다(한백 2026-10-21 「잘 안 보여」 · 10-22 「맨 오른쪽에 있어서 안 보인다」).
   * 제목을 읽는 눈이 바로 닿는 자리는 여기다.
   */
  action?: ReactNode;
  /** 곁글 — 「2/5」·「해당되는 현장만」 */
  meta?: ReactNode;
  /** 머리 줄에 같이 서는 상태 꼬리표 */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <h3 className={TEXT.group}>
        {step !== undefined && (
          <span className="mr-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-slate-800 px-1 align-[1px] text-tiny font-black tabular-nums text-white">
            {step}
          </span>
        )}
        {title}
      </h3>
      {action}
      {meta !== undefined && meta !== null && <span className={`${TEXT.meta} tabular-nums`}>{meta}</span>}
      {children}
    </div>
  );
}

/**
 * 구역 머리 — 구역 제목(TEXT.section) + 그 구역의 단추 + 곁글 + 상태 꼬리표. GroupHead 와 같은 줄이고 한 단계 크다:
 * 판(PANEL) 하나의 머리(「할 일」 · 「사용량」), 화면을 위에서 아래로 나누는 큰 갈래(AI에이전트 팀의 층 1 · 2 · 3).
 * 단추는 GroupHead 와 같은 까닭으로 ★제목 바로 뒤★다.
 *
 * (2026-11-05 한백 「AI 에이전트 페이지 UI도 기존 디자인시스템에 맞춰서」 — 에이전트 화면이 제 「//」 머리를 따로 그리고
 * 있었다. 그것을 걷으며 여기로 모았다. 구역 제목을 손으로 적은 다른 화면은 고칠 때 이것으로 옮긴다.)
 */
export function SectionHead({ step, title, action, meta, fold, children }: {
  /** 걸음 번호 — 위에서 아래로 차례가 있는 갈래 */
  step?: number;
  title: ReactNode;
  action?: ReactNode;
  meta?: ReactNode;
  /**
   * 접는 구역 — 제목이 펼치고 접는 단추가 되고 뒤에 꺾쇠가 선다(펼쳐 있으면 위로). 끝난 구간을 한 줄로 접는 자리다(태양광 현장 상세 ① ~ ④ ·
   * 2026-12-10). 화면 읽기는 제목 + 펼침 상태(aria-expanded)를 읽는다
   */
  fold?: { open: boolean; /** /design 처럼 그리기만 하는 자리는 뺀다 */ onToggle?: () => void };
  children?: ReactNode;
}) {
  const badge = step !== undefined && (
    <span className="mr-2 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-slate-800 px-1 align-[2px] text-tiny font-black tabular-nums text-white">
      {step}
    </span>
  );
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <h2 className={TEXT.section}>
        {fold ? (
          <button
            type="button"
            aria-expanded={fold.open}
            // 그리기만 하는 서버 화면(/design)에는 함수를 넘기지 않는다
            onClick={
              fold.onToggle
                ? (e) => {
                    // 접힌 판 전체가 누르는 자리일 때 두 번 뒤집지 않게
                    e.stopPropagation();
                    fold.onToggle?.();
                  }
                : undefined
            }
            className="inline-flex items-baseline rounded-ctl text-left transition hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
          >
            {badge}
            {title}
            <IcChevronDown className={`ml-1 inline-block h-4 w-4 shrink-0 self-center text-slate-500 transition ${fold.open ? 'rotate-180' : ''}`} />
          </button>
        ) : (
          <>
            {badge}
            {title}
          </>
        )}
      </h2>
      {action}
      {meta !== undefined && meta !== null && <span className={`${TEXT.meta} tabular-nums`}>{meta}</span>}
      {children}
    </div>
  );
}

/* ── 단추 ──────────────────────────────────────────────────────────────────
 * 네 가지다. 더 만들지 않는다.
 *   do    그 화면에서 하는 일. 한 상자에 하나만 둔다.
 *   side  같이 있는 다른 길 (취소·닫기)
 *   stop  되돌리기 어려운 일을 확정한다 (반려 확정). ★빨강 배경은 여기에만.★
 *   quiet 그 자리를 열고 닫는다 (고치기·취소). 글자만 — hover 는 사업 색.
 *   undo  되돌리거나 되돌릴 것을 연다 (확인 취소·반려·삭제). 글자만 — hover 는 빨강.
 *
 * 글자만인 단추가 둘인 이유는 hover 색이 뜻이기 때문이다. 「고치기」에 손을 얹었을 때
 * 빨개지면 지우는 것처럼 읽힌다.
 *
 * ★do 는 사업 색으로 채운다★ (2026-11-04, 한백 「태양광 페이지에서 버튼이 초록색」) — 전기차는 그린에 흰 글자,
 * 태양광은 귤색에 진한 글자(귤색 위 흰 글자는 대비 2.3). 짝을 tailwind 의 fill · on-fill 이 사업마다 준다.
 *
 * 예전에는 반려 하나에 빨강이 세 모양이었다 — 여는 단추도 빨강 테두리, 확정도 빨강 배경,
 * 사유 수정도 빨강 테두리. 다 빨가면 어느 것이 되돌릴 수 없는 것인지 알 수 없다.
 *
 * 크기는 두 가지다. 표·카드 안의 좁은 자리는 sm 을 쓴다 — 세로로 늘어선 칸에
 * 큰 단추를 넣으면 칸이 밀린다. 세 번째 크기를 만들지 않는다.
 *
 * `busy` 를 주면 눌리지 않고 이름이 「…중」으로 바뀐다 — 누른 뒤 무엇이 되고 있는지
 * 그 자리에 보여야 한다(화면 규칙 9번).
 */
type BtnKind = 'do' | 'side' | 'stop' | 'quiet' | 'undo' | 'warn';

/*
 * ★못 누르는 단추도 이름은 읽힌다★ (2026-12-02 「글자부터」) — 화면 규칙 3 으로 못 하는 이유가 단추 이름이다
 * (「단가 미지정 — 계약 확인 불가」). 그전에는 못 누를 때 글자가 slate-300 · 400(흰 바탕 1.5 · 2.6:1)이라 그 이유가
 * 안 읽혔다. 못 누르는 것은 바탕(회색 칸 · 옅은 테두리)과 커서가 말하고, 글자는 slate-500 이다.
 */

const BTN: Record<BtnKind, string> = {
  do: 'rounded-ctl bg-brand-fill font-bold text-brand-on-fill transition hover:bg-brand-fill-hover disabled:bg-slate-100 disabled:text-slate-500',
  side: 'rounded-ctl border border-slate-300 bg-white font-bold text-slate-700 transition hover:bg-slate-50 disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-500',
  stop: 'rounded-ctl bg-red-600 font-bold text-white transition hover:bg-red-700 disabled:bg-slate-100 disabled:text-slate-500',
  /*
   * 곁다리 동작(수정·취소)의 모양 — 밑줄 글자였는데 고스트 칩으로 바꿨다(한백 확인).
   * 밑줄은 링크로 읽히고, 「각지면 누르는 것」(화면 규칙 11)과도 어긋났다.
   */
  quiet:
    'rounded-ctl border border-slate-200 bg-white font-bold text-slate-500 transition hover:border-brand-300 hover:text-brand-800 disabled:border-slate-100 disabled:bg-slate-50 disabled:text-slate-500',
  undo: 'font-bold text-slate-500 underline decoration-slate-300 transition hover:text-red-700 disabled:no-underline',
  /*
   * 되돌리는 쪽의 ★여는★ 단추 — 「누락 서류 N건 보완요청」이 그 자리다(한백 지시 2026-08-25).
   *
   * 주 단추(do) 옆에 나란히 서면서 같은 무게로 읽히면 안 된다. 그렇다고 글자 단추(undo)로
   * 두면 주 단추 옆에서 배경으로 읽혀 아예 안 보인다 — 실제로 그래서 못 찾았다.
   * 테두리와 글자만 붉게 둔다: 배경 빨강은 되돌릴 수 없는 것을 확정할 때만이다(화면 규칙 12).
   */
  warn:
    'rounded-ctl border border-red-300 bg-white font-bold text-red-700 transition hover:bg-red-50 disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-500',
};

/** 글자만인 단추(undo)는 패딩이 없다 — 안쪽 여백을 주면 눌리는 상자처럼 보인다 */
const BTN_SIZE: Record<'md' | 'sm', Record<'box' | 'chip' | 'text', string>> = {
  md: { box: 'px-3.5 py-2 text-lead', chip: 'px-2.5 py-1 text-small', text: 'text-small' },
  sm: { box: 'px-2.5 py-1 text-small', chip: 'px-1.5 py-0.5 text-tiny', text: 'text-tiny' },
};

export function Btn({
  kind = 'do',
  size = 'md',
  busy = false,
  busyLabel,
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: BtnKind;
  size?: 'md' | 'sm';
  busy?: boolean;
  /** 도는 중에 보일 이름. 안 주면 「처리 중…」이다 */
  busyLabel?: string;
}) {
  const dim = BTN_SIZE[size][kind === 'undo' ? 'text' : kind === 'quiet' ? 'chip' : 'box'];
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || busy}
      className={`${BTN[kind]} ${dim} disabled:cursor-not-allowed ${className}`}
    >
      {busy ? (busyLabel ?? '처리 중…') : children}
    </button>
  );
}

/* ── 배지 ──────────────────────────────────────────────────────────────────
 * 두 모양이고, 갈라지는 기준은 「몇 개인가」다.
 *   Badge(동글)  그 현장이 지금 있는 자리. 한 건에 하나뿐이다 (계약 / 시공 / 멈춤)
 *   Tag(각진)    그 안에서 세어진 것. 여럿이 나란히 붙는다 (반려 2 · 단가 미지정)
 * 동글면 상태, 각지면 셈이다. 누르는 것은 둘 다 아니다 — 누르는 것은 rounded-ctl 이다.
 *
 * 배지 크기는 두 가지다. lg 는 그 화면에서 제일 먼저 읽어야 하는 자리 하나에만 쓴다 —
 * 지금은 현장 상세 머리말의 단계뿐이다. 세 번째 크기를 만들지 않는다.
 */
const BADGE_SIZE = {
  md: 'px-2.5 py-1 text-tiny font-bold',
  lg: 'px-3 py-1 text-base font-black',
};

/** 좁은 표 칸에서 상태 배지(「조건 대기」)가 두 줄로 접혔다 — 배지·꼬리표는 줄을 바꾸지 않는다 */
const PILL = 'inline-block whitespace-nowrap';

/**
 * 링크 모양의 단추 — 누르면 화면이 바뀌는 것이 아니라 ★파일이 열리거나 내려받아진다.★
 *
 * Btn 과 같은 옷을 입되 <a> 다. <button> 으로 만들면 새 탭·내려받기를 스크립트로 흉내
 * 내야 하고, 가운데 클릭·주소 복사 같은 브라우저의 기본 동작을 잃는다. 옷을 따로 적지
 * 않는 이유는 하나다 — 두 벌이면 한쪽만 고쳐졌을 때 같은 자리의 두 단추가 달라 보인다.
 */
export function BtnLink({
  kind = 'quiet',
  size = 'sm',
  className = '',
  children,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & {
  kind?: BtnKind;
  size?: 'md' | 'sm';
}) {
  const dim = BTN_SIZE[size][kind === 'undo' ? 'text' : kind === 'quiet' ? 'chip' : 'box'];
  return (
    <a {...rest} className={`inline-block whitespace-nowrap ${BTN[kind]} ${dim} ${className}`}>
      {children}
    </a>
  );
}

export function Badge({
  tone = 'mute',
  size = 'md',
  children,
}: {
  tone?: Tone;
  size?: keyof typeof BADGE_SIZE;
  children: ReactNode;
}) {
  return (
    <span className={`${PILL} rounded-full ${BADGE_SIZE[size]} ${BADGE[tone]}`}>{children}</span>
  );
}

/**
 * 꼬리표 크기 둘 — tiny(11px · 기본) 는 글 곁에 붙는 꼬리표, value(13px) 는 꼬리표가 곧 값인 자리 — 값 칸의 글(TEXT.body)과 같은 크기다
 * (2026-12-10 태양광 체크리스트의 답 · 실사 결과 · 부지 검토 판정). 처음엔 12px(small)로 맞췄다가 같은 카드의 다른 값(13px)과 갈렸다 —
 * 사용자 「폰트랑 사이즈도 다 맞춰줘」 → 「뭔가 맞지 않고 어색해」. 높이는 leading-tight 로 지킨다(약 20px — 값 줄 32px 안에 든다).
 */
const TAG_SIZE = {
  tiny: 'px-1.5 text-tiny',
  value: 'px-2 text-base',
};

export function Tag({ tone = 'mute', size = 'tiny', children }: { tone?: Tone; size?: keyof typeof TAG_SIZE; children: ReactNode }) {
  return (
    <span className={`${PILL} rounded-tag py-0.5 leading-tight font-bold ${TAG_SIZE[size]} ${BADGE[tone]}`}>{children}</span>
  );
}

/* ── 수 ─────────────────────────────────────────────────────────────────────
 * 메뉴 이름 바로 뒤의 건수 — 사이드바의 할 일 수와 상단 바의 안 읽은 공지 · 알림 수가 이 모양 하나다(2026-11-10).
 * 그전에는 두 자리가 따로 그려 높이 · 글자 · 색이 갈렸다.
 *
 * ★이름 바로 뒤, 같은 줄 가운데에 선다★ — 무엇을 세는지 말하는 글자 옆이 수의 자리다(GitHub Primer CounterLabel 의 규칙).
 * 상단 바에서는 글자 오른쪽 위에 띄워 얹었는데 각주처럼 읽혔다(한백 2026-11-10 「공지랑 알림옆에 숫자뜨는 UI가 별로야」).
 * 높이와 최소 폭이 같다 — 한 자리는 정사각, 늘면 옆으로만 는다(Material 3 의 큰 배지 모양). 셋째 자리부터는 「99+」 —
 * 정확한 수는 화면 읽기 글에 있다. 모서리는 tag — 세어진 것이다(화면 규칙 11).
 *
 * 화면 읽기는 그린 숫자를 건너뛰고 「안 읽음 3건」처럼 무엇의 수인지 붙은 말을 읽는다(what). 숫자만 읽으면 「공지3」이 된다.
 *
 * 색 둘 — warn 있음(사이드바 할 일) · bar 사업 색 바 위(흰 바탕에 사업 색 글자 —
 * 그린 바에서도 귤색 바에서도 바에서 가장 밝은 자리다). 빨강은 쓰지 않는다 — 빨강은 막는 것이다(화면 규칙 12 · 색의 뜻).
 * ★채운 노랑 위 글자는 진한 색이다★ — 흰 글자는 amber-500 위에서 2.2:1 로 읽히지 않았다.
 * ★0 은 그리지 않는다★ — 수가 없으면 부르는 쪽이 이 부품을 안 세운다(상단 바 · 사이드바 둘 다). 사이드바의 회색 「0」(mute)은
 * 2026-12-02 걷었다(사용자 「응」 — 전체 UI 개선 #3): 메뉴마다 「0」이 서서 수가 있는 줄을 가렸다.
 *
 * ★크기 둘 — menu(사이드바) 20px · bar(상단 바) 18px★. 처음에는 18px 하나로 맞췄는데 사이드바 할 일 수가 그전(높이 20 · 좌우 6px)보다
 * 작아졌다(한백 2026-11-12 「사이드바 숫자 표시 UI가 갑자기 작아진거같네」) — 사이드바는 그전 크기로 되돌렸다. 상단 바는 18px 그대로다:
 * 13px 글자의 줄 높이(20.8px) 안에 들어 수가 들고 나도 바의 높이가 안 움직인다. 글자 · 색 · 모서리는 둘이 같다.
 */
type CountTone = 'warn' | 'bar';
type CountSize = 'menu' | 'bar';

const COUNT: Record<CountTone, string> = {
  warn: 'bg-amber-500 text-amber-950',
  bar: 'bg-white text-brand-800',
};

const COUNT_SIZE: Record<CountSize, string> = {
  menu: 'h-5 min-w-5 px-1.5',
  bar: 'h-[18px] min-w-[18px] px-1',
};

export const COUNT_MAX = 99;

export function Count({ n, tone, what, size = 'menu', max = COUNT_MAX, className = '' }: {
  n: number;
  tone: CountTone;
  /** 화면 읽기가 숫자 앞에 읽는 말 — 「안 읽음」 · 「할 일」 */
  what: string;
  /** menu 사이드바(20px) · bar 상단 바(18px) */
  size?: CountSize;
  /** 이보다 크면 「max+」 — 자리가 넉넉한 곳(사이드바 줄 끝)만 올린다 */
  max?: number;
  /** 자리만 — 색 · 모양은 tone 이 정한다 */
  className?: string;
}) {
  return (
    <>
      <span
        aria-hidden
        className={`inline-flex shrink-0 items-center justify-center rounded-tag text-tiny font-bold leading-none tabular-nums ${COUNT_SIZE[size]} ${COUNT[tone]} ${className}`}
      >
        {n > max ? `${max}+` : n}
      </span>
      <span className="sr-only">
        {what} {n.toLocaleString('ko-KR')}건
      </span>
    </>
  );
}

/* ── 띠 ────────────────────────────────────────────────────────────────────
 * 왼쪽 선 + 연한 배경 한 모양이다. 사방 테두리를 두르지 않는다 — 카드 안에 들어가는
 * 것이라 테두리를 더하면 상자가 두 겹이 된다(화면 규칙 1번: 약한 것부터).
 */
export function Note({
  tone = 'warn',
  className = '',
  children,
}: {
  tone?: Tone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`rounded-box border-l-[3px] px-4 py-2.5 text-base ${NOTE[tone]} ${className}`}>
      {children}
    </div>
  );
}

/* ── 고르는 칩 ─────────────────────────────────────────────────────────────
 * 여럿 중에 켜고 끄는 것 (필터 · 다중 선택). 고른 상태는 사업 색으로 채운 한 모양이다(전기차 그린 · 태양광 귤색) —
 * 연한 초록·테두리만 등 「골랐다」의 모양이 화면마다 갈리기 시작해서 여기로 모았다.
 * 각지다: 누르는 것이다(규칙 11).
 */
export function Choice({
  on, children, disabled, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { on: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled}
      aria-pressed={on}
      className={`rounded-ctl border px-2.5 py-1.5 text-small font-bold transition ${
        // 못 고르는 칩 — 점선 · 옅은 바탕(글자는 가장 옅은 글자색 slate-500). 왜 못 고르는지는 칩 글에 적는다(화면 규칙 3)
        disabled
          ? 'cursor-not-allowed border-dashed border-slate-200 bg-slate-50 text-slate-500'
          : on
            ? 'border-brand-500 bg-brand-fill text-brand-on-fill'
            : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-700'
      }`}
    >
      {children}
    </button>
  );
}

/* ── 눌러 넣는 후보 ────────────────────────────────────────────────────────
 * 손으로 적으면 갈리는 값의 목록 — 업체 이름이 그렇다. 「에코일렉」과 「에코일렉 」이
 * 갈리면 그 업체에게 그 현장이 영구히 안 보인다. 골라 넣으면 그 일이 안 생긴다.
 *
 * Choice 와 다른 것이다: 저것은 켜고 끄는 상태고, 이것은 한 번 눌러 값을 넣는 것이라
 * 켜진 모양이 없다. 각지다 — 누르는 것이다(규칙 11).
 *
 * ★세 곳에 따로 그려져 있던 것을 모았다 (2026-08-27).★ 접수 폼과 계정 관리는 동글게
 * (rounded-full) 그려 두어 못 누르는 상태 배지와 같은 모양이었고, 글자 크기도 갈렸다.
 */
export function Picks({
  options, onPick, label, className = '',
}: {
  options: readonly string[];
  onPick: (v: string) => void;
  /** 앞에 붙는 말 — 무엇의 목록인지 (「쓰이고 있는 소속」) */
  label?: string;
  className?: string;
}) {
  if (options.length === 0) return null;
  return (
    <div className={`flex flex-wrap items-center gap-1 ${className}`}>
      {label && <span className="text-tiny text-slate-500">{label}</span>}
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onPick(o)}
          className="rounded-ctl border border-slate-200 px-2 py-0.5 text-tiny leading-tight font-bold text-slate-500 transition hover:border-brand-300 hover:text-brand-800"
        >
          {o}
        </button>
      ))}
    </div>
  );
}

/* ── 되돌릴 수 없는 것을 확정하는 대화상자 ─────────────────────────────────
 * 되돌릴 수 없는 일 앞에 한 번 묻는다. 확정만 빨강이고(화면 규칙 12) 여는 자리는
 * 글자 단추다 — 다 빨가면 어느 것이 되돌릴 수 없는 것인지 알 수 없다.
 *
 * ★window.confirm 을 쓰지 않는다 (2026-08-27).★ 파일 빼기·칸 지우기·자료 삭제가
 * 브라우저 기본 대화상자였다 — 이 앱에서 가장 위험한 동작들이 앱 밖의 모양으로,
 * 무엇이 사라지는지 굵게 적을 수도 「도는 중」을 보일 수도 없었다(화면 규칙 9).
 * 현장 삭제만 제 대화상자를 갖고 있었고, 그것을 여기로 옮겨 셋이 같이 쓴다.
 *
 * `hint` 는 안내문이 아니라 ★잘못 누르는 것을 막는 말★이다 — 대신 무엇을 해야 하는지
 * (「계약중단으로 세우세요」). 그 말이 없으면 비워 둔다(화면 규칙 2).
 */
/* ── 조건을 푸는 단추 ──────────────────────────────────────────────────────
 * 거는 자리 곁에 푸는 자리를 둔다(화면 규칙 7). 테두리가 없다 — 곁다리 동작이라
 * quiet 칩보다 한 단계 조용하다. ★걸린 것이 있을 때만★ 그린다 — 판정은 부르는 자리가 한다
 * (부품이 「무엇이 걸렸나」를 알 수 없다).
 *
 * ★같은 모양이 이미 두 화면에 손으로 적혀 있고 벌써 갈렸다★ — 현장 보드(ProjectsView)와
 * 기성관리(ReceivableBoard)가 글자 크기부터 다르다. 그 둘은 다음에 이걸로 갈아 끼운다.
 *
 * onClick 이 선택인 것은 /design 이 서버 컴포넌트라 핸들러를 못 넘기기 때문이다
 * (Choice·Segments 와 같은 이유).
 *
 * size — md 는 입력칸 곁(입력칸 높이), chip 은 고르는 칩(Choice) 줄 끝(칩과 같은 높이 — 투명 테두리까지 맞춘다).
 * 칩 줄 끝의 곁다리 동작(고치기 「취소」 · 「답 지우기」)이 quiet 칩이면 테두리 때문에 고르는 칩 하나로 읽혔다(2026-12-10 체크리스트).
 */
const CLEAR_SIZE = { md: 'py-2', chip: 'border border-transparent py-1.5' };

export function Clear({
  onClick, disabled, size = 'md', children = '초기화',
}: {
  onClick?: () => void;
  disabled?: boolean;
  size?: keyof typeof CLEAR_SIZE;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`shrink-0 rounded-ctl px-2.5 ${CLEAR_SIZE[size]} text-small font-semibold text-slate-500 transition hover:text-slate-800 disabled:cursor-not-allowed disabled:hover:text-slate-500`}
    >
      {children}
    </button>
  );
}

export function Confirm({
  open, title, detail, hint, confirmLabel, busy = false, busyLabel, error, onConfirm, onCancel,
}: {
  open: boolean;
  title: string;
  /** 무엇이 함께 사라지는가 */
  detail?: string;
  hint?: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  busyLabel?: string;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      onClick={() => !busy && onCancel()}
      onKeyDown={(e) => { if (e.key === 'Escape' && !busy) onCancel(); }}
    >
      <div
        className="w-full max-w-sm rounded-panel border border-slate-200 bg-white p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="break-keep text-lead font-black text-slate-900">{title}</p>
        {detail && <p className="mt-1.5 break-keep text-small text-slate-500">{detail}</p>}
        {hint && (
          <p className="mt-2 break-keep rounded-box bg-slate-50 px-3 py-2 text-small text-slate-600">
            {hint}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Btn kind="stop" size="sm" busy={busy} busyLabel={busyLabel} onClick={onConfirm}>
            {confirmLabel}
          </Btn>
          <Btn kind="quiet" size="sm" disabled={busy} onClick={onCancel}>취소</Btn>
          <Err>{error}</Err>
        </div>
      </div>
    </div>
  );
}

/* ── 실패 문구 ─────────────────────────────────────────────────────────────
 * 누른 단추 옆에 붙는다. 화면 위쪽 한 곳에 모아 두면 무엇을 누르다 틀렸는지 모른다.
 * 빈 값이면 자리도 차지하지 않는다 — 늘 있는 빈 줄은 눈이 무시하게 된다.
 */
export function Err({ children, className = '' }: { children?: string | null; className?: string }) {
  if (!children) return null;
  /*
   * ★본문 크기·굵게★ (한백 지적 2026-10-01 「폰트도 작아서 잘 안 보여」) — 11px 옅은 굵기라
   * 단추 옆에 떠도 눈이 지나쳤다. 실패는 지금 고쳐야 할 것이라 둘레 글자보다 작으면 안 된다.
   */
  return (
    <span role="alert" className={`text-base font-bold text-red-700 ${className}`}>
      {children}
    </span>
  );
}

/* ── 알림 상자 ─────────────────────────────────────────────────────────────
 * 여러 줄을 한꺼번에 알릴 때 — 「접수를 막는 것 3건」처럼 ★제목이 몇 건인지 먼저 말한다★.
 * (한백 지적 2026-10-01 「위에도 떠 있고 아래도 떠 있고, 노랑색이고 폰트도 작아서 안 보여」)
 *
 *   stop  막는 것 — 빨강. 이것을 고쳐야 다음으로 간다
 *   warn  확인할 것 — 주황. 막지는 않는다
 *
 * 줄에 onClick 을 주면 그 줄이 단추가 된다(그 칸으로 데려가는 자리). 모양은 띠(Note)와 같은
 * 한 겹이다 — 사방 테두리를 두르지 않는다(화면 규칙 1).
 */
export function Alerts({
  tone, title, items, id,
}: {
  tone: 'stop' | 'warn';
  title: string;
  items: Array<{ text: string; onClick?: () => void }>;
  /** 다른 자리에서 「아래에서 보기」로 데려올 때 쓴다 */
  id?: string;
}) {
  if (items.length === 0) return null;
  const look = tone === 'stop'
    ? 'border-red-500 bg-red-50 text-red-900'
    : 'border-amber-500 bg-amber-50 text-amber-950';
  const dot = tone === 'stop' ? 'bg-red-500' : 'bg-amber-500';
  return (
    <div id={id} role={tone === 'stop' ? 'alert' : 'status'} className={`scroll-mt-24 rounded-box border-l-4 px-4 py-3 ${look}`}>
      <p className="text-lead font-black">{title}</p>
      <ul className="mt-1.5 flex flex-col gap-1">
        {items.map((it) => (
          <li key={it.text} className="flex items-baseline gap-2 text-base font-semibold leading-relaxed">
            <span className={`mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} aria-hidden />
            {it.onClick ? (
              <button
                type="button"
                onClick={it.onClick}
                className="text-left underline decoration-current/30 underline-offset-2 transition hover:decoration-current"
              >
                {it.text}
              </button>
            ) : (
              <span>{it.text}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 저장됨 — 실패 문구와 같은 자리에 뜬다. 잠깐 뜨고 사라지게 만들지 않는다(못 보고 지나친다). */
export function Saved({ children = '저장됨' }: { children?: ReactNode }) {
  return <span className="text-tiny font-bold text-ok-700">{children}</span>;
}

/* ── 빈 값 ─────────────────────────────────────────────────────────────────
 * 네 가지고 서로 다른 말이다. 하나로 뭉치면 「빠뜨린 것」과 「원래 없는 것」이 같아 보인다.
 *
 *   miss  넣어야 하는데 안 넣음        「미지정」 노랑 — 눈에 띄어야 한다
 *   wait  아직 올 때가 아님            「—」     회색
 *   na    이 현장에는 규칙상 없음       「해당없음」 회색 · 얇게 + 고치는 자리를 주지 않는다
 *         (2026-12-02 까지 slate-300 이라 읽히지 않았다 — 「—」와는 글자가 가른다)
 *   zero  세었고 없음                  「0건」   — 「아직 없습니다」라고 적지 않는다
 */
export type EmptyKind = 'miss' | 'wait' | 'na';

const EMPTY: Record<EmptyKind, { label: string; cls: string }> = {
  miss: { label: '미지정', cls: 'font-bold text-amber-700' },
  wait: { label: '—', cls: 'font-bold text-slate-500' },
  na: { label: '해당없음', cls: 'font-medium text-slate-500' },
};

export function Empty({ kind, label }: { kind: EmptyKind; label?: string }) {
  const e = EMPTY[kind];
  return <span className={e.cls}>{label ?? e.label}</span>;
}

/** 값이 있으면 값, 없으면 그 없음의 종류를 보여준다. 빈 자리를 지운 적이 없어야 한다. */
export function Val({
  value,
  when = 'wait',
  className = '',
}: {
  value: string | number | null | undefined;
  /** 비었을 때 무슨 없음인가 */
  when?: EmptyKind;
  className?: string;
}) {
  if (value === null || value === undefined || value === '') {
    return <Empty kind={when} />;
  }
  return <span className={`font-bold text-slate-800 ${className}`}>{value}</span>;
}

/* ── 눌러 고치는 값 ────────────────────────────────────────────────────────
 * ★값 자체가 고치는 단추다★ (2026-12-03 사용자 — 현장 상세 머리말의 「수정」 · 「입력」 칩 열세 개가 값마다 붙어
 * 사실보다 칩이 먼저 읽혔다. 「값을 눌러 그 칸만 고치기」를 골랐다).
 *
 * 평소엔 글자로 보인다(화면 규칙 4) — 손을 얹으면 옅은 사업 색 바탕과 값 뒤의 연필이 선다. 손이 없는 화면(폰)은
 * 연필이 늘 선다 · 비어 있는 값(미지정)도 넣으라는 자리라 늘 선다. 이름(「운영사 수정」)은 손 얹을 때의 쪽지와
 * 화면 읽기 글자가 말한다. 안쪽 여백만큼 바깥을 당겨(-mx) 값 글자가 라벨과 같은 열에 선다.
 *
 * ★못 고치는 사람에게는 쓰지 않는다★ — 그냥 글자다(못 하는 일은 눌리지 않게). 잠긴 까닭은 값 옆의 낱말이다.
 */
export function EditValue({ label, onClick, empty = false, hint, children }: {
  /** 무엇을 고치나 — 「운영사」 → 쪽지 · 화면 읽기가 「운영사 수정」 */
  label: string;
  /** /design 처럼 그리기만 하는 자리는 뺀다 */
  onClick?: () => void;
  /** 비어 있는 값인가 — 연필을 늘 세운다 */
  empty?: boolean;
  /** 고치면 무엇이 바뀌나 — 쪽지에 덧붙인다 */
  hint?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={hint ? `${label} 수정 — ${hint}` : `${label} 수정`}
      className="group/edit -mx-1.5 inline-flex items-baseline gap-1 rounded-ctl px-1.5 text-left transition hover:bg-brand-50 focus-visible:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
    >
      <span className="min-w-0 break-keep">{children}</span>
      <IcPencil
        className={`inline-block h-[0.8em] w-[0.8em] shrink-0 self-center text-brand-700 transition ${
          empty ? '' : 'opacity-0 group-hover/edit:opacity-100 group-focus-visible/edit:opacity-100 [@media(hover:none)]:opacity-100'
        }`}
      />
      <span className="sr-only">{label} 수정</span>
    </button>
  );
}

/* ── 아무것도 없는 목록 ────────────────────────────────────────────────────
 * 목록이 비었을 때만 쓴다. 값 한 칸이 빈 것은 위의 Empty 다.
 */
export function Blank({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-box border border-dashed border-slate-200 py-8 text-center text-base text-slate-500">
      {children}
    </p>
  );
}

/* ── 입력칸 ────────────────────────────────────────────────────────────────
 * input·textarea·select 이 같은 테두리를 쓴다. 예전에는 slate-200 과 slate-300 두 벌이
 * 섞여서, 같은 표 안에서 칸 테두리 진하기가 달랐다.
 *
 * 부품이 아니라 클래스 이름으로 둔다 — input 은 넘길 속성이 자리마다 너무 다르다.
 */
/**
 * ★폭은 이 클래스에 덧붙여 바꿀 수 없다★ (2026-08-28 실측) — 안에 `w-full` 이 박혀 있고,
 * Tailwind 는 `.w-full` 을 폭 유틸리티 중 가장 나중에 내보낸다(실측: `.w-56`(0) →
 * `.w-auto`(26) → `.w-full`(53)). 클래스 문자열의 순서는 아무 상관이 없다 — CSS 에 늦게
 * 나온 쪽이 이긴다. 그래서 `${FIELD} w-auto` 는 조용히 full 로 남는다(기성관리 필터의
 * 드롭다운 둘이 각각 한 줄을 차지하던 원인이다).
 *
 * 폭을 정해야 하면 **FIELD_BASE 를 쓰고 폭을 직접 준다**. 아니면 부모에 폭을 주고 이 칸이
 * 그것을 채우게 한다.
 */
const FIELD_LOOK =
  'rounded-ctl border border-slate-200 px-3 py-2 text-base text-slate-900 placeholder:text-slate-400 transition focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:bg-slate-50 disabled:text-slate-500';

/** 폭을 부르는 자리에서 정하는 칸 — `${FIELD_BASE} w-40` 처럼 쓴다 */
export const FIELD_BASE = FIELD_LOOK;

export const FIELD = `w-full ${FIELD_LOOK}`;

/**
 * 표 안에서 여러 개가 붙는 좁은 칸 (화면 규칙 4번의 예외 자리 — 여러 건을 쭉 넣는다).
 * 숫자 칸에는 부르는 자리에서 tabular-nums 를 더한다.
 *
 * 테두리는 평소에도 보인다. 「hover 하면 나타나는 테두리」로 만들었던 적이 있는데,
 * 그러면 어디를 고칠 수 있는지 마우스를 얹어 봐야 알 수 있다.
 */
const FIELD_CELL_LOOK =
  'rounded-ctl border border-slate-200 px-2 py-1 text-small text-slate-900 placeholder:text-slate-400 transition focus:border-brand-400 focus:outline-none focus:ring-1 focus:ring-brand-100 disabled:bg-slate-50 disabled:text-slate-500';

/**
 * 폭을 부르는 자리에서 정하는 좁은 칸 — `${FIELD_CELL_BASE} w-24` 처럼 쓴다.
 * FIELD 와 같은 함정이 있다(위 설명): FIELD_CELL 에 w-* 를 덧붙이면 안 먹는다.
 */
export const FIELD_CELL_BASE = FIELD_CELL_LOOK;

export const FIELD_CELL = `w-full ${FIELD_CELL_LOOK}`;

/* ── 카드 ──────────────────────────────────────────────────────────────────
 * 화면 단위 상자는 panel, 그 안의 표·구역은 box 다. 상자 안에 상자를 넣지 않는다 —
 * 안쪽을 나눌 때는 여백과 얇은 선(HR)을 쓴다(화면 규칙 1번).
 */
export const PANEL = 'rounded-panel border border-slate-200 bg-white';

/** 카드 안에서 층을 나누는 가장 약한 수단. 배경색·테두리보다 먼저 이것을 쓴다. */
export function HR({ className = '' }: { className?: string }) {
  return <div className={`border-t border-slate-100 ${className}`} />;
}

/* ── 표의 칸 ───────────────────────────────────────────────────────────────
 * ★정렬은 부품이 정한다★ (한백 지적 2026-08-31) — 표 열넷이 정렬 클래스를 168 자리에
 * 손으로 적고 있어 같은 표 안에서도 갈렸다. 정하는 곳을 여기 하나로 모은다.
 *
 * ★칸은 가운데가 기본, 금액 열만 오른쪽, 현장 열만 왼쪽이다★ (한백 결정 2026-09-02).
 * 처음에는 「세는 것은 오른쪽, 읽는 것은 왼쪽」 — 열마다 좌우가 다른 것 자체가 「통일이
 * 안 되어 있다」로 읽혀 전부 가운데로 모았다. 그런데 가운데는 금액의 일의 자리를 못
 * 세운다(tabular-nums 는 폭만 같게 한다 — 자리수가 다른 금액끼리는 끝이 안 선다).
 * 그래서 금액만 되돌렸다(「금액 열만 오른쪽」). 예외는 이 둘로 끝이다 — 셋째 예외를
 * 만들면 다시 「제각각」이다.
 *
 * ★머리는 줄바꿈하지 않는다★ — 「총 지급액」이 두 줄로 접히던 자리다. 표가 좁아지면
 * 브라우저는 가장 먼저 접히는 것을 접는데, 몸의 칸이 nowrap 이면 머리만 혼자 접힌다.
 * 접히는 대신 표가 넓어지고 가로로 밀린다(Frame 이 그 자리다).
 */
const CELL_X = 'px-3';
const CELL_Y = 'py-2.5';

type CellProps = {
  /** 건수·대수처럼 세는 값 — 자릿수 고정 글꼴. 정렬은 가운데 그대로다 */
  num?: boolean;
  /** ★금액 열만 오른쪽★ (한백 결정 2026-09-02) — 일의 자리가 한 줄에 서야 크기가 읽힌다 */
  money?: boolean;
  /**
   * ★현장처럼 줄을 찾는 열쇠 열만 왼쪽★ (한백 지시 2026-09-02 「현장은 왼쪽 정렬」).
   * 긴 이름은 첫 글자가 한 줄에 서야 훑어 내려갈 수 있다 — 가운데면 시작점이 줄마다
   * 다르다. 값 열에는 쓰지 않는다: 왼쪽이 둘이 되는 순간 다시 「제각각」이다.
   */
  left?: boolean;
  /**
   * 머리가 두 줄일 때 참 — 세로 여백을 부르는 자리에서 준다(위 줄은 pt, 아래 줄은 pb).
   * `!py-0` 같은 important 로 덮지 않는다: 덮으면 그 뒤의 `pt-2` 가 조용히 안 먹는다.
   */
  tight?: boolean;
  /**
   * 가로 여백을 px-3 → px-2 로 — 숫자 열이 아홉 · 열인 표를 좁은 판에 들일 때(사업성 검토의 연도별 표, 2026-12-15).
   * 정렬은 그대로 부품이 정한다. 넓은 표에는 쓰지 않는다 — 칸 사이가 좁아 숫자가 붙어 보인다.
   */
  dense?: boolean;
  className?: string;
  children?: ReactNode;
  colSpan?: number;
  rowSpan?: number;
};

/**
 * 표의 머리 칸. 정렬은 제 몸(num)을 따르고, 절대 줄바꿈하지 않는다.
 *
 * ★num 은 받아서 버린다★ — 머리는 글자라 자릿수 고정 글꼴이 필요 없다. 그래도 ★받아야★
 * 한다: 빠뜨리면 ...rest 를 타고 <th num="true"> 로 나가 React 가 매 렌더마다 경고하고
 * (실측 2026-09-10, /statements·/payouts) 뜻 없는 속성이 DOM 에 박힌다. 몸 칸(Td)과
 * 같은 CellProps 를 쓰는 자리라 「머리에도 num 을 준다」가 자연스러운 실수다.
 */
export function Th({ num: _num = false, tight = false, dense = false, left = false, money = false, className = '', children, ...rest }: CellProps) {
  return (
    <th
      {...rest}
      className={`${dense ? 'px-2' : CELL_X} ${tight ? '' : CELL_Y} whitespace-nowrap ${left ? 'text-left' : money ? 'text-right' : 'text-center'} ${className}`}
    >
      {children}
    </th>
  );
}

/** 표의 몸 칸. 여러 줄이 쌓이는 칸이 있어 위 맞춤이 기본이다. */
export function Td({ num = false, tight = false, dense = false, left = false, money = false, className = '', children, ...rest }: CellProps) {
  return (
    <td
      {...rest}
      className={`${dense ? 'px-2' : CELL_X} ${tight ? '' : CELL_Y} align-top ${left ? 'text-left' : money ? 'text-right' : 'text-center'} ${num || money ? 'tabular-nums' : ''} ${className}`}
    >
      {children}
    </td>
  );
}

/* ── 갈래 ──────────────────────────────────────────────────────────────────
 * ★섞이면 안 되는 두엇을 아예 갈라 세운다★ (한백 지시 2026-08-31 「협력사 지급관리를
 * 처음부터 영업비와 시공비로 나누는 게 좋을까」 → 「거래명세서도 나눠야 할 듯」).
 *
 * 드롭다운 필터와 다르다. 필터는 「전체」가 기본이라 섞인 것을 먼저 보여주고 좁히는
 * 것이고, 갈래는 **섞인 자리가 애초에 없다.** 지급이 그렇다 — 배치 열쇠가
 * 지급일 × 지급처 × 구분이라 한 번의 확정이 두 구분에 걸치는 일이 구조적으로 없고,
 * 받는 회사도 다르다(영업비 → 영업사, 시공비 → 시공사).
 *
 * ★고를 것이 하나뿐이면 그리지 않는다★ — 영업만 하는 협력사에게 「시공비」 갈래는
 * 늘 0건이다. 지급처 열을 orgs.length > 1 일 때만 세우는 것과 같은 규칙이다.
 *
 * 건수를 갈래에 적는다 — 「전체」를 없앤 대신, 안 보고 있는 쪽에 몇 건이 있는지가
 * 늘 보여야 감춘 것이 안 된다.
 */
export function Segments({
  value, options, onPick, className = '',
}: {
  value: string;
  /** 갈래 이름과 그 갈래의 건수(0 도 적는다 — 세었고 없다는 말이다) */
  options: ReadonlyArray<{ key: string; count?: number }>;
  /** 없으면 안 눌리는 모양만 그린다 — /design 이 서버 컴포넌트라 그렇다(Choice 와 같다) */
  onPick?: (v: string) => void;
  className?: string;
}) {
  if (options.length < 2) return null;
  return (
    <div className={`inline-flex items-center gap-1 ${className}`}>
      {options.map((o) => (
        <Choice key={o.key} on={o.key === value} onClick={onPick && (() => onPick(o.key))}>
          {o.key}
          {o.count !== undefined && (
            <span className={`ml-1.5 tabular-nums ${o.key === value ? 'text-brand-on-fill/70' : 'text-slate-500'}`}>
              {o.count}
            </span>
          )}
        </Choice>
      ))}
    </div>
  );
}
