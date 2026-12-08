-- 태양광 현장의 진행현황 및 메모 (2026-12-08, 한백 「여기서 현장누르면 진행현황과 메모를 따로 적을 수 있는 곳을 만들어」).
--
-- 전기차 현장 상세의 「진행현황 및 메모」(project_notes)와 같은 줄기다 — 어느 칸에도 안 들어가는 사정(관리인이 실사를 미뤘다 · 지붕 방수
-- 공사 뒤에 하자고 한다)을 한백과 그 현장의 협력사(담당 · 실사)가 남긴다. 쓴 쪽은 사람이 아니라 소속(「한백」 · 협력사 이름)이다.
-- 자기 글만 고치고(edited_at) 지운다(지운 글은 감사 기록에 남는다 — lib/data/solar-site-notes). 현장을 지우면 글도 간다.
--
-- ★전기차 표에 넣지 않는다★ — project_notes 의 현장은 전기차 현장(projects)이다(CLAUDE.md 「사업이 둘이다」).
--
-- 글을 남기면 그 현장을 같이 쓰는 사람 모두에게 태양광 알림이 간다(한백 관리자 · 담당 협력사 · 실사 협력사, 쓴 사람만 빼고 — lib/notify
-- siteNoteAudience). 알림 줄은 전기차와 같은 notifications 표에 kind 'siteNote' 로 서고, 이 두 칸이 그 현장 · 그 글을 가리킨다
-- (전기차 칸 project_id · note_id 는 전기차 표를 가리켜 쓸 수 없다). 글이나 현장을 지우면 알림도 같이 지워진다.
create table if not exists solar_site_notes (
  id text primary key,
  site_id text not null references solar_sites(id) on delete cascade,
  author text not null,
  body text not null,
  at timestamptz not null default now(),
  edited_at timestamptz
);

create index if not exists solar_site_notes_site_idx on solar_site_notes (site_id, at);

alter table notifications add column if not exists solar_site_id text references solar_sites(id) on delete cascade;
alter table notifications add column if not exists solar_note_id text references solar_site_notes(id) on delete cascade;
