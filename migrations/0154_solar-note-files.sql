-- 태양광 진행현황 및 메모에 파일을 붙인다 · 상담 메모와 상담 첨부파일을 진행현황의 첫 글로 옮긴다 (2026-12-11)
-- 정의: lib/db/schema.ts 의 solarSiteNotes.files / lib/data/solar-site-notes · lib/data/solar-sites
--
-- ★왜★ 사용자 「상담메모는 없어도될거같고 첨부파일 넣는것도 진행현황 및 메모에 넣을 수 있도록해줘」 → 「진행현황으로 모으기」:
-- 현장 상세 ① 상담의 「상담 메모」 칸과 「첨부파일」 칸을 걷는다. 메모 · 사진 · 고지서는 진행현황 글로 남긴다(글에 파일이 붙는다).
-- 이미 적힌 상담 메모와 상담 첨부파일(자리 없는 파일)은 그 현장의 진행현황 첫 글 하나로 옮긴다 — 남긴 때는 접수 시각, 쓴 쪽은 접수한
-- 계정의 쪽(한백 관리자면 「한백」, 협력사면 그 소속). 메모가 없고 파일만 있으면 글 없이 파일만 단 글이다. 알림은 보내지 않는다(옛 기록).
-- 실사보고서 · 계약 서류 · 시공 서류(자리가 있는 파일)는 그대로 현장의 자리에 남는다. Blob 의 파일은 옮기지 않는다 — 주소 그대로.
-- solar_sites.memo 칸은 지우지 않고 비운다(아무도 안 읽는다).
--
-- 멱등: add column if not exists · 옮긴 뒤 메모를 비우고 상담 첨부파일을 빼므로 다시 돌아도 옮길 것이 없다.

alter table solar_site_notes add column if not exists files jsonb not null default '[]'::jsonb;

insert into solar_site_notes (id, site_id, author, body, at, files)
select gen_random_uuid()::text,
       s.id,
       case when u.role = 'admin' then '한백' else coalesce(nullif(btrim(u.org), ''), s.org, '협력사') end,
       coalesce(nullif(btrim(coalesce(s.memo, '')), ''), ''),
       s.created_at,
       coalesce((select jsonb_agg(f - 'slot') from jsonb_array_elements(s.files) f where coalesce(f->>'slot', 'consult') = 'consult'), '[]'::jsonb)
  from solar_sites s
  left join users u on u.id = s.created_by
 where nullif(btrim(coalesce(s.memo, '')), '') is not null
    or exists (select 1 from jsonb_array_elements(s.files) f where coalesce(f->>'slot', 'consult') = 'consult');

update solar_sites s
   set memo = null,
       files = coalesce((select jsonb_agg(f) from jsonb_array_elements(s.files) f where coalesce(f->>'slot', 'consult') <> 'consult'), '[]'::jsonb)
 where s.memo is not null
    or exists (select 1 from jsonb_array_elements(s.files) f where coalesce(f->>'slot', 'consult') = 'consult');

do $$
begin
  if not exists (select 1 from information_schema.columns where table_name = 'solar_site_notes' and column_name = 'files') then
    raise exception 'solar_site_notes.files 가 안 섰습니다';
  end if;
  if exists (select 1 from solar_sites where memo is not null) then
    raise exception '상담 메모가 남았습니다';
  end if;
end $$;
