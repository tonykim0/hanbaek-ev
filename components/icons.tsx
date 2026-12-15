/**
 * 아이콘 — 보드 카드의 칸 · 꼬리표 앞에 붙는 작은 그림 (2026-12-02 사용자 「카드 안에 다 줄글이고 텍스트여서 보기 어렵다」 ·
 * 「아이콘 좀 넣는건어때」).
 *
 * ★아이콘은 글자 앞에 붙는 표지다 — 아이콘만 두지 않는다★(예외 둘 — 보드 카드의 되돌리기 「←」 칩 · 눌러 고치는 값 뒤의 연필.
 * 둘 다 이름은 title · 화면 읽기 글자가 말하고, 연필은 그 값 글자에 붙어 선다 — ui.tsx EditValue).
 * 색만으로 상태를 말하지 않는 것과 같은 까닭이다: 그림의 뜻은 사람마다 다르게 읽히고, 글자가 정본이다.
 * 같은 뜻에는 같은 그림을 쓴다 — 새 화면에서 아이콘이 필요하면 여기서 고르고, 없으면 여기에 더한다(/design 「아이콘」).
 *
 * 모양은 Lucide(ISC 사용권 · lucide.dev)의 것을 옮겼다 — 꾸러미를 더하지 않는다: 워크트리들이 node_modules 를 같이 쓰고,
 * 열두 개면 꾸러미보다 이 파일이 가볍다. 선은 currentColor 라 글자 색을 따른다.
 */
import type { ReactNode } from 'react';

function Svg({ className, children }: { className: string; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      {children}
    </svg>
  );
}

/** 글자 줄 안에 서는 크기 — 11px 글자 높이에 맞춘다 */
const INLINE = 'inline-block h-3 w-3 shrink-0';

type IconProps = { className?: string };

/** 운영사 — 건물 */
export const IcBuilding = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
    <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
    <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
    <path d="M10 6h4M10 10h4M10 14h4M10 18h4" />
  </Svg>
);

/** 전력인입 — 번개 */
export const IcZap = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
  </Svg>
);

/** 대수 — 플러그 */
export const IcPlug = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="M12 22v-5M9 8V2M15 8V2" />
    <path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z" />
  </Svg>
);

/** 영업사 · 소속 — 사람 둘 */
export const IcUsers = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
  </Svg>
);

/** 날 — 시계 (멈춘 날 · 기다린 날) */
export const IcClock = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 6v6l4 2" />
  </Svg>
);

/** 반려 — 엑스 표 문서 */
export const IcFileX = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
    <path d="M14 2v4a2 2 0 0 0 2 2h4M14.5 12.5l-5 5M9.5 12.5l5 5" />
  </Svg>
);

/** 단가 — 지폐 */
export const IcBanknote = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <rect x="2" y="6" width="20" height="12" rx="2" />
    <circle cx="12" cy="12" r="2" />
    <path d="M6 12h.01M18 12h.01" />
  </Svg>
);

/** 기다림 — 모래시계 (검토 요청 · 남의 차례) */
export const IcHourglass = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="M5 22h14M5 2h14" />
    <path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22" />
    <path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2" />
  </Svg>
);

/** 멈춤 — 계약중단 */
export const IcPause = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <circle cx="12" cy="12" r="10" />
    <path d="M10 15V9M14 15V9" />
  </Svg>
);

/** 남은 조건 — 체크 목록 */
export const IcListChecks = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="m3 17 2 2 4-4M3 7l2 2 4-4M13 6h8M13 12h8M13 18h8" />
  </Svg>
);

/** 체크리스트 — 클립보드에 체크(태양광 보드 카드의 상담 · 실사 체크리스트 셈) */
export const IcClipboardCheck = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 14l2 2 4-4" />
  </Svg>
);

/** 넘기기 */
export const IcArrowRight = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="M5 12h14M12 5l7 7-7 7" />
  </Svg>
);

/** 되돌리기 */
export const IcArrowLeft = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="M19 12H5M12 19l-7-7 7-7" />
  </Svg>
);

/** 고치기 — 눌러 고치는 값 뒤에 선다(ui.tsx EditValue) */
export const IcPencil = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
    <path d="m15 5 4 4" />
  </Svg>
);

/** 지금 상황 — 태양광 보드 카드 · 진행현황의 맨 위 글(2026-12-10) */
export const IcMessage = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </Svg>
);

/** 펼치기 · 접기 — 접는 구역 머리의 제목 뒤(ui.tsx SectionHead fold). 펼쳐 있으면 위로 돈다 */
export const IcChevronDown = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="m6 9 6 6 6-6" />
  </Svg>
);

/** 태양광 설치 용량(kW) — 태양광 보드 카드(2026-12-07). 전기차의 전력인입(번개)과 뜻이 달라 그림도 다르다 */
export const IcSun = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2m-7.07-17.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
  </Svg>
);

/**
 * 체크리스트 답의 판정 셋(2026-12-11 사용자 「있음 없음 … 색깔로 구분해줘야할듯」 — 같은 「있음」이 도면에서는 통과, 근저당에서는 확인할 것이다).
 * 모양이 셋 다 달라 색을 못 보는 사람도 가린다(체크 · 세모 · 동그라미 안 ×) — 뜻은 곁의 답 글자와 「— 무엇을 확인」이 말한다.
 */
export const IcCheck = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="M20 6 9 17l-5-5" />
  </Svg>
);

export const IcTriangleAlert = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01" />
  </Svg>
);

export const IcCircleX = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <circle cx="12" cy="12" r="10" />
    <path d="m15 9-6 6M9 9l6 6" />
  </Svg>
);

/**
 * 지도 도구 — 태양광 사업성 검토 지도 위의 도구 칩(2026-12-15 사용자 「이동부터 경사도까지 … 한줄로 나열되어있어서 직관적으로 어떤 기능을
 * 어떻게 이용해야하는지 알기 어려워」 — components/solar/feasibility/MapTools). 손은 지도를 옮기기만 하는 도구 · 깃발 꽂은 땅은 필지 · 펜은
 * 모서리를 찍어 설치 구역 그리기(값 뒤의 연필 「고치기」와 다른 그림이다) · 창고 지붕은 AI 가 찾은 지붕 고르기 · 금지 표지는 제외 구역 그리기.
 */
export const IcHand = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2" />
    <path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2" />
    <path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8" />
    <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
  </Svg>
);

export const IcLandPlot = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="m12 8 6-3-6-3v10" />
    <path d="m8 11.99-5.5 3.14a1 1 0 0 0 0 1.74l8.5 4.86a2 2 0 0 0 2 0l8.5-4.86a1 1 0 0 0 0-1.74L16 12" />
    <path d="m6.49 12.85 11.02 6.3" />
    <path d="M17.51 12.85 6.5 19.15" />
  </Svg>
);

export const IcPenTool = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="M15.707 21.293a1 1 0 0 1-1.414 0l-1.586-1.586a1 1 0 0 1 0-1.414l5.586-5.586a1 1 0 0 1 1.414 0l1.586 1.586a1 1 0 0 1 0 1.414z" />
    <path d="m18 13-1.375-6.874a1 1 0 0 0-.746-.776L3.235 2.028a1 1 0 0 0-1.207 1.207L5.35 15.879a1 1 0 0 0 .776.746L13 18" />
    <path d="m2.3 2.3 7.286 7.286" />
    <circle cx="11" cy="11" r="2" />
  </Svg>
);

export const IcWarehouse = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <path d="M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z" />
    <path d="M6 18h12" />
    <path d="M6 14h12" />
    <rect width="12" height="12" x="6" y="10" />
  </Svg>
);

/** 제외 구역 — 모듈을 깔지 않을 곳을 그리는 도구(사업성 검토 지도 · 2026-12-15). 금지 표지 */
export const IcBan = ({ className = INLINE }: IconProps) => (
  <Svg className={className}>
    <circle cx="12" cy="12" r="10" />
    <path d="m4.9 4.9 14.2 14.2" />
  </Svg>
);

/** /design 「아이콘」이 그린다 — 뜻과 함께 */
export const ICONS: Array<[string, (p: IconProps) => ReactNode]> = [
  ['운영사', IcBuilding],
  ['전력인입', IcZap],
  ['대수 · 연수', IcPlug],
  ['영업사', IcUsers],
  ['날(멈춘 · 기다린)', IcClock],
  ['반려', IcFileX],
  ['단가', IcBanknote],
  ['기다림', IcHourglass],
  ['계약중단', IcPause],
  ['남은 조건', IcListChecks],
  ['넘기기', IcArrowRight],
  ['되돌리기', IcArrowLeft],
  ['고치기(값 뒤)', IcPencil],
  ['태양광 용량', IcSun],
  ['지금 상황', IcMessage],
  ['펼치기 · 접기', IcChevronDown],
  ['통과(체크리스트 답)', IcCheck],
  ['확인할 것', IcTriangleAlert],
  ['위험', IcCircleX],
  ['지도 옮기기(이동)', IcHand],
  ['필지 고르기', IcLandPlot],
  ['설치 구역 그리기', IcPenTool],
  ['지붕 고르기', IcWarehouse],
  ['제외 구역 그리기', IcBan],
];
