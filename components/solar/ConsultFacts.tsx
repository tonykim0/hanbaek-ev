'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useAddressSearch } from '@/components/contracts/AddressSearchButton';
import { Btn, Choice, Clear, EditValue, Empty, Err, FIELD_BASE, TEXT } from '@/components/ui';
import { platformLock } from '@/lib/solar/progress';
import { expectedKwOf, SITE_KIND_LABEL, SITE_KINDS, SITE_LIMITS, type SolarSite } from '@/lib/solar/sites';
import { useAction } from '@/lib/use-action';
import { Row } from './facts';
import PlatformPick, { PICK_LABEL } from './PlatformPick';
import { kwLabel, platformLabel } from './progress-bits';

/**
 * 현장 정보 — 머리말의 사실 칸(2026-12-11 사용자 「상담에 대한 기본정보를 위로 올리는게 좋을거같아 현장명과 함께」 → 「4칸 요약 두 줄」).
 * 그전에는 ① 상담 안의 값 줄이라 ①이 접히면(실사 협력사 배정 + 상담 체크리스트 다 참) 주소 · 연락처 · 담당이 같이 숨었다 — 그런데 그 값은
 * 실사 · 계약 · 시공 내내 쓴다. 전기차 현장 상세 머리말의 사실 줄(components/project/DetailView FACT_GRID · parts Fact)과 같은 꼴이다 —
 * 이름 위 · 값 아래 칸이 넷씩(폰은 둘씩) · 주소만 두 칸. ★접히지 않는다★ · 같은 값을 ①에 다시 적지 않는다(화면 규칙 5 — ①의 접힌 줄도).
 * 상담 메모 · 부지 검토 · 첨부파일 · 상담 체크리스트는 ①에 남는다(접수 때의 것 · 여러 줄).
 *
 * ★값을 눌러 그 자리에서 고친다★(2026-12-10 「best practice 감안해서 다시 검토」 → 「yup」 — 그전에는 ①의 「수정」이 통째로 폼(SiteForm)이었다 ·
 * 화면 규칙 4). 고칠 때만 그 칸이 한 줄을 통째로 쓴다 — 좁은 칸에 입력창 · 칩을 끼우면 눌린다(전기차 EditableFact 와 같다).
 * 고치는 줄은 체크리스트의 고치는 줄과 같은 꼴이다 — 입력칸(또는 칩) 끝에 「저장」 · 테두리 없는 「취소」, Esc 로 닫히고, 바깥을 누르면
 * 닫힌다(적다 만 글이 있으면 둔다). 칩으로 고르는 값(설치 형태 · 담당 협력사 · 진행 플랫폼)은 누르면 곧 저장된다.
 * 보내는 것은 그 칸 하나다 — 저장소(lib/data/solar-sites update)가 나머지를 지금 값으로 채워 접수와 같은 규칙(cleanSiteInput)으로 본다.
 * 못 하는 까닭은 단추 이름이다(규칙 3 — 「주소 미입력 — 저장 불가」).
 *
 * 누가: 한백 관리자 · 그 현장의 담당 협력사(canEdit) — 담당 협력사는 한백 관리자만 바꾼다(orgs 가 있을 때만 · 저장소가 한 번 더 본다).
 * 진행 플랫폼은 제안 뒤 ③의 제안에서 고친다(platformLock — 값 옆에 그 말).
 */
export function SiteFacts({
  site,
  canEdit,
  orgs,
}: {
  site: SolarSite;
  canEdit: boolean;
  /** 한백 관리자에게만 — 담당 협력사로 고를 태양광 참여 협력사의 소속 */
  orgs?: readonly string[];
}) {
  const id = site.id;
  const lock = platformLock(site);
  const text = (label: string, key: 'customer' | 'phone', max: number, inputMode?: 'tel') => (
    <HeadFact label={label}>
      {(onOpen) => (
        <EditCell label={label} editable={canEdit} shown={site[key]} empty={<Empty kind="wait" />} onOpen={onOpen}>
          {(p) => (
            <TextEditor
              {...p}
              label={label}
              initial={site[key] ?? ''}
              maxLength={max}
              inputMode={inputMode}
              siteId={id}
              body={(v) => ({ [key]: v })}
            />
          )}
        </EditCell>
      )}
    </HeadFact>
  );

  return (
    <dl className={HEAD_GRID}>
      <HeadFact label="주소" wide>
        {(onOpen) => (
          <EditCell label="주소" editable={canEdit} shown={site.address} empty={<Empty kind="miss" />} onOpen={onOpen}>
            {(p) => <AddressEditor {...p} initial={site.address} siteId={id} />}
          </EditCell>
        )}
      </HeadFact>
      <HeadFact label="설치 형태">
        {(onOpen) => (
          <EditCell label="설치 형태" editable={canEdit} shown={SITE_KIND_LABEL[site.kind]} empty={<Empty kind="miss" />} onOpen={onOpen}>
            {(p) => (
              <ChoiceEditor
                {...p}
                label="설치 형태"
                options={SITE_KINDS.map((k) => ({ value: k, label: SITE_KIND_LABEL[k] }))}
                current={site.kind}
                siteId={id}
                body={(k) => ({ kind: k })}
              />
            )}
          </EditCell>
        )}
      </HeadFact>
      <HeadFact label="진행 플랫폼">
        {/* 넣어야 하는 값이라 비면 미지정(노랑) — 제안이 이 값을 이어받는다 */}
        {(onOpen) => (
          <EditCell
            label="진행 플랫폼"
            editable={canEdit && !lock}
            lock={canEdit ? lock : null}
            shown={platformLabel(site)}
            empty={<Empty kind="miss" />}
            onOpen={onOpen}
          >
            {(p) => <PlatformEditor {...p} value={{ partner: site.partner, product: site.product }} siteId={id} />}
          </EditCell>
        )}
      </HeadFact>
      <HeadFact label="예상 용량">
        {(onOpen) => (
          <EditCell
            label="예상 용량"
            editable={canEdit}
            shown={site.expectedKw !== null ? kwLabel(site.expectedKw) : null}
            empty={<Empty kind="wait" />}
            onOpen={onOpen}
          >
            {(p) => (
              <TextEditor
                {...p}
                label="예상 용량"
                initial={site.expectedKw !== null ? String(site.expectedKw) : ''}
                unit="kW"
                inputMode="decimal"
                narrow
                check={(v) => {
                  try {
                    expectedKwOf(v);
                    return null;
                  } catch {
                    return '0보다 큰 수 — 저장 불가';
                  }
                }}
                siteId={id}
                body={(v) => ({ expectedKw: v })}
              />
            )}
          </EditCell>
        )}
      </HeadFact>
      {text('고객 담당자', 'customer', SITE_LIMITS.customer)}
      {text('연락처', 'phone', SITE_LIMITS.phone, 'tel')}
      <HeadFact label="담당 협력사">
        {/* 담당이 빈 현장은 「한백 직접」 시절의 것뿐이다 — 넣어야 하는 값이라 미지정(노랑). 고르는 것은 한백 관리자만 */}
        {(onOpen) => (
          <EditCell label="담당 협력사" editable={canEdit && orgs !== undefined} shown={site.org} empty={<Empty kind="miss" />} onOpen={onOpen}>
            {(p) => (
              <ChoiceEditor
                {...p}
                label="담당 협력사"
                options={(orgs ?? []).map((o) => ({ value: o, label: o }))}
                none="태양광 참여 협력사 0곳"
                current={site.org}
                siteId={id}
                body={(o) => ({ org: o })}
              />
            )}
          </EditCell>
        )}
      </HeadFact>
    </dl>
  );
}

/**
 * 머리말 사실 칸의 격자 — 넷씩(폰은 둘씩). 전기차 머리말(FACT_GRID)은 칸이 9rem 으로 좁은데, 여기는 칸이 여덟뿐이라 판 폭을 넷으로 나눈다
 * (진행 플랫폼 「에이치에너지 · 모햇」 · 주소가 한 줄에 선다).
 */
const HEAD_GRID = 'grid grid-cols-2 gap-x-6 gap-y-3 text-base sm:grid-cols-4';

/**
 * 사실 칸 하나 — 이름 위 · 값 아래(전기차 parts Fact 와 같은 글자). 고치는 동안은 한 줄을 통째로 쓰고, 고치는 줄의 위아래 당김(sm:-my-1 — 값 줄
 * 틀에 맞춘 것)을 여백으로 되돌린다. 값은 굵게 — 입력칸은 글자 굵기를 물려받으므로 고치는 동안은 굵게 두지 않는다.
 */
function HeadFact({ label, wide = false, children }: { label: string; wide?: boolean; children: (onOpen: (open: boolean) => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`min-w-0 ${open ? 'col-span-full' : wide ? 'col-span-2' : ''}`}>
      <dt className="text-tiny font-bold tracking-[0.04em] text-slate-500">{label}</dt>
      <dd className={`mt-0.5 break-keep ${open ? 'py-1' : 'font-bold text-slate-800'}`}>{children(setOpen)}</dd>
    </div>
  );
}

/** ①의 상담 메모 — 접수 때 적은 여러 줄 글이라 ①에 남는다(머리말의 사실 칸이 아니다) */
export function ConsultMemo({ site, canEdit }: { site: SolarSite; canEdit: boolean }) {
  return (
    <Row label="상담 메모" flow={!!site.memo}>
      <EditCell label="상담 메모" editable={canEdit} shown={site.memo} empty={<Empty kind="wait" />}>
        {(p) => (
          <TextEditor
            {...p}
            label="상담 메모"
            initial={site.memo ?? ''}
            multiline
            maxLength={SITE_LIMITS.memo}
            siteId={site.id}
            body={(v) => ({ memo: v })}
          />
        )}
      </EditCell>
    </Row>
  );
}

/**
 * 현장명 — 머리말의 제목을 눌러 고친다(①의 값 줄에는 없다 — 제목이 그 값이다). 못 고치는 사람에게는 그냥 제목이다.
 */
export function SiteName({ site, canEdit }: { site: SolarSite; canEdit: boolean }) {
  return (
    <EditCell
      label="현장명"
      editable={canEdit}
      shown={site.name}
      empty={<Empty kind="miss" />}
      frame={(n) => <h1 className="text-h1 font-black text-slate-900">{n}</h1>}
      inline
    >
      {(p) => <TextEditor {...p} inline label="현장명" initial={site.name} required maxLength={SITE_LIMITS.name} siteId={site.id} body={(v) => ({ name: v })} />}
    </EditCell>
  );
}

/**
 * 상담 값 한 칸을 고치는 PATCH — 보낸 칸만 바뀐다. 고치는 줄마다 제 것을 쥔다 — 실패 문구가 누른 단추 옆에 서고(규칙 9),
 * 다른 칸을 열면 지난 실패가 따라오지 않는다.
 */
function usePatch(siteId: string, what: string) {
  const act = useAction();
  const send = (body: Record<string, unknown>) =>
    act.run({ url: `/api/solar/sites/${siteId}`, method: 'PATCH', body, fail: `${what}을(를) 고치지 못했습니다.` });
  return { ...act, send };
}

type Body = Record<string, unknown>;

type EditorProps = {
  /** 고치기를 닫는다 — 값(연필) 단추로 초점을 돌려준다 */
  close: () => void;
  /** 적다 만 글이 있거나 저장 중 — 바깥을 눌러도 닫지 않는다 */
  hold: (on: boolean) => void;
};

/**
 * 값 한 칸 — 평소엔 글자(고칠 수 있으면 EditValue — 손을 얹으면 연필), 누르면 그 자리에 고치는 줄(editor). 못 고치는 사람에게는 글자,
 * 잠긴 까닭(lock)이 있으면 값 옆에 적는다(규칙 3 · 권한에는 쓰지 않는다 — 되돌릴 길이 있는 잠금에만).
 */
function EditCell({
  label,
  editable,
  shown,
  empty,
  lock,
  frame = (n) => n,
  inline = false,
  onOpen,
  children: editor,
}: {
  label: string;
  editable: boolean;
  /** 보여 줄 값 — null 이면 empty */
  shown: ReactNode | null;
  empty: ReactNode;
  lock?: string | null;
  /** 닫힌 때의 둘레 — 제목(h1) */
  frame?: (n: ReactNode) => ReactNode;
  /** 열려도 줄을 다 차지하지 않는다 — 머리말의 제목(옆의 단계 · 번호가 다음 줄로 밀리지 않게) */
  inline?: boolean;
  /** 열고 닫힐 때 — 머리말의 사실 칸이 고치는 동안 한 줄을 통째로 쓴다(HeadFact) */
  onOpen?: (open: boolean) => void;
  children: (p: EditorProps) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => onOpen?.(open), [open, onOpen]);
  const [held, setHeld] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const back = useRef(false);
  const close = useCallback(() => {
    back.current = true;
    setOpen(false);
    setHeld(false);
  }, []);

  // 열린 동안 바깥을 누르면 닫는다 — 적다 만 글이 있거나 저장 중이면 둔다
  useEffect(() => {
    if (!open || held) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open, held]);
  // 열리면 초점을 안으로 — 칩으로 고르는 칸(설치 형태 · 진행 플랫폼 · 담당 협력사)은 누른 값 단추가 사라져 초점이 바닥으로 가서
  // Esc 가 닿지 않았다(입력칸은 autoFocus 로 이미 안에 있다)
  useEffect(() => {
    const el = box.current;
    if (open && el && !el.contains(document.activeElement)) el.querySelector<HTMLElement>('input, textarea, button')?.focus();
  }, [open]);
  // 닫히면 값(연필) 단추로 — 키보드로 고치던 자리를 잃지 않게(바깥을 눌러 닫은 때는 그 자리에 둔다)
  useEffect(() => {
    if (open || !back.current) return;
    back.current = false;
    box.current?.querySelector<HTMLButtonElement>('button')?.focus();
  }, [open]);

  const isEmpty = shown === null || shown === '';
  if (!editable) {
    return (
      <>
        {frame(isEmpty ? empty : shown)}
        {lock && <span className={`ml-2 ${TEXT.meta}`}>{lock}</span>}
      </>
    );
  }
  return (
    <div
      ref={box}
      className={open ? (inline ? 'min-w-0' : 'w-full') : 'contents'}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          close();
        }
      }}
    >
      {open
        ? editor({ close, hold: setHeld })
        : frame(
            <EditValue label={label} empty={isEmpty} onClick={() => setOpen(true)}>
              {isEmpty ? empty : shown}
            </EditValue>,
          )}
    </div>
  );
}

/** 끝의 「취소」 — 테두리 없는 글자(체크리스트 · 실사 협력사의 고치는 줄과 같다) */
const Cancel = ({ onClick, busy }: { onClick: () => void; busy: boolean }) => (
  <Clear size="chip" disabled={busy} onClick={onClick}>
    취소
  </Clear>
);

/** 글 한 칸 — 한 줄(Enter 저장) · 여러 줄(상담 메모). 비우면 지운다(필수 칸은 단추가 막는다) */
function TextEditor({
  label,
  initial,
  close,
  hold,
  siteId,
  body,
  multiline = false,
  required = false,
  narrow = false,
  inline = false,
  maxLength,
  inputMode,
  unit,
  check,
}: EditorProps & {
  label: string;
  initial: string;
  siteId: string;
  /** 보낼 몸 — v 가 null 이면 비우기 */
  body: (v: string | null) => Body;
  multiline?: boolean;
  required?: boolean;
  /** 숫자 칸 — 좁게 */
  narrow?: boolean;
  /** 줄을 다 차지하지 않는다(EditCell inline) */
  inline?: boolean;
  maxLength?: number;
  inputMode?: 'tel' | 'decimal';
  unit?: string;
  /** 못 저장하는 까닭(단추 이름) — 없으면 null */
  check?: (v: string) => string | null;
}) {
  const { busy, error, send } = usePatch(siteId, label);
  const [v, setV] = useState(initial);
  const dirty = v.trim() !== initial.trim();
  useEffect(() => hold(dirty || busy), [dirty, busy, hold]);
  const blocked = required && !v.trim() ? `${label} 미입력 — 저장 불가` : (check?.(v) ?? null);
  const save = async () => {
    if (blocked || busy) return;
    if (!dirty) return close();
    if (await send(body(v.trim() || null))) close();
  };
  const field = multiline ? (
    <textarea
      aria-label={label}
      className={`${FIELD_BASE} min-h-[6rem] w-full max-w-xl leading-relaxed`}
      value={v}
      maxLength={maxLength}
      autoFocus
      onChange={(e) => setV(e.target.value)}
    />
  ) : (
    <span className="inline-flex items-center gap-1.5">
      <input
        aria-label={label}
        className={`${FIELD_BASE} ${narrow ? 'w-32 tabular-nums' : 'w-full min-w-0 sm:w-96'}`}
        value={v}
        maxLength={maxLength}
        inputMode={inputMode}
        autoFocus
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void save();
          }
        }}
      />
      {unit && <span className={TEXT.body}>{unit}</span>}
    </span>
  );
  const buttons = (
    <span className="inline-flex items-center gap-1.5">
      <Btn size="sm" disabled={!!blocked} busy={busy} busyLabel="저장 중…" onClick={() => void save()}>
        {blocked ?? '저장'}
      </Btn>
      <Cancel onClick={close} busy={busy} />
      <Err>{error}</Err>
    </span>
  );
  return multiline ? (
    <div className="grid w-full gap-1.5 py-1">
      {field}
      <div>{buttons}</div>
    </div>
  ) : (
    <div className={`flex flex-wrap items-center gap-1.5 sm:-my-1 ${inline ? '' : 'w-full'}`}>
      {field}
      {buttons}
    </div>
  );
}

/** 주소 — 칸 + 「주소 검색」(카카오 우편번호 · 계약서 양식과 같다). 칸은 열어 둔다(동 · 호 같은 꼬리를 붙이게) */
function AddressEditor({ initial, close, hold, siteId }: EditorProps & { initial: string; siteId: string }) {
  const { busy, error, send } = usePatch(siteId, '주소');
  const [v, setV] = useState(initial);
  const picked = useCallback((address: string) => setV(address), []);
  const search = useAddressSearch(picked);
  const dirty = v.trim() !== initial.trim();
  useEffect(() => hold(dirty || busy), [dirty, busy, hold]);
  const blocked = !v.trim() ? '주소 미입력 — 저장 불가' : null;
  const save = async () => {
    if (blocked || busy) return;
    if (!dirty) return close();
    if (await send({ address: v.trim() })) close();
  };
  return (
    <div className="grid w-full gap-1 sm:-my-1">
      <div className="flex w-full flex-wrap items-center gap-1.5">
        <input
          aria-label="주소"
          className={`${FIELD_BASE} w-full min-w-0 sm:w-96`}
          value={v}
          maxLength={SITE_LIMITS.address}
          autoFocus
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void save();
            }
          }}
        />
        <Btn kind="side" size="sm" disabled={busy} busy={search.loading} busyLabel="여는 중…" onClick={() => void search.open()}>
          주소 검색
        </Btn>
        <Btn size="sm" disabled={!!blocked} busy={busy} busyLabel="저장 중…" onClick={() => void save()}>
          {blocked ?? '저장'}
        </Btn>
        <Cancel onClick={close} busy={busy} />
        <Err>{error}</Err>
      </div>
      <Err>{search.error}</Err>
    </div>
  );
}

/** 칩 하나 고르기 — 누르면 곧 저장(같은 칩이면 닫기만). 비우는 길은 없다(설치 형태 · 담당 협력사는 꼭 하나다) */
function ChoiceEditor<T extends string>({
  label,
  options,
  current,
  none,
  close,
  hold,
  siteId,
  body,
}: EditorProps & {
  label: string;
  options: { value: T; label: string }[];
  current: T | null;
  /** 고를 것이 없을 때의 말 */
  none?: string;
  siteId: string;
  body: (v: T) => Body;
}) {
  const { busy, error, send } = usePatch(siteId, label);
  useEffect(() => hold(busy), [busy, hold]);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <Choice
            key={o.value}
            on={current === o.value}
            disabled={busy}
            onClick={async () => {
              if (o.value === current) return close();
              if (await send(body(o.value))) close();
            }}
          >
            {o.label}
          </Choice>
        ))}
        {options.length === 0 && none && <Empty kind="miss" label={none} />}
      </div>
      <span className="sm:ml-1">
        <Cancel onClick={close} busy={busy} />
      </span>
      <Err>{error}</Err>
    </div>
  );
}

/** 진행 플랫폼 — 사업자마다 한 줄의 상품 칩(제안과 같은 칩). 누르면 곧 저장, 「미정으로」가 비운다 */
function PlatformEditor({
  value,
  close,
  hold,
  siteId,
}: EditorProps & {
  value: { partner: string | null; product: string | null };
  siteId: string;
}) {
  const { busy, error, send } = usePatch(siteId, '진행 플랫폼');
  useEffect(() => hold(busy), [busy, hold]);
  const onPick = (v: { partner: string | null; product: string | null }) => send(v);
  return (
    <div className="grid gap-1.5">
      <PlatformPick
        value={value}
        disabled={busy}
        onChange={async (v) => {
          if (v.partner === value.partner && v.product === value.product) return close();
          if (await onPick(v)) close();
        }}
      />
      {/* 끝의 「취소 · 미정으로」는 칩 열에 맞춘다(사업자 이름 칸 뒤) */}
      <div className="flex items-center gap-1.5">
        <span aria-hidden className={PICK_LABEL} />
        <span className="inline-flex items-center">
          <Cancel onClick={close} busy={busy} />
          {value.partner && (
            <>
              <span aria-hidden className="text-slate-300">
                ·
              </span>
              <Clear
                size="chip"
                disabled={busy}
                onClick={async () => {
                  if (await onPick({ partner: null, product: null })) close();
                }}
              >
                미정으로
              </Clear>
            </>
          )}
        </span>
        <Err>{error}</Err>
      </div>
    </div>
  );
}
