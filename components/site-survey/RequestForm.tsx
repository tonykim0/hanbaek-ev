'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useAddressSearch, type PostcodeData } from '@/components/contracts/AddressSearchButton';
import { Btn, Choice, Empty, Err, FIELD, FIELD_BASE, TEXT } from '@/components/ui';
import { formatKoreanPhone } from '@/lib/contract-form';
import {
  EXISTING_KINDS, requestBlocker, SURVEY_LIMITS, type Existing, type ExistingKey, type RequestInput, type SiteSurvey,
} from '@/lib/site-survey';
import type { ParkingLookup } from '@/lib/site-survey-parking';
import { BIZ_TYPES, bizLabel, CPO_NAMES, type BizType, type CpoName } from '@/types/project';
import InstallableTable from './Installable';

/**
 * 실사 요청 · 요청 고치기 폼 — 같은 칸, 같은 규칙(lib/site-survey requestBlocker · cleanRequest — 서버가 한 번 더 본다).
 *
 * 칸은 에코일렉 앱의 실사 요청과 같다: 현장 · 주소 · 주차면 · 기설치(급속 · 완속 · 과금형 — 0 도 적는다) · 운영사 · 사업구분 · 설치 희망 대수 ·
 * 현장 담당자 · 연락처 · 요청 메모. 주차면 · 기설치 밑에는 설치 가능 대수 표(의무 2% · 5% − 기설치 인정 — components/site-survey/Installable)가
 * 칸을 채우는 대로 찬다 — 영업이 대수를 정하는 근거다.
 *
 * ★주차면은 건축물대장에서 채운다 — 자주식만★(한백 2026-12-07 「기계식은 주차면으로 인정하지않아」 · lib/site-survey-parking). 「주소 검색」으로
 * 주소를 고르면 대장을 찾아 주차면 칸이 비었거나 전에 찾아 넣은 값 그대로일 때만 넣는다 — 사람이 적은 값은 덮지 않는다. 칸은 그대로 고친다
 * (「잘못된 숫자일수있으니 수정가능하게」). 칸 밑 한 줄이 어디서 온 값인지(자주식 · 뺀 기계식 · 어느 대장) 말한다. 손으로 적은 주소 · 요청 고치기는
 * 그 줄의 「건축물대장에서 주차면 찾기」로 찾는다 — 사람이 누른 찾기는 칸을 대장 값으로 바꾼다.
 *
 * ★영업사의 요청에는 시공팀 칸이 없다 — 한백이 배정한다★(한백 2026-12-02 · lib/site-survey canAssignGc — 12-01 하루는 영업 쪽이 칩으로
 * 골랐다). 영업사 칸도 협력사에게 없다 — 요청한 계정의 소속이다(저장소가 정한다). 한백 관리자가 대신 요청하면 맨 위의 영업사 칩은 반드시,
 * 시공팀 칩은 골라도 비워도 된다(상세에서 배정). 요청을 고칠 때는 칩이 없다 — 시공팀은 상세의 「실사」 칸에서 한백이 바꾼다.
 */
/** 건축물대장 찾기 — 어느 주소로 찾았는지 같이 든다(주소를 고치면 「다시 찾기」) */
type RegisterLook =
  | { state: 'idle' }
  | { state: 'busy'; address: string }
  | { state: 'done'; address: string; got: ParkingLookup }
  | { state: 'error'; address: string; error: string };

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
  onDone,
}: {
  /** 있으면 요청 고치기, 없으면 새 요청 */
  survey?: SiteSurvey;
  /** 한백 관리자의 새 요청에만 — 영업사로 고를 소속. 없으면 그 칸을 그리지 않는다 */
  salesOrgs?: readonly string[];
  /** 한백 관리자의 새 요청에만 — 시공팀으로 고를 소속(시공 계정이 있는 곳). 없으면 그 칸을 그리지 않는다 */
  gcOrgs?: readonly string[];
  onDone?: () => void;
}) {
  const router = useRouter();
  const surveyId = survey?.id;
  const [d, setD] = useState<Draft>(() => draftOfSurvey(survey));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  const [look, setLook] = useState<RegisterLook>({ state: 'idle' });
  /** 대장에서 찾아 넣은 마지막 값 — 칸이 아직 이 값이면 사람이 손대지 않은 것이라 다음 찾기가 바꾼다 */
  const filledRef = useRef<string | null>(null);
  /** 늦게 온 앞 찾기가 새 찾기를 덮지 않게 */
  const lookSeq = useRef(0);

  /**
   * replace — 사람이 「찾기」를 누를 때 칸에 있던 값: 답이 올 때 칸이 아직 그 값이면 대장 값으로 바꾼다(기다리는 동안 새로 적은 값은 덮지 않는다).
   * 주소를 고를 때 저절로 찾을 때는 null — 비었거나 전에 찾아 넣은 값일 때만 넣는다.
   */
  const findParking = useCallback(async (raw: string, replace: string | null = null) => {
    const address = raw.trim();
    if (address.length < 4) return;
    const seq = ++lookSeq.current;
    setLook({ state: 'busy', address });
    try {
      const res = await fetch(`/api/site-surveys/parking?address=${encodeURIComponent(address)}`);
      const got = (await res.json().catch(() => ({}))) as Partial<ParkingLookup> & { error?: string };
      if (seq !== lookSeq.current) return;
      if (!res.ok || got.error || !('found' in got || 'miss' in got)) {
        setLook({ state: 'error', address, error: got.error ?? '건축물대장 조회 못 함' });
        return;
      }
      const result = got as ParkingLookup;
      setLook({ state: 'done', address, got: result });
      const fill = 'found' in result && result.fill ? String(result.fill) : null;
      if (fill)
        setD((x) => {
          if (x.parking.trim() !== '' && x.parking !== filledRef.current && x.parking !== replace) return x;
          filledRef.current = fill;
          return { ...x, parking: fill };
        });
    } catch {
      if (seq === lookSeq.current) setLook({ state: 'error', address, error: '네트워크 오류 — 건축물대장 조회 못 함' });
    }
  }, []);

  const onPicked = useCallback(
    (address: string, data?: PostcodeData) => {
      setD((x) => ({ ...x, address, name: x.name.trim() || data?.buildingName?.trim() || x.name }));
      void findParking(address);
    },
    [findParking],
  );
  const search = useAddressSearch(onPicked);

  const picksSales = !surveyId && salesOrgs !== undefined;
  const picksGc = !surveyId && gcOrgs !== undefined;
  const input = useMemo(() => inputOf(d), [d]);
  // 화면 위에서부터 처음 걸리는 것 하나 — 영업사 칩이 맨 위다(시공팀은 비워도 된다)
  const blocker = (picksSales && !d.salesOrg ? '영업사 미선택 — 요청 불가' : null) ?? requestBlocker(input);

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
          // 영업사 · 시공팀은 한백 관리자의 새 요청에서만 보낸다(고칠 때는 상세의 「실사」 칸) — 협력사가 보내도 저장소는 안 본다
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
      {picksGc && <OrgChips label="시공팀" orgs={gcOrgs ?? []} value={d.gcOrg} onPick={(v) => set('gcOrg', v)} />}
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
      <RegisterLine look={look} address={d.address} onFind={() => void findParking(d.address, d.parking)} />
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

/**
 * 주차면 칸 밑 한 줄 — 건축물대장에서 찾은 것(어디서 온 값인지) · 못 찾은 까닭 · 끊김. 주소를 고쳐 찾은 주소와 다르면 다시 찾는 단추가 선다.
 * 주소가 비었으면 아무것도 없다(찾을 것이 없다).
 */
function RegisterLine({ look, address, onFind }: { look: RegisterLook; address: string; onFind: () => void }) {
  const a = address.trim();
  if (look.state === 'busy') return <p className={TEXT.meta}>건축물대장 찾는 중…</p>;
  if (a.length < 4) return null;
  const stale = look.state === 'idle' || look.address !== a;
  const again = (
    <Btn kind="quiet" size="sm" onClick={onFind}>
      {look.state === 'idle' ? '건축물대장에서 주차면 찾기' : '다시 찾기'}
    </Btn>
  );
  if (look.state === 'idle') return <div>{again}</div>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {look.state === 'error' ? (
        <Err>{look.error}</Err>
      ) : 'found' in look.got ? (
        <span className="text-small font-semibold text-slate-600 tabular-nums">{look.got.note}</span>
      ) : (
        <span className="text-small font-semibold text-amber-700">{look.got.miss} — 직접 입력</span>
      )}
      {/* 어느 지번을 봤는지 — 단지가 다른 지번에 등록돼 「없음」이 나온 것인지 가린다 */}
      {look.state === 'done' && look.got.jibun && <span className={TEXT.meta}>{look.got.jibun}</span>}
      {(stale || look.state === 'error') && again}
    </div>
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
