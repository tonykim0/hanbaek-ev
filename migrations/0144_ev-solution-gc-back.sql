-- 이브이솔루션 현장의 시공사를 다시 「이브이솔루션 (시공)」으로 · (시공) 계정도 제 소속으로 (한백 2026-12-01)
--
-- ★왜★ 「이브이솔루션 (시공)은 정산관리랑 지급관리만 안보이면 되는건데」 — 0136 이 시공비를 (영업)으로 보내려고 현장의 시공사 칸을
-- 「이브이솔루션 (영업)」으로 바꿨더니, (시공)이 맡은 현장이 하나도 없는 것처럼 보였다. 돈이 (영업)으로 가는 것은 그대로다(11-18 지시) —
-- 이제 그것은 시공사 칸이 아니라 지급처가 정한다(lib/roles payeeOf: 「이브이솔루션 (시공)」에 줄 돈은 「이브이솔루션 (영업)」이
-- 받는다). 그래서 배치 · 거래명세서 · 세금계산서 · 턴키 상계 · (영업)이 보는 시공비는 0136 뒤와 같고, 현장의 시공사와 시공을 적는 손만
-- (시공)으로 돌아온다.
--
-- 되돌리는 것 둘 — 0136 · 0137 이 남긴 감사기록으로 찾는다:
--   현장   0136 이 옮긴 현장 중 시공사가 아직 「이브이솔루션 (영업)」인 것(그 뒤 한백이 다른 곳으로 지정한 현장은 건드리지 않는다).
--          운영 2026-12-01 백업: 9곳 그대로 · 11-18 뒤 그 9곳의 시공비 원장 줄 0건(있었어도 지급처는 (영업) 그대로라 배치가 안 갈린다).
--   계정   0137 이 (영업) 소속으로 옮긴 계정 중 소속이 아직 (영업)인 것 → (시공). 「정산 안 봄」(hide_pay)은 그대로 둔다 — 그것이 지시다.
--          그러면 그 계정은 시공사가 (시공)인 현장을 보고 시공을 적는다(현장을 보는 열쇠와 시공 손은 소속 = 시공사). 11-05 에 (시공)
--          이름으로 저장한 충전기 수령지도 다시 보인다(수령지 목록은 현장 시공사의 이름으로 부른다).
--
-- 멱등: 시공사가 아직 (영업)인 0136 현장 · 소속이 아직 (영업)인 0137 계정만 — 다시 돌면 0건.

with moved as (
  update projects p
     set gc_org = '이브이솔루션 (시공)'
   where p.gc_org = '이브이솔루션 (영업)'
     and exists (
       select 1 from audit_log a
        where a.project_id = p.id and a.actor like '마이그레이션 0136%' and a.field = 'gcOrg'
     )
  returning p.id
)
insert into audit_log (id, project_id, actor, action, field, old_value, new_value)
select gen_random_uuid()::text, moved.id, '마이그레이션 0144 (한백 2026-12-01)', '시공사 지정', 'gcOrg',
       '이브이솔루션 (영업)', '이브이솔루션 (시공)'
  from moved;

with moved as (
  update users u
     set org = '이브이솔루션 (시공)'
   where u.org = '이브이솔루션 (영업)'
     and exists (
       select 1 from audit_log a
        where a.actor like '마이그레이션 0137%' and a.action = '계정 ' || u.id and a.field = 'org'
     )
  returning u.id
)
insert into audit_log (id, project_id, actor, action, field, old_value, new_value)
select gen_random_uuid()::text, null, '마이그레이션 0144 (한백 2026-12-01)', '계정 ' || moved.id, 'org',
       '이브이솔루션 (영업)', '이브이솔루션 (시공)'
  from moved;
