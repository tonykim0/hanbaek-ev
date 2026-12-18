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
import CpoDocReissue from '@/components/contracts/CpoDocReissue';
import { Note } from '@/components/ui';
import {
  ContractPageShell,
  FormActions,
  type SubmitStatus,
} from '@/components/contracts/PageChrome';
import { DEFAULT_YEAR, SALES_DEFAULT, salesChoicesFor, formatAdvancedSuccessMessage } from '@/lib/contract-form';
import { downloadBlob } from '@/lib/download';
import { NICE_FIXED_RATE_WON, type NiceFormData } from '@/lib/schema-nice';
import { useInternalModeState } from '@/lib/use-internal-mode';
import { useDocScope } from '@/lib/use-doc-scope';

const defaultValues: Partial<NiceFormData> = {
  businessType: 'subsidy',
  contractYear: DEFAULT_YEAR,
  contractMonth: '',
  contractDay: '',
  contractTerm: '10',
  // 모집대행사 기본값은 lib/contract-form 한 곳에 있다 — 재발행의 조사자 칸도 이 값을 쓴다
  salesCompany: SALES_DEFAULT.nice.company,
  salesName: SALES_DEFAULT.nice.name,
  salesTel: SALES_DEFAULT.nice.tel,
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
  installDetailLocation: '',
};

const inputCls = contractInputClass;
const RATE_RULE = { required: '요금제를 고르세요' } as const;

export default function NicePage() {
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<NiceFormData>({ defaultValues });

  const [status, setStatus] = useState<SubmitStatus | null>(null);
  // NICE 템플릿에는 사진대지·체크리스트가 없어 토글을 감춥니다.
  const { finalize } = useDocScope();
  // 협력사 스캔본 판독은 담당자 전용 — ?import=1 일 때만 노출합니다.
  const internalMode = useInternalModeState();

  const buildingType = watch('buildingType');
  const rateType = watch('rateType');
  const dupFast = watch('dupFast');
  const dupSlow = watch('dupSlow');
  const dupDist = watch('dupDist');
  const dupOutlet = watch('dupOutlet');

  const onSubmit = async (data: NiceFormData) => {
    setStatus(null);
    try {
      const { fillNiceTemplate } = await import('@/lib/fillDocx-nice');
      const result = await fillNiceTemplate(data);
      const output = await finalize(result.blob, {
        contractYear: data.contractYear,
        custName: data.custName,
        documentLabel:
          data.businessType === 'invest' ? '계약서류_NICE자체투자' : '계약서류_NICE',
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
      <ContractPageShell title="나이스인프라">
        <div className="rounded-panel border border-slate-200 bg-white px-5 py-8 text-center text-base font-semibold text-slate-500">
          화면을 불러오는 중입니다...
        </div>
      </ContractPageShell>
    );
  }

  if (internalMode) {
    return (
      <ContractPageShell title="나이스인프라 서류 재발행" subtitle={null}>
        <CpoDocReissue cpo="nice" />
      </ContractPageShell>
    );
  }

  return (
    <ContractPageShell title="나이스인프라 계약서 자동생성">
        <form
          onSubmit={handleSubmit(onSubmit)}
          className="space-y-4 pb-2"
        >
          <Section title="사업구분">
            <RadioField label="계약 유형">
              <Radio name="businessType" value="subsidy" register={register} label="보조금사업" />
              <Radio name="businessType" value="invest" register={register} label="자체투자" />
            </RadioField>
            {/* 요금제 — 별첨 합의서의 단가 줄이 갈린다(lib/schema-nice niceAgreementLines). 기본값 없이 고르게 한다 */}
            <RadioField label="요금제" required error={errors.rateType?.message}>
              <Radio name="rateType" value="promo" register={register} rules={RATE_RULE} label="표준요금 + 프로모션" />
              <Radio name="rateType" value="fixed" register={register} rules={RATE_RULE} label="고정요금제" />
            </RadioField>
          </Section>

          <CustomerInfoSection register={register} errors={errors} watch={watch}>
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
            installQtyPlaceholder="3"
            contractTermLabels={{ seven: '7년 (84개월)', ten: '10년 (120개월)' }}
            contractTermHint={
              /* 합의서의 요금 조건은 고객에게 설명할 것이라 남긴다 — 「합의서 문구가 자동 반영됩니다」 설명 줄만 걷었다(화면 규칙 2).
                 요금제를 고르기 전에는 서지 않는다 */
              rateType === 'promo' ? (
                <Note tone="stage" className="!py-2 text-small">
                  특별 프로모션: <b>7년 계약</b> 6개월 동안 149원 · <b>10년 계약</b> 6개월 동안 149원 + 6개월 동안 220원
                </Note>
              ) : rateType === 'fixed' ? (
                <Note tone="stage" className="!py-2 text-small">
                  고정요금: <b>계약기간 내</b> {NICE_FIXED_RATE_WON}원
                </Note>
              ) : null
            }
            afterInstallAddr={
              <Field
                label="상세위치"
                required
                error={errors.installDetailLocation?.message as string | undefined}
              >
              <input
                {...register('installDetailLocation', { required: '필수' })}
                className={inputCls}
                placeholder="예: 지하 1층 06,12 기둥 옆"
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
            salesChoices={salesChoicesFor('nice')}
          />

          <FormActions
            status={status}
            isSubmitting={isSubmitting}
          />
        </form>

    </ContractPageShell>
  );
}
