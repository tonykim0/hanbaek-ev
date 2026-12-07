-- 에버온 담당을 걷는다 (한백 2026-12-07 「에이전트에서 에버온 담당은 삭제해」).
--
-- 운영의 그 담당에는 0109 · 0114 가 심은 업무 정의 한 줄(「영업정책이 바뀌면 단가표 업데이트」)뿐이었다 — 대화 · 할 일 · 넘긴 파일 ·
-- 메일 · 메모 · 알림 0건, 다른 담당에게 남긴 말도 0건(12-07 확인). 딸린 줄은 외래 키가 같이 지운다(on delete cascade —
-- agent_duties · agent_tasks · agent_messages · agent_files · agent_mails · agent_memos · notifications.agent_id).
-- 에버온 현장은 그대로다 — 전략·기획 담당은 여전히 운영사별 누적에 에버온을 센다. 팀 현황의 운영사 담당 층은 남은 넷의 현장을 센다.
-- 지난 감사기록(에버온 담당의 업무 정의를 심은 줄)은 그대로 둔다.
delete from agents where id = 'op-everon';
