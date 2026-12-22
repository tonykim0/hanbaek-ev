'use client';

/**
 * 시공 구간마다 무엇을 하는가 — 날짜·서류·완료 선언의 정의.
 *
 * 그리는 코드에서 떼어 둔다. 여기 있는 것은 「무엇이 어느 구간에 속하는가」뿐이고,
 * 어떻게 보이는지는 시공 탭이 정한다. 조건(무엇이 없어 못 넘어가나)은 여기 적지 않는다 —
 * 그것은 lib/process 의 advanceBlockers 한 곳이다.
 */

import type {
  ProcessStatus, ProjectDetail,
} from '@/types/project';

import {
  processDocsFor, type ProcessDocKey,
} from '@/lib/doc-rules';

import {
  advanceBlockers, hasKepcoWork, missingCompletionDocs, type GateContext,
  nextStatusOf,
  stepsOf,
} from '@/lib/process';

/** 고칠 수 있는 날짜 칸 — 이름은 서버(ProcessPatch)와 같아야 한다 */
export type DateField =
  | 'notifyDate' | 'chargerOrderDate' | 'chargerShipDate' | 'chargerRecvDate'
  | 'startPlanDate' | 'startActualDate' | 'installDoneDate' | 'commDoneDate' | 'openDate'
  /* 시공 기록 날짜 (migrations/0121) — 기록만이다. 단계를 넘기는 조건이 아니다 */
  | 'notifyCertDate' | 'preStartSubmitDate' | 'foundationDate' | 'chargerInstallDate'
  | 'elecApplyDate' | 'safetyCheckDate' | 'kepcoLineDate' | 'meterDate' | 'useInspectApplyDate';

/** 묶음별 완료 체크 칸 */
export type CheckField =
  | 'notifyDoneAt' | 'notifySkippedAt' | 'notifyRequiredAt'
  | 'chargerDoneAt' | 'installConfirmedAt' | 'openDoneAt'
  | 'completionSubmitAt';

/** 수량 칸 — 설치 실적(거점·기) · 발주 수량(한백) · 수령 수량(협력사) */
export type CountField =
  | 'installedSpots' | 'installedUnits'
  | 'chargerOrderQty' | 'modemOrderQty'
  | 'chargerQty' | 'modemQty';

/**
 * 상자가 그리는 딸림 줄 — 날짜·서류 말고 그 상자에만 있는 것들.
 *
 * ★이름으로 분기하지 않는다★ (2026-08-27) — 예전에는 `g.title === '충전기'` 로 그렸다.
 * 상자 이름을 「충전기 발주」로 바꾸는 순간 모델·발주 수량 줄이 화면에서 통째로 사라졌고,
 * 양쪽 다 문자열이라 타입 검사도 통과했다(한백 지적 2026-08-26). 이름은 라벨일 뿐이고,
 * 무엇을 그릴지는 이 목록이 정한다 — 목록에 없는 값을 적으면 컴파일이 깨진다.
 */
export type GroupExtra =
  | 'chargerModel' | 'orderQty' | 'recvQty' | 'installedQty' | 'cpoCloseDate' | 'recvSite';

export interface MilestoneRow {
  label: string;
  field: DateField;
  value: string | null;
  trigger?: string;
}

/** 사람의 선언 한 줄 — 조건(ready)이 차야 체크할 수 있고, 막히면 그 이유를 적는다 */
export interface GroupCheck {
  field: CheckField;
  label: string;
  ready: boolean;
  blocked: string;
  /**
   * 조건이 안 찼어도 ★한백은 그대로 찍을 수 있는가★ — 빠진 것의 이름을 담는다
   * (한백 지시 2026-09-14 「이거 없이 한백이 강제로 버튼을 누를 수 있게 해줘」).
   *
   * 없으면 예전대로 조건이 차야만 눌린다. 시공사에게는 주지 않는다 — 「다 냈다」는
   * 시공사의 선언이고, 안 내고 냈다고 말할 수 있으면 그 선언이 뜻을 잃는다.
   * 누를 때 무엇이 빠졌는지 되묻는다(화면 규칙 7 — 되돌릴 길은 「되돌리기」가 이미 있다).
   */
  force?: { missing: string[] };
}

export interface Group {
  title: string;
  rows: MilestoneRow[];
  /** 이 상자가 그리는 서류 — 타입이라 오타가 컴파일에서 걸린다(옛 string[] 은 조용히 없었다) */
  docs: ProcessDocKey[];
  /** 이 묶음을 끝냈다는 사람의 선언 */
  check?: GroupCheck;
  /**
   * 이 묶음을 할지 말지 먼저 고르는 자리 — 「필요」·「불필요」 두 단추다.
   *
   * 안 하는 일을 「했다」고 체크하게 두지 않기 위한 자리이고(화면 규칙 10), 고르기
   * 전에는 아래 줄(날짜·서류·완료)을 펴지 않는다 — 안 낼 서류를 내라고 재촉하지 않는다.
   * 불필요를 고르면 완료와 같은 걸음이 열린다(lib/process CHECK_ADVANCES).
   */
  need?: { field: CheckField; skipField: CheckField; label: string; yes: string; no: string };
  /**
   * 다음 단계로 미는 단추 — ★언제나 자리에 있고 활성/비활성으로 검증을 보인다★
   * (한백 지시 2026-08-26). 조건이 안 찼으면 흐린 채로 무엇이 없는지 이름에 적는다
   * (화면 규칙 3) — 단추가 사라지면 무엇을 더 해야 다음으로 가는지 알 수 없다.
   */
  /**
   * 다음 칸으로 미는 단추.
   *
   * ★조건을 여기 적지 않는다★ (2026-08-27) — 무엇이 없어 못 넘어가는지는 lib/process 의
   * advanceBlockers 가 정한다. 화면에도 적었더니 두 벌이 되어 어긋났다(모뎀 발주 수량을
   * 화면 쪽에만 빠뜨렸다, 2026-08-26). 화면은 그 목록의 첫 항목을 단추 이름에 적을 뿐이다.
   */
  advance?: {
    label: string;
    /** 이 단추가 여는 칸 — 게이트를 그 칸으로 묻는다 */
    target: ProcessStatus;
    /** 누르면 찍히는 완료 선언 — 저장소가 다음 칸을 연다(CHECK_ADVANCES) */
    field?: CheckField;
    /** 선언 칸이 없는 구간은 단계를 바로 옮긴다 — 발주처럼 한백이 넘기는 자리다 */
    move?: ProcessStatus;
  };
  /** 이 상자가 담은 일이 「다음 구간」의 것인가 — 이름을 「다음 — …」으로 적는다 */
  opensNext?: boolean;
  /** 날짜·서류 말고 이 상자가 그리는 줄 — 적힌 순서대로 rows 아래에 선다 */
  extras?: GroupExtra[];
}

/**
 * ★그 현장의 시공 탭이 실제로 그리는 서류★ — 배지의 분모는 이것이어야 한다.
 *
 * 전에는 분모를 PROCESS_DOCS 전체에서 조건(only)만 걸러 셌는데, 화면이 그리는 것은
 * 그보다 좁다: ① 옛 「준공서류」 칸은 이미 올린 현장에만 그려지고 ② 그 사업구분이
 * 안 지나는 칸의 상자는 아예 안 그려진다(기설치 연동의 발주 상자 — 견적서·충전시설
 * 설치 신고서). 그래서 아무도 안 쓴 옛 칸 하나 때문에 ★159건 전부가 N/N 에 못 닿았고★
 * (프로덕션 실측 2026-09-08: completion 을 쓴 현장 0건), 연동은 올릴 자리도 없는 둘이
 * 분모에 들었다.
 *
 * 세는 곳과 그리는 곳을 한 함수로 묶는다 — 갈라 두면 또 어긋난다.
 */
export function shownProcessDocs(
  p: ProjectDetail['process'],
  ctx: GateContext
): Array<{ key: ProcessDocKey; name: string }> {
  const groups = groupsByStatus(p, ctx);
  const keys: ProcessDocKey[] = [];
  for (const st of stepsOf(ctx)) {
    for (const g of groups[st] ?? []) {
      for (const k of g.docs ?? []) if (!keys.includes(k)) keys.push(k);
    }
  }
  return processDocsFor(keys, { powerType: ctx.powerType, bizType: ctx.bizType, cpo: ctx.cpo });
}

/**
 * ★걷은 서류 칸을 화면에 남길지 가르는 판정 — 한 곳이다★ (2026-12-07 리뷰 「반려하면 칸이 사라집니다」).
 * 파일이 있거나 한백이 반려한 칸이면 남긴다. 상태가 uploaded · approved 일 때만 참이던 때는 반려하는 순간
 * 칸이 빠져, 협력사는 반려 알림을 받고도 시공 탭에서 칸 · 사유 · 다시 올릴 자리를 찾을 수 없었다.
 */
export const docSlotKept = (d: { files?: unknown[]; status?: string } | undefined): boolean =>
  !!d && ((d.files?.length ?? 0) > 0 || d.status === 'rejected');

/** 구간마다의 묶음 — 화면이 이 정의를 받아 그린다 */
export function groupsByStatus(
  p: ProjectDetail['process'],
  /** 게이트가 보는 현장 사정 — 준공서류가 현장마다 갈린다(한전불입만 받는 것이 있다) */
  ctx: GateContext
): Partial<Record<ProcessStatus, Group[]>> {
  /**
   * 걷은 칸을 남길지 — 파일이 있거나 반려된 칸이다 (docSlotKept).
   * 「이미 올린 현장에만 남긴다」로 건 칸 다섯(skQuote · orderQuote · installReport · comm · completion)이 같이 쓴다.
   */
  const uploaded = (kind: string): boolean => docSlotKept(p.docs.find((x) => x.kind === kind));

  /* 준공서류 중 아직 안 온 것 — 완료 선언을 막는 것과 같은 판정을 쓴다 */
  const missingDocs = missingCompletionDocs(p, ctx);

  /* 한전 외선공사 · 계량기 부설이 있는 현장인가 — lib/process 의 한 곳(표와 같이 본다) */
  const kepcoWork = hasKepcoWork(ctx.powerType);

  return {
    '행위신고': [
      {
        title: '행위신고',
        /*
         * 신청일은 파일을 올리면 그 날로 들어간다(비어 있을 때만) — 다르면 여기서 고친다.
         * 완료일(신고증명서를 받은 날)은 기록이다 — 넘어가는 조건은 여전히 신청일과 파일이다(한백 지시 2026-11-05).
         */
        rows: [
          { label: '행위신고 신청일', field: 'notifyDate', value: p.notifyDate },
          { label: '행위신고 완료일', field: 'notifyCertDate', value: p.notifyCertDate },
        ],
        docs: ['notify'],
        /*
         * 둘은 서로를 막는다 — 한 현장이 「했다」와 「필요 없다」를 같이 말할 수는 없다.
         * 막는 이유를 그 자리에 적는다(화면 규칙 3): 완료가 켜져 있으면 불필요가
         * 「완료로 표시됨」으로 잠기고, 반대도 같다. 풀려면 켠 것을 끄면 된다.
         */
        /*
         * 완료는 ★신고일과 파일이 다 있어야★ 누를 수 있다 (한백 지시 2026-08-26).
         * 예전에는 파일만 봤다 — 파일이 있는데 신고일이 비어 있으면 언제 신고했는지
         * 모르는 채로 다음 단계가 열렸다.
         */
        /*
         * 「행위신고 완료」 체크는 없앴다 — 넘어가는 단추가 그 선언을 겸한다.
         * 신고일과 파일이 다 있으면 활성화되고, 누르면 완료로 찍히며 다음 단계가 열린다.
         */
        /*
         * ★목표는 사업구분이 정한다★ (검증에서 나온 구멍) — '충전기 발주' 고정값이라
         * 기설치 연동에서 단추가 활성인데 눌러도 아무 일이 없었다(서버가 조용히 return).
         * 막는 것을 단추 이름에 적는 화면 규칙 3 이 그 자리에서만 침묵했다.
         */
        advance: {
          label: '다음 단계로 진행',
          target: nextStatusOf('행위신고', ctx) ?? '충전기 발주',
          field: p.notifySkippedAt ? 'notifySkippedAt' : 'notifyDoneAt',
        },
        /*
         * ★필요여부를 먼저 고른다★ (한백 지시 2026-08-26) — 「필요」·「불필요」 두 단추다.
         * 서류로 확인할 수 있는 일이 아니라 사람이 내리는 판정이라 조건을 두지 않는다.
         * 불필요를 고르면 그 자리에서 「충전기 발주」가 열리고(lib/process CHECK_ADVANCES),
         * 필요를 고르면 아래 줄(신고일·서류·완료)이 열린다.
         *
         * 예전에는 「행위신고 불필요」라는 이름의 체크 한 줄이었다 — 이름과 단추가 같은 말을
         * 두 번 해서, 무엇을 고르는 자리인지 읽히지 않았다(한백 지적).
         */
        need: {
          field: 'notifyRequiredAt', skipField: 'notifySkippedAt',
          label: '행위신고 대상 여부', yes: '대상', no: '대상 아님',
        },
      },
      /*
       * ★견적서 (SK) 는 행위신고 밑 따로 선 구역이다★ (한백 지시 2026-10-13 — 계약 서류에서 옮겼다). 신고 대상 여부와
       * 상관없이 SK 현장은 낸다 — 행위신고 상자 안에 두면 「대상 아님」을 고른 현장에서 칸이 접혀 낼 자리가 없다.
       * 조건은 doc-rules 의 only 한 곳이다(processDocsFor 가 거르면 빈 상자를 세우지 않는다).
       */
      /*
       * ★2026-12-05 걷었다★ (직원 요청 「행위신고 밑에 견적서(SK)는 삭제」 — SK 현장은 발주 상자의
       * 일렉링크_공사원가조사서(기후부) 칸을 쓴다). 이미 올린 현장에만 남긴다 — 칸을 없애면 그 파일이 화면에서 사라진다.
       */
      ...(uploaded('skQuote')
        ? [{ title: '견적서', rows: [], docs: ['skQuote'] } satisfies Group]
        : []),
      /*
       * ★충전기 수령지는 행위신고 밑 따로 선 구역이다★ (한백 지시 2026-09-30) — 환경부 승인이
       * 나면 한백이 바로 발주를 넣고, 그때 어디로 보낼지가 필요하다. 승인 직후 현장이 서 있는
       * 칸이 행위신고라 협력사가 여기서 적는다. 신고 대상 여부와 상관없는 일이라 행위신고
       * 상자 안에 두지 않는다. 수령 칸을 안 지나는 사업구분(기설치 연동)에는 안 그린다.
       */
      ...(stepsOf(ctx).includes('충전기 수령')
        ? [{ title: '충전기 수령지', rows: [], docs: [], extras: ['recvSite'] } satisfies Group]
        : []),
    ],
    /*
     * ★발주 칸은 한백의 일만 담는다★ (한백 지시 2026-08-26) — 발주와 수령이 한 칸에 있으면
     * 차례를 넘길 자리가 없다. 여기를 다 채우면 수령 칸으로 넘기고, 차례가 현장으로 간다.
     */
    '충전기 발주': [
      {
        title: '충전기 발주',
        rows: [
          { label: '충전기 발주일', field: 'chargerOrderDate', value: p.chargerOrderDate },
          { label: '충전기 출고일', field: 'chargerShipDate', value: p.chargerShipDate },
        ],
        extras: ['chargerModel', 'orderQty'],
        /*
         * 발주 때 같이 받는 둘 (한백 지시 2026-08-31). 설치 신고서는 설치 상자에 있었는데,
         * 신고는 설치 전에 하는 일이라 그 묶음에 있을 자리가 아니었다.
         */
        /*
         * ★견적서(일렉링크_공사원가조사서) 칸은 SK일렉링크 현장에만 선다★ (2026-12-05 직원 요청).
         * 다른 운영사 현장도 이미 올린 파일이 있으면 남긴다 — 칸을 없애면 그 파일이 화면에서 사라진다(옛 준공서류 칸과 같은 방식).
         * doc-rules 의 only 로 걸지 않은 것은 그 조건이 올린 파일까지 걸러서다.
         */
        docs: [
          ...(ctx.cpo === 'SK일렉링크' || uploaded('orderQuote') ? (['orderQuote'] as const) : []),
          'installNotice',
        ],
        /*
         * 목표를 흐름에서 뽑는다 — 사업구분을 나중에 기설치 연동으로 바꾼 현장이 이 칸에
         * 서 있으면(스테퍼는 그 칸을 안 그리지만 저장값은 남는다) 고정값 '충전기 수령'이
         * 또 다른 건너뛴 칸으로 밀어 넣고 없는 발주 값 다섯을 요구했다.
         */
        advance: (() => {
          const to = nextStatusOf('충전기 발주', ctx) ?? '충전기 수령';
          return { label: '다음 단계로 진행', target: to, move: to };
        })(),
      },
    ],
    // 충전기가 현장에 왔다 — 받은 것을 세고 넘긴다(현장 차례)
    '충전기 수령': [
      {
        title: '충전기 수령',
        rows: [{ label: '충전기 수령일', field: 'chargerRecvDate', value: p.chargerRecvDate }],
        extras: ['recvQty'],
        docs: [],
        advance: { label: '다음 단계로 진행', target: '착공', field: 'chargerDoneAt' },
      },
    ],
    // 공사 중 — 착공일을 여기서 적는다(수령 칸에 있던 것을 옮겼다). 설치가 끝나면 넘어간다
    '착공': [
      {
        /*
         * ★착공예정일을 착공일 위에 다시 세웠다★ (2026-12-05 직원 요청 「착공일 위에 착공예정일을 기입할 수 있도록」) —
         * 저장소에 남아 있던 startPlanDate 칸이다. 기록만이고 넘어가는 조건이 아니다.
         */
        title: '착공',
        /*
         * 착공서류 제출일은 착공일 앞, 기초 및 배관/배선일은 뒤 — 일이 일어나는 차례다(한백 지시 2026-11-05).
         * 둘 다 기록이다 — 넘어가는 조건이 아니다.
         */
        rows: [
          { label: '착공서류 제출일', field: 'preStartSubmitDate', value: p.preStartSubmitDate },
          { label: '착공예정일', field: 'startPlanDate', value: p.startPlanDate },
          { label: '착공일', field: 'startActualDate', value: p.startActualDate, trigger: '착공' },
          { label: '기초 및 배관/배선일', field: 'foundationDate', value: p.foundationDate },
        ],
        /*
         * 착공일 아래에 선다 — 착공 전에 갖추는 안전서류다(한백 지시 2026-08-31).
         * 착공계는 그 바로 밑이다(한백 지시 2026-09-17) — SK 현장에만 선다(doc-rules 의 only).
         */
        docs: ['preStartDocs', 'startNotice'],
      },
      {
        title: '설치',
        opensNext: true,
        /*
         * 설치완료일이 곧 시공일자다 — 운영사 시스템의 「공통」 묶음에서 그 값이다.
         * 충전기 및 캐노피 설치일은 그 앞의 한 걸음이다(기록 — 한백 지시 2026-11-05).
         */
        rows: [
          { label: '충전기 및 캐노피 설치일', field: 'chargerInstallDate', value: p.chargerInstallDate },
          { label: '설치완료일', field: 'installDoneDate', value: p.installDoneDate },
        ],
        extras: ['installedQty'],
        /*
         * 사진 뒤에 설치완료 때 같이 내는 것들을 둔다 (한백 지시 2026-08-26).
         * ★전기사용신청 접수증은 「전기연결 · 사용검사」 상자로 옮겼다★ (한백 지시 2026-11-05 — 「시공완료 후에는
         * 전기사용신청 → 사용전점검/검사 → 사용검사 → 개통」). 2026-08-26 에는 설치 무렵의 일이라 이리 왔었다 —
         * 신청일 칸이 그 상자에 서면서 접수증도 그 옆으로 간다. 넘어가는 조건이 아니라 자리만 바뀐다.
         */
        /* installNotice(충전시설 설치 신고서)는 발주 상자로 옮겼다 (2026-08-31) */
        /* 설치완료보고서(installReport) 칸은 걷었다 (2026-12-05 직원 요청) — 이미 올린 현장에만 남긴다(파일이 화면에서 사라지지 않게) */
        docs: ['photoDone', ...(uploaded('installReport') ? (['installReport'] as const) : [])],
        advance: { label: '다음 단계로 진행', target: '개통 및 통신확인', field: 'installConfirmedAt' },
      },
    ],
    // 통신·개통을 마치면 준공서류 칸이 열린다 — 칸 이름이 곧 이 상자다
    '개통 및 통신확인': [
      /*
       * ★시공완료 뒤의 전기 일 — 개통 앞에 선다★ (한백 지시 2026-11-05, 한백의 공정 설명):
       *   한전불입 — 전기사용신청 → 한전불입금 납부 → 사용전점검/검사 → 전기연결(한전 외선공사 · 계량기) → 사용검사 → 개통
       *   모자분리 — 전기사용신청 → 전기안전점검(= 사용전점검/검사) → 사용검사 → 개통
       * 그래서 한전 외선공사 · 계량기 줄은 한전불입이 든 현장에만 선다(수전방식을 모르면 세운다 — 빠뜨린 것이 안 보이면 안 된다).
       * 날짜는 다 기록이다 — 넘어가는 조건이 아니다. 필증(사용전점검/검사 · 사용검사)은 준공서류라 그 상자에 그대로 둔다.
       */
      {
        title: '전기연결 · 사용검사',
        rows: [
          { label: '전기사용신청일', field: 'elecApplyDate', value: p.elecApplyDate },
          /* 이름만 바꿨다 (2026-12-05 직원 요청) — 모자분리는 전기안전점검, 한전불입은 사용전검사라 둘을 다 적는다. 칸은 safetyCheckDate 그대로 */
          { label: '전기안전점검 혹은 사용전검사', field: 'safetyCheckDate', value: p.safetyCheckDate },
          ...(kepcoWork
            ? ([
              { label: '한전 외선공사일', field: 'kepcoLineDate', value: p.kepcoLineDate },
              { label: '계량기 부설일', field: 'meterDate', value: p.meterDate },
            ] satisfies MilestoneRow[])
            : []),
          { label: '지자체 사용검사 신청일', field: 'useInspectApplyDate', value: p.useInspectApplyDate },
        ],
        /* 변압기 공동이용계약서는 SK일렉링크 현장에만 선다 — 조건은 doc-rules 의 only 가 걸러 준다(한백 2026-12-22) */
        docs: ['elecapply', 'kepcofee', 'transformerShare'],
      },
      {
        title: '개통',
        opensNext: true,
        rows: [
          { label: '통신완료일', field: 'commDoneDate', value: p.commDoneDate },
          { label: '개통완료일', field: 'openDate', value: p.openDate },
        ],
        /* 한전시설부담금은 위 「전기연결 · 사용검사」 상자로 옮겼다 — 불입금 납부는 사용전점검 앞의 일이다(2026-11-05) */
        /*
         * ★통신확인(플러그링크_deviceid 파일)은 플러그링크 현장에만★ (2026-12-05 직원 요청).
         * 다른 운영사 현장도 이미 올린 파일이 있으면 남긴다 — 칸을 없애면 그 파일이 화면에서 사라진다.
         */
        docs: ctx.cpo === '플러그링크' || uploaded('comm') ? ['comm'] : [],
        /* 「개통완료」 칸을 걷었다(2026-08-31) — 개통을 마치면 곧바로 준공서류 칸이 열린다 */
        advance: { label: '다음 단계로 진행', target: '준공서류 접수/검토', field: 'openDoneAt' },
      },
    ],
    /*
     * 준공서류는 「준공서류 접수/검토」 구간의 일이다 — 개통완료 구간에 있었는데
     * 구간 이름과 내용이 어긋나 옮겼다(한백 확인 2026-08-21). 제출을 끝냈다고
     * 선언하면 준공보완·준공으로 넘어갈 수 있다.
     */
    '준공서류 접수/검토': [
      {
        title: '준공서류 접수/검토',
        rows: [],
        /*
         * 준공에 받는 서류 (한백 2026-08-27) — 환경부 제출분 둘, 대관서류 넷.
         * 조건부 서류(전기안전관리자 선임신고증명서 = 한전불입만)는 여기 적지 않는다 —
         * 조건은 정의 옆에 있고(doc-rules 의 only), processDocsFor 가 걸러 준다.
         */
        docs: [
          /*
           * 옛 「준공서류」 칸 — ★이미 올린 파일이 있는 현장에만 남긴다★. 칸을 없애면
           * 그 파일이 화면에서 사라진다(상자가 그리는 종류만 보인다). 새 현장은 아래
           * 세부 칸에 낸다. 이 구간에 들어오는 조건도 설치완료확인서로 옮겼다.
           */
          ...(uploaded('completion') ? (['completion'] as const) : []),
          'completeConfirm',
          'costSurvey',
          'safety',
          /*
           * ★사용전점검/검사 필증 바로 밑이다★ (한백 2026-09-06) — 같은 전기안전점검에서 나오는
           * 둘이라 나란히 서야 한 눈에 읽힌다(필증과 그 수수료 영수증).
           *
           * ★완료 선언의 조건은 아니다★ — 준공 「뒤에」 오는 서류라 lib/process 의
           * COMPLETION_DOCS 에 넣지 않았다. 넣으면 영수증이 없어 준공을 못 끝내고,
           * 준공을 못 끝내서 영수증이 안 오는 교착이 된다(옛 「준공서류」 한 칸이 그 꼴이었다).
           * 받는 운영사가 아니면 칸이 안 선다 — 조건은 doc-rules 의 only 가 본다.
           */
          'safetyFeeReceipt',
          'safetyMgr',
          'useInspect',
          'asBuilt',
          // SK일렉링크만 선다 (한백 2026-09-08) — 조건은 doc-rules 의 only 가 본다
          'promoStart',
        ],
        /*
         * ★조건은 세부 칸이다★ (2026-08-29 흐름 워크스루) — 옛 「준공서류」 한 칸을
         * 보고 있어서, 세부 칸을 다 채운 새 현장이 「준공서류 미제출」에서 멈췄다.
         * 판정은 lib/process 한 곳이고(missingCompletionDocs) 여기는 그 답을 적는다.
         */
        check: {
          field: 'completionSubmitAt', label: '준공서류 제출 완료',
          ready: missingDocs.length === 0,
          blocked: `${missingDocs[0] ?? '준공서류'} 미제출 — 완료 불가`,
          /*
           * ★한백은 서류가 덜 와도 찍을 수 있다★ (한백 지시 2026-09-14). 이 선언은 단계를
           * 옮기지 않는다 — 「준공서류 접수/검토」에 서서 「다 받았다」고 말하는 것이고,
           * 그 말이 한백 자신의 검토 판정(CompletionReview)을 여는 자리다. 종이 한 장이
           * 늦게 오는 현장에서 한백이 자기 판단으로 검토를 시작할 수 있어야 한다.
           * ★준공완료로 넘어가는 문은 그대로다★ — 거기서 같은 서류를 다시 묻는다
           * (lib/process 의 canEnter '준공완료'). 2차 지급 30% 가 열리는 문이라
           * (2026-09-04 감사에서 뚫려 있던 자리), 이 강제는 그 문까지 열지 않는다.
           */
          force: { missing: missingDocs },
        },
      },
    ],
    /*
     * ★준공완료 구간에도 자리가 있어야 한다★ (2026-09-08).
     *
     * 전기안전점검수수료 영수증은 ★준공완료 뒤에★ 협력사에게서 받는 서류다(한백 2026-09-06).
     * 그런데 이 표에 '준공완료' 키가 없어서, 그 구간에 들어간 현장의 시공 탭은 제목과
     * 「지금 구간」 배지만 있는 빈 패널이었다 — 낼 때가 된 순간 낼 자리가 사라진다.
     * 협력사는 「지난 구간」 칩을 눌러 준공서류 접수/검토로 되돌아가야 그 칸을 봤다.
     *
     * 그래서 마지막 구간에 그 칸 하나를 세운다. 준공 조건 서류는 여기 적지 않는다 —
     * 그것들은 이미 낸 뒤라 이 구간의 일이 아니고, 적으면 끝난 서류를 다시 묻는 자리가 된다.
     * 받는 운영사가 아니면 칸이 안 선다(doc-rules 의 only) — 그때는 이 상자가 빈 채로
     * 서지만, 그것이 「이 현장에는 낼 것이 없다」는 사실이다.
     */
    '준공완료': [
      {
        title: '준공 후 정산',
        rows: [],
        /*
         * ★준공마감일이 여기 선다★ (한백 지시 2026-09-15 「준공완료 화면에 두는게 UX 적으로
         * 맞지않나? 그리고 운영사가 통보해줘야 준공마감인거야」).
         *
         * 정산 화면(기성 탭 머리, 수금률 옆)에서 넣고 있었다. 그런데 이 값은 환경부 승인일과
         * 같은 종류다 — 바깥(운영사)이 한백에 통보하는 날짜고, 기성 트리거고, 시공사는 못
         * 적는다. 그 칸은 진작 공정에 있는데 이것만 정산에 있었고, 날짜를 찾는 사람은
         * 시공 탭을 본다. 통보가 준공완료 선언보다 먼저 와도 적을 수 있다 — 스테퍼의
         * 「오지 않은 구간」 칩을 눌러 이 상자를 열면 된다(날짜 줄은 구간을 안 가린다).
         *
         * 값은 settlements.close_date 에 그대로 둔다 — 공정으로 옮기면 기성 계산·이관
         * 기록·감사 로그가 같이 흔들린다. 옮긴 것은 화면뿐이다.
         */
        extras: ['cpoCloseDate'],
        docs: ['safetyFeeReceipt'],
      },
    ],
  };
}
