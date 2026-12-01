-- 접수 「비고」를 계약 갈래의 진행현황 글로 옮긴다(한백 2026-12-01 「비고 란 … 메모란으로 바꿔주고 올리면 진행현황 및 메모으로 들어가게」).
-- 이제 접수 메모는 접수하는 순간 진행현황 글이 된다(store createProject) — 그전에 적힌 비고도 같은 자리에 둔다.
-- 쓴 쪽은 그 현장을 접수한 쪽이다: 감사기록의 「접수」를 한백이 했으면 한백, 아니면 그 현장의 영업사(협력사 접수는 소속이 영업사다).
-- 남긴 시각은 접수한 때 · 알림은 보내지 않는다(지난 일이다). id 를 현장에서 지어 두 번 돌아도 한 줄이다.
INSERT INTO project_notes (id, project_id, author, body, scope, at)
SELECT
  'intake-note-' || p.id,
  p.id,
  CASE
    WHEN EXISTS (
      SELECT 1 FROM audit_log a WHERE a.project_id = p.id AND a.action = '접수' AND a.actor LIKE '한백%'
    ) THEN '한백'
    ELSE COALESCE(NULLIF(btrim(p.sales_org), ''), '협력사')
  END,
  btrim(p.note),
  '계약',
  p.created_at
FROM projects p
WHERE p.note IS NOT NULL AND btrim(p.note) <> ''
ON CONFLICT (id) DO NOTHING;

-- 옮긴 비고는 비운다 — 같은 말을 두 자리에 두지 않는다(현장 정보 밑 「비고」 줄은 걷었다)
UPDATE projects SET note = NULL
WHERE note IS NOT NULL
  AND (btrim(note) = '' OR EXISTS (SELECT 1 FROM project_notes n WHERE n.id = 'intake-note-' || projects.id));
