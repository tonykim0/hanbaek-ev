'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { useAddressSearch, type PostcodeData } from '@/components/contracts/AddressSearchButton';
import { Btn, Choice, Empty, Err, FIELD, FIELD_BASE, TEXT } from '@/components/ui';
import { expectedKwOf, SITE_KIND_LABEL, SITE_KINDS, SITE_LIMITS, type SiteDraft } from '@/lib/solar/sites';
import PlatformPick from './PlatformPick';

/**
 * 상담 고치기 폼 — 현장 상세 ①의 「수정」(lib/solar/sites cleanSiteInput — 서버가 한 번 더 본다).
 * ★새 접수는 여기서 하지 않는다★ — 2026-12-09 한백 「상담접수 하는 것도 부지검토로 넘겨서」로 부지 검토 결과의 「상담 접수」
 * (components/solar/QuickAdd)로 옮겼다. 주소 · 설치 형태는 거기서 검토한 그대로 들어오고, 고칠 일이 있으면 이 폼에서 고친다.
 *
 * ★담당 협력사★ — 협력사의 폼에는 칸이 없다: 제 계정의 소속이 담당이다(저장소가 정한다 · 한백 지시 2026-11-03 「담당협력사는
 * 해당 계정으로 로그인한 협력사만 · 한백 직접은 없어」). 한백 관리자의 폼에만 칩으로 선다(`orgs` — 태양광 참여 협력사의 소속,
 * 11-04 「한백도 접수하게해줘」). 반드시 하나를 고른다 — 「한백 직접」은 없다. 여기서도 한백만 바꾼다.
 *
 * ★주소는 검색해서 고른다★ (같은 날 「계약서 작성할 때처럼 주소 검색하게」) — 계약서 양식과 같은 카카오(다음) 우편번호 검색
 * (components/contracts/AddressSearchButton 의 useAddressSearch)이 도로명주소를 넣는다. 칸은 열어 둔다(동 · 호 같은 꼬리를 붙이게).
 * 고른 주소에 건물명이 있고 현장명이 비어 있으면 그 이름을 현장명에 넣는다.
 *
 * ★진행 플랫폼 · 예상 용량★ (2026-12-07 한백 「실사관리에서 용량이랑 어디 플랫폼으로 진행하는지 적어줘야 할거같은데」 — 고른 답: 상담 접수 때
 * 담당 협력사가 · 상품까지 · 예상 용량도). 둘 다 비워도 된다 — 비면 보드 카드에 노란 「플랫폼 미정」. 플랫폼은 제안이 이어받고, 제안 뒤에는
 * 여기서 못 고친다(`platformLock` — 그 까닭을 칸 자리에 적는다). 예상 용량은 실사 · 계약 용량과 같은 규칙(0 보다 큰 수 · 소수 한 자리)이다.
 *
 * 파일 칸은 없다 — 상세의 「첨부파일」 구역이 그 자리다.
 */
export default function SiteForm({
  siteId,
  initial,
  orgs,
  onDone,
  platformLock,
}: {
  siteId: string;
  initial: SiteDraft;
  /** 한백 관리자에게만 — 담당으로 고를 태양광 참여 협력사의 소속. 없으면(협력사) 담당 칸을 그리지 않는다 */
  orgs?: readonly string[];
  /** 고치기를 마치면(또는 취소) — 글자로 돌아간다 */
  onDone: () => void;
  /** 진행 플랫폼을 여기서 못 고치는 까닭(제안 뒤 — lib/solar/progress platformLock). 있으면 칩 대신 글자로 선다 */
  platformLock?: string | null;
}) {
  const router = useRouter();
  const [d, setD] = useState<SiteDraft>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof SiteDraft>(k: K, v: SiteDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  const onPicked = useCallback((address: string, data?: PostcodeData) => {
    setD((x) => ({ ...x, address, name: x.name.trim() || data?.buildingName?.trim() || x.name }));
  }, []);
  const search = useAddressSearch(onPicked);

  const picksOrg = orgs !== undefined;
  const missing = picksOrg && !d.org ? '담당 협력사' : !d.name.trim() ? '현장명' : !d.address.trim() ? '주소' : !d.kind ? '설치 형태' : null;
  // 예상 용량은 비워도 된다 — 적었으면 저장소와 같은 규칙으로 본다(못 하는 까닭은 단추 이름 · 화면 규칙 3)
  const kwBad = (() => {
    try {
      expectedKwOf(d.expectedKw);
      return false;
    } catch {
      return true;
    }
  })();
  const blocked = missing ? `${missing} 필요` : kwBad ? '예상 용량은 0보다 큰 수로' : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (blocked || busy) return;
    setBusy(true);
    setError(null);
    const body = {
      name: d.name,
      address: d.address,
      kind: d.kind,
      customer: d.customer,
      phone: d.phone,
      memo: d.memo,
      expectedKw: d.expectedKw.trim() || null,
      // 플랫폼은 고칠 수 있을 때만 보낸다 — 제안 뒤에는 제안이 정본이다(보내면 저장소가 막는다)
      ...(platformLock ? {} : { partner: d.partner, product: d.product }),
      // 담당은 한백만 보낸다 — 협력사가 보내면 저장소가 막는다(제 소속이 담당이다)
      ...(picksOrg ? { org: d.org } : {}),
    };
    try {
      const res = await fetch(`/api/solar/sites/${siteId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const got = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(got.error ?? '고치지 못했습니다.');
        return;
      }
      router.refresh();
      onDone();
    } catch {
      setError('네트워크 오류입니다. 다시 시도해주세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} aria-label="현장 고치기" className="grid gap-4">
      {picksOrg && (
        <div role="group" aria-label="담당 협력사" className="grid gap-1.5">
          <FieldName label="담당 협력사" need />
          {orgs.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {orgs.map((o) => (
                <Choice key={o} on={d.org === o} onClick={() => set('org', o)}>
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
      <Field label="현장명" need>
        <input className={FIELD} value={d.name} maxLength={SITE_LIMITS.name} placeholder="상호 · 건물명" onChange={(e) => set('name', e.target.value)} />
      </Field>
      {/* 주소 칸과 검색 단추 — 단추를 label 안에 두지 않는다(이름을 누르면 단추가 눌린다) */}
      <div className="grid gap-1.5">
        <FieldName label="주소" need />
        <div className="flex items-start gap-2">
          <input
            aria-label="주소"
            className={`${FIELD_BASE} min-w-0 flex-1`}
            value={d.address}
            maxLength={SITE_LIMITS.address}
            placeholder="「주소 검색」으로 도로명주소를 고르세요"
            onChange={(e) => set('address', e.target.value)}
          />
          <Btn kind="side" disabled={busy} busy={search.loading} busyLabel="여는 중…" onClick={() => void search.open()} className="shrink-0 whitespace-nowrap">
            주소 검색
          </Btn>
        </div>
        <Err>{search.error}</Err>
      </div>
      {/* 고르는 칩은 label 로 감싸지 않는다 — 이름을 누르면 첫 칩이 눌린다 */}
      <div role="group" aria-label="설치 형태" className="grid gap-1.5">
        <FieldName label="설치 형태" need />
        <div className="flex gap-1.5">
          {SITE_KINDS.map((k) => (
            <Choice key={k} on={d.kind === k} onClick={() => set('kind', k)}>
              {SITE_KIND_LABEL[k]}
            </Choice>
          ))}
        </div>
      </div>
      <div className="grid gap-1.5">
        <FieldName label="진행 플랫폼" />
        {platformLock ? (
          <p className={TEXT.body}>
            {d.partner ? `${d.partner} · ${d.product}` : <Empty kind="miss" />}
            <span className={`ml-2 ${TEXT.meta}`}>{platformLock}</span>
          </p>
        ) : (
          <PlatformPick value={d} optional disabled={busy} onChange={(v) => setD((x) => ({ ...x, ...v }))} />
        )}
      </div>
      <Field label="예상 용량 (kW)">
        <input
          inputMode="decimal"
          className={`${FIELD_BASE} w-40 tabular-nums`}
          value={d.expectedKw}
          onChange={(e) => set('expectedKw', e.target.value)}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="고객 담당자">
          <input className={FIELD} value={d.customer} maxLength={SITE_LIMITS.customer} onChange={(e) => set('customer', e.target.value)} />
        </Field>
        <Field label="연락처">
          <input className={FIELD} value={d.phone} maxLength={SITE_LIMITS.phone} inputMode="tel" onChange={(e) => set('phone', e.target.value)} />
        </Field>
      </div>
      <Field label="상담 메모">
        <textarea className={`${FIELD} min-h-[6rem]`} value={d.memo} maxLength={SITE_LIMITS.memo} onChange={(e) => set('memo', e.target.value)} />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        {/* 못 하는 이유를 단추 이름에(화면 규칙 3) */}
        <Btn type="submit" disabled={!!blocked} busy={busy} busyLabel="저장 중…">
          {blocked ?? '저장'}
        </Btn>
        <Btn kind="quiet" onClick={onDone} disabled={busy}>
          취소
        </Btn>
        <Err>{error}</Err>
      </div>
    </form>
  );
}

function FieldName({ label, need = false }: { label: string; need?: boolean }) {
  return (
    <span className={TEXT.label}>
      {label}
      {need && <span className="ml-1 text-red-700">*</span>}
    </span>
  );
}

function Field({ label, need = false, children }: { label: string; need?: boolean; children: React.ReactNode }) {
  return (
    <label className="grid gap-1.5">
      <FieldName label={label} need={need} />
      {children}
    </label>
  );
}
