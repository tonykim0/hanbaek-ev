-- 태양광 현장 — 보류 (2026-12-16)
-- 정의: lib/db/schema.ts 의 solarSites.heldAt · holdUntil · holdReason / lib/solar/progress.ts 의 hold
--
-- ★왜★ 사용자 2026-12-16 「실사관리 페이지를 사실상 파이프라인 관리로 보고싶어, 아무래도 태양광은 호흡이 좀 길다보니까」 ·
-- 「중요한건 영업 파이프라인이 지속되고 이걸 클로징 하는게 일단 실사관리에서의 목적이야」 → 「응」 — 고객이 내년 예산 · 이사회를
-- 기다리는 현장이 진행 중 칸에 몇 달씩 서 있었고, 빠져나갈 길은 계약 실패 · 설치 불가뿐이었다. 보류는 재접촉일과 사유를 적고 진행 중
-- 보드에서 내려 둔다 — 단계는 그대로라 다시 진행하면 제 칸이다(단계는 저장하지 않는다 · 보류도 칸이 아니라 덧씌움이다).
-- 날짜는 다른 진행 칸처럼 YYYY-MM-DD 글자다.
--
-- 멱등: add column if not exists.

alter table solar_sites add column if not exists held_at text;
alter table solar_sites add column if not exists hold_until text;
alter table solar_sites add column if not exists hold_reason text;

do $$
begin
  if not exists (select 1 from information_schema.columns where table_name = 'solar_sites' and column_name = 'hold_until') then
    raise exception 'solar_sites.hold_until 이 안 섰습니다';
  end if;
end $$;
