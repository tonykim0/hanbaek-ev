-- 바깥 자료가 지금 되는가 — 자료마다 한 줄 (2026-12-07, 한백 「한전 503은 매일 다시 시도해보고, 일단 확인 필요로 표시해두자」).
--
-- 매일 아침 크론(app/api/cron/kepco)이 한전 전력데이터 개방포털에 한 번 묻고 여기 적는다: 지금 되는가(ok) · 마지막에 본 까닭(detail) ·
-- 그 상태가 시작된 때(since) · 마지막에 본 때(checked_at). 되던 것이 안 되거나 안 되던 것이 되면 같은 트랜잭션에서 한백 관리자에게 태양광
-- 알림 한 줄을 남긴다(lib/data/source-health). 정본 자료가 아니라 상태 기록이라 감사 기록은 없다.
--
-- 한전은 2026-11-24 오후부터 접속을 받지 않는다 — 그 상태로 심어 둔다. 크론이 처음 돌 때 그대로 안 되면 알리지 않고(이미 안다),
-- 돌아왔으면 「다시 조회됨」을 알린다. 이미 줄이 있으면(다시 돌려도) 그대로 둔다.
create table if not exists source_health (
  source text primary key,
  ok boolean not null,
  detail text,
  since timestamptz not null,
  checked_at timestamptz not null default now()
);

insert into source_health (source, ok, detail, since, checked_at)
values ('kepco', false, 'HTTP 503', '2026-11-24T00:00:00+09:00', now())
on conflict (source) do nothing;
