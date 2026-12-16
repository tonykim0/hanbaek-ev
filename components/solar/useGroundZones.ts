'use client';

import { useCallback, useMemo, useState } from 'react';
import { carportPanels, kwOfArea, zoneArea, type GroundUse, type Zone } from '@/lib/solar/ground-zones';

/**
 * 지상형 설치 영역 — 지도에 모서리를 찍어 그린 구역. 고치는 동안(editing)은 편집기(zoneEditor)가 구역을 쥐고, 「확정」하면 그
 * 구역들이 여기 들어와 용량이 된다(한백: 「그려 사이즈를 조절하고, 확정 지으면 예상 설치용량이 나오게」).
 * 확정한 구역은 고정된다 — 지도를 옮기다 모양이 바뀌지 않게. 구역마다 지울 수 있고(그 자리에서 용량이 준다),
 * 모양을 다시 맞추려면 「설치면적 수정」으로 다시 편집에 들어간다.
 *
 * 용량은 설치 방식으로 갈린다 — 주차장 캐노피(기본): 구역 안에 모듈을 빈틈없이 깐 장수 · 땅에 세움: 넓이 ÷ 13㎡.
 */
export type SizedZone = Zone & { area: number; kw: number; count: number };

export type GroundPlan = {
  /** 확정한 구역 */
  zones: SizedZone[];
  editing: boolean;
  use: GroundUse;
  /** 확정한 구역 넓이 합(㎡) · 용량(kW) · 패널(캐노피일 때) */
  area: number;
  capacityKw: number;
  count: number;
  setUse(use: GroundUse): void;
  startEdit(): void;
  /** 편집기의 구역들로 확정 — 0개면 구역 기준을 걷고 땅 면적 기준으로 돌아간다 */
  confirm(drawn: Zone[]): void;
  cancel(): void;
  remove(id: string): void;
};

export function useGroundZones(lat: number | null): GroundPlan | null {
  const [raw, setRaw] = useState<Zone[]>([]);
  const [editing, setEditing] = useState(false);
  const [use, setUse] = useState<GroundUse>('carport');

  const zones = useMemo<SizedZone[]>(
    () =>
      raw.map((z) => {
        const area = zoneArea(z);
        if (use === 'carport' && lat !== null) {
          const l = carportPanels(z, lat);
          return { ...z, area, kw: Math.round(l.kw * 10) / 10, count: l.count };
        }
        return { ...z, area, kw: kwOfArea(area), count: 0 };
      }),
    [raw, use, lat],
  );

  const startEdit = useCallback(() => setEditing(true), []);
  const confirm = useCallback((drawn: Zone[]) => {
    setRaw(drawn);
    setEditing(false);
  }, []);
  const cancel = useCallback(() => setEditing(false), []);
  const remove = useCallback((id: string) => setRaw((prev) => prev.filter((z) => z.id !== id)), []);

  if (lat === null) return null;
  const area = zones.reduce((s, z) => s + z.area, 0);
  const capacityKw = Math.round(zones.reduce((s, z) => s + z.kw, 0) * 10) / 10;
  const count = zones.reduce((s, z) => s + z.count, 0);
  return { zones, editing, use, area, capacityKw, count, setUse, startEdit, confirm, cancel, remove };
}
