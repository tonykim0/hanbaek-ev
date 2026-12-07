/**
 * 바깥 자료가 지금 되는가 — 자료마다 한 줄(source_health, migrations/0149 · 2026-12-07 한백 「한전 503은 매일 다시 시도해보고, 일단 확인
 * 필요로 표시해두자」).
 *
 * 매일 아침 크론(app/api/cron/kepco)이 본 것을 적는다. 되던 것이 안 되거나 안 되던 것이 되면 같은 트랜잭션에서 한백 관리자에게 태양광 알림을
 * 남긴다 — 적는 것과 알리는 것이 같이 남거나 같이 안 남고, 줄을 잠가 두 번 불려도 한 번 알린다. 상태가 같으면 적기만 한다.
 * 정본 자료가 아니라 상태 기록이라 감사 기록은 없다(solar-roof-traces 와 같다).
 */
import { eq } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { sourceHealth } from '@/lib/db/schema';
import type { Health, KepcoNotice } from '@/lib/solar/kepco-health';
import { notifySourceHealth } from './store/notifications';

/** 지금 상태 — since 는 그 상태가 시작된 때, checkedAt 은 마지막에 본 때 */
export type SourceState = { ok: boolean; detail: string | null; since: Date; checkedAt: Date };

export async function sourceState(source: string): Promise<SourceState | null> {
  const [row] = await getDb().select().from(sourceHealth).where(eq(sourceHealth.source, source)).limit(1);
  return row ? { ok: row.ok, detail: row.detail, since: row.since, checkedAt: row.checkedAt } : null;
}

/**
 * 오늘 본 것(now)을 적는다. 그전 줄이 있고 되는가가 바뀌었으면 notice(그전 상태)로 지은 알림을 한백 관리자에게 — 받은 사람 수를 돌려준다.
 * 줄이 없으면 적기만 한다(그전을 모른다 — 한전은 0149 가 「안 됨」으로 심어 둔다).
 */
export async function recordSourceCheck(
  source: string,
  now: Health,
  notice: (prev: SourceState) => KepcoNotice,
  at: Date = new Date(),
): Promise<{ changed: boolean; notified: number }> {
  return getDb().transaction(async (tx) => {
    const [prev] = await tx.select().from(sourceHealth).where(eq(sourceHealth.source, source)).limit(1).for('update');
    if (!prev) {
      await tx.insert(sourceHealth).values({ source, ok: now.ok, detail: now.detail, since: at, checkedAt: at }).onConflictDoNothing();
      return { changed: false, notified: 0 };
    }
    if (prev.ok === now.ok) {
      await tx.update(sourceHealth).set({ detail: now.detail, checkedAt: at }).where(eq(sourceHealth.source, source));
      return { changed: false, notified: 0 };
    }
    await tx.update(sourceHealth).set({ ok: now.ok, detail: now.detail, since: at, checkedAt: at }).where(eq(sourceHealth.source, source));
    const notified = await notifySourceHealth(tx, notice({ ok: prev.ok, detail: prev.detail, since: prev.since, checkedAt: prev.checkedAt }));
    return { changed: true, notified };
  });
}
