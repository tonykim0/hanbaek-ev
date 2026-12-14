'use client';

/**
 * 태양 막대 — 절기 · 시각을 고르면 지도의 그림자와 음영점이 그 순간으로 바뀐다. 「재생」은 10분씩 하루를 돈다(06~19시).
 * 지도 밑에 선다(지도 위에 띄우면 아래쪽 그림자를 가린다).
 */
import { useEffect, useState } from 'react';
import { Btn, Choice, TEXT } from '@/components/ui';
import type { InstantShading } from '@/lib/solar-map/shading';
import { SEASONS, type Season, type SunPos } from '@/lib/solar-map/sun';

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export default function SunBar({
  season,
  minutes,
  onSeason,
  onMinutes,
  sun,
  instant,
}: {
  season: Season;
  minutes: number;
  onSeason: (s: Season) => void;
  onMinutes: (m: number) => void;
  sun: SunPos;
  instant: InstantShading | null;
}) {
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => onMinutes(minutes >= 19 * 60 ? 6 * 60 : minutes + 10), 180);
    return () => clearInterval(t);
  }, [playing, minutes, onMinutes]);

  const up = sun.altitude > 0;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-1 pt-2">
      <div role="group" aria-label="절기" className="flex gap-1">
        {SEASONS.map((s) => (
          <Choice key={s.key} on={season === s.key} onClick={() => onSeason(s.key)}>
            {s.label}
          </Choice>
        ))}
      </div>
      <Btn kind="side" size="sm" onClick={() => setPlaying((p) => !p)} aria-label={playing ? '하루 재생 멈추기' : '하루 재생'} className="w-16">
        {playing ? '멈춤' : '재생'}
      </Btn>
      <input
        type="range"
        min={5 * 60}
        max={20 * 60}
        step={10}
        value={minutes}
        onChange={(e) => onMinutes(Number(e.target.value))}
        className="min-w-[8rem] flex-1 accent-brand-600"
        aria-label="시각"
        aria-valuetext={hhmm(minutes)}
      />
      <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
        <span className="text-lead font-black text-slate-900">{hhmm(minutes)}</span>
        {up ? (
          <span className={TEXT.meta}>
            고도 {sun.altitude.toFixed(0)}° · 방위 {sun.azimuth.toFixed(0)}°
          </span>
        ) : (
          <span className={TEXT.meta}>해 진 시간</span>
        )}
        {instant && up && (
          <span className="text-small font-bold text-slate-700">
            지형 그늘 {instant.terrainPct.toFixed(0)}% · 건물 그늘 {instant.buildingPct.toFixed(0)}%
          </span>
        )}
      </p>
    </div>
  );
}
