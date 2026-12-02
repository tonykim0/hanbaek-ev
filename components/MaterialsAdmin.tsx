'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import {
  UPLOAD_CATEGORY_KEYS,
  DEFAULT_UPLOAD_GROUP,
  GROUP_KEYS,
  buildMaterialPath,
  categoryLabel,
  groupLabel,
  type MaterialGroup,
} from '@/lib/materials-meta';
import { Btn, Confirm, Err, FIELD, FIELD_BASE, GroupHead, PANEL, Saved, SectionHead, TEXT } from '@/components/ui';
import { BLOB_ACCESS } from '@/lib/blob/path';

/** 이 크기를 넘으면 분할 업로드 — 대용량 파일 실패 시 해당 조각만 재시도됩니다 */
const MULTIPART_THRESHOLD = 10 * 1024 * 1024;

interface Progress {
  fileName: string;
  percentage: number;
  done: boolean;
}

/**
 * 자료실 관리 — 운영사 자료 올리기 · 분류 옮기기 · 이름 바꾸기 · 삭제.
 *
 * ★따로 쓰는 관리자 비밀번호는 걷었다★ (2026-12-03 사용자 「자료실 관리 비밀번호 없애」). 포털 시절(로그인 없던 때)의
 * 문이었고, 콘솔로 들인 뒤에는 로그인 + 한백 관리자 문((write) 레이아웃 · 라우트의 requireAdmin) 위에 한 번 더 묻는
 * 겹문이었다. 태양광 자료실과 같은 문이다.
 *
 * 올리기는 태양광 자료실과 같은 모양이다 — 운영사 · 분류를 고르고 「파일 골라 올리기」를 누르면 고른 파일이 바로
 * 올라간다(고르기 → 따로 「올리기」 두 번 누르던 것). 파일명이 그대로 자료명이고, 같은 이름이면 교체된다(옛 본은
 * 서버가 materials-archive/ 에 한 부 보관한다 — upload-token 라우트). 교체했는지는 끝난 뒤 그 자리에 적는다.
 */
export default function MaterialsAdmin({ groups, storageMissing = false }: {
  groups: MaterialGroup[];
  /** 파일 저장소가 연결되지 않음 — 올리면 실패하니 단추가 그 까닭을 말한다(화면 규칙 3) */
  storageMissing?: boolean;
}) {
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);

  const [group, setGroup] = useState<string>(DEFAULT_UPLOAD_GROUP);
  const [category, setCategory] = useState('sales');
  const [progress, setProgress] = useState<Progress[]>([]);
  /** 올리는 중 — 이름 바꾸기 · 옮기기 · 삭제(rowBusy)와 따로 센다: 올리는 동안 줄 단추가 같이 「…중」이 되지 않게 */
  const [uploading, setUploading] = useState(false);
  const [uploadDone, setUploadDone] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  /** 손대는 중인 줄(주소) — 그 줄의 단추만 「…중」이 되고 나머지 줄은 잠긴다 */
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  /*
   * 줄의 결과 — ★경로(pathname)로 짝짓는다★: 이름을 바꾸거나 분류를 옮기면 그 줄의 주소가 바뀌므로, 옛 주소로 짝지으면 새 목록에서
   * 결과가 사라졌다(라우트가 돌려준 새 경로로 짝짓는다).
   */
  const [rowResult, setRowResult] = useState<{ key: string; kind: 'ok' | 'err'; text: string } | null>(null);
  /** 이름을 고치는 중인 줄 — 평소엔 글자, 고칠 때만 입력칸(화면 규칙 4) */
  const [renaming, setRenaming] = useState<{ url: string; value: string } | null>(null);
  /** 지운 결과 — 지운 줄은 목록에서 사라지므로 그 줄 밑이 아니라 「올라간 자료」 머리에 선다(화면 규칙 9) */
  const [gone, setGone] = useState<string | null>(null);
  /** 지울지 묻는 중인 자료 — null 이면 안 묻는 중 */
  const [asking, setAsking] = useState<{ url: string; pathname: string; title: string } | null>(null);

  /*
   * ★목록을 새로 받는 동안도 잠근다★ (2026-12-03 끝까지 눌러 보다 찾음) — 옮기거나 이름을 바꾼 뒤 router.refresh() 가
   * 새 목록을 그리기 전에는 줄이 옛 주소를 쥐고 있다. 그 사이 「삭제」를 누르면 없는 파일을 지우려다 실패했다.
   * transition 안의 refresh 는 새 목록이 그려질 때까지 pending 이다.
   */
  const [refreshing, startRefresh] = useTransition();
  const refresh = () => startRefresh(() => router.refresh());
  const locked = uploading || rowBusy !== null || refreshing;

  async function upload(files: File[]) {
    if (files.length === 0) return;
    setUploading(true);
    setUploadDone(null);
    setUploadError(null);
    setRowResult(null);
    setGone(null);
    setProgress(files.map((f) => ({ fileName: f.name, percentage: 0, done: false })));

    let replaced = 0;
    let sent = 0;
    try {
      const { put } = await import('@vercel/blob/client');

      for (const file of files) {
        const pathname = buildMaterialPath(group, category, file.name);

        const tokenRes = await fetch('/api/materials/upload-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pathname }),
        });
        const tokenData = (await tokenRes.json().catch(() => null)) as {
          token?: string;
          replaced?: boolean;
          error?: string;
        } | null;

        if (!tokenRes.ok || !tokenData?.token) {
          throw new Error(`${file.name} — ${tokenData?.error ?? '올리지 못했습니다.'}`);
        }

        await put(pathname, file, {
          access: BLOB_ACCESS,
          token: tokenData.token,
          multipart: file.size > MULTIPART_THRESHOLD,
          onUploadProgress: ({ percentage }) => {
            setProgress((prev) =>
              prev.map((p) => (p.fileName === file.name ? { ...p, percentage: Math.round(percentage) } : p))
            );
          },
        });

        sent += 1;
        if (tokenData.replaced) replaced += 1;
        setProgress((prev) =>
          prev.map((p) => (p.fileName === file.name ? { ...p, percentage: 100, done: true } : p))
        );
      }
      setUploadDone(`${sent}건 올림${replaced ? ` · 같은 이름 ${replaced}건 교체(옛 본 보관)` : ''}`);
    } catch (error) {
      // 앞에서 올라간 파일은 그대로 있다 — 몇 건이 올라갔는지 같이 적는다
      setUploadError(`${sent ? `${sent}건 올리고 멈춤 · ` : ''}${(error as Error).message}`);
    } finally {
      setUploading(false);
      if (sent) refresh();
    }
  }

  /** 이름 · 분류 바꾸기와 삭제가 같이 쓰는 줄 단위 요청 — 결과는 그 줄 밑에 선다(화면 규칙 9) */
  async function rowCall(url: string, pathname: string, endpoint: string, body: object, ok: string, fail: string) {
    setRowBusy(url);
    setRowResult(null);
    setUploadDone(null);
    setGone(null);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, ...body }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string; pathname?: string } | null;
      if (!res.ok) throw new Error(data?.error ?? fail);
      setRowResult({ key: data?.pathname ?? pathname, kind: 'ok', text: ok });
      refresh();
      return true;
    } catch (error) {
      setRowResult({ key: pathname, kind: 'err', text: (error as Error).message });
      return false;
    } finally {
      setRowBusy(null);
    }
  }

  /*
   * 분류 옮기기 — 이름 바꾸기와 같은 길(경로를 바꾼다)이라 같은 라우트를 쓴다.
   * 되묻지 않는다: 고른 값이 곧 그 일이고, 잘못 골랐으면 다시 고르면 된다.
   * 되돌릴 수 없는 것(삭제)만 확정을 묻는다(화면 규칙 12).
   */
  function move(url: string, pathname: string, newCategory: string) {
    void rowCall(url, pathname, '/api/materials/rename', { newCategory }, `「${categoryLabel(newCategory)}」로 옮김`, '옮기지 못했습니다.');
  }

  async function rename(url: string, pathname: string, fileName: string) {
    const next = renaming?.value.trim() ?? '';
    if (!next || next === fileName) { setRenaming(null); return; }
    if (await rowCall(url, pathname, '/api/materials/rename', { newFileName: next }, '이름 바꿈', '이름을 바꾸지 못했습니다.')) {
      setRenaming(null);
    }
  }

  async function remove(url: string, pathname: string, title: string) {
    if (await rowCall(url, pathname, '/api/materials/delete', {}, '', '삭제하지 못했습니다.')) {
      setRowResult(null);
      setGone(`「${title}」 삭제함`);
      setAsking(null);
    }
  }

  const fileCount = groups.reduce((n, g) => n + g.fileCount, 0);

  return (
    <div className="flex flex-col gap-4">
      <Confirm
        open={asking !== null}
        title={asking ? `「${asking.title}」을(를) 삭제할까요?` : ''}
        detail="자료실에서 바로 사라집니다."
        confirmLabel="예, 삭제합니다"
        busy={asking !== null && rowBusy === asking.url}
        busyLabel="삭제 중…"
        onConfirm={() => { if (asking) void remove(asking.url, asking.pathname, asking.title); }}
        onCancel={() => setAsking(null)}
      />

      <section className={`${PANEL} grid gap-4 p-5`}>
        <SectionHead title="자료 올리기" />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5">
            <span className={TEXT.label}>운영사</span>
            <select value={group} disabled={uploading} onChange={(e) => setGroup(e.target.value)} className={`${FIELD} bg-white`}>
              {GROUP_KEYS.map((key) => (
                <option key={key} value={key}>{groupLabel(key)}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5">
            <span className={TEXT.label}>분류</span>
            <select value={category} disabled={uploading} onChange={(e) => setCategory(e.target.value)} className={`${FIELD} bg-white`}>
              {UPLOAD_CATEGORY_KEYS.map((key) => (
                <option key={key} value={key}>{categoryLabel(key)}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Btn
            busy={uploading}
            busyLabel="올리는 중…"
            disabled={rowBusy !== null || refreshing || storageMissing}
            onClick={() => picker.current?.click()}
          >
            {storageMissing ? '저장소 연결 전 — 올릴 수 없음' : '파일 골라 올리기'}
          </Btn>
          {uploadDone && <Saved>{uploadDone}</Saved>}
          <Err>{uploadError}</Err>
        </div>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            const list = [...(e.target.files ?? [])];
            e.target.value = ''; // 같은 파일을 다시 골라도 바뀜으로 잡히게
            void upload(list);
          }}
        />

        {progress.length > 0 && (
          <ul className="grid gap-2 border-t border-slate-100 pt-3">
            {progress.map((p) => (
              <li key={p.fileName} className="grid gap-1">
                <div className="flex justify-between gap-2 text-small">
                  <span className="truncate text-slate-700">{p.fileName}</span>
                  <span className={`flex-none tabular-nums ${p.done ? 'font-bold text-ok-700' : 'text-slate-500'}`}>
                    {p.done ? '완료' : `${p.percentage}%`}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full ${p.done ? 'bg-ok-500' : 'bg-brand-400'}`} style={{ width: `${p.percentage}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={`${PANEL} grid gap-5 p-5`}>
        <SectionHead title="올라간 자료" meta={`${fileCount}건`}>{gone && <Saved>{gone}</Saved>}</SectionHead>

        {groups.length === 0 ? (
          <p className={TEXT.body}>0건</p>
        ) : (
          groups.map((g) => (
            <div key={g.key} className="grid gap-3">
              <GroupHead title={g.label} meta={`${g.fileCount}건`} />
              {g.categories.map((c) => (
                <div key={c.key} className="grid gap-1">
                  <p className={TEXT.label}>{c.label}</p>
                  <ul className="divide-y divide-slate-100">
                    {c.files.map((f) => {
                      const here = rowBusy === f.url;
                      const editing = renaming?.url === f.url;
                      const result = rowResult?.key === f.pathname ? rowResult : null;
                      return (
                        <li key={f.pathname} className="grid gap-1.5 py-2.5">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                            <div className="min-w-0 flex-1">
                              {editing ? (
                                <form
                                  className="flex flex-wrap items-center gap-1.5"
                                  onSubmit={(e) => { e.preventDefault(); void rename(f.url, f.pathname, f.fileName); }}
                                >
                                  <input
                                    autoFocus
                                    aria-label="새 파일명 (확장자는 빼도 된다)"
                                    value={renaming.value}
                                    disabled={here}
                                    onChange={(e) => setRenaming({ url: f.url, value: e.target.value })}
                                    onKeyDown={(e) => { if (e.key === 'Escape') setRenaming(null); }}
                                    className={`${FIELD_BASE} min-w-0 flex-1`}
                                  />
                                  <Btn
                                    size="sm"
                                    type="submit"
                                    busy={here}
                                    busyLabel="바꾸는 중…"
                                    disabled={!renaming.value.trim() || renaming.value.trim() === f.fileName}
                                  >
                                    {!renaming.value.trim() ? '이름 없음 — 바꿀 수 없음' : renaming.value.trim() === f.fileName ? '바꾼 것 없음' : '바꾸기'}
                                  </Btn>
                                  <Btn size="sm" kind="quiet" disabled={here} onClick={() => setRenaming(null)}>취소</Btn>
                                </form>
                              ) : (
                                <>
                                  <p className={`${TEXT.body} break-keep leading-snug`}>{f.title}</p>
                                  <p className={`mt-0.5 ${TEXT.meta}`}>
                                    {[f.ext, f.size, f.docDate ? `문서일 ${f.docDate}` : f.uploaded].filter(Boolean).join(' · ')}
                                  </p>
                                  <p className="mt-0.5 truncate text-tiny text-slate-500">{f.fileName}</p>
                                </>
                              )}
                            </div>
                            {!editing && (
                              <div className="flex flex-none items-center gap-2">
                                {/* 분류를 옮기는 동안 — 고른 칸 옆에 그 일이 보인다(화면 규칙 9) */}
                                {here && !asking && <span className={TEXT.meta}>옮기는 중…</span>}
                                {/*
                                  * 분류를 고르면 그 자리에서 옮겨진다 — 표의 칸이라 늘 열려 있다
                                  * (화면 규칙 4의 예외 자리: 여러 건을 쭉 고치는 자리다).
                                  */}
                                <select
                                  aria-label="분류 옮기기"
                                  value={c.key}
                                  disabled={locked}
                                  onChange={(e) => move(f.url, f.pathname, e.target.value)}
                                  className={`${FIELD_BASE} w-32 bg-white`}
                                >
                                  {/* 옛 분류에 있는 파일 — 지금 자리를 보여주되 되돌아갈 수는 없다 */}
                                  {!UPLOAD_CATEGORY_KEYS.includes(c.key) && (
                                    <option value={c.key} disabled>{categoryLabel(c.key)} (옛 분류)</option>
                                  )}
                                  {UPLOAD_CATEGORY_KEYS.map((k) => (
                                    <option key={k} value={k}>{categoryLabel(k)}</option>
                                  ))}
                                </select>
                                <Btn
                                  size="sm"
                                  kind="quiet"
                                  disabled={locked}
                                  onClick={() => { setRowResult(null); setRenaming({ url: f.url, value: f.fileName }); }}
                                >
                                  이름 바꾸기
                                </Btn>
                                {/* 되돌리기 어려운 것은 자주 누르는 것과 떨어뜨린다(화면 규칙 8) · 여는 자리는 글자만(규칙 12) */}
                                <Btn size="sm" kind="undo" className="ml-2" disabled={locked} onClick={() => setAsking({ url: f.url, pathname: f.pathname, title: f.title })}>
                                  삭제
                                </Btn>
                              </div>
                            )}
                          </div>
                          {result && (result.kind === 'ok' ? <Saved>{result.text}</Saved> : <Err>{result.text}</Err>)}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          ))
        )}
      </section>
    </div>
  );
}
