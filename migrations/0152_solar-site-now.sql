-- 태양광 현장 — 진행현황의 「지금 상황」 (2026-12-10)
-- 정의: lib/db/schema.ts 의 solarSiteNotes.pinnedAt · due / lib/data/solar-site-notes setNow / lib/solar/site-now.ts
--
-- ★왜★ 사용자 2026-12-10 「현장별로 특이사항이라 진척상황에 대해 매번 업데이트 하고 이걸 잘 파악해야할거같은데」 → 「응 그렇게 해줘」 —
-- 진행현황 글은 시간 순이라 지금 무엇을 기다리는지가 새 글 몇 개에 묻혔고, 보드에서는 현장을 열어야 알았다. 글 하나를 「지금 상황」으로
-- 올리면 진행현황 맨 위 · 보드 카드에 선다. ★현장마다 하나뿐이다★ — 새로 올리면 앞의 것은 시간 순 자리로 돌아간다(고정 목록처럼 쌓여
-- 낡지 않게). 확인할 날(due)은 골라도 되고 비워도 된다 — 지나면 카드가 빨갛다.
--
-- 따로 표를 두지 않고 글에 단다 — 글을 지우면 지금 상황도 같이 사라진다. 하나뿐인 것은 부분 유일 색인이 지킨다(올리기는 현장 줄을
-- 잠그고 앞의 것을 내린 뒤 올린다).
--
-- 멱등: add column if not exists · create unique index if not exists.

alter table solar_site_notes add column if not exists pinned_at timestamptz;
alter table solar_site_notes add column if not exists due text;

create unique index if not exists solar_site_notes_now_idx on solar_site_notes (site_id) where pinned_at is not null;

do $$
begin
  if not exists (select 1 from information_schema.columns where table_name = 'solar_site_notes' and column_name = 'pinned_at') then
    raise exception 'solar_site_notes.pinned_at 이 안 섰습니다';
  end if;
  if not exists (select 1 from information_schema.columns where table_name = 'solar_site_notes' and column_name = 'due') then
    raise exception 'solar_site_notes.due 가 안 섰습니다';
  end if;
end $$;
