'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  ConsultingSection,
  ContractInfoSection,
  CustomerInfoSection,
} from '@/components/contracts/ContractFormSections';
import {
  contractInputClass,
  Field,
  Radio,
  RadioField,
  Section,
} from '@/components/contracts/FormControls';
import type { Path, UseFormRegister } from 'react-hook-form';
import { FIELD_CELL_BASE, TEXT } from '@/components/ui';
import CpoDocReissue from '@/components/contracts/CpoDocReissue';
import {
  ContractPageShell,
  FormActions,
  type SubmitStatus,
} from '@/components/contracts/PageChrome';
import { DEFAULT_YEAR, SALES_DEFAULT, salesChoicesFor, formatAdvancedSuccessMessage } from '@/lib/contract-form';
import { downloadBlob } from '@/lib/download';
import { HecFormData } from '@/lib/schema-hec';
import { useInternalModeState } from '@/lib/use-internal-mode';
import { useDocScope } from '@/lib/use-doc-scope';

const defaultValues: Partial<HecFormData> = {
  businessType: 'subsidy',
  contractYear: DEFAULT_YEAR,
  contractMonth: '',
  contractDay: '',
  contractTerm: '7',
  // 모집대행사 기본값은 lib/contract-form 한 곳에 있다 — 재발행의 조사자 칸도 이 값을 쓴다
  salesCompany: SALES_DEFAULT.hec.company,
  salesName: SALES_DEFAULT.hec.name,
  salesTel: SALES_DEFAULT.hec.tel,
  surveyorCompany: '한백',
  surveyorName: '',
  surveyorTel: '',
  buildingType: 'apartment',
  buildingTypeEtc: '',
  installLocIndoor: false,
  installLocOutdoor: false,
  ownership: 'own',
  ownerRelation: 'self',
  powerMoja: false,
  powerHanjeon: false,
  installTypeWall: false,
  installTypeStand: false,
  dupFast: false,
  dupFastQty: '',
  dupSlow: false,
  dupSlowQty: '',
  dupDist: false,
  dupDistQty: '',
  dupOutlet: false,
  dupOutletQty: '',
  dupKiosk: false,
  custRepresentative: '',
  siteManager: '관리소장',
  parkingSlotsSlow: '',
  evCount: '',
  siteTotalSlow: '',
  siteTotalFast: '',
};

const inputCls = contractInputClass;

/** 완속/급속 설치대수 한 쌍 입력 (별지1·별지2 사진대지/체크리스트용) */
function QtyPair({
  label,
  slowName,
  fastName,
  register,
}: {
  label: string;
  slowName: Path<HecFormData>;
  fastName: Path<HecFormData>;
  register: UseFormRegister<HecFormData>;
}) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className={`w-32 ${TEXT.label}`}>{label}</span>
      <span className="text-small text-slate-500">완속</span>
      <input
        {...register(slowName)}
        type="number"
        min="0"
        placeholder="0"
        className={`${FIELD_CELL_BASE} w-20 tabular-nums`}
      />
      <span className="ml-1 text-small text-slate-500">급속</span>
      <input
        {...register(fastName)}
        type="number"
        min="0"
        placeholder="0"
        className={`${FIELD_CELL_BASE} w-20 tabular-nums`}
      />
      <span className="text-small text-slate-500">기</span>
    </div>
  );
}

export default function HecPage() {
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<HecFormData>({ defaultValues });

  const [status, setStatus] = useState<SubmitStatus | null>(null);
  // HEC 템플릿만 별지7호 뒤에 사진대지([별지1])·사전 체크리스트([별지2])가 붙습니다.
  const { finalize } = useDocScope({ showAttachmentToggle: true });
  // 협력사 스캔본 판독은 담당자 전용 — ?import=1 일 때만 노출합니다.
  const internalMode = useInternalModeState();

  const buildingType = watch('buildingType');
  const dupFast = watch('dupFast');
  const dupSlow = watch('dupSlow');
  const dupDist = watch('dupDist');
  const dupOutlet = watch('dupOutlet');

  const onSubmit = async (data: HecFormData) => {
    setStatus(null);
    try {
      const { fillHecTemplate } = await import('@/lib/fillDocx-hec');
      const result = await fillHecTemplate(data);
      const output = await finalize(result.blob, {
        contractYear: data.contractYear,
        custName: data.custName,
        documentLabel:
          data.businessType === 'invest' ? '계약서류_HEC자체투자' : '계약서류_HEC',
      });
      downloadBlob(output.blob, output.filename);
      setStatus({
        kind: 'success',
        msg: formatAdvancedSuccessMessage(result, output.filename) + output.note,
      });
      if (result.unmatchedIds.length > 0) {
        console.warn('Unmatched SDT IDs (template drift):', result.unmatchedIds);
      }
    } catch (err) {
      setStatus({
        kind: 'error',
        msg: err instanceof Error ? err.message : String(err),
      });
    }
  };

  if (internalMode === null) {
    return (
      <ContractPageShell title="현대엔지니어링">
        <div className="rounded-panel border border-slate-200 bg-white px-5 py-8 text-center text-base font-semibold text-slate-500">
          화면을 불러오는 중입니다...
        </div>
      </ContractPageShell>
    );
  }

  if (internalMode) {
    return (
      <ContractPageShell title="현대엔지니어링 서류 재발행" subtitle={null}>
        <CpoDocReissue cpo="hec" />
      </ContractPageShell>
    );
  }

  return (
    <ContractPageShell title="현대엔지니어링 계약서 자동생성">
        <form
          onSubmit={handleSubmit(onSubmit)}
          className="space-y-4 pb-2"
        >
          <Section title="사업구분">
            <RadioField label="계약 유형">
              <Radio name="businessType" value="subsidy" register={register} label="보조금사업" />
              <Radio name="businessType" value="invest" register={register} label="자체투자" />
            </RadioField>
          </Section>

          <CustomerInfoSection
            register={register}
            errors={errors}
            watch={watch}
            afterContact={
              <Field label="현장 담당자">
                <input
                  {...register('siteManager')}
                  className={inputCls}
                  placeholder="관리소장"
                />
              </Field>
            }
          >
            <Field label="사업자등록증상 대표자" required error={errors.custRepresentative?.message}>
              <input
                {...register('custRepresentative', { required: '대표자명은 필수입니다' })}
                className={inputCls}
                placeholder="예: 홍길동"
              />
            </Field>
          </CustomerInfoSection>

          <ContractInfoSection
            setValue={setValue}
            watch={watch}
            register={register}
            errors={errors}
            installQtyPlaceholder="7"
            gridClassName="grid grid-cols-2 md:grid-cols-3 gap-4"
            extraGridFields={
              <Field label="전기차 등록대수" required error={errors.evCount?.message}>
                <input
                  {...register('evCount', { required: '필수' })}
                  className={inputCls}
                  type="number"
                  min="1"
                  placeholder="6"
                />
              </Field>
            }
          />

          <ConsultingSection
            register={register}
            errors={errors}
            buildingType={buildingType}
            dupFast={dupFast}
            dupSlow={dupSlow}
            dupDist={dupDist}
            dupOutlet={dupOutlet}
            watch={watch}
            setValue={setValue}
            salesChoices={salesChoicesFor('hec')}
          />

          <Section title="4. 사전 체크리스트 설치대수 (별지2)">
            {/*
              이 칸은 사전 체크리스트([별지2]) 머리에 들어간다 · 조사일 · 현장명은 위 값을 쓴다 · 사진대지([별지1])는 워드에서
              손으로 — 설명 줄로 적던 것을 여기로(화면 규칙 2).
            */}
            <QtyPair label="충전시설 총 설치대수" slowName="siteTotalSlow" fastName="siteTotalFast" register={register} />
          </Section>

          <FormActions
            status={status}
            isSubmitting={isSubmitting}
          />
        </form>

    </ContractPageShell>
  );
}
