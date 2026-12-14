'use client';

/**
 * 모듈 배치 평면도(4장 4번 · 5.12) — 지붕면(또는 부지) 도형 위에 이격 뒤 남은 면(점선)과 모듈을 그린다. 북이 위다.
 * 그리는 재료는 계산이 낸 그대로다(lib/pv-yield/layout PlanPiece — 평면 m · x 동 · y 북): 장수는 셈과 같고, 이 그림은 자리만 보인다.
 * 변 옆의 숫자는 그 변의 이격(m) — 0.9m 와 안전난간 그림자 중 큰 값. 오목한 면을 나눈 선(이격 0)에는 적지 않는다.
 * 숫자는 도형 바깥에 적는다 — 안쪽 이격 띠에 두면 좁은 화면(폰)에서 띠가 몇 px 로 줄어 모듈 위에 겹쳤다.
 */
import type { PlanPiece } from '@/lib/pv-yield/layout';
import { useWidth } from './YieldCharts';

type Pt = [number, number];

const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** 구간 하나(네 귀퉁이)를 가로 n 장 × 줄 방향 tiers 단의 모듈로 나눈다 */
function modulesOf(c: [Pt, Pt, Pt, Pt], n: number, tiers: number): Pt[][] {
  const out: Pt[][] = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < tiers; j++) {
      const at = (u: number, v: number) => lerp(lerp(c[0], c[1], u), lerp(c[3], c[2], u), v);
      out.push([at(i / n, j / tiers), at((i + 1) / n, j / tiers), at((i + 1) / n, (j + 1) / tiers), at(i / n, (j + 1) / tiers)]);
    }
  }
  return out;
}

const niceScale = (m: number) => [1, 2, 5, 10, 20, 50, 100].find((s) => s >= m) ?? 100;
/** 변 숫자를 변에서 바깥으로 띄우는 거리(px) — 「0.88」(약 23px)이 왼쪽 둘레(28px) 안에 들고 도형 선에 닿지 않는다 */
const LABEL_OUT = 14;

export default function LayoutPlan({ draw, face }: { draw: PlanPiece[]; face?: Pt[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const outlines = face && face.length >= 3 ? [face] : draw.map((p) => p.outline);
  const all = outlines.flat();
  if (all.length < 3) return null;
  const minX = Math.min(...all.map((p) => p[0]));
  const maxX = Math.max(...all.map((p) => p[0]));
  const minY = Math.min(...all.map((p) => p[1]));
  const maxY = Math.max(...all.map((p) => p[1]));
  // 둘레 — 변 숫자(바깥 LABEL_OUT px) · 위의 「북 ↑」 · 아래의 축척 막대가 들 자리
  const padX = 28;
  const padTop = 28;
  const padBottom = 40;
  const W = Math.max(width, 280);
  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);
  const k = Math.min((W - padX * 2) / spanX, 340 / spanY);
  const H = Math.ceil(spanY * k + padTop + padBottom);
  const S = (p: Pt): Pt => [padX + (p[0] - minX) * k, padTop + (maxY - p[1]) * k];
  const pts = (poly: Pt[]) => poly.map((p) => S(p).map((v) => v.toFixed(1)).join(',')).join(' ');
  const modules = draw.flatMap((piece) => piece.spans.flatMap((s) => modulesOf(s.c, s.n, s.tiers)));
  const labels = draw.flatMap((piece) =>
    piece.outline.flatMap((a, i) => {
      const v = piece.setbacksM[i] ?? 0;
      if (!(v > 0)) return [];
      const b = piece.outline[(i + 1) % piece.outline.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len * k < 36) return []; // 짧은 변은 글자가 변보다 길다
      const nOut: Pt = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len]; // 반시계 도형의 바깥
      const m = lerp(a, b, 0.5);
      const at = S([m[0] + (nOut[0] * LABEL_OUT) / k, m[1] + (nOut[1] * LABEL_OUT) / k]);
      return [{ at, text: `${Math.round(v * 100) / 100}` }];
    }),
  );
  const bar = niceScale(spanX / 5);

  return (
    <div ref={ref} className="w-full">
      <svg width={W} height={H} role="img" aria-label={`모듈 배치 평면도 — 모듈 ${modules.length}장 · 북이 위`} className="block">
        {outlines.map((o, i) => (
          <polygon key={`o${i}`} points={pts(o)} fill="#f8fafc" stroke="#94a3b8" strokeWidth={1} />
        ))}
        {draw.map((p, i) =>
          p.inset.length >= 3 ? <polygon key={`i${i}`} points={pts(p.inset)} fill="none" stroke="#94a3b8" strokeWidth={1} strokeDasharray="4 3" /> : null,
        )}
        {modules.map((m, i) => (
          <polygon key={`m${i}`} points={pts(m)} fill="#0284c7" stroke="#ffffff" strokeWidth={Math.min(1, k * 0.02)} />
        ))}
        {labels.map((l, i) => (
          <text key={`l${i}`} x={l.at[0]} y={l.at[1]} dy="0.32em" textAnchor="middle" className="fill-slate-600 text-tiny font-bold tabular-nums">
            {l.text}
          </text>
        ))}
        {/* 방위 · 축척 */}
        <g aria-hidden>
          <text x={W - 10} y={14} textAnchor="end" className="fill-slate-600 text-tiny font-bold">
            북 ↑
          </text>
          <line x1={10} x2={10 + bar * k} y1={H - 10} y2={H - 10} stroke="#475569" strokeWidth={2} />
          <text x={14 + bar * k} y={H - 10} dy="0.32em" className="fill-slate-600 text-tiny font-bold">
            {bar} m
          </text>
        </g>
      </svg>
    </div>
  );
}
