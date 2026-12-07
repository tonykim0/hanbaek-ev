-- 태양광 현장 — 상담 때 적는 예상 용량(kW) (2026-12-07)
-- 정의: lib/db/schema.ts 의 solarSites.expectedKw / lib/solar/sites.ts
--
-- ★왜★ 한백 「실사관리에서 용량이랑 어디 플랫폼으로 진행하는지 적어줘야 할거같은데」 — 고른 답: 상담 접수 때 담당 협력사가 적는다 ·
-- 플랫폼은 상품까지 · 예상 용량도 상담 때(비워도 된다). 보드 카드의 용량은 계약 → 실사 → 예상 중 가장 뒤에 정해진 것이다.
-- 진행 플랫폼(사업자 · 상품)은 새 칸을 두지 않는다 — 0147 의 partner · product 를 상담 때부터 쓰고, 제안이 그 값을 이어받는다
-- (두 번 적지 않는다 · 제안 뒤에는 제안에서만 바뀐다 — lib/data/solar-sites update).
--
-- 부지 검토에서 넣은 현장은 그때의 설치 가능 용량(review.capacityKw)을 예상 용량으로 채운다 — 넣을 때 저장소가 하는 일과 같다
-- (lib/data/solar-sites create). 0 이나 숫자가 아닌 값은 채우지 않는다.
--
-- 멱등: add column if not exists · 비어 있는 칸만 채운다.

alter table solar_sites add column if not exists expected_kw numeric;

update solar_sites
   set expected_kw = round((review->>'capacityKw')::numeric, 1)
 where expected_kw is null
   and review is not null
   and jsonb_typeof(review->'capacityKw') = 'number'
   and (review->>'capacityKw')::numeric > 0;

do $$
begin
  if not exists (select 1 from information_schema.columns where table_name = 'solar_sites' and column_name = 'expected_kw') then
    raise exception 'solar_sites.expected_kw 가 안 섰습니다';
  end if;
end $$;
