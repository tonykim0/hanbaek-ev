-- 건축물대장 대조 없이 넘김 — 한백 관리자가 대조를 돌리지 않고 계약 확인을 연다(한백 2026-11-30 「건축물대장 대조에서 없이 넘어갈수있도록 해줘. 나만」).
-- 기설치 대조의 넘김(0140)과 같은 꼴 — 대조 결과(parking_checks)에 두지 않는 것은 다시 대조하면 결과를 덮기 때문이다.
-- null 이면 넘기지 않았다. 누가 언제 넘기고 물렀는지는 audit_log 에도 남는다.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS parking_check_skipped_at timestamptz;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS parking_check_skipped_by text;
