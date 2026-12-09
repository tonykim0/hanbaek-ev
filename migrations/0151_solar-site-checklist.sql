-- 태양광 현장 — 상담 · 실사 체크리스트 (2026-12-10)
-- 정의: lib/db/schema.ts 의 solarSites.checklist / lib/solar/checklist.ts
--
-- ★왜★ 한백 2026-12-09 「상담과 실사 과정에서 많은 것들이 확인 필요해. 그거에 대한 체크리스트가 필요할듯 — 개인인지 법인인지 ·
-- 보증보험 발급가능한지 · 지붕에 대한 임대권한이 있는지 · 정관상 의사결정 조항 · 개별 호수 분양자들의 동의가 필요한지」 → 12-10 항목
-- 13개(상담 7 · 실사 6) · 13개에 다 답해야 「제안」 · 상담은 담당 협력사 · 실사는 실사 협력사가 적는다.
-- 항목 열쇠 → { answer, note, by, at } 한 덩이다 — 항목 · 선택지는 코드(lib/solar/checklist CHECK_ITEMS)에만 있다.
-- 증빙 파일은 여기 없다 — 계약서와 같이 ③ 계약의 「계약 서류」(files 의 slot 'contract')에 올린다.
--
-- 그전 현장은 빈 체크리스트다 — 실사 완료에 선 현장은 차례가 「상담 체크리스트 7개 채우기」로 바뀌고, 이미 제안한 현장은 그대로 간다
-- (처음 제안할 때만 본다 — lib/solar/progress progressPatch).
--
-- 멱등: add column if not exists.

alter table solar_sites add column if not exists checklist jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (select 1 from information_schema.columns where table_name = 'solar_sites' and column_name = 'checklist') then
    raise exception 'solar_sites.checklist 가 안 섰습니다';
  end if;
end $$;
