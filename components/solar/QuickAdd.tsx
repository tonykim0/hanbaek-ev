'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Btn, Choice, Empty, Err, FIELD, GroupHead, TEXT } from '@/components/ui';
import { SITE_LIMITS, type SiteKind, type SiteReview } from '@/lib/solar/sites';
import PlatformPick, { type PlatformValue } from './PlatformPick';

/** 넣은 결과 — 새 현장이거나, 같은 부지가 이미 진행 중이라 그 현장 */
export type Added = { id: string; existing: boolean };

/**
 * 부지 검토 → 실사관리에 넣기 (2026-12-07 한백 「부지검토에 올린 곳들을 현장관리(파이프라인 관리)에 바로 넣을 수 있도록」).
 * 검토한 주소 · 설치 형태와 그때의 판정 · 용량 · 계통(SiteReview)을 들고 실사관리의 「상담 접수」 칸에 바로 세운다 — 접수 폼을 거치지 않는다.
 * 받는 것은 현장명(건물명 · 도로명으로 미리 찬다) · 진행 플랫폼(비워도 된다 — 상담 접수 폼과 같은 칩)과, 한백 관리자면 담당 협력사
 * (협력사는 제 소속 — 저장소가 정한다). 예상 용량은 그때의 설치 가능 용량으로 저장소가 채운다(2026-12-07 「상담 때 예상 용량도 적음」).
 * 고객 담당자 · 연락처 · 메모는 현장 상세의 「수정」에서 적는다. 같은 부지가 이미 진행 중이면 새로 넣지 않고 그 현장으로 잇는다
 * (lib/data/solar-sites create — 넣는 사람이 볼 수 있는 현장만 견준다).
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picksOrg = orgs !== undefined;
  // 못 넣는 까닭은 단추 이름이다(화면 규칙 3)
  const blocked =
    picksOrg && orgs.length === 0
      ? '태양광 참여 협력사 0곳 — 넣기 불가'
      : picksOrg && !org
        ? '담당 협력사 미선택 — 넣기 불가'
        : !name.trim()
          ? '현장명 미입력 — 넣기 불가'
          : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (blocked || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/solar/sites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, address, kind, review, ...platform, ...(picksOrg ? { org } : {}) }),
      });
      const got = (await res.json().catch(() => ({}))) as { id?: string; existing?: boolean; error?: string };
      if (!res.ok || !got.id) {
        setError(got.error ?? '넣지 못했습니다.');
        return;
      }
      onDone({ id: got.id, existing: got.existing === true });
    } catch {
      setError('네트워크 오류입니다. 다시 시도해주세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} aria-label="실사관리에 넣기" className="mt-3 grid gap-3 border-t border-slate-100 pt-3">
      <GroupHead title="실사관리에 넣기" />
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
      <div className="flex flex-wrap items-center gap-2">
        <Btn type="submit" size="sm" disabled={!!blocked} busy={busy} busyLabel="넣는 중…">
          {blocked ?? '넣기'}
        </Btn>
        <Btn kind="quiet" size="sm" disabled={busy} onClick={onCancel}>
          취소
        </Btn>
        <Err>{error}</Err>
      </div>
    </form>
  );
}

/** 넣은 뒤 그 자리 — 새 현장이든 이미 진행 중이던 현장이든 그 현장 상세로 잇는다(화면 규칙 9: 누른 뒤 무엇이 되었는지) */
export function AddedLink({ added }: { added: Added }) {
  return (
    <Link href={`/solar/sites/${added.id}`} className="text-small font-bold text-brand-800 underline decoration-brand-300 underline-offset-2">
      {added.existing ? `이미 진행 중인 부지 — ${added.id} 보기 →` : `${added.id} 실사관리에 넣음 — 보기 →`}
    </Link>
  );
}
