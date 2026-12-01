'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import { useAddressSearch, type PostcodeData } from '@/components/contracts/AddressSearchButton';
import { Btn, Choice, Empty, Err, FIELD, FIELD_BASE, TEXT } from '@/components/ui';
import { formatKoreanPhone } from '@/lib/contract-form';
import {
  EXISTING_KINDS, requestBlocker, SURVEY_LIMITS, type Existing, type ExistingKey, type RequestInput, type SiteSurvey,
} from '@/lib/site-survey';
import { BIZ_TYPES, bizLabel, CPO_NAMES, type BizType, type CpoName } from '@/types/project';
import InstallableTable from './Installable';

/**
 * 실사 요청 · 요청 고치기 폼 — 같은 칸, 같은 규칙(lib/site-survey requestBlocker · cleanRequest — 서버가 한 번 더 본다).
 *
 * 칸은 에코일렉 앱의 실사 요청과 같다: 현장 · 주소 · 주차면 · 기설치(급속 · 완속 · 과금형 — 0 도 적는다) · 운영사 · 사업구분 · 설치 희망 대수 ·
 * 현장 담당자 · 연락처 · 요청 메모. 주차면 · 기설치 밑에는 설치 가능 대수 표(의무 2% · 5% − 기설치 인정 — components/site-survey/Installable)가
 * 칸을 채우는 대로 찬다 — 영업이 대수를 정하는 근거다.
 *
 * ★시공팀은 새 요청의 맨 위 칩이다★(한백 2026-12-01 「실사요청 할 때 영업자는 어떤 시공팀 할건지 선택하게 해줘」) — 영업 · 턴키는 반드시
 * 고른다(턴키는 제 소속이 미리 골라져 있다 · lib/site-survey gcRequired). 영업사 칸은 협력사에게 없다 — 요청한 계정의 소속이다(저장소가 정한다).
 * 한백 관리자는 영업사를 반드시 고르고 시공팀은 비워도 된다(상세에서 지정). 요청을 고칠 때는 칩이 없다 — 시공팀은 상세의 「실사」 칸에서 바꾼다.
 */
interface Draft {
  name: string;
  address: string;
  addressDetail: string;
  parking: string;
  existing: Record<ExistingKey, string>;
  cpo: CpoName | null;
  bizType: BizType | null;
  qty: string;
  contactName: string;
  contactPhone: string;
  request: string;
  salesOrg: string | null;
  gcOrg: string | null;
}

const numText = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));
const numOf = (s: string): number | null => (s.trim() === '' ? null : Number(s.replace(/[^\d]/g, '')));

function draftOfSurvey(s?: SiteSurvey): Draft {
  return {
    name: s?.name ?? '',
    address: s?.address ?? '',
    addressDetail: s?.addressDetail ?? '',
    parking: numText(s?.parking),
    existing: { fast: numText(s?.existing.fast), slow: numText(s?.existing.slow), billing: numText(s?.existing.billing) },
    cpo: s?.cpo ?? null,
    bizType: s?.bizType ?? null,
    qty: numText(s?.qty),
    contactName: s?.contactName ?? '',
    contactPhone: s?.contactPhone ?? '',
    request: s?.request ?? '',
    salesOrg: s?.salesOrg ?? null,
    gcOrg: s?.gcOrg ?? null,
  };
}

function inputOf(d: Draft): RequestInput {
  const existing: Existing = { fast: numOf(d.existing.fast), slow: numOf(d.existing.slow), billing: numOf(d.existing.billing) };
  return {
    name: d.name,
    address: d.address,
    addressDetail: d.addressDetail.trim() || null,
    parking: numOf(d.parking),
    existing,
    cpo: d.cpo,
    bizType: d.bizType,
    qty: numOf(d.qty),
    contactName: d.contactName.trim() || null,
    contactPhone: d.contactPhone.trim() || null,
    request: d.request.trim() || null,
  };
}

export default function RequestForm({
  survey,
  salesOrgs,
  gcOrgs,
  defaultGc,
  onDone,
}: {
  /** 있으면 요청 고치기, 없으면 새 요청 */
  survey?: SiteSurvey;
  /** 한백 관리자의 새 요청에만 — 영업사로 고를 소속. 없으면 그 칸을 그리지 않는다 */
  salesOrgs?: readonly string[];
  /** 새 요청에만 — 시공팀으로 고를 소속(시공 계정이 있는 곳). 없으면 그 칸을 그리지 않는다 */
  gcOrgs?: readonly string[];
  /** 미리 골라 둘 시공팀 — 턴키의 제 소속 */
  defaultGc?: string | null;
  onDone?: () => void;
}) {
  const router = useRouter();
  const surveyId = survey?.id;
  const [d, setD] = useState<Draft>(() => (survey ? draftOfSurvey(survey) : { ...draftOfSurvey(), gcOrg: defaultGc ?? null }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  const onPicked = useCallback((address: string, data?: PostcodeData) => {
    setD((x) => ({ ...x, address, name: x.name.trim() || data?.buildingName?.trim() || x.name }));
  }, []);
  const search = useAddressSearch(onPicked);

  const picksSales = !surveyId && salesOrgs !== undefined;
  const picksGc = !surveyId && gcOrgs !== undefined;
  /** 영업 · 턴키의 새 요청은 시공팀을 골라야 한다 — 한백 관리자는 비워도 된다 */
  const gcNeed = picksGc && !picksSales;
  const input = useMemo(() => inputOf(d), [d]);
  // 화면 위에서부터 처음 걸리는 것 하나 — 영업사 · 시공팀 칩이 맨 위다
  const blocker =
    (picksSales && !d.salesOrg ? '영업사 미선택 — 요청 불가' : null) ?? (gcNeed && !d.gcOrg ? '시공팀 미선택 — 요청 불가' : null) ?? requestBlocker(input);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (blocker || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(surveyId ? `/api/site-surveys/${surveyId}` : '/api/site-surveys', {
        method: surveyId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(surveyId ? { op: 'request' } : {}),
          ...input,
          // 시공팀은 새 요청에서만 보낸다(고칠 때는 상세의 「실사」 칸). 영업사는 한백 관리자만 — 협력사가 보내도 저장소는 안 본다
          ...(picksGc ? { gcOrg: d.gcOrg } : {}),
          ...(picksSales ? { salesOrg: d.salesOrg } : {}),
        }),
      });
      const got = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!res.ok) {
        setError(got.error ?? (surveyId ? '고치지 못했습니다.' : '요청하지 못했습니다.'));
        return;
      }
      if (surveyId) {
        router.refresh();
        onDone?.();
      } else if (got.id) {
        router.push(`/site-surveys/${got.id}`);
        router.refresh();
      }
    } catch {
      setError('네트워크 오류입니다. 다시 시도해주세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} aria-label={surveyId ? '요청 고치기' : '실사 요청'} className="grid gap-4">
      {picksSales && <OrgChips label="영업사" need orgs={salesOrgs ?? []} value={d.salesOrg} onPick={(v) => set('salesOrg', v)} />}
      {picksGc && <OrgChips label="시공팀" need={gcNeed} orgs={gcOrgs ?? []} value={d.gcOrg} onPick={(v) => set('gcOrg', v)} />}
      <Field label="현장명" need>
        <input className={FIELD} value={d.name} maxLength={SURVEY_LIMITS.name} placeholder="아파트 · 건물 이름" onChange={(e) => set('name', e.target.value)} />
      </Field>
      {/* 주소 칸과 검색 단추 — 단추를 label 안에 두지 않는다(이름을 누르면 단추가 눌린다) */}
      <div className="grid gap-1.5">
        <FieldName label="주소" need />
        <div className="flex items-start gap-2">
          <input
            aria-label="주소"
            className={`${FIELD_BASE} min-w-0 flex-1`}
            value={d.address}
            maxLength={SURVEY_LIMITS.address}
            placeholder="「주소 검색」으로 도로명주소를 고르세요"
            onChange={(e) => set('address', e.target.value)}
          />
          <Btn kind="side" disabled={busy} busy={search.loading} busyLabel="여는 중…" onClick={() => void search.open()} className="shrink-0 whitespace-nowrap">
            주소 검색
          </Btn>
        </div>
        <Err>{search.error}</Err>
      </div>
      <Field label="상세 주소">
        <input className={FIELD} value={d.addressDetail} maxLength={SURVEY_LIMITS.addressDetail} placeholder="동 · 단지" onChange={(e) => set('addressDetail', e.target.value)} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="주차면 수" need>
          <NumInput value={d.parking} onChange={(v) => set('parking', v)} unit="면" />
        </Field>
        {EXISTING_KINDS.map((k) => (
          <Field key={k.key} label={`기설치 ${k.label}`} need>
            <NumInput value={d.existing[k.key]} onChange={(v) => set('existing', { ...d.existing, [k.key]: v })} unit="기" />
          </Field>
        ))}
      </div>
      {/* 설치 가능 대수 — 의무 대수(주차면의 2% · 5%) − 기설치 인정 대수. 칸을 채우는 대로 아는 줄부터 찬다(요청 보기와 같은 표) */}
      <InstallableTable parking={input.parking} existing={input.existing} />

      <div role="group" aria-label="운영사" className="grid gap-1.5">
        <FieldName label="운영사" need />
        <div className="flex flex-wrap gap-1.5">
          {CPO_NAMES.map((c) => (
            <Choice key={c} on={d.cpo === c} onClick={() => set('cpo', c)}>
              {c}
            </Choice>
          ))}
        </div>
      </div>
      <div role="group" aria-label="사업구분" className="grid gap-1.5">
        <FieldName label="사업구분" need />
        <div className="flex flex-wrap gap-1.5">
          {BIZ_TYPES.map((b) => (
            <Choice key={b} on={d.bizType === b} onClick={() => set('bizType', b)}>
              {bizLabel(b)}
            </Choice>
          ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="설치 희망 대수" need>
          <NumInput value={d.qty} onChange={(v) => set('qty', v)} unit="기" />
        </Field>
        <Field label="현장 담당자">
          <input className={FIELD} value={d.contactName} maxLength={SURVEY_LIMITS.contact} placeholder="관리소장 등" onChange={(e) => set('contactName', e.target.value)} />
        </Field>
        <Field label="연락처">
          <input
            className={`${FIELD} tabular-nums`}
            value={d.contactPhone}
            maxLength={SURVEY_LIMITS.phone}
            inputMode="tel"
            onChange={(e) => set('contactPhone', formatKoreanPhone(e.target.value))}
          />
        </Field>
      </div>
      <Field label="요청 메모">
        <textarea className={`${FIELD} min-h-[5rem]`} value={d.request} maxLength={SURVEY_LIMITS.request} placeholder="출입 · 시간 · 볼 곳" onChange={(e) => set('request', e.target.value)} />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        {/* 못 하는 이유를 단추 이름에(화면 규칙 3) */}
        <Btn type="submit" disabled={!!blocker} busy={busy} busyLabel={surveyId ? '저장 중…' : '요청 중…'}>
          {blocker ? (surveyId ? blocker.replace(/요청 불가$/, '저장 불가') : blocker) : surveyId ? '저장' : '실사 요청'}
        </Btn>
        {onDone && (
          <Btn kind="quiet" onClick={onDone} disabled={busy}>
            취소
          </Btn>
        )}
        <Err>{error}</Err>
      </div>
    </form>
  );
}

/** 소속 칩 — 고른 칩을 다시 누르면 비운다(시공팀은 비워도 된다 · 영업사는 다른 칩을 고른다) */
function OrgChips({ label, need = false, orgs, value, onPick }: { label: string; need?: boolean; orgs: readonly string[]; value: string | null; onPick: (v: string | null) => void }) {
  return (
    <div role="group" aria-label={label} className="grid gap-1.5">
      <FieldName label={label} need={need} />
      {orgs.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {orgs.map((o) => (
            <Choice key={o} on={value === o} onClick={() => onPick(value === o && !need ? null : o)}>
              {o}
            </Choice>
          ))}
        </div>
      ) : (
        <Empty kind="miss" label={`${label}으로 고를 협력사 0곳`} />
      )}
    </div>
  );
}

function NumInput({ value, onChange, unit }: { value: string; onChange: (v: string) => void; unit: string }) {
  return (
    <div className="relative">
      <input
        inputMode="numeric"
        className={`${FIELD} pr-8 text-right tabular-nums`}
        value={value}
        placeholder="0"
        onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
      />
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-small text-slate-500">
        {unit}
      </span>
    </div>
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
