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
 * ★「지금 상황」(now — 태양광 현장만, 2026-12-10)★ — 글 하나를 맨 위에 세운다. 남길 때 「지금 상황으로」를 고르거나 목록의 글을 올린다.
 * 현장마다 하나라 새로 올리면 앞의 것은 목록으로 돌아간다(고정 목록처럼 쌓여 낡지 않게). 확인할 날은 골라도 되고 비워도 된다 — 지나면
 * 빨간 「지남」. 올리고 내리는 것은 남길 수 있는 사람 모두다(남의 글도). 판정 · 저장은 lib/solar/site-now · lib/data/solar-site-notes.
 *
 * ★파일 붙이기(attach — 태양광 현장만, 2026-12-11 사용자 「첨부파일 넣는것도 진행현황 및 메모에 넣을 수 있도록」)★ — 입력칸 밑의 「파일
 * 첨부」로 고른 장을 「남기기」 때 올려 그 글에 붙인다. 파일이 있으면 글은 비워도 된다. 붙은 장은 글 밑에 줄로 서고(사진 · PDF · txt 는 미리보기),
 * 자기 쪽 글의 장은 뺀다(되묻는다 — 저장소에서도 지워진다). 글이 비고 마지막 장을 빼면 그 글이 없어진다(저장소가 지운다).
 *
 * 자기가 쓴 것은 고치고(고친 흔적이 남는다) 지운다(한백 지시 2026-08-30) — 남의 글은 둘 다 못 한다. 잘못 눌러 남긴 줄과 딴 현장에 적은
 * 글은 고치기로는 지울 수 없었다(빈 내용은 저장이 막힌다). 지운 글은 감사기록에 통째로 남는다 — 화면에서 사라지는 것과 없던 일이 되는
 * 것은 다르다. 사람 이름은 안 적는다 — 회사마다 계정이 하나라 이름이 늘 같다. 대신 어느 쪽이 썼는지 남긴다.
 */
import { useEffect, useRef, useState } from 'react';
import { useAction } from '@/lib/use-action';
import { Btn, Confirm, EditValue, Empty, Err, FIELD, GroupHead, Tag, TEXT } from '@/components/ui';
import FileViewer, { downloadHref } from '@/components/FileViewer';
import FileRow from '@/components/solar/FileRow';
import { sizeLabel } from '@/lib/file-kind';
import { uploadEach } from '@/lib/upload-each';
import { DatePicker } from '@/components/DatePicker';
import { dayLabel } from '@/components/site-survey/bits';
import { NOTIFICATIONS_CHANGED } from '@/lib/notify-events';
import { today } from '@/lib/date';
import { dueStateOf } from '@/lib/solar/site-now';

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
  /** 붙은 파일 — 태양광 현장의 글만(2026-12-11). 전기차 글에는 없다 */
  files?: ThreadFile[];
}

/** 글에 붙은 파일 한 장 */
export interface ThreadFile {
  url: string;
  name: string;
  size: number;
  /** 붙인 때(ISO) */
  at: string;
}

/** 파일 한 장을 올린다 — 실패하면 「파일명 — 까닭」을 던진다. 올린 자리를 남기기의 몸(files)에 싣는다 */
export type NoteUploader = (file: File, onPct: (pct: number) => void) => Promise<Uploaded>;

/** 글 하나에 붙이는 장 수 — 서버(lib/solar/sites NOTE_FILES_MAX)와 같다 */
const FILES_MAX = 20;

type Uploaded = { blobUrl: string; filename: string };
type Picked = { file: File; up?: Uploaded };

/** 지금 상황 — 맨 위의 글 하나와 그것을 바꾸는 주소 */
export interface ThreadNow {
  /** 지금 상황인 글 — 목록(notes)에서는 부르는 쪽이 빼고 넘긴다 */
  note: (ThreadNote & { due: string | null }) | null;
  /** PUT { noteId, due } — 올리기 · 확인할 날 바꾸기 · 내리기(noteId null) */
  endpoint: string;
}

export function NoteThread({
  endpoint, extra, readScope, notes, author, canPost, fresh = [], unread = false, placeholder, now, compact = false, attach,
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
  /** 지금 상황 — 주면 맨 위에 선다(태양광 현장). 전기차는 안 준다 */
  now?: ThreadNow;
  /**
   * 입력칸을 한 줄로 접어 둔다 — 누르면 두 줄로 펴지고 「지금 상황으로」 · 「남기기」가 선다(태양광 현장 상세 · 2026-12-10 사용자 「best practice
   * 감안해서 다시 검토」). 글이 없는 현장에서도 판이 190px 이라 그 밑의 할 일이 그만큼 밀렸다. 칸은 그대로 보인다(단추 뒤에 숨기지 않는다 —
   * 밑의 주석). 전기차 탭은 안 준다.
   */
  compact?: boolean;
  /** 파일 붙이기 — 주면 입력칸 밑에 「파일 첨부」가 선다(태양광 현장). 전기차는 안 준다 */
  attach?: NoteUploader;
}) {
  const { busy, error, setError, run } = useAction();
  const [body, setBody] = useState('');
  /** 남길 때 실을 장 — 고른 차례대로. up 은 이미 올라간 자리(글을 못 남겨 다시 누를 때 다시 올리지 않는다) */
  const [picked, setPicked] = useState<Picked[]>([]);
  const [uploading, setUploading] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  /** 이 글을 지금 상황으로 남기나 · 그 확인할 날 */
  const [asNow, setAsNow] = useState(false);
  const [due, setDue] = useState<string | null>(null);
  /** compact 일 때 펴져 있나 — 칸에 초점이 있거나 적은 글 · 고른 것이 있으면 편다 */
  const [focused, setFocused] = useState(false);
  const expanded = !compact || focused || !!body || asNow || picked.length > 0;
  const ready = !!body.trim() || picked.length > 0;
  const isHanbaek = author === '한백';
  /* 처음 연 때의 새 글 — 읽음을 찍은 뒤에도 이 화면에서는 표시를 지킨다(지금 상황인 글도) */
  const [freshHere] = useState(
    () => new Set(fresh.filter((id) => notes.some((n) => n.id === id) || now?.note?.id === id)),
  );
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
    if (!ready || uploading) return;
    setError(null);
    // 고른 장을 먼저 올린다 — 못 올린 장이 하나라도 있으면 남기지 않는다(올라간 장은 기억해 두고, 다시 누르면 못 올린 장만 올린다)
    let items = picked;
    if (attach && items.some((p) => !p.up)) {
      const ups = new Map<File, Uploaded>();
      const { failed } = await uploadEach(
        items.filter((p) => !p.up).map((p) => p.file),
        async (file, onPct) => {
          const up = await attach(file, onPct);
          ups.set(file, up);
          return up;
        },
        (i, n, pct) => setUploading(`올리는 중 ${i + 1}/${n} · ${pct}%`),
      );
      setUploading(null);
      items = items.map((p) => (p.up ? p : { ...p, up: ups.get(p.file) }));
      setPicked(items);
      if (failed.length) {
        setError(failed.join(' · '));
        return;
      }
    }
    const files = items.flatMap((p) => (p.up ? [p.up] : []));
    const ok = await run({
      url: endpoint,
      body: { ...extra, body, ...(files.length ? { files } : {}), ...(asNow ? { now: true, due } : {}) },
      fail: '남기지 못했습니다.',
    });
    if (ok) {
      setBody('');
      setPicked([]);
      setAsNow(false);
      setDue(null);
      setFocused(false);
    }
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
      {now && (
        <div>
          <GroupHead title="지금 상황" />
          {now.note ? (
            <div className="mt-1.5">
              <NoteItem
                endpoint={endpoint}
                note={now.note}
                author={author}
                fresh={freshHere.has(now.note.id)}
                pinned={{ endpoint: now.endpoint, due: now.note.due, canSet: canPost }}
              />
            </div>
          ) : (
            <p className={`mt-1 ${TEXT.body}`}>
              <Empty kind="wait" />
            </p>
          )}
        </div>
      )}
      {/*
        * 입력칸을 늘 펴 둔다. 「특이사항 남기기」 버튼을 한 번 눌러야 칸이 나오게 했더니,
        * 적을 자리가 있다는 것 자체가 안 보였다 — 적게 만들려면 칸이 먼저 있어야 한다.
        * 쓸 수 없는 사람(열람 전용)에게는 아예 안 그린다 — 눌리는 단추는 되는 일이어야 한다.
        */}
      {canPost && (
        <div
          className={now ? 'mt-4 border-t border-slate-100 pt-4' : ''}
          onFocus={() => setFocused(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
          }}
        >
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={expanded ? 2 : 1}
            placeholder={placeholder}
            aria-label="진행현황 및 메모 남기기"
            className={`${FIELD} resize-y leading-relaxed`}
          />
          {/* 실을 장 — 고른 차례대로. 빼기는 남기기 전까지만(올린 뒤에는 글의 장으로 뺀다) */}
          {picked.length > 0 && (
            <ul aria-label="붙일 파일" className="mt-1.5 flex flex-wrap gap-1.5">
              {picked.map((p, i) => (
                <li key={`${p.file.name}-${i}`} className="inline-flex max-w-full items-center gap-1.5 rounded-tag border border-slate-200 bg-slate-50 py-0.5 pl-2 pr-1">
                  <span className={`min-w-0 truncate ${TEXT.body}`}>{p.file.name}</span>
                  <span className={`shrink-0 tabular-nums ${TEXT.meta}`}>{sizeLabel(p.file.size)}</span>
                  <button
                    type="button"
                    aria-label={`${p.file.name} 빼기`}
                    disabled={busy || !!uploading}
                    onClick={() => setPicked((x) => x.filter((_, j) => j !== i))}
                    className="shrink-0 rounded-ctl px-1 text-small font-bold text-slate-500 hover:bg-slate-200 hover:text-slate-800 disabled:cursor-not-allowed"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          {/* 밑의 줄을 누를 때 칸의 초점을 뺏지 않는다 — Safari 는 체크 칸 · 단추를 눌러도 초점을 주지 않아, 빈 칸이 접히며 누른 것이 사라졌다 */}
          <div
            className={`mt-1.5 flex-wrap items-center gap-2 ${expanded ? 'flex' : 'hidden'}`}
            onMouseDown={(e) => {
              if (compact) e.preventDefault();
            }}
          >
            {/*
              * 지금 상황으로 남길지 — 체크 칸이다(2026-12-10 사용자 「best practice 맞아?」). 처음엔 「남기기」 앞의 테두리 칩이라 남기는
              * 단추가 둘(「지금 상황으로」 · 「남기기」)로 읽혔다. 고르면 확인할 날을 고를 칸이 선다(비워도 된다) — 남기는 단추는 하나다.
              */}
            {now && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-small font-bold text-slate-700">
                <input type="checkbox" checked={asNow} onChange={(e) => setAsNow(e.target.checked)} className="h-4 w-4 accent-brand-600" />
                지금 상황으로 올리기
              </label>
            )}
            {now && asNow && <DatePicker ariaLabel="확인할 날" value={due} onChange={setDue} empty="확인할 날" size="sm" />}
            {attach && (
              <>
                <Btn
                  size="sm"
                  kind="side"
                  disabled={picked.length >= FILES_MAX || busy || !!uploading}
                  onClick={() => picker.current?.click()}
                >
                  {picked.length >= FILES_MAX ? `파일 ${FILES_MAX}개 — 더 못 붙임` : '파일 첨부'}
                </Btn>
                <input
                  ref={picker}
                  type="file"
                  multiple
                  hidden
                  onChange={(e) => {
                    const list = [...(e.target.files ?? [])];
                    e.target.value = ''; // 같은 파일을 다시 골라도 바뀜으로 잡히게
                    setPicked((x) => [...x, ...list.map((file) => ({ file }))].slice(0, FILES_MAX));
                  }}
                />
              </>
            )}
            <Btn size="sm" disabled={!ready} busy={busy || !!uploading} busyLabel={uploading ?? '남기는 중…'} onClick={save}>
              {picked.length ? `남기기 · 파일 ${picked.length}개` : '남기기'}
            </Btn>
            {/*
              * 누구 이름으로 남는지 — 버튼 옆에 둔다. 위에 따로 줄을 만들 값이 아니다.
              * 적기 시작할 때만 나온다 (한백 지시 2026-08-25) — 빈 칸 옆의 이름표는 남길 것이
              * 없는데도 누가 남기는지를 말하고 있어서, 칸이 비어 보이지 않게만 한다.
              * 협력사 이름표는 사업 색 채움 짝(fill · on-fill)이다 — 태양광 귤색 위 흰 글자는 안 읽힌다.
              */}
            {ready && (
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
        </div>
      )}

      {/* 「아직 없습니다」를 적지 않는다 — 머리의 0건이 이미 그 말이다 */}
      {/* 목록이 길어도 박스는 안 길어진다 — 안에서 스크롤한다(한백 지적: 박스가 너무 길다) */}
      {notes.length > 0 && (
        <ol className="mt-3 max-h-[340px] divide-y divide-slate-100 overflow-y-auto">
          {notes.map((n) => (
            <NoteItem
              key={n.id}
              endpoint={endpoint}
              note={n}
              author={author}
              fresh={freshHere.has(n.id)}
              pin={now && canPost ? now.endpoint : undefined}
            />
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
  endpoint, note, author, fresh, pinned, pin,
}: {
  endpoint: string;
  note: ThreadNote;
  /** 보고 있는 쪽의 이름 — 이것과 같으면 자기 글이다 */
  author: string;
  /** 알림으로 온, 아직 안 읽었던 글 */
  fresh: boolean;
  /** 지금 상황인 글 — 목록의 한 줄이 아니라 맨 위에 서고, 밑에 확인할 날과 「내리기」가 붙는다 */
  pinned?: { endpoint: string; due: string | null; canSet: boolean };
  /** 목록의 글을 지금 상황으로 올리는 주소 — 올릴 수 있는 사람에게만 */
  pin?: string;
}) {
  const { busy, busyKey, error, setError, run } = useAction();
  const [editing, setEditing] = useState(false);
  /** 삭제는 한 번 더 묻는다 — 되돌릴 수 없다 */
  const [asking, setAsking] = useState(false);
  const [body, setBody] = useState(note.body);
  const files = note.files ?? [];
  const [viewing, setViewing] = useState<ThreadFile | null>(null);
  /** 뺄 장 — 되묻는다(저장소에서도 지워진다) */
  const [dropping, setDropping] = useState<ThreadFile | null>(null);
  const drop = useAction();

  const byHanbaek = note.author === '한백';
  const mine = note.author === author;
  // 파일이 붙은 글은 글을 비워도 된다
  const savable = !!body.trim() || files.length > 0;

  async function save() {
    if (!savable) return;
    const ok = await run({
      url: endpoint,
      method: 'PATCH',
      body: { noteId: note.id, body },
      fail: '고치지 못했습니다.',
    });
    if (ok) setEditing(false);
  }

  /** 지금 상황 — 올리기(noteId) · 확인할 날 바꾸기 · 내리기(null) */
  const setNow = (url: string, noteId: string | null, due: string | null, key: string, fail: string) =>
    run({ key, url, method: 'PUT', body: { noteId, due }, fail });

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

  // 지금 상황인 글은 목록 밖(맨 위)에 서서 li 가 아니다
  const Row = pinned ? 'div' : 'li';
  return (
    <Row
      className={`group/note border-l-[3px] py-2 pl-3 ${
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
        {/*
          * 목록의 글을 지금 상황으로 — 줄마다 서면 목록이 단추로 덮여, 손을 얹거나 초점이 올 때만 보인다(손이 없는 화면은 늘 · EditValue 의
          * 연필과 같은 꼴). 남의 글도 올린다(현장의 사정은 같이 쓰는 것이다)
          */}
        {pin && !editing && !asking && (
          <Btn
            size="sm"
            kind="quiet"
            busy={busyKey === 'pin'}
            busyLabel="올리는 중…"
            className="opacity-0 focus-visible:opacity-100 group-hover/note:opacity-100 [@media(hover:none)]:opacity-100"
            onClick={() => void setNow(pin, note.id, null, 'pin', '지금 상황으로 올리지 못했습니다.')}
          >
            지금 상황으로
          </Btn>
        )}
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
      {/* 지우기 · 올리기 · 내리기 · 확인할 날의 실패는 머리 밑에(고치기의 실패는 저장 단추 옆) */}
      {!editing && <Err className="mt-1 block">{error}</Err>}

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
            <Btn size="sm" disabled={!savable} busy={busy} busyLabel="고치는 중…" onClick={save}>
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
        note.body && (
          <p className="mt-1 whitespace-pre-wrap break-keep text-base leading-relaxed text-slate-700">
            {note.body}
          </p>
        )
      )}
      {files.length > 0 && (
        <ul aria-label="붙은 파일" className="mt-1">
          {files.map((f) => (
            <FileRow
              key={f.url}
              file={f}
              at={f.at}
              download={downloadHref(f)}
              onView={() => setViewing(f)}
              onRemove={mine ? () => setDropping(f) : undefined}
            />
          ))}
        </ul>
      )}
      {viewing && <FileViewer file={viewing} onClose={() => setViewing(null)} />}
      <Confirm
        open={dropping !== null}
        title="파일을 뺄까요?"
        detail={
          dropping
            ? `${dropping.name} 이(가) 이 글에서 빠지고 저장소에서도 지워집니다.${!note.body && files.length === 1 ? ' 글이 비어 있어 이 글도 없어집니다.' : ''}`
            : undefined
        }
        confirmLabel="빼기"
        busy={drop.busy}
        busyLabel="빼는 중…"
        error={drop.error}
        onConfirm={async () => {
          if (!dropping) return;
          const ok = await drop.run({ url: endpoint, method: 'DELETE', body: { noteId: note.id, file: dropping.url }, fail: '빼지 못했습니다.' });
          if (ok) setDropping(null);
        }}
        onCancel={() => {
          setDropping(null);
          drop.setError(null);
        }}
      />
      {pinned && !editing && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={TEXT.label}>확인할 날</span>
          <DueValue
            due={pinned.due}
            editable={pinned.canSet}
            busy={busyKey === 'due'}
            onSave={(due) => setNow(pinned.endpoint, note.id, due, 'due', '확인할 날을 바꾸지 못했습니다.')}
          />
          {pinned.canSet && (
            <span className="ml-auto">
              {/* 내린 글은 목록의 제자리로 돌아간다 — 지우는 것이 아니다 */}
              <Btn
                size="sm"
                kind="quiet"
                busy={busyKey === 'unpin'}
                busyLabel="내리는 중…"
                onClick={() => void setNow(pinned.endpoint, null, null, 'unpin', '내리지 못했습니다.')}
              >
                내리기
              </Btn>
            </span>
          )}
        </div>
      )}
    </Row>
  );
}

/**
 * 지금 상황의 확인할 날 — 평소엔 글자(지났으면 빨간 「지남」 · 오늘이면 노란 「오늘」), 눌러야 달력이 열린다(화면 규칙 4). 달력의
 * 「지우기」가 비우기다. 못 바꾸는 사람에게는 글자다.
 */
function DueValue({ due, editable, busy, onSave }: {
  due: string | null;
  editable: boolean;
  busy: boolean;
  onSave: (due: string | null) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const state = dueStateOf(due, today());
  const text = due ? (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className={`${TEXT.body} tabular-nums`}>{dayLabel(due)}</span>
      {state === 'late' && <Tag tone="stop">지남</Tag>}
      {state === 'today' && <Tag tone="warn">오늘</Tag>}
    </span>
  ) : (
    <Empty kind="wait" />
  );
  if (!editable) return text;
  if (!open) {
    return (
      <EditValue label="확인할 날" empty={!due} onClick={() => setOpen(true)}>
        {text}
      </EditValue>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <DatePicker
        ariaLabel="확인할 날"
        value={due}
        disabled={busy}
        autoOpen
        size="sm"
        onChange={async (v) => {
          if (v === due) return setOpen(false);
          if (await onSave(v)) setOpen(false);
        }}
      />
      <Btn kind="quiet" size="sm" disabled={busy} onClick={() => setOpen(false)}>
        닫기
      </Btn>
    </span>
  );
}
