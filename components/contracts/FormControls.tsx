'use client';

import type { ReactNode } from 'react';
import type { FieldValues, Path, RegisterOptions, UseFormRegister } from 'react-hook-form';
import { formatKoreanPhone } from '@/lib/contract-form';
import { FIELD, FIELD_CELL_BASE, Note, PANEL, SectionHead, TEXT } from '@/components/ui';

/*
 * ★계약서 작성 폼은 콘솔 옷을 입는다★ (2026-12-03 사용자 「응 진행」 — 전체 UI 개선 ③ 옛 포털 화면 다시 입히기).
 * 포털(hanbaek-form)에서 들여온 모양이 남아 있었다: 구역마다 회색 머리 띠 + 초록 번호 원(상자 안의 상자 — 화면 규칙 1),
 * 동글게 채운 초록 알약의 고르는 칸(동글면 못 누르는 상태다 — 규칙 11), 초록 작은 글자의 묶음 제목, 「중복 선택 가능」 같은
 * 설명 줄(규칙 2). 모양은 components/ui 의 것을 가져다 쓴다 — 구역은 PANEL + SectionHead, 묶음은 TEXT.group,
 * 고르는 칸은 Choice 와 같은 각진 칩.
 */

/* 계약서 폼의 입력칸 — 모양은 부품이 쥔다(ui.tsx FIELD). 이름만 여기 남긴다 */
export const contractInputClass = FIELD;

/** 칸 이름 옆의 필수 표시 */
function Req() {
  return <span className="ml-1 text-red-700">*</span>;
}

/**
 * 한국 전화번호 입력 — 숫자 입력 시 하이픈(-)을 자동 삽입한다.
 * 형식 검증 없이 자리수에 맞춰 -를 넣으므로 사용자가 형식을 신경 쓸 필요가 없다.
 */
export function PhoneInput<TFieldValues extends FieldValues>({
  register,
  name,
  required,
  placeholder,
  className = contractInputClass,
}: {
  register: UseFormRegister<TFieldValues>;
  name: Path<TFieldValues>;
  required?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const reg = register(name, required ? { required: '필수' } : undefined);
  return (
    <input
      {...reg}
      onChange={(e) => {
        e.target.value = formatKoreanPhone(e.target.value);
        reg.onChange(e);
      }}
      inputMode="numeric"
      className={className}
      placeholder={placeholder}
    />
  );
}

/**
 * 구역 하나 — 한 겹의 상자에 구역 제목(SectionHead). 「1. 고객사 정보」처럼 번호로 시작하면 그 번호가 걸음 표지가 된다.
 * 머리 띠(회색 바탕 + 아래 선)를 두지 않는다 — 상자 안에 또 한 층이었다.
 */
export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const match = title ? title.match(/^\s*(\d+)\.\s*(.*)$/) : null;
  const step = match ? Number(match[1]) : undefined;
  const heading = match ? match[2] : title;
  return (
    <section className={`${PANEL} p-4 sm:p-5`}>
      {title && <SectionHead step={step} title={heading} />}
      <div className={`${title ? 'mt-4 ' : ''}space-y-4`}>{children}</div>
    </section>
  );
}

export function Field({
  label,
  required,
  error,
  warning,
  children,
}: {
  label: ReactNode;
  required?: boolean;
  error?: string;
  warning?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      <label className={`mb-1.5 block ${TEXT.label}`}>
        {label}
        {required && <Req />}
      </label>
      {children}
      {error && <p className="mt-1 text-small font-bold text-red-700">{error}</p>}
      {!error && warning && <p className="mt-1 text-small font-semibold text-amber-800">{warning}</p>}
    </div>
  );
}

/** 하나를 고르는 묶음 — 고르는 칸은 Radio(각진 칩)다. 설명 줄(hint)은 두지 않는다(화면 규칙 2) */
export function RadioField({
  label,
  required,
  error,
  children,
}: {
  label: string;
  required?: boolean;
  /** 고르지 않고 낸 때의 말 — Field 와 같은 자리 · 모양 */
  error?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <ChoiceGroup label={label} required={required}>{children}</ChoiceGroup>
      {error && <p className="mt-1 text-small font-bold text-red-700">{error}</p>}
    </div>
  );
}

/** 하나 고르기 — PillRadio 와 같은 칩이다(예전에는 브라우저 기본 동그라미였다) */
export function Radio<TFieldValues extends FieldValues>(props: {
  name: Path<TFieldValues>;
  value: string;
  register: UseFormRegister<TFieldValues>;
  label: string;
  rules?: RegisterOptions<TFieldValues, Path<TFieldValues>>;
}) {
  return <PillRadio {...props} />;
}

export function Checkbox<TFieldValues extends FieldValues>({
  register,
  name,
  label,
}: {
  register: UseFormRegister<TFieldValues>;
  name: Path<TFieldValues>;
  label: string;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-1.5 text-base text-slate-700">
      <input type="checkbox" {...register(name)} className="h-4 w-4 rounded accent-brand-600" />
      {label}
    </label>
  );
}

/*
 * 고르는 칸 — ui.tsx Choice 와 같은 옷(각진 · 고르면 사업 색으로 채움). Choice 는 <button> 이라 react-hook-form 의
 * register 를 못 받아서, 숨긴 input 뒤의 span 에 같은 모양을 peer-checked 로 입힌다.
 */
const chipClass =
  'inline-flex cursor-pointer select-none items-center gap-1 rounded-ctl border px-2.5 py-1.5 text-small font-bold transition ' +
  'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-800 ' +
  'peer-checked:border-brand-500 peer-checked:bg-brand-fill peer-checked:text-brand-on-fill ' +
  'peer-focus-visible:ring-2 peer-focus-visible:ring-brand-300 peer-focus-visible:ring-offset-1';

/** 단일 선택 칩 (라디오) */
export function PillRadio<TFieldValues extends FieldValues>({
  name,
  value,
  register,
  label,
  rules,
}: {
  name: Path<TFieldValues>;
  value: string;
  register: UseFormRegister<TFieldValues>;
  label: string;
  /** 고르기를 꼭 받는 칸이면 같은 묶음의 칩마다 같은 규칙을 준다 */
  rules?: RegisterOptions<TFieldValues, Path<TFieldValues>>;
}) {
  return (
    <label className="cursor-pointer">
      <input type="radio" value={value} {...register(name, rules)} className="peer sr-only" />
      <span className={chipClass}>{label}</span>
    </label>
  );
}

/**
 * 다중 선택 칩 (체크박스) — ★고르면 앞에 ✓ 가 선다★. 「중복 선택 가능」 설명 줄을 걷은 대신, 여럿을 켤 수 있는 칸은
 * 켜진 칩마다 표시가 붙어 하나만 고르는 칸(라디오)과 갈린다.
 */
export function PillCheckbox<TFieldValues extends FieldValues>({
  register,
  name,
  label,
}: {
  register: UseFormRegister<TFieldValues>;
  name: Path<TFieldValues>;
  label: string;
}) {
  return (
    <label className="cursor-pointer">
      <input type="checkbox" {...register(name)} className="peer sr-only" />
      <span className={`${chipClass} [&>i]:hidden peer-checked:[&>i]:inline`}>
        <i aria-hidden className="not-italic">✓</i>
        {label}
      </span>
    </label>
  );
}

/**
 * 이름 + 칩 묶음. 라디오/체크박스 칩 그룹을 감싼다.
 * inline=true 이면 이름을 왼쪽 고정폭에 두고 칩을 같은 줄에 정렬한다
 * (옵션 수가 적은 그룹에서 표처럼 읽혀 스캔이 빠르다). 모바일에선 자동으로 쌓인다.
 */
export function ChoiceGroup({
  label,
  required,
  inline,
  children,
}: {
  label: string;
  required?: boolean;
  inline?: boolean;
  children: ReactNode;
}) {
  const name = (
    <span className={TEXT.label}>
      {label}
      {required && <Req />}
    </span>
  );
  if (inline) {
    return (
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
        <div className="flex-none sm:w-28">{name}</div>
        <div className="flex flex-wrap gap-1.5">{children}</div>
      </div>
    );
  }
  return (
    <div>
      <div className="mb-1.5">{name}</div>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

/** 구역 안의 묶음 — 묶음 제목(TEXT.group). 앞 묶음과는 얇은 선으로 가른다(초록 작은 글자 + 선이었다) */
export function SubGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-3 border-t border-slate-100 pt-4 first:border-t-0 first:pt-0">
      <h3 className={TEXT.group}>{label}</h3>
      {children}
    </div>
  );
}

export function DupRow<TFieldValues extends FieldValues>({
  register,
  checkboxName,
  qtyName,
  label,
  qtyEnabled,
  hint,
}: {
  register: UseFormRegister<TFieldValues>;
  checkboxName: Path<TFieldValues>;
  qtyName: Path<TFieldValues>;
  label: string;
  qtyEnabled: boolean;
  hint?: ReactNode;
}) {
  return (
    // hint가 붙는 행은 좁은 화면에서 줄바꿈되어야 가로 넘침이 없습니다
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <label className="flex w-40 cursor-pointer items-center gap-2 text-base text-slate-700">
        <input type="checkbox" {...register(checkboxName)} className="h-4 w-4 rounded accent-brand-600" />
        {label}
      </label>
      <input
        type="number"
        min="0"
        {...register(qtyName)}
        disabled={!qtyEnabled}
        placeholder={qtyEnabled ? '수량' : '—'}
        className={`${FIELD_CELL_BASE} w-24 tabular-nums`}
      />
      <span className="text-small text-slate-500">기</span>
      {hint && <span className="text-small font-semibold leading-snug text-amber-800">{hint}</span>}
    </div>
  );
}

type DuplicateInstallFields = FieldValues & {
  dupFast: boolean;
  dupFastQty: string;
  dupSlow: boolean;
  dupSlowQty: string;
  dupDist: boolean;
  dupDistQty: string;
  dupOutlet: boolean;
  dupOutletQty: string;
  dupKiosk: boolean;
};

export function DuplicateInstallFieldset<TFieldValues extends DuplicateInstallFields>({
  register,
  dupFast,
  dupSlow,
  dupDist,
  dupOutlet,
}: {
  register: UseFormRegister<TFieldValues>;
  dupFast: boolean;
  dupSlow: boolean;
  dupDist: boolean;
  dupOutlet: boolean;
}) {
  return (
    <div className="space-y-2">
      {/*
        이 칸은 별지7호 6번 「중복설치 여부」 = 컨설팅결과서의 중복 수량입니다. 아무것도 안 고르면 서류의 「해당사항 없음」에
        체크됩니다(lib 의 생성기). 기설치 이력 엑셀의 최종 기설치 수량과 어긋나면 반려 사유가 됩니다 — 그 경고는 반려를 막는
        규칙이라 남긴다(설명이 아니다). 회색 상자 안의 노란 상자였던 것을 띠 한 겹(Note)으로.
      */}
      <span className={TEXT.label}>중복설치 여부</span>
      <Note tone="warn" className="!py-2 text-small">
        <b>기설치 이력 엑셀과 숫자가 정확히 일치해야 합니다</b> — 한 기라도 다르면 반려됩니다. 엑셀의{' '}
        <b>최종 기설치 수량</b>을 그대로 옮겨 적어주세요.
      </Note>
      <div className="space-y-2 pt-1">
        <DupRow
          register={register}
          checkboxName={'dupFast' as Path<TFieldValues>}
          qtyName={'dupFastQty' as Path<TFieldValues>}
          label="급속충전기"
          qtyEnabled={dupFast}
        />
        <DupRow
          register={register}
          checkboxName={'dupSlow' as Path<TFieldValues>}
          qtyName={'dupSlowQty' as Path<TFieldValues>}
          label="완속충전기"
          qtyEnabled={dupSlow}
        />
        <DupRow
          register={register}
          checkboxName={'dupDist' as Path<TFieldValues>}
          qtyName={'dupDistQty' as Path<TFieldValues>}
          label="전력분배형 충전기"
          qtyEnabled={dupDist}
        />
        <DupRow
          register={register}
          checkboxName={'dupOutlet' as Path<TFieldValues>}
          qtyName={'dupOutletQty' as Path<TFieldValues>}
          label="과금형 콘센트"
          qtyEnabled={dupOutlet}
          hint={
            <>
              <b>실제 기수</b> 그대로 — 4기당 1기 환산값 아님 (12기 → 12)
            </>
          }
        />
        <label className="flex w-40 cursor-pointer items-center gap-2 text-base text-slate-700">
          <input
            type="checkbox"
            {...register('dupKiosk' as Path<TFieldValues>)}
            className="h-4 w-4 rounded accent-brand-600"
          />
          키오스크
        </label>
      </div>
    </div>
  );
}
