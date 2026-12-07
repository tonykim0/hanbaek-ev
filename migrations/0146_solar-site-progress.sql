-- 태양광 현장의 진행 — 실사관리 · 계약관리 · 시공관리 세 보드 (한백 지시 2026-12-07)
-- 정의: lib/db/schema.ts 의 solarSites / lib/solar/progress.ts
--
-- ★왜★ 「부지검토에 올린 곳들을 현장관리(파이프라인 관리)에 바로 넣을 수 있도록 · 전기차 포탈에서 실사관리처럼 이 곳에 대한 현황을
-- 관리 · 실사관리 계약관리 시공관리로 나눠줘 · 태양광 공정에 맞춰서 다시 설정해줘」. 단계와 실사 담당은 한백이 골랐다:
--   실사관리  상담 접수 → 실사 예정 → 실사 완료 | 설치 불가        — 실사 협력사는 한백이 배정한다
--   계약관리  제안 → 계약 체결 → 사업자 접수 | 계약 실패
--   시공관리  사업자 접수 → 발전사업허가 → 계통 접수 → 착공 → 설치 완료 → 사용전검사 → 상업운전
--
-- 단계는 저장하지 않는다 — 적힌 날짜 · 결과에서 셈한다(lib/solar/progress stageOf · 전기차 실사관리와 같은 생각).
-- 날짜는 YYYY-MM-DD 글자다(전기차 site_surveys.survey_date 와 같다 — 한국 날짜 그대로, 시간대가 끼지 않는다).
-- review 는 부지 검토에서 바로 넣었을 때 그때의 판정 · 용량 · 계통 한 줄(lib/solar/sites SiteReview) — 검토는 DB 에 안 남으므로
-- 넣을 때의 모습을 남긴다.
--
-- 멱등: add column if not exists.

alter table solar_sites
  add column if not exists review jsonb,
  -- 실사 (한백이 배정한 실사 협력사)
  add column if not exists survey_org text,
  add column if not exists survey_date text,
  add column if not exists surveyed_at text,
  add column if not exists survey_result text,     -- 설치 가능 · 조건부 가능 · 설치 불가
  add column if not exists survey_kw numeric,
  add column if not exists survey_note text,
  -- 계약
  add column if not exists partner text,           -- 사업자(타이런트아이 · 에이치에너지 · 루모라)
  add column if not exists product text,           -- 상품 이름(제안서 생성의 상품)
  add column if not exists proposed_at text,
  add column if not exists contracted_at text,
  add column if not exists contract_kw numeric,
  add column if not exists handed_at text,         -- 사업자 접수일 — 계약의 끝이자 시공의 시작
  add column if not exists failed_at text,
  add column if not exists fail_reason text,
  -- 시공
  add column if not exists permit_at text,         -- 발전사업허가일
  add column if not exists grid_at text,           -- 계통 접수일(한전)
  add column if not exists start_at text,          -- 착공일
  add column if not exists installed_at text,      -- 설치 완료일
  add column if not exists inspected_at text,      -- 사용전검사일
  add column if not exists operating_at text;      -- 상업운전 개시일

-- 실사 협력사도 제 현장을 본다 — 목록이 담당 · 실사 두 소속으로 찾는다
create index if not exists solar_sites_survey_org_idx on solar_sites (survey_org);

do $$
begin
  if not exists (select 1 from information_schema.columns where table_name = 'solar_sites' and column_name = 'operating_at') then
    raise exception 'solar_sites 진행 칸이 안 섰습니다';
  end if;
end $$;
