'use client';

/**
 * 진행현황 및 메모의 줄기 — 입력칸과 글 목록. 전기차 현장 상세(components/project/ProgressLog — 탭마다 한 갈래)와 태양광 현장 상세
 * (components/solar/SiteDetail — 한 줄기, 2026-12-08)가 같이 쓴다. 머리(제목 · 건수)와 둘레는 부르는 쪽이 그린다 — 전기차는 탭 안의
 * 한 구역, 태양광은 제 판이다. 글 · 알림은 사업마다 따로 남는다(project_notes · solar_site_notes) — 같이 쓰는 것은 이 모양뿐이다.
 *
 * ★어느 칸에도 안 들어가는 사정이 여기 온다.★ 관리사무소가 공사를 미뤘다, 한전 불입이 지연됐다, 운영사 승인이 늦다 — 날짜 칸이나 서류
 * 칸으로는 적을 수 없고, 그렇다고 전화로만 오가면 다음 사람이 알 수 없는 것들이다.
 *
 * 감사로그와 다르다. 감사로그는 「무슨 값이 무엇으로 바뀌었나」를 기계가 남기고, 여기는 「무슨 일이 있었나」를 사람이 남긴다.
 *
 * 자기가 쓴 것은 고치고(고친 흔적이 남는다) 지운다(한백 지시 2026-08-30) — 남의 글은 둘 다 못 한다. 잘못 눌러 남긴 줄과 딴 현장에 적은
 * 글은 고치기로는 지울 수 없었다(빈 내용은 저장이 막힌다). 지운 글은 감사기록에 통째로 남는다 — 화면에서 사라지는 것과 없던 일이 되는
 * 것은 다르다. 사람 이름은 안 적는다 — 회사마다 계정이 하나라 이름이 늘 같다. 대신 어느 쪽이 썼는지 남긴다.
 */
import { useEffect, useState } from 'react';
import { useAction } from '@/lib/use-action';
import { Btn, Err, FIELD, TEXT } from '@/components/ui';
import { NOTIFICATIONS_CHANGED } from '@/lib/notify-events';

/** 글 한 줄 — 전기차 ProjectNote · 태양광 SiteNote 가 다 이 모양이다 */
export interface ThreadNote {
  id: string;
  /** 쓴 쪽 — 「한백」 또는 협력사 이름 */
  author: string;
  body: string;
  /** 남긴 시각 (YYYY-MM-DD HH:mm) */
  at: string;
  /** 고친 시각 — null 이면 처음 쓴 그대로 */
  editedAt: string | null;
}

export function NoteThread({
  endpoint, extra, readScope, notes, author, canPost, fresh = [], unread = false, placeholder,
}: {
  /** 글 주소 — POST { body, ...extra } 남기기 · PATCH { noteId, body } 고치기 · DELETE { noteId } 지우기 */
  endpoint: string;
  /** 남길 때 같이 보내는 값 — 전기차는 갈래(scope) */
  extra?: Record<string, unknown>;
  /** 이 줄기를 열면 읽음으로 찍을 범위 — /api/notifications/read 의 몸(전기차 { projectId, scope } · 태양광 { solarSiteId }) */
  readScope: Record<string, unknown>;
  /** ★이 줄기의 글만 넘긴다★ — 거르는 것은 부르는 쪽이 한다 */
  notes: ThreadNote[];
  /** 지금 남기면 붙을 이름 — 서버가 적는 값과 같다 */
  author: string;
  /**
   * 남길 수 있는 사람인가 — ★열람 전용에게는 입력칸을 주지 않는다★ (2026-09-18). 그전에는 칸이 늘 서 있었고, 재무팀이 적어
   * 「남기기」를 누르면 서버가 403 으로 거절했다(화면 규칙: 눌리는 단추는 되는 일이어야 한다). 목록은 그대로 읽는다.
   */
  canPost: boolean;
  /**
   * 내가 아직 안 읽은 글 — 상대방이 남겨 알림이 온 것(lib/notify.ts · 2026-10-05). 「새 글」로 보인다.
   * ★이 줄기를 열면 그 범위의 알림을 읽음으로 찍는다★ — 표시는 이 화면에 있는 동안 남는다(무엇이 새것이었는지 읽는 중에 사라지면 못 찾는다).
   */
  fresh?: string[];
  /** 이 범위에 안 읽은 알림이 있다 — 글이 아닌 것(반려·보완요청)까지. 열면 읽음으로 찍는다 */
  unread?: boolean;
  /** 입력칸의 예 — 그 자리에서 흔한 사정 하나 */
  placeholder: string;
}) {
  const { busy, error, run } = useAction();
  const [body, setBody] = useState('');
  const isHanbaek = author === '한백';
  /* 처음 연 때의 새 글 — 읽음을 찍은 뒤에도 이 화면에서는 표시를 지킨다 */
  const [freshHere] = useState(() => new Set(fresh.filter((id) => notes.some((n) => n.id === id))));
  // 범위는 값으로 견준다 — 부르는 쪽이 그릴 때마다 새 객체를 넘겨도 한 번만 찍게
  const readKey = JSON.stringify(readScope);
  useEffect(() => {
    if (freshHere.size === 0 && !unread) return;
    void fetch('/api/notifications/read', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: readKey,
    })
      .then(() => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED)))
      .catch(() => {
        /* 못 찍으면 알림이 남을 뿐 — 다음에 열 때 다시 찍는다 */
      });
  }, [freshHere, unread, readKey]);

  async function save() {
    if (!body.trim()) return;
    const ok = await run({
      url: endpoint,
      body: { ...extra, body },
      fail: '남기지 못했습니다.',
    });
    if (ok) setBody('');
  }

  /*
   * ★상자를 겹치지 않는다.★
   * 예전에는 머리말 카드 안에 회색 상자, 그 안에 흰 상자, 그 안에 입력칸이었다 — 네 겹이다.
   * 겹칠수록 안쪽 것이 무엇에 속하는지가 오히려 흐려진다.
   *
   * 지금은 얇은 선 하나로 구역을 가르고, 상자는 입력칸 자기 것 하나만 남긴다.
   * 목록도 줄 사이 선으로만 가른다 — 왼쪽 색 띠가 누가 썼는지를 이미 말해준다.
   */
  return (
    <>
      {/*
        * 입력칸을 늘 펴 둔다. 「특이사항 남기기」 버튼을 한 번 눌러야 칸이 나오게 했더니,
        * 적을 자리가 있다는 것 자체가 안 보였다 — 적게 만들려면 칸이 먼저 있어야 한다.
        * 쓸 수 없는 사람(열람 전용)에게는 아예 안 그린다 — 눌리는 단추는 되는 일이어야 한다.
        */}
      {canPost && (
        <>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={2}
            placeholder={placeholder}
            className={`${FIELD} resize-y leading-relaxed`}
          />
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Btn size="sm" disabled={!body.trim()} busy={busy} busyLabel="남기는 중…" onClick={save}>
              남기기
            </Btn>
            {/*
              * 누구 이름으로 남는지 — 버튼 옆에 둔다. 위에 따로 줄을 만들 값이 아니다.
              * 적기 시작할 때만 나온다 (한백 지시 2026-08-25) — 빈 칸 옆의 이름표는 남길 것이
              * 없는데도 누가 남기는지를 말하고 있어서, 칸이 비어 보이지 않게만 한다.
              * 협력사 이름표는 사업 색 채움 짝(fill · on-fill)이다 — 태양광 귤색 위 흰 글자는 안 읽힌다.
              */}
            {body.trim() && (
              <span
                className={`rounded-tag px-1.5 py-0.5 text-tiny leading-tight font-black ${
                  isHanbaek ? 'bg-slate-900 text-white' : 'bg-brand-fill text-brand-on-fill'
                }`}
              >
                {author}
              </span>
            )}
            <Err>{error}</Err>
          </div>
        </>
      )}

      {/* 「아직 없습니다」를 적지 않는다 — 머리의 0건이 이미 그 말이다 */}
      {/* 목록이 길어도 박스는 안 길어진다 — 안에서 스크롤한다(한백 지적: 박스가 너무 길다) */}
      {notes.length > 0 && (
        <ol className="mt-3 max-h-[340px] divide-y divide-slate-100 overflow-y-auto">
          {notes.map((n) => (
            <NoteItem key={n.id} endpoint={endpoint} note={n} author={author} fresh={freshHere.has(n.id)} />
          ))}
        </ol>
      )}
    </>
  );
}

/**
 * 진행현황 한 줄.
 *
 * 누가 남겼는지가 내용보다 먼저 읽혀야 한다 — 같은 현장에서 한백과 협력사가 번갈아 적으므로
 * 이름표만으로는 훑을 때 구분되지 않는다. 왼쪽 색 띠로 가른다(한백 검정 · 협력사 사업 색).
 *
 * 자기가 쓴 것만 고칠 수 있다. 고치면 「수정됨」이 붙는다 — 조용히 바뀌면 옛 내용을 기억하는
 * 사람이 무엇이 맞는지 알 수 없다.
 */
function NoteItem({
  endpoint, note, author, fresh,
}: {
  endpoint: string;
  note: ThreadNote;
  /** 보고 있는 쪽의 이름 — 이것과 같으면 자기 글이다 */
  author: string;
  /** 알림으로 온, 아직 안 읽었던 글 */
  fresh: boolean;
}) {
  const { busy, busyKey, error, setError, run } = useAction();
  const [editing, setEditing] = useState(false);
  /** 삭제는 한 번 더 묻는다 — 되돌릴 수 없다 */
  const [asking, setAsking] = useState(false);
  const [body, setBody] = useState(note.body);

  const byHanbaek = note.author === '한백';
  const mine = note.author === author;

  async function save() {
    if (!body.trim()) return;
    const ok = await run({
      url: endpoint,
      method: 'PATCH',
      body: { noteId: note.id, body },
      fail: '고치지 못했습니다.',
    });
    if (ok) setEditing(false);
  }

  async function remove() {
    const ok = await run({
      key: 'del',
      url: endpoint,
      method: 'DELETE',
      body: { noteId: note.id },
      fail: '지우지 못했습니다.',
    });
    if (ok) setAsking(false);
  }

  return (
    <li
      className={`border-l-[3px] py-2 pl-3 ${
        byHanbaek ? 'border-l-slate-800' : 'border-l-brand-500'
      } ${fresh ? 'bg-amber-50' : ''}`}
    >
      {/*
        * ★한 줄로 못 박는다★ (한백 지적 2026-08-30 「메모가 남겨지면 UI 도 너무 구려」).
        * flex-wrap 줄에 flex-1 빈 칸을 끼워 두었더니, 좁은 자리(현장 상세의 아래 단)에서
        * 그 빈 칸이 첫 줄을 다 먹고 단추가 한 줄에 하나씩 떨어져 ★넉 줄★이 됐다:
        *   한백 / 2026-08-30 17:07 / 수정 / 삭제
        * 접히지 않게 두 덩이로 나눈다 — 왼쪽(누가·언제)은 줄어들고 오른쪽(동작)은 안 줄어든다.
        */}
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-baseline gap-2 overflow-hidden">
          <span
            className={`shrink-0 rounded-tag px-1.5 py-0.5 text-tiny leading-tight font-black ${
              byHanbaek ? 'bg-slate-900 text-white' : 'bg-brand-100 text-brand-900'
            }`}
          >
            {note.author}
          </span>
          <span className={`shrink-0 tabular-nums ${TEXT.meta}`}>{note.at}</span>
          {fresh && <span className="shrink-0 rounded-tag bg-amber-500 px-1.5 py-0.5 text-tiny leading-tight font-black text-white">새 글</span>}
          {note.editedAt && (
            <span className={`shrink-0 ${TEXT.meta}`} title={`${note.editedAt} 에 고침`}>
              수정됨
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-1">
        {mine && !editing && !asking && (
          <>
            <Btn size="sm" kind="quiet" onClick={() => { setBody(note.body); setEditing(true); }}>
              수정
            </Btn>
            {/* 되돌릴 수 없는 쪽은 글자 단추로 끝에 — 자주 누르는 것과 붙여 두지 않는다(화면 규칙 8) */}
            <Btn size="sm" kind="undo" onClick={() => setAsking(true)}>
              삭제
            </Btn>
          </>
        )}
        {asking && (
          <>
            <Btn size="sm" kind="undo" busy={busyKey === 'del'} busyLabel="삭제 중…" onClick={remove}>
              삭제합니다
            </Btn>
            <Btn size="sm" kind="quiet" disabled={busy} onClick={() => { setAsking(false); setError(null); }}>
              취소
            </Btn>
          </>
        )}
        </span>
      </div>
      {asking && <Err className="mt-1 block">{error}</Err>}

      {editing ? (
        <div className="mt-1.5 flex flex-col gap-1.5">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            autoFocus
            className={`${FIELD} resize-y leading-relaxed`}
          />
          <div className="flex items-center gap-1.5">
            <Btn size="sm" disabled={!body.trim()} busy={busy} busyLabel="고치는 중…" onClick={save}>
              저장
            </Btn>
            <Btn
              size="sm"
              kind="side"
              disabled={busy}
              onClick={() => { setEditing(false); setBody(note.body); setError(null); }}
            >
              취소
            </Btn>
            <Err>{error}</Err>
          </div>
        </div>
      ) : (
        <p className="mt-1 whitespace-pre-wrap break-keep text-base leading-relaxed text-slate-700">
          {note.body}
        </p>
      )}
    </li>
  );
}
