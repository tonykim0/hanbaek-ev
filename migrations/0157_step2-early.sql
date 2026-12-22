-- 2차(잔액) 지급을 준공완료 전에 여는 칸 (한백 지시 2026-12-22 「영업비2차 잔액만 조금 일찍 지급해야해서 지급가능으로 설정해줘」).
--
-- 2차는 준공완료가 연다(lib/settlement payoutReleaseOf — 2026-08-31). 한 현장만 그보다 먼저 줘야 하는 일이 생겼다.
-- 준공완료일을 손으로 찍으면 안 된다 — 단계 · 기성(운영사에게 받는 돈) · 준공서류가 같이 움직인다. 그래서 지급만 따로 연다:
-- 적힌 날(YYYY-MM-DD)이 있으면 그 구분의 2차가 준공완료 없이 열린다(영업비 · 시공비 따로). 금액은 그대로 잔액이고, 확정 ·
-- 거래명세서 · 세금계산서는 다른 회차와 같은 길이다. 화면에 고치는 자리는 없다 — 현장 대당 금액(0102)처럼 한백이 Claude Code
-- 로 요청하면 이 칸에 직접 적는다. 무르면 비운다(이미 나간 2차는 원장이 정본이라 닫히지 않는다).
alter table projects add column if not exists sales_step2_early_at text;
alter table projects add column if not exists cons_step2_early_at text;
alter table projects add column if not exists step2_early_note text;
