'use client';

/**
 * 콘솔 껍데기 — 왼쪽 사이드바.
 *
 * 가로 바에서 옮긴 이유: 항목 여섯 개가 위계 없이 한 줄에 늘어서 있었다.
 * 성격이 다른 세 종류(진행 · 돈 · 관리)를 묶어야 어디를 눌러야 할지 눈이 먼저 찾는다.
 *
 * ★가운데 정렬(max-w-6xl)을 버렸다.★ 사이드바를 넣고 폭을 1152px 로 묶으면 남는 폭이
 * 872px 이라 보드의 시공 5칸(1088px)이 다시 화면 밖으로 나간다 — 개행으로 겨우 넣은 것이
 * 도로 무너진다. 전체 폭으로 두면 1440px 이상에서는 지금보다 넓어진다.
 *
 * 접을 수 있어야 하는 이유도 같다. 1280px 노트북에서는 펼친 사이드바(240px)로는 보드가
 * 안 들어가고, 접으면(64px) 1176px 이 남아 들어간다.
 *
 * 「협력사 포털」은 이 콘솔의 화면이 아니다 — 로그인 없이 협력사가 쓰는 다른 사이트다.
 * 그런데 계약접수 칸에 현장이 올라오는 출발점이 거기라서, 흐름이 끊겨 보이지 않게
 * 자리를 만들어 두고 바깥으로 나가는 표시를 붙였다.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import type { Role } from '@/lib/roles';
import { canWrite, isHanbaek, ROLE_LABEL, seesPay } from '@/lib/roles';
import { TODO_GROUPS, type TodoGroup } from '@/lib/todo-types';
import { BIZ_COOKIE, BIZ_FRAME, BIZ_HOME, BIZ_LABEL, BIZ_TITLE, BIZES, bizOf, isShared, type Biz } from '@/lib/biz';
import TopBar from '@/components/TopBar';
import { Count } from '@/components/ui';

const COLLAPSE_KEY = 'hb-console-sidebar-collapsed';
/** 접어 둔 묶음 — 「사업:묶음 이름」의 목록(JSON). 사이드바 접기(COLLAPSE_KEY)와 따로다 */
const FOLD_KEY = 'hb-console-sidebar-folded';

interface Item {
  href: string;
  label: string;
  /** 콘솔 밖으로 나가는 링크 (협력사 포털) */
  external?: boolean;
  /** 접었을 때 보이는 글자 — 아이콘 대신 두 글자를 쓴다 */
  short: string;
  note?: string;
  /** 한백의 눈만 — 묶음은 열려 있는데 항목만 막을 때 쓴다(정산의 기성) */
  hanbaekOnly?: boolean;
  /** 관리자만 — 바꾸는 자리다. 열람 전용에게도 안 보인다 */
  adminOnly?: boolean;
  /** 쓰는 사람만 — 열람 전용에게만 안 보인다 */
  writerOnly?: boolean;
  /** 정산을 보는 계정만 — 「정산 안 보기」(users.hide_pay) 계정에게는 안 보인다(lib/roles seesPay) */
  payOnly?: boolean;
  /** 이 화면에서 처리하는 할 일 업무 — 사이드바 오른쪽에 그 업무의 건수를 단다 */
  todoGroup?: TodoGroup;
}

/**
 * 묶음의 문도 항목과 같은 세 가지다.
 *
 *   hanbaekOnly  전 현장을 보는 눈 (관리자 · 열람 전용)
 *   adminOnly    바꾸는 손 (관리자)
 *   partnerOnly  협력사 — 한백 쪽(관리자 · 열람 전용)에게는 안 보인다
 */
interface Group {
  label: string;
  hanbaekOnly?: boolean;
  adminOnly?: boolean;
  partnerOnly?: boolean;
  items: Item[];
}

const GROUPS: Group[] = [
  {
    /*
     * AI에이전트 — 한백의 일을 나눠 맡는 AI 담당의 팀(팀장 전략·기획 · 실무자 운영사 다섯 · 정산)과 대화 (한백 지시 2026-11-01
     * 「에이전트 현황을 웹사이트에서 보고싶어」). 관리자만이다 — 업무 정의와 지시가 한백의 일이라서다.
     *
     * ★맨 위 — 현황 위다. 이름은 「AI에이전트」★ (한백 지시 2026-11-04 「사이드바에서 에이전트를 현황 위로 올려주고
     * AI에이전트 라고 명칭을 바꿔줘」). 관리자만 보는 묶음이라 다른 계정의 사이드바는 그대로 현황이 맨 위다.
     * 접힌 사이드바(56px)에는 「AI에이전트」가 안 들어가 짧은 이름은 「AI」다. ★메뉴는 「팀 현황」이다★(2026-11-05 한백 「AI에이전트 하고
     * 또 AI에이전트라고 적어놨네. 이 페이지의 제목을 바꿔보」 — 묶음 이름과 메뉴 이름이 같은 말을 두 번 했다). 화면 제목도 같은
     * 이름이다(메뉴 이름 = 화면 이름). 「AI에이전트」는 묶음 이름으로만 남는다.
     */
    label: 'AI에이전트',
    adminOnly: true,
    items: [
      { href: '/admin/agents', label: '팀 현황', short: 'AI', note: '전략 · 운영사별 · 정산', adminOnly: true },
    ],
  },
  {
    /*
     * ★현황을 맨 위에 둔다 (한백 지시 2026-08-27).★ 관리자에게는 2026-11-04 부터 AI에이전트가 그 위다(바로 위 묶음).
     *
     * 수주 현황은 진행 묶음에 있었다. 그 묶음의 나머지(할 일·계약관리·시공관리)는 내가
     * 손을 대는 작업대인데 수주 현황만 결과를 훑는 집계라, 성격 하나가 섞여 있었다.
     * 위로 빼면 「먼저 보는 것 → 그다음 하는 것」 순서가 된다.
     *
     * 항목이 하나면 묶음 제목이 값을 못 해서 제목 없이 한 줄로 띄울 생각이었는데,
     * 정산 현황이 같이 생겨 둘이 되었으므로 묶음으로 둔다(같은 지시).
     */
    label: '현황',
    items: [
      // 「대시보드」였다 — 이 화면이 보여주는 것은 수주 대수(월별·누적)뿐이라
      // 이름이 무엇을 보는 자리인지 말하지 않았다 (한백 확인 2026-08-24)
      { href: '/dashboard', label: '수주 현황', short: '수주' },
      /*
       * 대수를 세는 자리 옆에 금액을 세는 자리. 협력사도 본다 — 자기가 받은 돈·남은
       * 예정만 나온다(기성·마진은 저장소가 애초에 주지 않는다).
       *
       * 이름이 아래 「정산」 묶음과 겹친다. 그 묶음은 돈을 움직이는 작업대(지급관리·
       * 명세서·기성관리)고 이 항목은 그 결과를 세는 집계다 — 한백이 부르는 이름이 그것이다.
       */
      { href: '/finance', label: '정산 현황', short: '정산', payOnly: true },
    ],
  },
  {
    /*
     * 접수는 협력사의 주 업무라 사이드바에 둔다. 한백도 쓰지만(계정 없는 업체의 건을
     * 간혹 대신 받는다) 가끔 있는 일이라 한백에게는 상단 바(TopBar)에 있다.
     *
     * 예전에는 여기가 포털로 나가는 바깥 링크였다. 로그인한 협력사를 남의 사이트로 보내면
     * 소속을 다시 적어야 하고, 낸 것이 어디로 갔는지도 알 수 없다. 그래서 안으로 들였다.
     *
     * ★진행 위에 둔다 (한백 확인 2026-08-24).★ 협력사에게 일의 순서는 접수 → 계약 →
     * 시공 → 정산인데 진행(계약·시공)이 위에 있어 순서가 거꾸로였다. 한백에게는 이
     * 묶음이 안 보이므로(partnerOnly) 한백의 사이드바는 진행이 그대로 첫 묶음이다.
     */
    label: '접수',
    partnerOnly: true,
    items: [
      /*
       * 계약서 작성이 먼저다 (한백 확인 2026-08-24) — 계약서를 쓰고 그것을 포함한 서류를
       * 접수한다. 접수를 위에 두면 묶음 안에서만 순서가 거꾸로다.
       *
       * 짧은 이름이 '계약' 이면 접힌 사이드바에서 진행 묶음의 「계약」(보드)과 같은
       * 글자다 — 협력사는 둘을 같이 본다. 이 자리는 쓰는 일이라 '작성' 이 맞다.
       */
      { href: '/contracts', label: '계약서 작성', short: '작성' },
      /*
       * 실사보고서(사진대지) — 포털에 있던 것을 들였다(한백 지시 2026-10-01). 계약서와 같이 접수에
       * 낼 서류를 만드는 일이라 바로 밑이다.
       */
      { href: '/survey', label: '실사보고서 작성', short: '실사' },
      /*
       * 「서류 접수」였다(2026-12-02 한백 「접수 > 서류접수는 계약서류 접수로 수정해줘」) — 같은 묶음에 서류 재발행 · 사진 → 스캔본이
       * 같이 서 있어 어느 서류를 내는 자리인지 이름이 말하지 않았다. 여기서 내는 것은 계약 서류다(영업비 1차의 트리거 이름도 「계약서류 접수」).
       */
      { href: '/projects/new', label: '계약서류 접수', short: '접수', note: '접수하면 계약접수 칸으로' },
      /*
       * 서류 재발행 — 옛 양식으로 받은 스캔본을 최신 운영사 양식으로 다시 뽑는다.
       * 한백만 쓰던 자리였는데(옛 /admin/reissue) 협력사도 쓰게 열었다(한백 2026-08-28).
       * 접수 밑에 둔다 — 낼 서류를 만드는 일이라 같은 묶음이다.
       */
      { href: '/reissue', label: '서류 재발행', short: '재발행', note: '옛 양식 스캔본을 최신 양식으로' },
      /*
       * PDF 분류·분할 — 스캐너가 통째로 뱉은 묶음을 종류별로 가른다 (한백 지시 2026-08-29).
       * 접수 묶음에 둔다: 낼 서류를 손질하는 일이라 재발행과 같은 자리다.
       */
      { href: '/split', label: 'PDF 분류·분할', short: '분할', note: '스캔 묶음을 종류별로' },
      /* 찍은 사진을 스캔본으로 (한백 지시 2026-08-31) — 접수에서 반려당한 사진을 고치는 자리다 */
      { href: '/scan', label: '사진 → 스캔본', short: '스캔', note: '찍은 사진을 반듯하게' },
    ],
  },
  {
    label: '진행',
    items: [
      // 수주 현황은 위 「현황」 묶음으로 옮겼다 (한백 지시 2026-08-27)
      /*
       * 계약과 시공을 페이지로 가른다 — 한 화면에 접으면 띠 높이가 반쪽이다 (한백 확인).
       *
       * 「계약」·「시공」이었다 — 이 묶음의 다른 이름들(협력사 지급관리·운영사 기성관리)처럼
       * 「관리」를 붙인다(한백 지시 2026-08-25). 계약·시공은 단계 이름이기도 해서
       * (보드의 칸·띠) 메뉴에 그대로 적으면 단계를 가리키는지 화면을 가리키는지 갈린다.
       * 좁은 사이드바에서 쓰는 짧은 이름(short)은 그대로 둔다 — 거기서는 자리가 없다.
       */
      /*
       * 실사관리 — 계약 앞의 일이라 맨 위다(한백 지시 2026-12-01 「진행 밑에 실사관리를 하나 페이지 두고 칸반」).
       * 실사가 계약 체결로 끝나면 「계약 접수하기」가 계약관리의 계약접수 칸으로 잇는다.
       * 건수는 그 계정의 차례인 실사다 — 한백은 시공팀을 배정할 요청(2026-12-02), 협력사는 제 쪽 차례(2026-12-07 「내 차례 수」 —
       * 영업사: 재실사 협의 · 계약 체결 알리기 · 계약 접수하기, 시공팀: 일정 잡기 · 결과 올리기, lib/site-survey surveyTodoOf).
       */
      { href: '/site-surveys', label: '실사관리', short: '실사관리', todoGroup: '실사' },
      { href: '/projects', label: '계약관리', short: '계약', todoGroup: '계약' },
      { href: '/construction', label: '시공관리', short: '시공', todoGroup: '시공' },
    ],
  },
  /*
   * 조회·자료(자료실·이력 조회)는 상단 바(TopBar)에 있다 —
   * 흐름(진행·접수·정산)과 참고 도구를 한 기둥에 섞으면 매일 누르는 것이 묻힌다.
   */
  {
    /*
     * 정산은 한백만 보는 묶음이었다. 지급 내역만 협력사에게도 연다 —
     * 자기가 언제 얼마 받는지는 물어보지 않고도 알아야 한다.
     * 기성(운영사에게서 받는 돈)과 지급 관리(전체)는 한백만 본다.
     */
    label: '정산',
    items: [
      /*
       * 「지급 내역」을 걷었다 (한백 2026-08-28) — 거래명세서와 같은 원장을 각자 읽어
       * 두 화면이 같은 줄을 다른 말로 불렀다(한쪽은 「나간 돈」, 한쪽은 「확정 누락」).
       * 월별 그래프는 거래명세서 맨 위로 올렸다.
       */
      // 협력사도 연다(한백 확인) — 자기가 받을 지급의 회차·금액·지급시기를 본다
      { href: '/payouts', label: '협력사 지급관리', short: '지급', payOnly: true },
      /*
       * 거래명세서를 지급관리 바로 밑에 둔다 (한백 요청 2026-08-24) — 지급관리에서 만든
       * 배치가 여기서 명세서 한 장이 된다. 사이에 운영사 기성관리(받는 쪽)가 끼면
       * 협력사에게 주는 한 흐름이 두 동으로 갈린다.
       *
       * 배치를 만들고 보관하는 작업대다 — 협력사도 자기 배치(최종 확인분)를 여기서 본다.
       */
      { href: '/statements', label: '협력사 거래명세서', short: '명세', todoGroup: '지급', payOnly: true },
      {
        href: '/receivables',
        label: '운영사 기성관리',
        short: '기성',
        hanbaekOnly: true,
        todoGroup: '기성',
      },
    ],
  },
  {
    // 협력사가 자기 사업자등록증·정산 계좌를 적는 자리 — 한백의 「계정설정」은 기준·계정 묶음에 있다
    label: '설정',
    partnerOnly: true,
    items: [
      // 「협력사 정보」였다 — 보는 사람이 곧 그 협력사라 3인칭이 어색했고, 기준·계정 묶음의
      // 「협력사 정보」(한백이 전 업체를 보는 화면)와 이름이 겹쳤다 (한백 확인 2026-08-24)
      { href: '/settings', label: '사업자 정보', short: '정보', note: '정산 계좌 · 사업자등록증' },
    ],
  },
  /*
   * 「서류」 묶음(서류 문구 수정 하나뿐)은 2026-12-02 사이드바에서 뺐다 — 한백 「사이드바에서 서류 문구 수정 기능 제거해줘」.
   * 화면(/admin/retouch) · 라우트는 그대로라 관리자가 주소로 연다. 다시 세우지 않는다.
   */
  {
    /*
     * 기준 · 계정 — 기준값과 계정. 묶음은 한백의 눈에게 열어 두고 항목마다 다시 가른다.
     *
     * ★이름이 「관리」였다 (한백 확인 2026-08-24).★ 바로 위 정산 묶음에 「협력사
     * 지급관리」·「운영사 기성관리」가 있어서 같은 말이 한 사이드바에서 두 뜻으로 쓰였다 —
     * 항목의 관리는 매일 하는 일이고 이 묶음은 어쩌다 만지는 기준값이다. 그래서
     * 「관리」로 끝나는 화면을 찾으러 이 묶음을 열면 거기엔 없었다.
     * 열람 전용(재무팀)에게 남는 것은 단가표와 협력사 정보다 — 둘 다 읽기다. 계정설정만
     * 주소부터 막혀 있다(app/(console)/(admin)/admin/(write)/layout.tsx).
     * 자료실 관리는 상단 바의 자료실 옆으로 옮겼다 — 보는 자리 옆이 올리는 자리다.
     */
    label: '기준 · 계정',
    hanbaekOnly: true,
    items: [
      // 정산 묶음에서 옮겼다(한백 확인) — 매일 도는 흐름이 아니라 어쩌다 만지는 기준값이다
      { href: '/pricing', label: '단가표', short: '단가' },
      /*
       * 계정설정(/admin/accounts)에서 뗐다(한백 확인) — 지급 전마다 보는 값이라 계정 등록과 결이 다르다.
       * 열람 전용도 본다(한백 지시 2026-08-25) — 재무팀이 지급 전에 확인하는 통장사본·
       * 사업자등록증이 여기 있다. 고치는 단추는 화면이 걷는다(PartnerDetailsSection canWrite).
       */
      { href: '/admin/partners', label: '협력사 정보', short: '협력', hanbaekOnly: true },
      { href: '/admin/accounts', label: '계정설정', short: '계정', adminOnly: true },
      /*
       * 디자인 기준(/design)은 메뉴에 없다 — 화면을 만드는 사람의 도구라서
       * 주소를 아는 사람만 연다(한백 확인 2026-08-20). 페이지 자체는 (admin) 그룹에
       * 그대로 있고, 부품(components/ui.tsx)의 정본 역할도 그대로다.
       */
    ],
  },
];

/**
 * 태양광 사업의 사이드바(2026-11-03 시작) — AI에이전트(관리자 · 11-04) · 영업지원(부지 검토 — 첫 화면 · 제안서 생성) · 진행(실사관리 · 계약관리 · 시공관리 — 12-07) ·
 * 분석(발전시간 검토 · 사업성 검토 — 12-15) · 자료, 사업과 상관없는 기준 · 계정(협력사 정보 · 계정설정).
 * 사이드바는 앞머리가 맞으면 고른 것으로 칠하므로(pathname.startsWith) 태양광 메뉴는 서로의 앞머리가 되지 않게 둔다 —
 * 그래서 /solar 자체는 메뉴가 아니고 첫 화면으로 보낸다.
 * 공지 · 알림은 상단 바(TopBar)라 두 사업이 같이 쓴다. 전기차의 접수 · 정산 · 단가표는 전기차의 일이라 여기 없다.
 * 태양광은 한백과 태양광 참여를 켠 협력사가 본다(2026-11-03 에코일렉 — 문은 (console)/solar/layout). 협력사에게는 부지 검토 · 진행 · 자료만 선다.
 */
const SOLAR_GROUPS: Group[] = [
  {
    /*
     * AI에이전트 — 태양광의 AI 담당의 팀(팀장 전략·기획 · 실무자 사업자 담당 셋 · 정산)과 대화 (한백 지시 2026-11-04 「태양광도 AI 에이전트
     * 붙여줘. 운영사 담당자가 아니라 사업자 담당자 … 나머지는 동일하게」). 전기차처럼 맨 위 · 관리자만이다.
     */
    label: 'AI에이전트',
    adminOnly: true,
    items: [
      { href: '/solar/agents', label: '팀 현황', short: 'AI', note: '전략 · 사업자별 · 정산', adminOnly: true },
    ],
  },
  {
    /*
     * 영업지원 — 현장이 되기 전에 영업이 쓰는 도구(한백 2026-12-09 「사이드바에서 부지검토 제안서 생성은 영업지원으로 따로 나눠줘」).
     * 상담 접수도 부지 검토에서 한다(같은 날 「상담접수 하는 것도 부지검토로 넘겨서」 — 결과의 「상담 접수」 · components/solar/QuickAdd).
     * 태양광 참여 협력사도 본다 — 태양광 구역의 문은 (console)/solar/layout(seesSolar)이다. 협력사에게는 부지 검토 하나다.
     */
    label: '영업지원',
    items: [
      { href: '/solar/check', label: '부지 검토', short: '부지', note: '검토하고 상담 접수' },
      // 사업자 틀로 짓는 제안서 — 한백의 눈만(사업자 자료 · 타이런트 업무협약서 3조). 한백 2026-11-07 「사이드바에 제안서 생성 이라는 기능으로」
      { href: '/solar/proposals', label: '제안서 생성', short: '제안', hanbaekOnly: true },
    ],
  },
  {
    label: '진행',
    items: [
      /*
       * 현장의 진행 — 실사 · 시공 두 보드(한백 지시 2026-12-07 「실사관리 / 계약관리 / 시공관리로 나눠줘」 → 2026-12-16 계약관리를 실사관리에
       * 합쳤다 — 사용자 「실사관리 페이지를 사실상 파이프라인 관리로 보고싶어」: 계약 체결이 영업의 끝이다 · /solar/contracts 는 실사관리로 보낸다).
       * 그전의 한 보드 「현장관리」(/solar/sites)는 첫 보드로 넘긴다 — 현장 한 곳은 그대로 /solar/sites/[id] 다.
       */
      { href: '/solar/surveys', label: '실사관리', short: '실사' },
      { href: '/solar/construction', label: '시공관리', short: '시공' },
    ],
  },
  {
    /*
     * 분석 — 한백 안에서 재는 도구(2026-12-15 사용자 「사이드바에서 발전시간 검토 사업성 검토는 따로 구분해줘, 이건 영업지원이 아니야」 —
     * 처음엔 영업지원의 제안서 생성 밑이었다). 회사 설계 기준 · 단가 · 수익을 재는 셈이라 묶음째 한백의 눈만이다.
     * 자리는 진행 밑이다 — 영업지원 → 진행은 한 흐름(부지 검토의 상담 접수가 실사관리의 첫 칸)이라 그 사이에 끼우지 않는다.
     */
    label: '분석',
    hanbaekOnly: true,
    items: [
      // 발전시간 · 3.6h 설계안 · 모듈 배치 · 매입 평가 — 한백 신재생사업처 기획서 v3.0(2026-12-14)
      { href: '/solar/yield', label: '발전시간 검토', short: '발전', note: '3.6h 설계안 · 배치 · 매입 평가', hanbaekOnly: true },
      // 지도에서 부지 → 배치 · 음영 → 발전량 · 매출 → 투자비 · 운영비 → IRR(2026-12-15 「hanbaek-solar-map.zip 이것도 사이드바에 기능으로」 —
      // 신재생사업처 사내 프로토타입)
      { href: '/solar/feasibility', label: '사업성 검토', short: '사업성', note: '배치 · 음영 · 투자비 · IRR', hanbaekOnly: true },
    ],
  },
  {
    /*
     * 자료실 — 태양광을 보는 계정 모두가 보고 받는다(올리기 · 빼기는 한백 관리자 — 화면 안에서). 한백 지시 2026-11-04
     * 「태양광사업관리 페이지에서도 자료실 · 제목은 그냥 자료실 · 왼쪽 사이드바에」. 전기차의 「운영사 자료실」은 상단 바의 도구다.
     */
    label: '자료',
    items: [{ href: '/solar/library', label: '자료실', short: '자료' }],
  },
  {
    label: '기준 · 계정',
    hanbaekOnly: true,
    items: [
      { href: '/admin/partners', label: '협력사 정보', short: '협력', hanbaekOnly: true },
      { href: '/admin/accounts', label: '계정설정', short: '계정', adminOnly: true },
    ],
  },
];

export default function ConsoleShell({
  org, role, solar = false, hidePay = false, actAs = null, lastBiz = 'ev', children,
}: {
  org: string | null;
  role: Role;
  /** 정산 안 보기(users.hide_pay) — 정산 메뉴(정산 현황 · 지급관리 · 거래명세서)를 걷는다 */
  hidePay?: boolean;
  /** 태양광을 보는가(lib/biz seesSolar) — 한백 · 태양광 참여 협력사. 아니면 사업 전환이 없고 틀은 늘 전기차다 */
  solar?: boolean;
  /** 대행 중이면 그 계정 이름 — 관리자가 협력사의 눈으로 보고 있다 */
  actAs?: { name: string } | null;
  /** 마지막에 있던 사업 — 같이 쓰는 화면(공지 · 알림 …)의 틀을 이것으로 그린다(lib/biz) */
  lastBiz?: Biz;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  /*
   * 사업 — 주소로 정한다(/solar 아래가 태양광). 같이 쓰는 화면은 마지막에 있던 사업 그대로. 사업이 정해지는
   * 화면에 들어서면 그것이 마지막 사업이 되고, 쿠키에 적어 다음 첫 그림(서버)도 맞춘다.
   */
  const [last, setLast] = useState<Biz>(lastBiz);
  // 태양광을 안 보는 계정은 늘 전기차 — 끈 뒤에 남은 쿠키(hb-biz=solar)로 공지 화면의 틀이 귤색이 되지 않게
  const biz = solar ? bizOf(pathname, last) : 'ev';
  const frame = BIZ_FRAME[biz];
  useEffect(() => {
    if (isShared(pathname)) return;
    const now = bizOf(pathname);
    setLast(now);
    document.cookie = `${BIZ_COOKIE}=${now}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  }, [pathname]);
  /*
   * 사업 색은 아래 뿌리 상자의 data-biz 가 고른다(globals.css 의 변수 — 첫 그림부터 맞다). <html> 에도 같이 단다:
   * body 로 나가 그리는 창(DatePicker)과 화면 끝을 넘겨 당길 때 보이는 바탕이 그 밖에 있다.
   */
  useEffect(() => {
    document.documentElement.dataset.biz = biz;
  }, [biz]);
  const [open, setOpen] = useState(true);
  const [ready, setReady] = useState(false);
  /**
   * 좁은 화면의 사이드바는 ★서랍★이다 (2026-08-27).
   *
   * 폰에서 사이드바가 늘 서 있으면 375px 중 184px 를 먹는다. 접어도 56px 짜리 아이콘 띠는
   * 무엇인지 알 수 없어 아무도 안 누른다. 그래서 좁은 화면에서는 아예 밖으로 밀어 두고
   * 상단 바의 단추로 연다 — 열리면 이름이 다 보이는 넓은 쪽으로 선다.
   * 접기 상태(open)는 넓은 화면의 것이고, 이 값은 좁은 화면의 것이다.
   */
  const [drawer, setDrawer] = useState(false);
  /** 사이드바가 이름을 보이는가 — 서랍으로 열렸으면 접힌 상태여도 보인다 */
  const expanded = open || drawer;

  // 접은 상태를 기억한다 — 좁은 화면에서 매번 다시 접게 만들면 안 쓴다
  useEffect(() => {
    setOpen(localStorage.getItem(COLLAPSE_KEY) !== '1');
    setReady(true);
  }, []);

  // 어디로 옮겨 가면 서랍은 닫힌다 — 열어 둔 채 본문이 바뀌면 무엇을 눌렀는지 안 보인다
  useEffect(() => setDrawer(false), [pathname]);

  /*
   * 업무별 할 일 건수 — 별도 「할 일」 메뉴를 두지 않고 실제 처리 화면 옆에 바로 단다
   * (한백 지시 2026-09-03). 계약은 계약관리, 시공은 시공관리, 지급은 거래명세서,
   * 기성은 기성관리, 실사(시공팀 지정 — 2026-12-02)는 실사관리에서 처리한다. 화면을 옮기면 다시 세어 방금 처리한 일이 남지 않게 한다.
   */
  const [todoCounts, setTodoCounts] = useState<Record<TodoGroup, number> | null>(null);
  useEffect(() => {
    let alive = true;
    void fetch('/api/todos')
      .then((r) => (r.ok ? (r.json() as Promise<{ items: Array<{ group: TodoGroup }> }>) : null))
      .then((d) => {
        if (!alive || !d) return;
        const counts: Record<TodoGroup, number> = { 실사: 0, 계약: 0, 시공: 0, 지급: 0, 기성: 0 };
        for (const item of d.items) {
          if (TODO_GROUPS.includes(item.group)) counts[item.group] += 1;
        }
        setTodoCounts(counts);
      })
      .catch(() => {
        /* 배지가 안 뜰 뿐 — 사이드바가 화면을 막으면 안 된다 */
      });
    return () => {
      alive = false;
    };
  }, [pathname]);
  /*
   * 공지 · 알림의 안 읽은 수는 상단 바가 센다 — 2026-11-04 그리로 올라갔다(TopBar 머리말).
   */

  useEffect(() => {
    if (ready) localStorage.setItem(COLLAPSE_KEY, open ? '0' : '1');
  }, [open, ready]);

  /*
   * ★묶음 머리를 누르면 그 묶음이 접힌다★ (2026-12-02 한백 「왼쪽 사이드바 내용이 너무 많아지고 있어서 UI나 폰트 개선이 필요해」).
   * 메뉴는 화면이 생길 때마다 는다(12-01 실사관리) — 1280×800 에서 관리자 13줄 · 협력사 14줄이 메뉴 칸을 넘었다. 줄을 낮춘 것(아래)은
   * 지금의 수를 넣는 일이고, 접기는 앞으로 늘 수를 받는 자리다: 어쩌다 쓰는 묶음(기준 · 계정 · 서류 손질)을 사람이 접어 둔다.
   * 처음에는 다 펼쳐 있다 — 저절로 접어 두면 메뉴가 사라진 것으로 읽힌다. 접은 묶음은 이 브라우저가 기억한다(사업마다 따로).
   * 접은 묶음의 할 일은 머리 옆에 합쳐 단다 — 접었다고 일이 안 보이면 안 된다. 지금 화면이 든 묶음을 접으면 머리가 사업 색이다.
   * 접힌 사이드바(56px)는 묶음 머리가 없으니 늘 다 보인다.
   */
  const [folded, setFolded] = useState<string[]>([]);
  useEffect(() => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(FOLD_KEY) ?? '[]');
      if (Array.isArray(v)) setFolded(v.filter((x): x is string => typeof x === 'string'));
    } catch {
      /* 못 읽으면 다 펼친 채로 — 사이드바가 화면을 막으면 안 된다 */
    }
  }, []);
  const toggleFold = (key: string) =>
    setFolded((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      try {
        localStorage.setItem(FOLD_KEY, JSON.stringify(next));
      } catch {
        /* 기억만 못 할 뿐 */
      }
      return next;
    });
  const isActive = (it: Item) => !it.external && pathname.startsWith(it.href) && it.href !== '/';

  /*
   * 묶음과 항목이 같은 판정을 쓴다 — 묶음만 열고 항목을 안 걸러 두면 빈 제목이 남는다.
   * 항목을 다 거른 묶음은 제목째 사라진다(아래 filter).
   */
  const allow = (x: {
    hanbaekOnly?: boolean; adminOnly?: boolean; writerOnly?: boolean; partnerOnly?: boolean; payOnly?: boolean;
  }) =>
    (!x.hanbaekOnly || isHanbaek(role))
    && (!x.adminOnly || role === 'admin')
    && (!x.writerOnly || canWrite(role))
    && (!x.partnerOnly || !isHanbaek(role))
    && (!x.payOnly || seesPay({ role, hidePay }));

  const groups = (biz === 'solar' ? SOLAR_GROUPS : GROUPS)
    .filter(allow)
    .map((g) => ({ ...g, items: g.items.filter(allow) }))
    .filter((g) => g.items.length > 0);

  return (
    <div data-biz={biz} className="min-h-screen bg-canvas text-slate-900">
      {/* 서랍을 덮은 바탕 — 밖을 누르면 닫힌다. 넓은 화면에는 서랍이 없으니 이것도 없다 */}
      {drawer && (
        <div
          className="fixed inset-0 z-[35] bg-slate-900/40 md:hidden"
          onClick={() => setDrawer(false)}
          aria-hidden
        />
      )}
      {/* 인쇄에서는 껍데기를 걷는다 — 거래명세서(/payments/statement)를 그대로 인쇄물로 쓴다 */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[184px] flex-col border-r border-slate-200 bg-white text-base transition-transform duration-150 print:hidden md:transition-[width] ${
          drawer ? 'translate-x-0' : '-translate-x-full'
        } md:translate-x-0 ${open ? 'md:w-[184px]' : 'md:w-[56px]'}`}
      >
        {/* 높이는 상단 바(h-12)와 같다 — 로고 줄과 사업 색 바가 한 줄에 선다(56px 였다) */}
        <div className={`flex h-12 shrink-0 items-center ${expanded ? 'gap-2 px-3' : 'justify-center'}`}>
          <Link href={BIZ_HOME[biz]} className="flex min-w-0 items-center gap-2">
            <Image src="/logo.png" alt="한백" width={24} height={24} className="flex-none" priority />
            {expanded && (
              <span className="min-w-0 leading-tight">
                <span className="block text-base font-bold text-slate-900">한백</span>
                <span className="block truncate text-tiny text-slate-500">{BIZ_TITLE[biz]}</span>
              </span>
            )}
          </Link>
        </div>
        {solar && <BizSwitch biz={biz} expanded={expanded} />}

        {/*
          공지 · 알림은 여기 없다 — ★상단 바 맨 왼쪽으로 올렸다★ (한백 지시 2026-11-04). 2026-09-04 부터 이 자리(묶음 밖
          맨 위)에 있었고, 지금 그 자리는 바로 위의 사업 전환이다.
        */}
        <nav aria-label="콘솔 메뉴" className="flex-1 overflow-y-auto px-2 py-2">
          {groups.map((g, gi) => {
            const key = `${biz}:${g.label}`;
            const shut = expanded && folded.includes(key);
            const holdsActive = g.items.some(isActive);
            const groupTodo = todoCounts
              ? g.items.reduce((n, it) => n + (it.todoGroup ? todoCounts[it.todoGroup] : 0), 0)
              : 0;
            const listId = `side-group-${gi}`;
            return (
            <div key={g.label} className={gi > 0 ? 'mt-2' : ''}>
              {expanded ? (
                /*
                 * 묶음 이름 — 12px · 굵게 · slate-500(2026-11-23 「묶음 이름 고른 메뉴만 수정해봐」 · 에코일렉 앱의 묶음 머리와 같은 짜임).
                 * 그전에는 10px · slate-400 · 넓은 자간이라 잘 안 읽혔다 — slate-400 은 흰 바탕 2.6:1 이라 글자에 쓰지 않는다(ui.tsx TEXT).
                 * 메뉴(13px · slate-700)보다 작고 옅게 둔다 — 묶음 이름이 메뉴보다 먼저 눈에 걸리면 누를 것처럼 읽힌다.
                 * 누르면 접힌다(위 folded) — 끝의 꺾쇠가 접힌 쪽(›)과 펼친 쪽(⌄)을 말한다. 펼친 묶음의 꺾쇠는 손을 얹거나 키로 왔을 때만
                 * 선다 — 여섯 머리에 늘 서 있으면 그것이 또 메뉴만큼 눈에 걸린다. 접힌 묶음은 늘 선다(다시 펼 자리를 말한다).
                 */
                <button
                  type="button"
                  onClick={() => toggleFold(key)}
                  aria-expanded={!shut}
                  aria-controls={listId}
                  title={shut ? `${g.label} 펼치기` : `${g.label} 접기`}
                  className={`group/head flex w-full items-center gap-1.5 rounded-ctl px-2 py-1 text-left text-small font-bold transition hover:bg-slate-50 hover:text-slate-800 ${
                    shut && holdsActive ? 'text-brand-800' : 'text-slate-500'
                  }`}
                >
                  <span className="truncate">{g.label}</span>
                  {shut && groupTodo > 0 && <Count n={groupTodo} tone="warn" what="할 일" max={999} />}
                  <svg
                    aria-hidden
                    viewBox="0 0 16 16"
                    className={`ml-auto h-3.5 w-3.5 flex-none transition ${
                      shut ? '-rotate-90' : 'opacity-0 group-hover/head:opacity-100 group-focus-visible/head:opacity-100'
                    }`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M4 6l4 4 4-4" />
                  </svg>
                </button>
              ) : (
                <div className="mx-2 mb-1.5 border-t border-slate-100" />
              )}
              {!shut && (
              <ul id={listId} className="flex flex-col gap-px">
                {g.items.map((it) => {
                  const active = isActive(it);
                  const todoCount = it.todoGroup && todoCounts ? todoCounts[it.todoGroup] : null;
                  return (
                    <li key={it.href}>
                      {/*
                        * ★줄은 29px · 글자는 보통 굵기(500)다★(2026-12-02 — 위 folded 와 같은 지시). 그전에는 모든 줄이 33px · 600 이라
                        * 열네 줄이 다 굵게 서서 빽빽해 보였고, 굵기로 고른 메뉴를 가를 수도 없었다. 이제 고른 메뉴만 600 이다(+ 사업 색 면 · 막대).
                        * 서랍(좁은 화면 — 손가락)은 줄을 그대로 높게 둔다(py-2).
                        */}
                      <Link
                        href={it.href}
                        target={it.external ? '_blank' : undefined}
                        rel={it.external ? 'noopener' : undefined}
                        title={expanded ? it.note : `${it.label}${it.note ? ` — ${it.note}` : ''}`}
                        aria-current={active ? 'page' : undefined}
                        className={`relative flex items-center rounded-ctl transition ${
                          expanded ? 'gap-2 px-2 py-2 md:py-1' : 'justify-center py-1.5'
                        } ${
                          active
                            ? `${frame.on} font-semibold`
                            : 'font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                      >
                        {/*
                          * 고른 메뉴의 왼쪽 막대 — 옅은 면만으로는 지나가는 줄(회색 면)과 잘 안 갈렸다(2026-11-23 · 에코일렉 앱의 고른 메뉴와
                          * 같은 짜임). 색은 위 막대와 같은 사업 색 채움이다(전기차 초록 · 태양광 귤색 — globals.css brand-fill). 글자가 아니라
                          * 귤색 대비는 상관없다. 접힌 사이드바에서도 선다.
                          */}
                        {active && (
                          <span aria-hidden className="absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-full bg-brand-fill" />
                        )}
                        {expanded ? (
                          <>
                            <span className="truncate">{it.label}</span>
                            {/*
                              * 실제 처리 화면별 할 일 건수 — 있을 때만 노랑으로 단다. 상단 바의 안 읽은 수와 같은 모양이고 크기만 한 단계 크다(ui.tsx Count size menu).
                              * ★0 은 달지 않는다★(2026-12-02 사용자 「응」 — 전체 UI 개선 #3). 회색 「0」이 메뉴마다 서서 수가 있는 줄을 가렸다 —
                              * 상단 바의 안 읽은 수처럼 없으면 비운다(Primer CounterLabel). 「세었고 없음」은 그 화면을 열면 「0건」이다.
                              * 줄 오른쪽이 비어 있어 정확한 수를 싣는다(max) — 할 일은 몇 건인지가 곧 일의 양이다.
                              */}
                            {todoCount !== null && todoCount > 0 && (
                              <Count n={todoCount} tone="warn" what="할 일" max={999} className="ml-auto" />
                            )}
                            {it.external && (
                              <span aria-hidden className="ml-auto text-tiny text-slate-300">
                                ↗
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="relative text-tiny font-bold">
                            {it.short}
                            {/* 접힌 채로도 있음은 보인다 — 숫자까지는 좁아서 못 싣는다 */}
                            {(todoCount ?? 0) > 0 && (
                              <span
                                aria-hidden
                                className="absolute -right-2 -top-1 h-1.5 w-1.5 rounded-full bg-amber-500"
                              />
                            )}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
              )}
            </div>
            );
          })}
        </nav>

        <div className={`flex shrink-0 gap-1 border-t border-slate-100 p-2 ${expanded ? 'items-center' : 'flex-col items-center'}`}>
          <AccountMenu org={org} role={role} expanded={expanded} pathname={pathname} />
          {/* 넓은 화면은 접고 펴는 것, 좁은 화면은 서랍을 닫는 것 — 하는 일이 달라 단추도 둘이다 */}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            title={open ? '사이드바 접기' : '사이드바 펼치기'}
            className="hidden flex-none rounded-ctl border border-slate-200 px-2 py-1.5 text-tiny font-bold text-slate-500 transition hover:border-slate-300 hover:text-slate-800 md:block"
          >
            {open ? '«' : '»'}
          </button>
          <button
            type="button"
            onClick={() => setDrawer(false)}
            className="flex-none rounded-ctl border border-slate-200 px-2 py-1.5 text-tiny font-bold text-slate-500 transition hover:border-slate-300 hover:text-slate-800 md:hidden"
          >
            닫기
          </button>
        </div>
      </aside>

      {/* 본문은 전체 폭을 쓴다 — 보드의 칸이 화면 밖으로 나가지 않게 */}
      <div
        data-console-shell
        className={`transition-[padding] duration-150 print:pl-0 ${open ? 'md:pl-[184px]' : 'md:pl-[56px]'}`}
        /*
         * 화면이 「위에 붙는 것」을 놓을 자리 — 껍데기만 아는 두 값을 물려준다.
         *
         * 붙박이(position: fixed)는 화면 기준이라 이 상자의 왼쪽 여백을 모른다. 그래서
         * 현장 상세의 고정 현장명 같은 것이 사이드바 밑으로 들어갔다. 위쪽도 같다 —
         * 상단 바 48px 아래이고, 대행 중이면 그 띠(py-1.5 + 12px 글줄 + 선 = 31px)만큼 더.
         * 값을 쓰는 쪽에서 세면 사이드바를 접거나 대행을 켤 때마다 어긋난다.
         */
        style={{
          '--console-left': open ? '184px' : '56px',
          '--console-top': actAs ? '79px' : '48px',
        } as CSSProperties}
      >
        <TopBar role={role} biz={biz} onMenu={() => setDrawer(true)} />
        {/*
          * 대행 띠 — 지금 눈이 내 것이 아님을 어느 화면에서든 보인다. 사이드바에 관리
          * 묶음이 사라지므로(눈이 협력사다) 돌아오는 길은 이 띠 하나뿐이다.
          */}
        {actAs && (
          <div className="sticky top-12 z-20 flex items-center gap-3 border-b border-amber-200 bg-amber-50 px-5 py-1.5 sm:px-7 print:hidden">
            <span className="text-small font-bold text-amber-900">
              {actAs.name} 계정으로 보는 중
            </span>
            <ActAsExit />
          </div>
        )}
        {/* 바닥글은 걷어냈다(한백 확인) — 내부 도구에 매 페이지 같은 문장과 선은 자리만 먹는다 */}
        <main className="px-5 pb-16 pt-8 sm:px-7 sm:pt-9">{children}</main>
      </div>
    </div>
  );
}

/** 계정 칸 펼침의 한 줄 */
const MENU_ITEM = 'block w-full rounded-ctl px-2 py-1.5 text-left text-small font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-slate-900';

/** 소속의 첫 글자 — 「(주)에코일렉」 → 「에」. 계정 칸 동그라미에 쓴다 */
function initialOf(name: string): string {
  const bare = name.replace(/\(주\)|㈜|주식회사|\(유\)|유한회사|[\s()[\]·]/g, '');
  return Array.from(bare)[0] ?? '?';
}

/**
 * 계정 칸 — 사이드바 맨 아래 한 칸(2026-11-23 한백 「사이드바 UI를 좀 바꿔줘, 에코일렉앱을 한 번 참고」 → 「맨아래, 묶음 이름
 * 고른 메뉴만 수정해봐」). 소속 첫 글자 동그라미 + 소속 + 구분, 누르면 위로 비밀번호 변경 · 로그아웃이 펼쳐진다 — 에코일렉 앱의
 * 계정 칸과 같은 짜임이다. 그전에는 소속 · 구분 글줄 밑에 「비밀번호 변경」 · 「로그아웃」 단추가 늘 서 있었다.
 *
 * 사람 이름은 적지 않는다 — 회사마다 계정이 하나라 늘 같은 이름이고, 알아야 하는 것은 「어느 회사 · 어떤 권한으로 보고 있나」다.
 * 소속이 없는 한백 계정(열람 전용)은 「한백」이다. 계정설정 · 사업자 정보는 펼침에 넣지 않는다 — 사이드바 묶음에 이미 있다.
 *
 * 비밀번호 변경은 ★대행 중에도 선다★ — 대행은 협력사의 화면을 그대로 보는 자리라, 걷었더니 한백이 「이 계정으로 보기」로 확인하다
 * 「비밀번호 변경 안뜨는데」(2026-11-23). 대행 중에 누르면 그 화면이 「대행 중에는 바꿀 수 없습니다」라고 말한다(라우트도 403).
 * 접힌 사이드바에서는 동그라미만 서고 펼침은 사이드바 밖으로 나온다.
 */
function AccountMenu({ org, role, expanded, pathname }: {
  org: string | null;
  role: Role;
  expanded: boolean;
  pathname: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // 어디로 옮겨 가면 닫힌다 — 비밀번호 변경을 누른 뒤 펼침이 남지 않게
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const name = org ?? '한백';
  const roleLabel = ROLE_LABEL[role];

  return (
    <div ref={box} className={`relative ${expanded ? 'min-w-0 flex-1' : ''}`}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`계정 — ${name} · ${roleLabel}`}
        title={expanded ? undefined : `${name} · ${roleLabel}`}
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center rounded-ctl text-left transition hover:bg-slate-50 ${open ? 'bg-slate-50' : ''} ${
          expanded ? 'w-full gap-2 px-1.5 py-1.5' : 'justify-center p-1'
        }`}
      >
        <span
          aria-hidden
          className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-brand-100 text-small font-black text-brand-800"
        >
          {initialOf(name)}
        </span>
        {expanded && (
          <>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-small font-bold text-slate-800">{name}</span>
              <span className="block truncate text-tiny font-semibold text-slate-500">{roleLabel}</span>
            </span>
            {/* 위아래 꺾쇠 — 누르면 펼쳐진다는 표시 */}
            <svg
              aria-hidden
              viewBox="0 0 16 16"
              className="h-4 w-4 flex-none text-slate-500"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 6l3-3 3 3M5 10l3 3 3-3" />
            </svg>
          </>
        )}
      </button>
      {open && (
        <div
          role="menu"
          aria-label="계정"
          className={`absolute bottom-full z-50 mb-1.5 rounded-box border border-slate-200 bg-white p-1.5 shadow-lg ${
            expanded ? 'inset-x-0' : 'left-0 w-40'
          }`}
        >
          <Link
            role="menuitem"
            href="/account/password"
            aria-current={pathname === '/account/password' ? 'page' : undefined}
            className={MENU_ITEM}
          >
            비밀번호 변경
          </Link>
          <form action="/api/auth/logout" method="post">
            <button role="menuitem" type="submit" className={MENU_ITEM}>
              로그아웃
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

/** 대행을 벗고 관리자로 — 다시 로그인이 아니라 쿠키의 asId 를 지우는 것뿐이다 */
function ActAsExit() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const res = await fetch('/api/admin/act-as', { method: 'DELETE' });
        if (res.ok) window.location.reload();
        else setBusy(false);
      }}
      className="ml-auto rounded-ctl border border-amber-300 bg-white px-2.5 py-1 text-tiny font-bold text-amber-900 transition hover:border-amber-400 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-500"
    >
      {busy ? '돌아가는 중…' : '관리자로 돌아가기'}
    </button>
  );
}

/**
 * 사업 전환(전기차 · 태양광) — ★로고와 사업 이름(「전기차사업관리」) 바로 밑★ (한백 지시 2026-11-04 「로고와 전기차사업관리
 * 라고 적혀져 있는 곳 바로 아래로」). 상단 바 맨 왼쪽에 있었다. 이름이 지금 사업을 말하고 바로 밑에서 바꾼다.
 *
 * 두 사업을 다 보는 계정에게만 선다 — 한백(관리자 · 열람 전용)과 태양광 참여를 켠 협력사(lib/biz seesSolar).
 * 나머지 협력사는 자기 사업 하나라 바꿀 것이 없다. 주소로 바꾼다(링크) — 사업은 주소가 정한다(lib/biz).
 * 색만으로 가르지 않는다: 고른 쪽은 채우고 안 고른 쪽은 옅은 바탕이며, aria-current 로도 말한다.
 * 접힌 사이드바(56px)에서는 두 칸을 위아래로 쌓는다 — 세 글자 둘이 나란히는 안 들어간다.
 *
 * ★칸마다 제 사업 색이다★ (한백 지시 2026-11-04 「토글버튼에 색 입혀줘」) — 칸에 data-biz 를 따로 달아 brand 가 그 칸의
 * 사업 색을 읽는다(/design 이 두 사업을 나란히 그리는 방법과 같다 — globals.css). 그래서 태양광 화면에서도 「전기차」 칸은
 * 그린이다. 고른 칸은 채운다(bg-brand-fill · text-brand-on-fill — 고른 칩 Choice 와 같은 짝이라 귤색 위 글자가 진하다),
 * 안 고른 칸은 그 색의 옅은 바탕 — 누르면 어느 색 틀로 가는지 미리 보인다. 회색 홈은 걷었다: 색 칸 둘을 회색 상자에
 * 넣으면 상자가 두 겹이다(화면 규칙 1).
 */
function BizSwitch({ biz, expanded }: { biz: Biz; expanded: boolean }) {
  return (
    <nav aria-label="사업" className={`mx-2 mb-1 flex shrink-0 gap-1 ${expanded ? '' : 'flex-col'}`}>
      {BIZES.map((b) => (
        <Link
          key={b}
          href={BIZ_HOME[b]}
          data-biz={b}
          aria-current={b === biz ? 'page' : undefined}
          className={`flex-1 whitespace-nowrap rounded-ctl py-1.5 text-center font-black transition ${
            expanded ? 'text-small' : 'text-tiny'
          } ${b === biz ? 'bg-brand-fill text-brand-on-fill' : 'bg-brand-50 text-brand-800 hover:bg-brand-100'}`}
        >
          {BIZ_LABEL[b]}
        </Link>
      ))}
    </nav>
  );
}
