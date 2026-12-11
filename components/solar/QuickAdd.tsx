'use client';

import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { Btn, Choice, Empty, Err, FIELD, GroupHead, TEXT } from '@/components/ui';
import { sizeLabel } from '@/lib/file-kind';
import { uploadNoteFile, type NoteUpload } from '@/lib/solar/site-upload';
import { SITE_LIMITS, type SiteKind, type SiteReview } from '@/lib/solar/sites';
import { uploadEach } from '@/lib/upload-each';
import { NOTE_MAX } from '@/types/project';
import PlatformPick, { type PlatformValue } from './PlatformPick';

/** 넣은 결과 — 새 현장이거나, 같은 부지가 이미 진행 중이라 그 현장. unsent 는 못 올린(이미 진행 중이면 안 올린) 첨부파일 수 */
export type Added = { id: string; existing: boolean; unsent: number };

/**
 * 태양광 상담 접수 — 부지 검토 결과에서 한다(2026-12-09 한백 「상담접수 하는 것도 부지검토로 넘겨서 진행하는 방식으로」. 그전에는
 * 실사관리 머리의 「상담 접수」가 따로 폼(/solar/sites/new)을 열었고, 이 자리는 12-07 「실사관리에 넣기」로 현장명 · 플랫폼만 받았다).
 * 검토한 주소 · 설치 형태와 그때의 판정 · 용량 · 계통(SiteReview)을 들고 실사관리의 첫 칸 「상담」에 세운다 — 주소 · 설치 형태는
 * 검토한 그대로라 칸이 없다(고치려면 다시 검토하거나 상세의 「수정」).
 * 받는 것은 접수 폼의 나머지 칸 그대로다: 현장명(건물명 · 도로명으로 미리 찬다) · 진행 플랫폼 · 고객 담당자 · 연락처 · 메모 ·
 * 첨부파일(2026-11-03 「상담접수할 때 파일도」) — 현장명 말고는 비워도 된다. 한백 관리자면 담당 협력사(협력사는 제 소속 — 저장소가 정한다).
 * 예상 용량은 그때의 설치 가능 용량으로 저장소가 채운다(2026-12-07 「상담 때 예상 용량도 적음」 — 상세 ① 의 값을 눌러 고친다).
 * ★메모 · 첨부파일은 진행현황 및 메모의 첫 글이 된다★(2026-12-11 사용자 「상담메모는 없어도될거같고 첨부파일 넣는것도 진행현황 및 메모에」 —
 * 현장에 따로 남던 상담 메모 칸 · 상담 첨부파일 자리는 걷었다). 메모는 접수와 같은 트랜잭션에서 첫 글로 서고(알림도 같이), 파일은 현장이 생긴 뒤
 * 한 장씩 올려(자리가 현장 번호 아래다) 그 글에 붙인다 — 메모가 없으면 파일만 붙은 글 하나. 못 올린 장이 있으면 넣은 뒤의 고리가 그 수를 말한다
 * (상세의 진행현황에서 다시 붙인다).
 * 같은 부지가 이미 진행 중이면 새로 넣지 않고 그 현장으로 잇는다(lib/data/solar-sites create — 넣는 사람이 볼 수 있는 현장만 견준다).
 * 그때 적은 칸 · 고른 파일은 그 현장에 얹지 않는다(남의 상담을 덮지 않게) — 파일 수는 안 올린 수로 알린다.
 */
export default function QuickAdd({
  initialName,
  address,
  kind,
  review,
  orgs,
  onDone,
  onCancel,
}: {
  initialName: string;
  /** 부지 한 줄 — 여러 필지면 지번을 늘어놓은 줄(lib/solar/parcels siteQueryOf). 상세의 「부지 검토」가 이 줄로 다시 돈다 */
  address: string;
  kind: SiteKind;
  /** 누를 때의 검토 모습 — 지도에서 지붕을 고르면 용량이 바뀌므로 넣는 순간의 값을 싣는다 */
  review: SiteReview;
  /** 한백 관리자에게만 — 담당 협력사로 고를 태양광 참여 협력사의 소속 */
  orgs?: readonly string[];
  onDone: (added: Added) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initialName.slice(0, SITE_LIMITS.name));
  const [org, setOrg] = useState<string | null>(null);
  const [platform, setPlatform] = useState<PlatformValue>({ partner: null, product: null });
  const [customer, setCustomer] = useState('');
  const [phone, setPhone] = useState('');
  const [memo, setMemo] = useState('');
  const [picked, setPicked] = useState<File[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const picksOrg = orgs !== undefined;
  // 못 넣는 까닭은 단추 이름이다(화면 규칙 3)
  const blocked =
    picksOrg && orgs.length === 0
      ? '태양광 참여 협력사 0곳 — 접수 불가'
      : picksOrg && !org
        ? '담당 협력사 미선택 — 접수 불가'
        : !name.trim()
          ? '현장명 미입력 — 접수 불가'
          : null;

  /** 현장이 생긴 뒤 — 고른 장을 올려 첫 글(메모)에 붙인다. 메모가 없으면 파일만 붙은 글 하나. 못 붙인 장 수를 돌려준다 */
  async function attach(id: string, noteId: string | null): Promise<number> {
    if (!picked.length) return 0;
    const { ok, failed } = await uploadEach<File, NoteUpload>(
      picked,
      (f, onPct) => uploadNoteFile(id, f, onPct),
      (i, n, pct) => setBusyLabel(`첨부파일 올리는 중 ${i + 1}/${n} · ${pct}%`),
    );
    if (!ok.length) return failed.length;
    const url = `/api/solar/sites/${encodeURIComponent(id)}/notes`;
    const res = await fetch(url, {
      method: noteId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(noteId ? { noteId, addFiles: ok } : { body: '', files: ok }),
    }).catch(() => null);
    return res?.ok ? failed.length : picked.length;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (blocked || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/solar/sites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, address, kind, review, customer, phone, memo, ...platform, ...(picksOrg ? { org } : {}) }),
      });
      const got = (await res.json().catch(() => ({}))) as { id?: string; noteId?: string | null; existing?: boolean; error?: string };
      if (!res.ok || !got.id) {
        setError(got.error ?? '접수하지 못했습니다.');
        return;
      }
      const id = got.id;
      const existing = got.existing === true;
      const unsent = existing ? picked.length : await attach(id, got.noteId ?? null);
      onDone({ id, existing, unsent });
    } catch {
      setError('네트워크 오류입니다. 다시 시도해주세요.');
    } finally {
      setBusy(false);
      setBusyLabel(null);
    }
  }

  return (
    <form onSubmit={submit} aria-label="상담 접수" className="mt-3 grid gap-3 border-t border-slate-100 pt-3">
      <GroupHead title="상담 접수" />
      {picksOrg && (
        <div role="group" aria-label="담당 협력사" className="grid gap-1.5">
          <span className={TEXT.label}>
            담당 협력사 <span className="text-red-600">*</span>
          </span>
          {orgs.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {orgs.map((o) => (
                <Choice key={o} on={org === o} onClick={() => setOrg(o)}>
                  {o}
                </Choice>
              ))}
            </div>
          ) : (
            // 고를 것이 없다 — 계정설정에서 협력사의 「태양광」을 켜야 담당이 된다
            <Empty kind="miss" label="태양광 참여 협력사 0곳" />
          )}
        </div>
      )}
      <label className="grid gap-1.5">
        <span className={TEXT.label}>
          현장명 <span className="text-red-600">*</span>
        </span>
        <input className={FIELD} value={name} maxLength={SITE_LIMITS.name} placeholder="상호 · 건물명" onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="grid gap-1.5">
        <span className={TEXT.label}>진행 플랫폼</span>
        <PlatformPick value={platform} optional disabled={busy} onChange={setPlatform} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5">
          <span className={TEXT.label}>고객 담당자</span>
          <input className={FIELD} value={customer} maxLength={SITE_LIMITS.customer} onChange={(e) => setCustomer(e.target.value)} />
        </label>
        <label className="grid gap-1.5">
          <span className={TEXT.label}>연락처</span>
          <input className={FIELD} value={phone} maxLength={SITE_LIMITS.phone} inputMode="tel" onChange={(e) => setPhone(e.target.value)} />
        </label>
      </div>
      <label className="grid gap-1.5">
        <span className={TEXT.label}>메모</span>
        <textarea
          className={`${FIELD} min-h-[5rem]`}
          value={memo}
          maxLength={NOTE_MAX}
          placeholder="예) 관리인 통화 — 지붕 방수 공사 끝난 뒤에 실사 원함"
          onChange={(e) => setMemo(e.target.value)}
        />
      </label>
      <div role="group" aria-label="첨부파일" className="grid gap-1.5">
        <span className={TEXT.label}>첨부파일</span>
        <div>
          <Btn kind="side" size="sm" disabled={busy} onClick={() => picker.current?.click()}>
            파일 고르기
          </Btn>
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              const list = [...(e.target.files ?? [])];
              e.target.value = '';
              setPicked((x) => [...x, ...list]);
            }}
          />
        </div>
        {picked.length > 0 && (
          <ul>
            {picked.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center gap-3 border-t border-slate-100 py-1.5 first:border-t-0">
                <span className={`min-w-0 truncate ${TEXT.body}`}>{f.name}</span>
                <span className={`shrink-0 tabular-nums ${TEXT.meta}`}>{sizeLabel(f.size)}</span>
                <span className="ml-auto shrink-0">
                  <Btn kind="undo" size="sm" disabled={busy} onClick={() => setPicked((x) => x.filter((_, j) => j !== i))}>
                    빼기
                  </Btn>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Btn type="submit" size="sm" disabled={!!blocked} busy={busy} busyLabel={busyLabel ?? '접수 중…'}>
          {blocked ?? (picked.length ? `상담 접수 · 첨부파일 ${picked.length}개` : '상담 접수')}
        </Btn>
        <Btn kind="quiet" size="sm" disabled={busy} onClick={onCancel}>
          취소
        </Btn>
        <Err>{error}</Err>
      </div>
    </form>
  );
}

/**
 * 넣은 뒤 그 자리 — 새 현장이든 이미 진행 중이던 현장이든 그 현장 상세로 잇는다(화면 규칙 9: 누른 뒤 무엇이 되었는지).
 * 못 올린(이미 진행 중이면 안 올린) 첨부파일 수를 같이 말한다 — 상세의 진행현황에서 다시 붙인다.
 */
export function AddedLink({ added }: { added: Added }) {
  const files = added.unsent > 0 ? ` · 첨부파일 ${added.unsent}개 ${added.existing ? '안 올림' : '못 올림'}` : '';
  return (
    <Link
      href={`/solar/sites/${added.id}`}
      className="text-small font-bold text-brand-800 underline decoration-brand-300 underline-offset-2"
    >
      {added.existing ? `이미 진행 중인 부지 — ${added.id}${files} 보기 →` : `${added.id} 상담 접수함${files} — 보기 →`}
    </Link>
  );
}
