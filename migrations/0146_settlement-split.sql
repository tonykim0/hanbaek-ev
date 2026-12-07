-- 0146 정산 담당을 둘로 — 「영업비 및 기타 정산 담당」과 「시공비 정산 담당」 (한백 2026-12-07)
--
-- 「정산담당을 2개로 나눠줄수있어? 보내는 메일이 지금은 나혼자만 설정되어있는데, 이걸 다른 사람도 써야해서. 나는 영업비랑 마더 EPC,
-- 위탁운영수수료를 올리고있고, (직원 한 명)이 시공비 관련된걸 다 올리고있거든. 그래서 … 업무가 섞이지 않게 정산담당자를 한 명 더 만들어줘.
-- 시공비관련해서 지금껀 영업비 및 기타로 해놓고」. 누가 무엇을 맡는지는 코드다(lib/agents/settle-desk) — 여기는 담당 줄과 그 흔적이다.
--
-- ① 지금의 정산 담당('settlement')은 이름만 「영업비 및 기타 정산 담당」으로 — 대화 · 할 일 · 메모 · 메일 · 아지트 글이 그대로 이어진다.
--    주간 기록은 감사기록을 담당 이름(audit_log.field — types/agents agentAuditKey)으로 찾으니 지난 흔적의 열쇠도 같이 옮긴다(0119 와 같은 방식).
--    옮기는 옛 이름 「정산 담당」은 전기차 정산 담당만의 열쇠다 — 태양광 정산 담당의 열쇠는 「태양광 · 정산 담당」이다(0119).
--    「적은 쪽」(할 일 · 말 · 메모의 author)도 옮긴다. 감사기록의 누가(actor — 「정산 담당(system)」)는 그때 한 일의 이름이라 그대로 둔다.
update agents set name = '영업비 및 기타 정산 담당' where id = 'settlement' and name = '정산 담당';

update audit_log set field = '영업비 및 기타 정산 담당'
 where field = '정산 담당' and action like '에이전트%';

update agent_tasks set author = '영업비 및 기타 정산 담당' where agent_id = 'settlement' and author = '정산 담당';
update agent_messages set author = '영업비 및 기타 정산 담당' where agent_id = 'settlement' and author = '정산 담당';
update agent_memos set author = '영업비 및 기타 정산 담당'
 where author = '정산 담당' and by_agent and (agent_id = 'settlement' or (agent_id is null and biz = 'ev'));

-- ② 시공비 정산 담당 — 정산 층(③ 실무자)에 영업비 및 기타 다음으로 선다.
insert into agents (id, kind, biz, company, name, sort) values
  ('settlement-cons', 'settlement', 'ev', null, '시공비 정산 담당', 75)
on conflict (id) do nothing;

-- ③ 시공비 담당의 업무 정의 — 0115 · 0132 처럼 이번만 마이그레이션으로 넣는다(한백이 화면에서 무엇을 맡겼는지 보는 자리). 열린구매 상신
--    알림은 시공비 글의 것으로 새로 적고, 한백 · 담당이 적어 둔 「아지트 열린구매 글 방식」은 있으면 그대로 옮겨 적는다(글 모양은 영업비 ·
--    시공비가 같다 — lib/agit/post). 같은 제목이 이미 있으면 넣지 않는다. 감사기록은 저장소(saveAgentDuty)와 같은 모양.
with s as (
  select a.id, a.name
    from agents a
   where a.id = 'settlement-cons'
     and not exists (
       select 1 from agent_duties d where d.agent_id = a.id and d.title = '정기결제 3영업일 전 열린구매 상신 알림'
     )
), ins as (
  insert into agent_duties (id, agent_id, title, body, sort)
  select gen_random_uuid()::text, s.id, '정기결제 3영업일 전 열린구매 상신 알림',
         '매월 10일 · 25일 정기결제의 3영업일 전 아침에 시공비 열린구매를 상신하라고 알린다(주말 · 공휴일은 세지 않는다 — 결제일이 쉬는 날이면 그 앞 영업일에 나간다고 보고 센다). 알림 · 할 일 · 대화 한 줄과 그날의 아지트 시공비 글 초안은 콘솔이 저절로 남긴다(그날 나갈 시공비 지급 배치와 합계를 같이 적는다). 아지트에 올리면 그 할 일이 저절로 끝나고, 따로 상신했다고 하면 그 할 일을 끝낸다.',
         10
    from s
  returning agent_id
)
insert into audit_log (id, project_id, actor, action, field, old_value, new_value)
select gen_random_uuid()::text, null, '마이그레이션 0146 (한백 2026-12-07)', '에이전트 업무 정의', s.name, null,
       '정기결제 3영업일 전 열린구매 상신 알림 — 매월 10일 · 25일 정기결제의 3영업일 전 아침에 시공비 열린구매를 상신하라고 알린다. 알림 · 할 일 · 대화 한 줄과 그날의 아지트 시공비 글 초안은 콘솔이 저절로 남긴다. 아지트에 올리면 그 할 일이 저절로 끝난다.'
  from ins
  join s on s.id = ins.agent_id;

with src as (
  select d.title, d.body
    from agent_duties d
   where d.agent_id = 'settlement' and d.title = '아지트 열린구매 글 방식'
   order by d.created_at
   limit 1
), s as (
  select a.id, a.name, src.title, src.body
    from agents a, src
   where a.id = 'settlement-cons'
     and not exists (select 1 from agent_duties d where d.agent_id = a.id and d.title = src.title)
), ins as (
  insert into agent_duties (id, agent_id, title, body, sort)
  select gen_random_uuid()::text, s.id, s.title, s.body, 20
    from s
  returning agent_id
)
insert into audit_log (id, project_id, actor, action, field, old_value, new_value)
select gen_random_uuid()::text, null, '마이그레이션 0146 (한백 2026-12-07)', '에이전트 업무 정의', s.name, null,
       left(s.title || ' — ' || s.body, 2000)
  from ins
  join s on s.id = ins.agent_id;

-- ④ 시공비 담당의 아지트 연결 줄 — 로그인은 비어 있다(그 사람이 시공비 정산 담당 화면에서 제 아지트 계정을 연결한다). 요청 담당(재무 쪽
--    아지트 ID)은 같은 사람들이 받으므로 지금 줄의 것을 옮겨 둔다 — 화면의 「바꾸기」로 고친다. 플러그링크 계좌는 위탁운영수수료 글의 것이라
--    옮기지 않는다. 지금 줄이 없는 DB(개발)는 건너뛴다 — 줄이 없으면 「연결 전 · 담당 미지정」이다(store/agit). 보내는 메일도 줄을 미리
--    세우지 않는다(연결하면 생긴다 — store/agent-mail).
insert into agit_hooks (id, assignees)
select 'agit:settlement-cons', h.assignees from agit_hooks h where h.id = 'agit'
on conflict (id) do nothing;
