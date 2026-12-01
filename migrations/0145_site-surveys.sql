-- 실사관리 — 영업사가 실사를 요청하고 시공팀이 일정을 잡아 결과를 올린다 (한백 지시 2026-12-01)
-- 정의: lib/db/schema.ts 의 siteSurveys · surveyCostRules / lib/site-survey.ts · lib/site-survey-costs.ts
--
-- ★왜★ 「에코일렉 앱에서 실사요청부터 실사결과 단계 … 한백 포털로 가져오고 싶어. 진행 밑에 실사관리를 하나 페이지 두고 칸반」 ·
-- 「영업자가 실사요청, 시공팀이 일정잡고 결과 올리기. 실사 완료 뒤 계약완료단계로 되고, 계약접수하기로 넘어갈 수 있게 …
-- 에코일렉 앱처럼 추가공사비 및 자재비 품목별로 설정해서 세부 추가공사비 내역을 웹에서 바로 볼 수있게」.
--
-- 단계는 저장하지 않는다 — 사람이 한 일(요청 · 일정 · 결과 · 계약 체결 · 실패 · 접수)에서 셈한다(lib/site-survey stageOf).
-- 실사 번호는 SV-연도-순번이고 순번은 시퀀스에서 받는다 — 지운 실사의 번호를 다시 쓰지 않는다(태양광 현장과 같은 까닭).
-- 계약 접수로 현장이 생기면 project_id 가 그 현장을 가리킨다 — 한 실사에서 현장은 하나다(유일 색인).
--
-- ★공사 단가(survey_cost_rules)의 값은 여기 적지 않는다★ — 저장소가 공개라서다. 한백 관리자가 「공사 단가」 화면에서 넣는다.
-- 표만 세운다. 줄이 없으면 코드가 단가 0(미입력)으로 읽는다.
--
-- 멱등: create … if not exists.

create sequence if not exists site_surveys_seq;

create table if not exists site_surveys (
  id text primary key,                       -- SV-2026-001
  -- 실사 요청 (영업사)
  name text not null,                        -- 현장명
  address text not null,
  address_detail text,
  parking integer,                           -- 주차면 수
  existing jsonb not null default '{}'::jsonb, -- 기설치 { fast, slow, billing } — 0 도 적는다(세었고 없음)
  cpo text,                                  -- 운영사(types/project CpoName)
  biz_type text,                             -- 사업구분 저장값(환경부 · 자체투자 · 기설치 연동 — 화면은 bizLabel)
  qty integer,                               -- 설치 희망 대수
  contact_name text,                         -- 현장 담당자(관리사무소 등)
  contact_phone text,
  request text,                              -- 요청 메모
  sales_org text not null,                   -- 요청한 영업사(소속)
  gc_org text,                               -- 실사를 볼 시공팀(소속) — 비면 한백이 지정할 차례
  requested_by text not null,                -- 요청한 계정(로그인 ID)
  requested_at timestamptz not null default now(),
  -- 실사 일정 (시공팀)
  survey_date text,                          -- YYYY-MM-DD
  scheduled_at timestamptz,
  scheduled_by text,
  -- 실사 결과 (시공팀)
  surveyed_at timestamptz,
  surveyed_by text,
  result text,                               -- 설치 가능 · 조건부 가능 · 설치 불가 · 실사 거부
  power_type text,                           -- 전력인입(types/project PowerType)
  extra_work text,                           -- 조건 · 불가 사유 · 거부 사유 · 메모
  extra_lines jsonb not null default '[]'::jsonb,    -- 추가공사비 세부항목 CostLine[]
  material_lines jsonb not null default '[]'::jsonb, -- 자재비 세부항목 CostLine[]
  files jsonb not null default '[]'::jsonb,          -- 실사보고서 · 사진 SurveyFile[] — Blob site-surveys/{실사}/
  -- 계약 (영업사)
  contracted_at timestamptz,                 -- 「계약 체결」을 알린 때
  contracted_by text,
  failed_at timestamptz,                     -- 계약 실패로 닫은 때
  failed_by text,
  fail_reason text,
  reopened_at timestamptz,                   -- 「다시 진행」한 때 — 닫혀 있던 날은 정체일에 세지 않는다
  -- 계약 접수로 생긴 현장
  project_id text references projects(id) on delete set null,
  updated_at timestamptz
);

create unique index if not exists site_surveys_project_uq on site_surveys (project_id) where project_id is not null;
create index if not exists site_surveys_sales_idx on site_surveys (sales_org, requested_at);
create index if not exists site_surveys_gc_idx on site_surveys (gc_org, requested_at);

-- 공사 단가 — 실사 결과 추가공사비 · 자재비의 기본값(한 줄 'default'). 값은 화면에서 넣는다(위 머리말)
create table if not exists survey_cost_rules (
  id text primary key,
  rules jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text
);

-- 검산 — 표가 실제로 섰나. 없으면 코드가 그것을 읽다가 런타임에 죽는다.
do $$
begin
  if not exists (select 1 from information_schema.tables where table_name = 'site_surveys') then
    raise exception 'site_surveys 가 안 섰습니다';
  end if;
  if not exists (select 1 from information_schema.columns where table_name = 'site_surveys' and column_name = 'project_id') then
    raise exception 'site_surveys.project_id 가 안 섰습니다';
  end if;
  if not exists (select 1 from information_schema.tables where table_name = 'survey_cost_rules') then
    raise exception 'survey_cost_rules 가 안 섰습니다';
  end if;
end $$;
