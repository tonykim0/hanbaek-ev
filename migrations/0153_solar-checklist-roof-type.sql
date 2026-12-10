-- 태양광 실사 체크리스트 — 지붕 상태의 「슬레이트」를 지붕 재질로 옮긴다 (2026-12-11)
-- 정의: lib/solar/checklist.ts CHECK_ITEMS (roofType · roof)
--
-- ★왜★ 사용자 2026-12-11 「실사 체크리스트가 지붕밖에 없을려나 훨씬 더 많을거같은데」 → 실사 항목 일곱(지붕 재질 · 지붕 상태 · 구조 ·
-- 누수 · 방수 · 지붕 위 설비 · 한전 연계 · 전기 설비 자리)을 골랐다. 그전 지붕 상태의 선택지 「슬레이트」는 상태가 아니라 재질이라 새 항목
-- 「지붕 재질」로 옮겼다. 지붕 상태에 「슬레이트」로 남은 답은 지금 선택지에 없어 다시 묻는다(answered) — 적은 사람 · 날짜를 살려
-- 지붕 재질의 답으로 옮기고, 지붕 상태는 비워 다시 묻는다(양호인지 보수 필요인지는 그 답에 없었다).
--
-- 지붕 재질을 이미 적은 현장은 건드리지 않는다(그 답이 정본). 체크리스트는 jsonb 하나라 다른 답은 그대로다.
-- 멱등: 옮긴 뒤에는 roof 가 「슬레이트」가 아니다.

update solar_sites
set checklist = (checklist - 'roof') || jsonb_build_object('roofType', checklist -> 'roof')
where checklist -> 'roof' ->> 'answer' = '슬레이트'
  and not (checklist ? 'roofType');
