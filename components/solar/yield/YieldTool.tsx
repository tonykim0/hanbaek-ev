'use client';

/**
 * 태양광 발전시간 검토 — 한백 신재생사업처 기획서 v3.0(2026-12-14)의 화면. 1 위치 → 2 설치 조건(왼쪽) · 결과(오른쪽).
 *
 * 칸을 바꿀 때마다 0.3초 뒤 서버에 다시 묻는다(/api/solar/yield — 셈 · 보정표는 서버 한 곳). 묻는 동안 앞 결과를 그대로 두고 머리에
 * 「계산 중…」만 적는다 — 흐리게 하지 않는다(글이 안 읽힌다). 늦게 온 앞 답은 버린다(차례 번호).
 * 위치는 부지 검토와 같은 검색창(SearchBox — 카카오 주소 · 장소 후보)이다. 후보를 안 고르고 단추를 누르면 첫 후보로 잡는다.
 * 아무것도 저장하지 않는다 — 결과는 이 화면에만 있다.
 */
import { useEffect, useRef, useState } from 'react';
import { Alerts, Note, PANEL, SectionHead, TEXT } from '@/components/ui';
import { SearchBox } from '@/components/solar/Checker';
import type { PvResult } from '@/lib/pv-yield/calc';
import type { DesignCandidate } from '@/lib/pv-yield/recommend';
import type { PvWarning } from '@/lib/pv-yield/types';
import {
  applyCandidate,
  companyBanner,
  FORM_DEFAULT,
  isCompanyRule,
  patchForm,
  regionName,
  requestOf,
  SOURCE_LABEL,
  warnText,
  type YieldForm,
  type YieldSite,
} from '@/lib/pv-yield/view';
import type { Mode, Suggestion } from '@/lib/solar/types';
import HourlyPanel from './HourlyPanel';
import YieldInputs from './YieldInputs';
import YieldResult from './YieldResult';

type Outcome =
  | { kind: 'ok'; result: PvResult }
  /** 규칙 위반(422) — 회사 기준 · 입력 범위 */
  | { kind: 'rule'; errors: string[]; warnings: PvWarning[] }
  | { kind: 'fail'; message: string };

/** 후보 한 줄 → 위치 — 지역 판정은 지번(없으면 도로명) 주소로 한다 */
function siteOf(s: Suggestion, q: string): YieldSite {
  return { address: s.parcel ?? s.road ?? q, label: s.name ?? s.road ?? s.parcel ?? q, lat: s.lat, lon: s.lng };
}

export default function YieldTool({ initialQ }: { initialQ: string }) {
  const [site, setSite] = useState<YieldSite | null>(null);
  const [siteBusy, setSiteBusy] = useState(false);
  const [siteErr, setSiteErr] = useState<string | null>(null);
  const [form, setForm] = useState<YieldForm>(FORM_DEFAULT);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [reqErr, setReqErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  const set = (patch: Partial<YieldForm>) => setForm((f) => patchForm(f, patch));

  async function load(_mode: Mode, q: string, picked?: Suggestion) {
    setSiteErr(null);
    if (picked) {
      setSite(siteOf(picked, q));
      return;
    }
    setSiteBusy(true);
    try {
      const res = await fetch(`/api/solar/suggest?q=${encodeURIComponent(q.trim().slice(0, 100))}`);
      const body = (await res.json()) as { items?: Suggestion[]; error?: string | null };
      const first = body.items?.[0];
      if (!first) setSiteErr(body.error ? `주소를 찾지 못했습니다 — ${body.error}` : '주소를 찾지 못했습니다 — 후보 없음');
      else setSite(siteOf(first, q));
    } catch (err) {
      setSiteErr(`주소를 찾지 못했습니다 — ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSiteBusy(false);
    }
  }

  // ?q= 로 오면 바로 불러온다(한 번)
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !initialQ) return;
    started.current = true;
    void load('roof', initialQ);
  }, [initialQ]);

  useEffect(() => {
    if (!site) return;
    const req = requestOf(site, form);
    const my = ++seq.current;
    if ('error' in req) {
      setReqErr(req.error);
      setBusy(false);
      return;
    }
    setReqErr(null);
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const res = await fetch('/api/solar/yield', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(req.input),
          signal: ctl.signal,
        });
        const body = (await res.json().catch(() => null)) as
          | { ok: true; result: PvResult }
          | { ok: false; errors?: string[]; warnings?: PvWarning[] }
          | { error?: string }
          | null;
        if (my !== seq.current) return;
        if (res.ok && body && 'ok' in body && body.ok) setOutcome({ kind: 'ok', result: body.result });
        else if (res.status === 422 && body && 'ok' in body && !body.ok) setOutcome({ kind: 'rule', errors: body.errors ?? [], warnings: body.warnings ?? [] });
        else setOutcome({ kind: 'fail', message: (body && 'error' in body && body.error) || `계산하지 못했습니다(HTTP ${res.status})` });
      } catch (err) {
        if (ctl.signal.aborted || my !== seq.current) return;
        setOutcome({ kind: 'fail', message: `계산하지 못했습니다 — ${err instanceof Error ? err.message : String(err)}` });
      } finally {
        if (my === seq.current) setBusy(false);
      }
    }, 300);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [site, form]);

  const result = outcome?.kind === 'ok' ? outcome.result : null;
  const banner = result ? companyBanner(result.warnings) : null;
  const warns = result ? result.warnings.filter((w) => !isCompanyRule(w)).map(warnText) : [];

  return (
    <div className="space-y-4">
      <SearchBox
        step={1}
        mode="roof"
        title="위치"
        sub="검토할 건물 · 땅"
        placeholder="도로명·지번 주소 또는 건물명"
        initialQuery={initialQ}
        busy={siteBusy ? 'roof' : null}
        error={siteErr}
        onRun={load}
        action="불러오기"
        busyAction="불러오는 중…"
      >
        {site && (
          <dl className={`mt-3 flex flex-wrap gap-x-6 gap-y-2 border-t border-slate-100 pt-3`}>
            <div className="min-w-0">
              <dt className={TEXT.label}>위치</dt>
              <dd className={`${TEXT.body} font-bold text-slate-900`}>
                {site.label}
                {site.label !== site.address && <span className={`ml-2 font-normal ${TEXT.meta}`}>{site.address}</span>}
              </dd>
            </div>
            <div>
              <dt className={TEXT.label}>위경도</dt>
              <dd className={`${TEXT.body} tabular-nums text-slate-900`}>
                {site.lat.toFixed(4)}°N · {site.lon.toFixed(4)}°E
              </dd>
            </div>
            <div>
              <dt className={TEXT.label}>판정 지역</dt>
              <dd className={`${TEXT.body} text-slate-900`}>
                {result ? (
                  <>
                    <span className="font-bold">{regionName(result.region)}</span>
                    <span className={`ml-2 ${TEXT.meta}`}>{SOURCE_LABEL[result.region.source]} 기준</span>
                  </>
                ) : (
                  <span className="text-slate-500">—</span>
                )}
              </dd>
            </div>
          </dl>
        )}
      </SearchBox>

      {!site ? (
        <section className={`${PANEL} p-4 sm:p-5`} aria-label="결과">
          <SectionHead step={2} title="설치 조건 · 결과" meta="위치 불러오기 전" />
        </section>
      ) : (
        <div className="space-y-4 lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-5 lg:space-y-0">
          <div className="lg:sticky lg:top-[calc(var(--console-top)+1rem)] lg:max-h-[calc(100vh-var(--console-top)-2rem)] lg:overflow-y-auto">
            <YieldInputs form={form} set={set} />
          </div>
          <div className="min-w-0 space-y-4">
            {reqErr && <Alerts tone="stop" title="계산 전" items={[{ text: reqErr }]} />}
            {outcome?.kind === 'rule' && (
              <>
                <Alerts tone="stop" title="계산할 수 없음" items={outcome.errors.map((text) => ({ text }))} />
                <Alerts tone="warn" title="확인할 것" items={outcome.warnings.map((w) => ({ text: warnText(w) }))} />
              </>
            )}
            {outcome?.kind === 'fail' && <Alerts tone="stop" title="계산하지 못함" items={[{ text: outcome.message }]} />}
            {banner && <Note tone="warn">{banner}</Note>}
            {warns.length > 0 && <Alerts tone="warn" title="확인할 것" items={warns.map((text) => ({ text }))} />}
            {result ? (
              <YieldResult
                r={result}
                busy={busy}
                onApply={(c: DesignCandidate) => setForm((f) => applyCandidate(f, c))}
                hourly={
                  result.hourly ? (
                    <HourlyPanel
                      h={result.hourly}
                      ratio={form.dcAcRatio}
                      hTarget={form.hTarget}
                      onRatio={(v) => set({ dcAcRatio: v })}
                      onHTarget={(v) => set({ hTarget: v })}
                    />
                  ) : (
                    <section className={`${PANEL} p-4 sm:p-5`} aria-label="시간대별 발전량">
                      <SectionHead title="시간대별 발전량" meta="설비용량 미지정 — 용량 칸 · 면 도형" />
                    </section>
                  )
                }
              />
            ) : (
              !reqErr &&
              outcome?.kind !== 'rule' &&
              outcome?.kind !== 'fail' && (
                <section className={`${PANEL} p-4 sm:p-5`} aria-label="결과">
                  <SectionHead title="발전시간" meta={busy ? '계산 중…' : '—'} />
                </section>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
