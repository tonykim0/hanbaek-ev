/**
 * 접수 메모 → 계약 갈래의 진행현황 글 (한백 2026-12-01 「비고 란 … 메모란으로 바꿔주고 올리면 진행현황 및 메모으로 들어가게」).
 *
 * 그전 「비고」는 projects.note 에 들어가 현장 정보 밑 한 줄로만 보였다 — 답도, 고치기도, 알림도 없었다.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getRepository } from '@/lib/data';
import { getDb } from '@/lib/db/client';
import { notifications, projects } from '@/lib/db/schema';
import { checkDraft } from '@/lib/intake-validate';
import { NOTE_MAX } from '@/types/project';
import { actorOf, draft, USERS } from './kit';

const repo = getRepository();
const admin = actorOf(USERS.admin);
const navy = actorOf(USERS.navy);
const made: string[] = [];

afterAll(async () => {
  for (const id of made) await repo.deleteProject(id, admin);
});

describe('접수 메모', () => {
  it('★협력사가 적은 메모는 계약 갈래의 첫 글이 되고 한백에게 알림이 간다★', async () => {
    // 협력사 접수 — 영업사·시공사는 접수자의 소속이다
    const id = await repo.createProject(draft({ note: '  20만원 차감 · 6개월 150원/kWh  ' }), navy);
    made.push(id);

    const d = (await repo.getProject(id, { role: 'admin', org: null }))!;
    expect(d.notes).toHaveLength(1);
    expect(d.notes[0]).toMatchObject({ author: '네이비인프라', body: '20만원 차감 · 6개월 150원/kWh', scope: '계약' });

    // 옛 칸에는 남기지 않는다 — 같은 말을 두 자리에 두지 않는다
    const [row] = await getDb().select({ note: projects.note }).from(projects).where(eq(projects.id, id));
    expect(row.note).toBeNull();

    // 그 현장의 기록을 같이 쓰는 사람 — 한백 관리자는 받고, 쓴 본인은 안 받는다
    const got = await getDb().select({ userId: notifications.userId }).from(notifications)
      .where(and(eq(notifications.projectId, id), eq(notifications.noteId, d.notes[0].id)));
    const who = got.map((g) => g.userId);
    expect(who).toContain('admin');
    expect(who).not.toContain('navy');
  });

  it('한백이 대신 접수하면 쓴 쪽은 「한백」 — 그 현장의 협력사가 알림을 받는다', async () => {
    const id = await repo.createProject(draft({ note: '지식산업센터 입니다' }), admin);
    made.push(id);
    const d = (await repo.getProject(id, { role: 'admin', org: null }))!;
    expect(d.notes.map((n) => [n.author, n.scope])).toEqual([['한백', '계약']]);
    const got = await getDb().select({ userId: notifications.userId }).from(notifications)
      .where(eq(notifications.noteId, d.notes[0].id));
    // 영업사(네이비인프라) 계정이 받는다 — 개발 DB 에 시공사(대상전력) 계정이 늘 있지는 않아 그쪽은 묻지 않는다
    const who = got.map((g) => g.userId);
    expect(who).toContain('navy');
    expect(who).not.toContain('admin');
  });

  it('비었거나 빈칸뿐이면 글을 만들지 않는다', async () => {
    const id = await repo.createProject(draft({ note: '   ' }), navy);
    made.push(id);
    const d = (await repo.getProject(id, { role: 'admin', org: null }))!;
    expect(d.notes).toHaveLength(0);
  });

  it('글 한 줄의 한도를 넘으면 접수 검증이 막는다 — 칸은 「메모」', () => {
    const c = checkDraft(draft({ note: 'ㄱ'.repeat(NOTE_MAX + 1) }));
    expect(c.issues).toContainEqual({ field: 'note', message: `메모는 ${NOTE_MAX}자까지 남길 수 있습니다.` });
    expect(checkDraft(draft({ note: 'ㄱ'.repeat(NOTE_MAX) })).issues.some((i) => i.field === 'note')).toBe(false);
  });
});
