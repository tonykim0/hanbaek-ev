/**
 * 디자인 기준 — 이 콘솔이 쓰는 색·활자·부품을 한 화면에 모아둔다.
 *
 * ★문서가 아니라 화면이다.★ 따로 적어 둔 문서는 코드와 어긋나는 순간 쓸모가 없어진다.
 * 이 페이지는 실제 클래스로 그려지므로, 토큰을 바꾸면 여기가 같이 바뀐다.
 *
 * ★그림을 그리지 않고 부품을 그린다.★
 * 예전에는 여기서 단추 클래스를 손으로 베껴 적었다. 그래서 이 페이지가 「단추는
 * bg-brand-600 px-3.5 py-2」라고 말하는 동안 코드에는 단추가 10 모양, 배지가 18 모양
 * 있었다 — 그림은 코드가 어긋난 줄 모른다. 지금은 components/ui.tsx 의 부품을 그대로
 * 불러다 그린다. 여기서 보이는 것이 화면에 나가는 것이다.
 *
 * 새 화면을 만들 때 여기서 고른다. 여기 없는 값이 필요하면 자리에서 클래스를 적지 말고
 * components/ui.tsx(모양) 와 tailwind.config.js(토큰) 에 먼저 추가한다.
 */
import {
  Alerts, Badge, Blank, Btn, Choice, Clear, Count, EditValue, Empty, Err, FIELD, FIELD_CELL, GroupHead, HR, Note, Saved, SectionHead, Segments, Tag, TEXT, Td, Th, Val,
  type Tone,
} from '@/components/ui';
import { BIZES, BIZ_FRAME, BIZ_LABEL } from '@/lib/biz';
import { ICONS } from '@/components/icons';

export const metadata = { title: '디자인 기준' };

/*
 * 클래스 이름은 통째로 적는다.
 * Tailwind 는 소스를 글자로 훑어서 쓰이는 클래스만 만든다 — `bg-brand-${n}` 처럼 이어붙이면
 * 그 클래스가 만들어지지 않아 색이 안 나온다.
 */
const BRAND: Array<[string, string]> = [
  ['50', 'bg-brand-50'], ['100', 'bg-brand-100'], ['200', 'bg-brand-200'],
  ['300', 'bg-brand-300'], ['400', 'bg-brand-400'], ['500', 'bg-brand-500'],
  ['600', 'bg-brand-600'], ['700', 'bg-brand-700'], ['800', 'bg-brand-800'],
  ['900', 'bg-brand-900'],
];
/* 상태 색 — 사업과 무관하다(두 사업이 같은 뜻 · 같은 색) */
const TONES: Array<[Tone, string, string]> = [
  ['ok', '통과', '진행 · 확인'],
  ['warn', '확인 필요', '사람이 봐야 하는 것'],
  ['stop', '반려', '막는 것 · 틀린 것'],
  ['stage', '계약', '계약 단계'],
  ['hold', '계약중단', '멈춤 — 색이 아니라 무게'],
  ['mute', '대기', '그 밖의 전부'],
];
const SLATE_USE: Array<[string, string, string]> = [
  ['slate-900', 'bg-slate-900', '제목·값 (가장 진한 글자)'],
  ['slate-800', 'bg-slate-800', '본문 강조'],
  ['slate-700', 'bg-slate-700', '표 안의 값'],
  ['slate-600', 'bg-slate-600', '보조 값'],
  ['slate-500', 'bg-slate-500', '곁글 — 글자의 가장 옅은 색 (TEXT.meta)'],
  ['slate-400', 'bg-slate-400', '글자에 안 쓴다 — 흰 바탕 2.6:1, 비활성 단추·자리 표시만'],
  ['slate-300', 'bg-slate-300', '빈 값 (—)'],
  ['slate-200', 'bg-slate-200', '경계선'],
  ['slate-100', 'bg-slate-100', '표 구분선·연한 배경'],
  ['slate-50', 'bg-slate-50', '표 머리글 배경'],
];
const TYPE: Array<[string, string, string]> = [
  ['text-h1', '24px', '화면에서 가장 큰 숫자·현장명'],
  ['text-h2', '18px', '화면 제목'],
  ['text-h3', '16px', '구역 제목'],
  ['text-lead', '14px', '카드 표제 · 하는 일 단추 · 목록 행 제목'],
  ['text-base', '13px', '본문 · 표 안의 값 · 입력칸'],
  ['text-small', '12px', '보조 설명 · 보조 단추 · 좁은 표 칸'],
  ['text-tiny', '11px', '라벨 · 표 머리 · 실패 문구 · 꼬리표 · 단위 — 가장 작은 글자'],
];

/* 빈 값 네 가지 — 무엇이 없는지가 아니라 「왜 없는지」로 갈린다 */
const EMPTY_KINDS: Array<[React.ReactNode, string, string]> = [
  [<Empty key="m" kind="miss" />, '넣어야 하는데 안 넣음', '영업사 이름 · 단가 케이스 — 노랑이라 눈에 걸린다'],
  [<Empty key="w" kind="wait" />, '아직 올 때가 아님', '기후부 대기번호 — 접수 뒤에 오는 값'],
  [<Empty key="n" kind="na" />, '이 현장에는 규칙상 없음', '자체투자의 대기번호 · 기설치 조사'],
  [<span key="z" className="font-bold text-slate-800">0건</span>, '세었고 없음', '「아직 없습니다」라고 적지 않는다 — 0건이 그 말이다'],
];

export default function DesignPage() {
  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="text-h1 font-black text-slate-900">디자인 기준</h1>
        <p className="mt-1.5 text-base text-slate-500">
          새 화면은 여기서 고른 것으로만 만듭니다. 없는 값이 필요하면 먼저 여기에 추가합니다.
        </p>
      </header>

      {/*
        사업 색 — 2026-11-04 한백 「태양광 페이지에서 버튼이 초록색」. 두 사업을 나란히 그린다: 상자마다 data-biz 를 달면
        globals.css 의 변수가 그 사업 값으로 바뀐다(화면에서 껍데기가 하는 일과 같다). 부품은 같은 것이고 색만 갈린다.
      */}
      <Section title="색" note="사업 색은 조작(단추 · 고른 것 · 초점 · 링크)에, 상태 색은 뜻에 — 상태 색은 두 사업이 같다">
        <div className="grid gap-3 lg:grid-cols-2">
          {BIZES.map((b) => (
            <div key={b} data-biz={b} className="rounded-box bg-canvas p-4">
              <GroupHead title={`${BIZ_LABEL[b]} · 사업 색`} meta={b === 'ev' ? '한백 로고 그린' : '귤색 — 상단 바 = 채움(fill)'} />
              <div className="mt-2.5 grid grid-cols-10 gap-1">
                {BRAND.map(([n, cls]) => (
                  <div key={n}>
                    <div className={`h-9 rounded-tag ${cls}`} />
                    <p className="mt-0.5 text-tiny font-bold tabular-nums text-slate-500">{n}</p>
                  </div>
                ))}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="rounded-ctl bg-brand-fill px-2.5 py-1 text-small font-bold text-brand-on-fill">fill · on-fill</span>
                <span className="rounded-ctl bg-brand-fill-hover px-2.5 py-1 text-small font-bold text-brand-on-fill">fill-hover</span>
                <span className="text-small font-bold text-brand-700 underline decoration-brand-200 underline-offset-2">글자 · 700</span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3">
                <Btn>하는 일</Btn>
                <Btn kind="side">다른 길</Btn>
                <Btn kind="quiet">고치기</Btn>
                <Choice on>고른 칩</Choice>
                <Choice on={false}>안 고른 칩</Choice>
                <Choice on={false} disabled>
                  못 고르는 칩 <span className="font-normal">· 까닭</span>
                </Choice>
                <input placeholder="입력칸 — 초점이 사업 색" className={`${FIELD} max-w-[200px]`} />
              </div>
            </div>
          ))}
        </div>
        <ul className="mt-3 flex flex-col gap-1 text-tiny text-slate-500">
          <li>· <b className="text-slate-700">사업 색(brand)</b> — 전기차 한백 그린 · 태양광 귤색. 껍데기가 단 data-biz 로 고른다(globals.css 의 변수). 상단 바 · 사이드바의 고른 메뉴도 같은 계열이다</li>
          <li>· 채운 자리는 <b className="text-slate-700">fill · on-fill</b> 짝 — 귤색은 밝아 흰 글자가 안 읽힌다(대비 2.3). 태양광의 채운 단추는 진한 글자(7.8)다. <b className="text-slate-700">bg-brand-600 text-white</b> 를 적지 않는다</li>
          <li>· <b className="text-slate-700">brand-600~900</b> 은 흰 바탕의 글자 — 두 사업 다 4.5 이상 · <b className="text-slate-700">brand-50~200</b> 은 고른 카드 · hover 의 연한 바탕</li>
          <li>· <b className="text-slate-700">상태 색은 사업과 무관하다</b> — 초록(ok, 진행·확인) · 빨강(막는 것) · 노랑(봐야 하는 것) · 하늘(계약 단계) · 회색(그 밖의 전부).
            「통과」가 사업마다 다른 색이면 뜻이 갈린다. 여섯 번째 색을 쓰고 싶으면 뜻이 겹치는 것이다</li>
        </ul>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          {TONES.map(([tone, label, use]) => (
            <span key={tone} className="inline-flex items-center gap-1.5">
              <Badge tone={tone}>{label}</Badge>
              <span className={TEXT.meta}>{use}</span>
            </span>
          ))}
        </div>

        <div className="mt-4 grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {SLATE_USE.map(([name, cls, use]) => (
            <div key={name} className="flex items-center gap-2 border-b border-slate-100 py-1.5">
              <span className={`h-4 w-4 shrink-0 rounded-tag border border-slate-200 ${cls}`} />
              <code className="w-20 shrink-0 text-tiny font-bold text-slate-600">{name}</code>
              <span className="text-tiny text-slate-500">{use}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="활자" note="Pretendard 하나만 쓴다. 일곱 단계 밖으로 나가지 않는다">
        <div className="flex flex-col divide-y divide-slate-100">
          {TYPE.map(([cls, px, use]) => (
            <div key={cls} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2.5">
              <code className="w-24 shrink-0 text-tiny font-bold text-brand-700">{cls}</code>
              <span className="w-12 shrink-0 text-tiny tabular-nums text-slate-500">{px}</span>
              <span className={`${cls} font-bold text-slate-800`}>한백 신재생사업관리 0123</span>
              <span className="ml-auto text-tiny text-slate-500">{use}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-tiny text-slate-500">
          굵기는 <b className="text-slate-700">font-black</b>(제목·숫자) ·{' '}
          <b className="text-slate-700">font-bold</b>(라벨·값) · 보통 셋만 쓴다. 숫자는{' '}
          <b className="text-slate-700">tabular-nums</b> 로 폭을 고정한다.
        </p>
      </Section>

      {/*
        글자 역할 — 크기·굵기·색 한 벌(ui TEXT · GroupHead, 2026-10-07). 활자 단계만으로는 모양이 갈렸다:
        글자 조합 148가지, 「작은 회색 라벨」만 27가지였다. 자리에서 조합하지 말고 이 역할을 쓴다.
      */}
      <Section title="글자 역할" note="크기·굵기·색을 역할로 묶는다 — 자리에서 조합하지 않는다">
        <div className="flex flex-col divide-y divide-slate-100">
          {([
            ['section', '구역 제목', '서류 · 기설치 조사 · 진행현황 및 메모'],
            ['group', '묶음 제목', '필수 · 조건부 · 이력 조회 · 서류 · 대조'],
            ['label', '칸 이름', '지금 서 있는 수 · 직인'],
            ['body', '본문·값', '엑셀 16기 · 증빙 16기'],
            ['meta', '곁글 — 가장 옅은 글자', '2/5 · 10-07 14:22 대조 · 해당되는 현장만'],
          ] as const).map(([key, use, sample]) => (
            <div key={key} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2.5">
              <code className="w-24 shrink-0 text-tiny font-bold text-brand-700">TEXT.{key}</code>
              <span className={TEXT[key]}>{sample}</span>
              <span className={`ml-auto ${TEXT.meta}`}>{use}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-3">
          <SectionHead title="할 일" action={<Btn kind="quiet" size="sm">추가</Btn>} meta="열린 2건" />
          <SectionHead step={1} title="전략·기획"><Tag>팀장</Tag></SectionHead>
          <SectionHead step={2} title="실사" fold={{ open: false }}><Tag tone="warn">지붕 보수 필요</Tag></SectionHead>
          <GroupHead title="조건부" meta="1/3 · 해당되는 현장만" />
          <GroupHead step={2} title="서류 · 대조" action={<Btn kind="side" size="sm">다시 대조</Btn>} meta="10-07 14:22 대조"><Tag tone="warn">짚을 것 2</Tag></GroupHead>
        </div>
      </Section>

      <Section title="모서리와 간격" note="동글면 상태, 각지면 누르는 것. 네 단계 밖으로 나가지 않는다">
        <div className="flex flex-wrap gap-3">
          {[['rounded-tag', '4px', '꼬리표 (셈)'], ['rounded-ctl', '8px', '누르는 것·입력칸'], ['rounded-box', '12px', '카드 안의 표·띠'], ['rounded-panel', '16px', '화면 단위 상자'], ['rounded-full', '동글', '상태 배지 (못 누름)']].map(
            ([cls, px, use]) => (
              <div key={cls} className="w-[190px]">
                <div className={`flex h-16 items-center justify-center border border-slate-200 bg-slate-50 ${cls}`}>
                  <code className="text-tiny font-bold text-slate-500">{cls}</code>
                </div>
                <p className="mt-1 text-tiny text-slate-500">{px} · {use}</p>
              </div>
            )
          )}
        </div>
        <p className="mt-3 text-tiny text-slate-500">
          안쪽 여백은 <b className="text-slate-700">p-2.5</b>(카드) ·{' '}
          <b className="text-slate-700">p-4</b>(패널) · <b className="text-slate-700">p-5/6</b>(화면 상자),
          사이 간격은 <b className="text-slate-700">gap-2</b> ·{' '}
          <b className="text-slate-700">gap-4</b> · <b className="text-slate-700">gap-7</b>(구역 사이).
        </p>
      </Section>

      <Section title="부품" note="여기 보이는 것이 components/ui.tsx 다. 자리에서 클래스를 적지 않는다">
        <div className="flex flex-col gap-5">
          <Part label="단추">
            <Btn>하는 일</Btn>
            <Btn kind="side">다른 길</Btn>
            <Btn kind="warn">누락 서류 4건 보완요청</Btn>
            <Btn kind="stop">반려 확정</Btn>
            <Btn kind="quiet">고치기</Btn>
            <Btn kind="undo">확인 취소</Btn>
            <Btn disabled>단가 미지정 — 확인 불가</Btn>
            <Btn busy busyLabel="저장 중…">저장</Btn>
          </Part>

          <Part label="좁은 자리">
            <Btn size="sm">올리기</Btn>
            <Btn size="sm" kind="side">닫기</Btn>
            <Btn size="sm" kind="warn">보완요청</Btn>
            <Btn size="sm" kind="stop">반려 확정</Btn>
            <Btn size="sm" kind="quiet">입력</Btn>
            <Btn size="sm" kind="undo">삭제</Btn>
            <span className="text-tiny text-slate-500">표·카드 안 — 크기는 이 둘뿐이다</span>
          </Part>

          <Part label="배지">
            <Badge tone="stage">계약</Badge>
            <Badge tone="ok">시공</Badge>
            <Badge tone="warn">청구 가능</Badge>
            {/* 멈춤은 색이 아니라 무게로 말한다 — 어느 단계도 아니기 때문이다 */}
            <Badge tone="hold">계약중단</Badge>
            <span className="text-tiny text-slate-500">한 건에 하나 — 지금 있는 자리</span>
          </Part>

          <Part label="큰 배지">
            <Badge tone="stage" size="lg">계약검토</Badge>
            <span className="text-tiny text-slate-500">
              그 화면에서 제일 먼저 읽는 자리 하나에만 — 지금은 현장 상세 머리말의 단계뿐이다
            </span>
          </Part>

          <Part label="꼬리표">
            <Tag tone="stop">반려 2</Tag>
            <Tag tone="warn">확인 필요</Tag>
            <Tag tone="mute">단가 미지정</Tag>
            <span className="text-tiny text-slate-500">여럿이 붙는다 — 그 안에서 세어진 것</span>
          </Part>

          <Part label="꼬리표 · 값">
            <span className="inline-flex items-center gap-2 text-base text-slate-800">
              <span className={TEXT.label}>임대인 구분</span>
              <Tag size="value" tone="warn">비영리법인</Tag>
            </span>
            <span className="inline-flex items-center gap-2 text-base text-slate-800">
              <span className={TEXT.label}>집합건물</span>
              <Tag size="value">아님</Tag>
            </span>
            <span className="inline-flex items-center gap-2 text-base text-slate-800">
              <Tag size="value" tone="stop">있음</Tag>
              옥탑 무단 증축
            </span>
            <span className="text-tiny text-slate-500">꼬리표가 곧 값인 자리(size value · 13px — 값 글자와 같다) — 통과는 회색, 걸리는 답만 색</span>
          </Part>

          {/* 메뉴 이름 바로 뒤의 건수 — 사이드바 할 일 · 상단 바 안 읽은 공지 · 알림이 이 하나다(2026-11-10) */}
          <Part label="수">
            <span className="inline-flex items-center gap-2 text-base font-semibold text-slate-600">
              계약관리 <Count n={3} tone="warn" what="할 일" />
            </span>
            {BIZES.map((b) => (
              <span
                key={b}
                data-biz={b}
                className={`inline-flex items-center gap-1.5 rounded-ctl px-2.5 py-1.5 text-base font-bold ${BIZ_FRAME[b].bar} ${BIZ_FRAME[b].ink}`}
              >
                알림 <Count n={b === 'ev' ? 7 : 128} tone="bar" size="bar" what="안 읽음" />
              </span>
            ))}
            <span className={TEXT.meta}>이름 바로 뒤 같은 줄 — 할 일은 0건도 서고, 안 읽음은 0 을 그리지 않는다 · 셋째 자리부터 99+</span>
          </Part>

          <Part label="고르는 칩">
            <Choice on>플러그링크</Choice>
            <Choice on={false}>SK일렉링크</Choice>
            <span className="text-tiny text-slate-500">
              여럿 중에 켜고 끄는 것(필터 · 다중 선택) — 고른 것은 사업 색으로 채운 한 모양이다
            </span>
          </Part>

          <Part label="되돌리기">
            <Clear />
            <span className="text-tiny text-slate-500">거는 자리 곁에 — 걸린 조건이 있을 때만 그린다</span>
          </Part>

          <Part label="값">
            <Val value="플러그링크" />
            <Val value={null} when="miss" />
            <Val value={null} when="wait" />
            <span className="text-tiny text-slate-500">
              값이 있으면 값, 없으면 그 없음의 종류를 보여준다 — 빈 자리를 지우지 않는다
            </span>
          </Part>

          <Part label="눌러 고치는 값">
            <EditValue label="운영사"><Val value="플러그링크" /></EditValue>
            <EditValue label="사업연도" empty><Empty kind="miss" /></EditValue>
            <span className="text-tiny text-slate-500">
              고칠 수 있는 사람에게만 — 손을 얹으면 옅은 바탕과 연필, 비었으면 연필이 늘 선다. 「수정」 칩을 따로 달지 않는다
            </span>
          </Part>

          <Part label="입력칸">
            <input placeholder="비어 있음" className={`${FIELD} w-[180px]`} />
            <input defaultValue="채워진 값" className={`${FIELD} w-[180px]`} />
            <input defaultValue="1,250,000" className={`${FIELD_CELL} w-[110px]`} />
            <span className="text-tiny text-slate-500">좁은 칸은 표 안에서만</span>
          </Part>

          <Part label="띠">
            <Note tone="stop" className="w-full">막는 것 — 무엇이 왜 안 되는지 적는다</Note>
            <Note tone="warn" className="w-full">확인할 것 — 저장을 막지는 않는다</Note>
            <Note tone="ok" className="w-full">끝난 것 — 언제 누가 했는지 적는다</Note>
          </Part>

          <Part label="알림 상자">
            <div className="flex w-full flex-col gap-2">
              <Alerts
                tone="stop"
                title="접수를 막는 것 2건"
                /* 이 화면은 서버에서 그린다 — 함수(onClick)를 못 넘기니 누르는 줄 없이 모양만 */
                items={[{ text: '현장명을 입력하세요.' }, { text: '수전 방식을 선택하세요.' }]}
              />
              <Alerts tone="warn" title="확인할 것 1건" items={[{ text: '필수 서류 2건 미첨부: 계약서, 회의록' }]} />
            </div>
          </Part>

          <Part label="누른 뒤">
            <Err>고치지 못했습니다.</Err>
            <Saved />
            <span className="text-tiny text-slate-500">누른 단추 옆에 붙인다. 화면 위에 모아 두지 않는다</span>
          </Part>

          <Part label="빈 목록">
            <Blank>조건에 맞는 현장 0건</Blank>
          </Part>

          <Part label="나누는 선">
            <div className="w-full">
              <p className="pb-2 text-base text-slate-600">카드 안에서 층을 나누는 가장 약한 수단</p>
              <HR />
              <p className="pt-2 text-tiny text-slate-500">
                여백 → 얇은 선(HR) → 배경색 → 테두리. 테두리는 마지막 수단이다(화면 규칙 1)
              </p>
            </div>
          </Part>
        </div>
      </Section>

      <Section title="갈래" note="섞이면 안 되는 두엇은 필터가 아니라 갈래로 가른다. 하나뿐이면 안 그린다">
        <div className="flex flex-col gap-2">
          <Segments value="영업비" options={[{ key: '영업비', count: 7 }, { key: '시공비', count: 3 }]} />
          <p className="text-tiny text-slate-500">
            필터는 「전체」가 기본이라 섞인 것을 먼저 보여주고 좁힌다. 갈래는 섞인 자리가 없다 —
            지급이 그렇다(배치가 구분마다 따로 끊긴다). 안 보고 있는 쪽의 건수를 적어 감춘 것이 되지 않게 한다.
          </p>
        </div>
      </Section>

      <Section title="표의 칸" note="칸은 가운데 · 금액 열만 money(오른쪽) · 현장 열만 left. 건수는 num (화면 규칙 13)">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-base">
            <thead className="border-b border-slate-100 bg-slate-50 text-tiny font-bold tracking-[0.06em] text-slate-500">
              <tr>
                <Th left>현장</Th>
                <Th money>총 지급액</Th>
                <Th>지급일</Th>
                <Th>상태</Th>
              </tr>
            </thead>
            <tbody>
              {[
                ['경기 수원 포레나 영흥숲', '14,700,000', '2026-08-25', <Badge key="a" tone="ok">확정</Badge>],
                ['충북 청주 율량동 현대아파트', '2,940,000', '—', <Badge key="b" tone="mute">대기</Badge>],
              ].map(([name, won, day, tag], i) => (
                <tr key={String(name)} className={i === 0 ? '' : 'border-t border-slate-100'}>
                  <Td left className="font-semibold text-slate-900">{name}</Td>
                  <Td money className="font-black text-slate-900">{won}</Td>
                  <Td className="text-slate-500">{day}</Td>
                  <Td>{tag}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="pt-2 text-tiny text-slate-500">
          예외는 금액(오른쪽)과 현장(왼쪽) 둘로 끝이다 — 셋째 예외를 만들면 다시 「제각각」이다.
          머리는 접히지 않는다 — 좁으면 표가 가로로 밀린다. 열이 아홉 · 열인 숫자 표를 좁은 판에 들일 때만 dense(가로 여백 px-2) — 정렬은 그대로 부품이 정한다.
        </p>
      </Section>

      <Section title="아이콘" note="글자 앞의 표지다 — 아이콘만 두지 않는다. 같은 뜻에는 같은 그림(components/icons)">
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {ICONS.map(([what, Icon]) => (
            <span key={what} className="inline-flex items-center gap-1.5 text-small text-slate-700">
              <Icon className="h-4 w-4 text-slate-500" />
              {what}
            </span>
          ))}
        </div>
      </Section>

      <Section title="빈 값" note="네 가지고 서로 다른 말이다. 하나로 뭉치면 빠뜨린 것과 원래 없는 것이 같아 보인다">
        <div className="flex flex-col divide-y divide-slate-100">
          {EMPTY_KINDS.map(([node, when, why]) => (
            <div key={when} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2.5">
              <span className="w-24 shrink-0">{node}</span>
              <span className="w-40 shrink-0 text-tiny font-bold text-slate-600">{when}</span>
              <span className="text-tiny text-slate-500">{why}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-tiny text-slate-500">
          「해당없음」에는 <b className="text-slate-700">고치는 자리를 주지 않는다</b> — 못 하는 일은
          눌리지 않게 한다. 칸 자체를 지우지도 않는다.
        </p>
      </Section>

      <Section title="쓰지 않는 것" note="이미 한 번 걷어낸 것들이다">
        <ul className="flex flex-col gap-1.5 text-base text-slate-600">
          <li>· <b>설명 문구</b>를 화면에 늘어놓지 않는다. 규칙은 동작으로 보이게 만든다.</li>
          <li>· <b>같은 숫자를 두 곳</b>에 적지 않는다. 필터를 걸면 둘이 다른 말을 한다.</li>
          <li>· <b>사람 이름</b>을 남기지 않는다. 회사마다 계정이 하나라 이름이 늘 같다 — 소속만 남긴다.</li>
          <li>· <b>승인 단추</b>를 만들지 않는다. 검수는 문제 있는 것만 반려하는 방식이다.</li>
          <li>· 그림자(shadow)는 떠 있는 것(드롭다운)에만. 카드는 경계선으로 나눈다.</li>
        </ul>
      </Section>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <section className="rounded-panel border border-slate-200 bg-white p-5 sm:p-6">
      <div className="mb-4">
        <h2 className="text-h3 font-black text-slate-900">{title}</h2>
        <p className="mt-0.5 text-tiny text-slate-500">{note}</p>
      </div>
      {children}
    </section>
  );
}

function Part({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-100 pt-4 first:border-t-0 first:pt-0">
      <span className="w-16 shrink-0 text-tiny font-bold text-slate-500">{label}</span>
      {children}
    </div>
  );
}
