'use client';

/**
 * 발전시간 검토 — 설치 조건 칸(기획서 v3.0 4장 「입력 영역」). 값은 위(YieldTool)가 들고, 여기는 그리고 바꾸기만 한다.
 * 형태에 따라 칸이 바뀐다: 평행형 — 지붕 경사가 곧 모듈 경사 · 인삼밭형 · 수평 가대형 — 삼각대라 포스트는 각도가 정한다(읽기만) ·
 * 지상형 — 지붕 칸이 없다. 회사 기준 밖(20° 초과 · 동 · 서 · 북향 지붕의 평행형)은 신규 설계에서 못 고르고 까닭을 칩에 적는다(화면 규칙 3) —
 * 매입 · 기존 설비 평가에서는 고를 수 있고 결과에 노란 「회사 기준 밖」이 선다.
 */
import type { ReactNode } from 'react';
import { Choice, Clear, FIELD_BASE, GroupHead, HR, PANEL, SectionHead, Segments, TEXT } from '@/components/ui';
import { PV_DESIGN } from '@/lib/pv-yield/design';
import type { InstallType } from '@/lib/pv-yield/types';
import {
  defaultInstallOf,
  INSTALL_LABEL,
  INSTALL_ORDER,
  isEastWest,
  numOf,
  pinText,
  postDefaultOf,
  type FaceMode,
  type YieldForm,
} from '@/lib/pv-yield/view';

export type SetForm = (patch: Partial<YieldForm>) => void;

const NUM = `${FIELD_BASE} w-20 tabular-nums`;
const ROOF_AZ: { label: string; v: number }[] = [
  { label: '정남', v: 0 },
  { label: '남동', v: -45 },
  { label: '남서', v: 45 },
  { label: '동', v: -90 },
  { label: '서', v: 90 },
  { label: '북', v: 180 },
];
const FACINGS: { label: string; v: YieldForm['facing'] }[] = [
  { label: '자동', v: 'auto' },
  { label: '정남', v: 0 },
  { label: '남동', v: -45 },
  { label: '남서', v: 45 },
];

/** 칸 한 줄 — 이름 위 · 값 아래(좁은 판이라) */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className={TEXT.label}>{label}</p>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

function Unit({ children }: { children: ReactNode }) {
  return <span className={TEXT.meta}>{children}</span>;
}

function Check({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-1.5 text-small font-bold text-slate-600">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-brand-600" />
      {children}
    </label>
  );
}

/** 숫자 칸 — 적는 중의 글을 그대로 둔다(숫자로 바꾸는 것은 requestOf) */
function NumField({ value, onChange, label, placeholder }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string }) {
  return (
    <input
      type="text"
      inputMode="decimal"
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      className={NUM}
    />
  );
}

/** 프리셋 칩 + 직접 넣는 칸 — 칸의 값이 프리셋과 같으면 그 칩이 켜진다 */
function Preset({ value, presets, onChange, label, unit }: { value: string; presets: { label: string; v: number }[]; onChange: (v: string) => void; label: string; unit: string }) {
  const n = numOf(value);
  return (
    <>
      {presets.map((p) => (
        <Choice key={p.label} on={n === p.v} onClick={() => onChange(String(p.v))}>
          {p.label}
        </Choice>
      ))}
      <NumField value={value} onChange={onChange} label={label} />
      <Unit>{unit}</Unit>
    </>
  );
}

/** 설치형태 칩의 못 고르는 까닭 — 신규 설계에서 동 · 서 · 북향 지붕의 평행형 · 인삼밭형 · 인삼밭형은 지붕보다 가팔라야 */
function blockedOf(t: InstallType, f: YieldForm): string | null {
  if (f.reviewMode === 'acquisition') return null;
  const az = numOf(f.roofAzimuthDeg);
  const p = numOf(f.roofPitchDeg);
  if ((t === 'roof_parallel' || t === 'roof_tilted') && az != null && !Number.isNaN(az) && Math.abs(az) > 45) return '동·서·북향 지붕 불가';
  if (t === 'roof_tilted' && p != null && !Number.isNaN(p) && p >= PV_DESIGN.MAX_TILT_DEG) return `지붕 ${PV_DESIGN.MAX_TILT_DEG}° 이상 불가`;
  return null;
}

export default function YieldInputs({ form: f, set }: { form: YieldForm; set: SetForm }) {
  const t = f.installType;
  const roof = t !== 'ground';
  const acq = f.reviewMode === 'acquisition';
  const maxTilt = acq ? PV_DESIGN.EVAL_MAX_TILT_DEG : PV_DESIGN.MAX_TILT_DEG;
  const az = numOf(f.roofAzimuthDeg);
  const ew = roof && az != null && !Number.isNaN(az) && isEastWest(az);
  const pinned = pinText(f.pin);

  /** 지붕 경사 · 방위가 바뀌면 — 사람이 형태를 고르기 전에는 형태도 따라간다(3장) */
  const setRoof = (patch: Pick<Partial<YieldForm>, 'roofPitchDeg' | 'roofAzimuthDeg'>) => {
    const next = { ...f, ...patch };
    const p = numOf(next.roofPitchDeg);
    const g = numOf(next.roofAzimuthDeg);
    const auto = next.autoType && p != null && g != null && !Number.isNaN(p) && !Number.isNaN(g);
    set(auto ? { ...patch, installType: defaultInstallOf(p, g) } : patch);
  };
  const pickType = (next: InstallType) => {
    const wasGround = t === 'ground';
    const toGround = next === 'ground';
    // 지붕 ↔ 지상을 오가면 포스트 권장값도 바뀐다(지붕 0.7 · 지상 1.0) — 사람이 고친 값이 권장값이 아니면 둔다
    const post = numOf(f.postHeightM);
    const wasDefault = post === postDefaultOf(t, f.heavySnow);
    set({
      installType: next,
      autoType: false,
      ...(wasGround !== toGround && wasDefault ? { postHeightM: String(postDefaultOf(next, f.heavySnow)) } : {}),
    });
  };
  const resetAuto = () => {
    const p = numOf(f.roofPitchDeg);
    const g = numOf(f.roofAzimuthDeg);
    set({ autoType: true, ...(p != null && g != null && !Number.isNaN(p) && !Number.isNaN(g) ? { installType: defaultInstallOf(p, g) } : {}) });
  };

  const tiltPresets = (t === 'ground' ? [12, 15, 20] : [15, 20]).map((v) => ({ label: `${v}°`, v }));
  const faceModes: { key: string; mode: FaceMode }[] = [
    { key: '없음', mode: 'none' },
    { key: roof ? '처마 × 경사' : '동서 × 남북', mode: 'rect' },
    { key: '꼭짓점', mode: 'poly' },
  ];

  return (
    <section className={`${PANEL} space-y-4 p-4 sm:p-5`} aria-label="설치 조건">
      <SectionHead step={2} title="설치 조건" />

      <div className="space-y-3">
        <Row label="검토 구분">
          <Segments
            value={acq ? '매입·기존 설비 평가' : '신규 설계'}
            options={[{ key: '신규 설계' }, { key: '매입·기존 설비 평가' }]}
            onPick={(k) => set({ reviewMode: k === '신규 설계' ? 'design' : 'acquisition' })}
          />
        </Row>
        <Row label="산정 기준">
          <Segments
            value={f.mode === 'design' ? '설계(3.6h 기준)' : '보수(실적 기준)'}
            options={[{ key: '설계(3.6h 기준)' }, { key: '보수(실적 기준)' }]}
            onPick={(k) => set({ mode: k === '설계(3.6h 기준)' ? 'design' : 'conservative' })}
          />
        </Row>
      </div>

      <HR />
      <div className="space-y-3">
        <GroupHead title="설치형태" meta={f.autoType && roof ? '자동' : undefined}>
          {!f.autoType && roof && <Clear size="chip" onClick={resetAuto}>자동으로</Clear>}
        </GroupHead>
        <div className="flex flex-wrap gap-1.5">
          {INSTALL_ORDER.map((k) => {
            const why = blockedOf(k, f);
            return (
              <Choice key={k} on={t === k} disabled={why !== null && t !== k} onClick={() => pickType(k)}>
                {INSTALL_LABEL[k]}
                {why && t !== k ? ` — ${why}` : ''}
              </Choice>
            );
          })}
        </div>
      </div>

      {roof && (
        <div className="space-y-3">
          <GroupHead title="지붕" />
          <Row label="지붕 경사">
            <Preset
              value={f.roofPitchDeg}
              presets={PV_DESIGN.ROOF_PITCH_PRESETS.map((v) => ({ label: `${v}°`, v }))}
              onChange={(v) => setRoof({ roofPitchDeg: v })}
              label="지붕 경사(°)"
              unit="°"
            />
          </Row>
          <Row label="지붕면 방위">
            <Preset value={f.roofAzimuthDeg} presets={ROOF_AZ} onChange={(v) => setRoof({ roofAzimuthDeg: v })} label="지붕면 방위(°, 정남 0 · 동 −90 · 서 +90)" unit="° (동 − · 서 +)" />
          </Row>
        </div>
      )}

      <div className="space-y-3">
        <GroupHead title="모듈" meta={`경사 최대 ${maxTilt}°`} />
        {pinned && (
          <p className={`flex flex-wrap items-center gap-2 ${TEXT.body}`}>
            <span className="font-bold text-slate-700">설계안 적용 — {pinned}</span>
            <Clear size="chip" onClick={() => set({ pin: null })}>
              풀기
            </Clear>
          </p>
        )}
        {t === 'roof_parallel' ? (
          <Row label="모듈 경사">
            <span className={TEXT.body}>지붕 경사와 같음</span>
          </Row>
        ) : (
          <Row label="모듈 경사">
            <Preset value={f.tiltDeg} presets={tiltPresets} onChange={(v) => set({ tiltDeg: v })} label="모듈 경사(°)" unit="°" />
          </Row>
        )}
        {(t === 'roof_leveled' || t === 'ground') && (
          <Row label="모듈 방위">
            {FACINGS.map((o) => (
              <Choice key={o.label} on={f.facing === o.v} onClick={() => set({ facing: o.v })}>
                {o.label}
              </Choice>
            ))}
          </Row>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <Check on={f.bifacial} onChange={(v) => set({ bifacial: v })}>
            양면 모듈
          </Check>
          <Check on={f.checked} onChange={(v) => set({ checked: v })}>
            {roof ? '백색 도장' : '쇄석'}
          </Check>
        </div>
      </div>

      <div className="space-y-3">
        <GroupHead title="포스트 · 난간" />
        {t === 'roof_tilted' || t === 'roof_leveled' ? (
          // 삼각대 · 수평 가대는 앞 포스트가 회사 기준이고 뒤는 각도가 정한다 — 그 값은 결과의 설치 지표에만 적는다(같은 값 두 번 금지)
          <Row label="포스트">
            <span className={`${TEXT.body} text-slate-600`}>각도로 정해짐</span>
          </Row>
        ) : (
          <Row label="포스트 높이">
            <NumField value={f.postHeightM} onChange={(v) => set({ postHeightM: v })} label="포스트 높이(m)" />
            <Unit>m</Unit>
          </Row>
        )}
        {roof && (
          <Row label="안전난간 · 파라펫 높이">
            <NumField value={f.railHeightM} onChange={(v) => set({ railHeightM: v })} label="안전난간 · 파라펫 높이(m)" />
            <Unit>m · 없으면 0</Unit>
          </Row>
        )}
        <Check
          on={f.heavySnow}
          onChange={(v) => {
            // 눈 많은 지역은 포스트 1.0m — 권장값을 그대로 두었으면 같이 바꾼다
            const wasDefault = numOf(f.postHeightM) === postDefaultOf(t, f.heavySnow);
            set({ heavySnow: v, ...(wasDefault ? { postHeightM: String(postDefaultOf(t, v)) } : {}) });
          }}
        >
          눈 많은 지역
        </Check>
      </div>

      <HR />
      <div className="space-y-3">
        <GroupHead title="면 도형" meta="선택" />
        <Segments
          value={faceModes.find((m) => m.mode === f.faceMode)!.key}
          options={faceModes.map((m) => ({ key: m.key }))}
          onPick={(k) => set({ faceMode: faceModes.find((m) => m.key === k)!.mode })}
        />
        {f.faceMode === 'rect' && (
          <>
            <Row label={roof ? '처마 길이 × 경사 길이(지붕면 따라)' : '동서 × 남북'}>
              <NumField value={f.rectA} onChange={(v) => set({ rectA: v })} label={roof ? '처마 길이(m)' : '동서 길이(m)'} />
              <Unit>×</Unit>
              <NumField value={f.rectB} onChange={(v) => set({ rectB: v })} label={roof ? '경사 길이(m)' : '남북 길이(m)'} />
              <Unit>m</Unit>
            </Row>
            {t === 'roof_leveled' && ew && (
              <div className="space-y-2">
                <Check on={f.ewGable} onChange={(v) => set({ ewGable: v })}>
                  동·서 박공 두 면
                </Check>
                {f.ewGable && (
                  <Row label="벤츄레이터 높이">
                    <NumField value={f.ventHeightM} onChange={(v) => set({ ventHeightM: v })} label="벤츄레이터 높이(m)" placeholder="미측정" />
                    <Unit>m</Unit>
                  </Row>
                )}
              </div>
            )}
          </>
        )}
        {f.faceMode === 'poly' && (
          <Row label="꼭짓점(m · x 동 · y 북)">
            <textarea
              value={f.vertices}
              onChange={(e) => set({ vertices: e.target.value })}
              rows={5}
              placeholder={'0, 0\n30, 0\n30, 12\n0, 12'}
              aria-label="꼭짓점 — 줄마다 x, y(m)"
              className={`${FIELD_BASE} w-full font-mono text-small`}
            />
          </Row>
        )}
      </div>

      <HR />
      <div className="space-y-3">
        <GroupHead title="설비용량" meta="선택" />
        <Row label="설비용량">
          <NumField value={f.capacityKw} onChange={(v) => set({ capacityKw: v })} label="설비용량(kW)" placeholder="배치 kW" />
          <Unit>kW</Unit>
        </Row>
        {acq && (
          <Row label="매도인 제시 발전시간">
            <NumField value={f.sellerHours} onChange={(v) => set({ sellerHours: v })} label="매도인 제시 발전시간(h/일)" />
            <Unit>h/일</Unit>
          </Row>
        )}
      </div>
    </section>
  );
}
