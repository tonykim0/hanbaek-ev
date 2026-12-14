import type { PolygonCoords } from './geo';
import type { LayoutStyle } from './layout';

/**
 * 검토 한 번의 결과 모양.
 *
 * 검사(Check)는 자료 하나가 말하는 것만 담는다 — 여러 자료를 한 문장에 섞지 않는다.
 * 종합 판정(Verdict)은 검사들의 상태만 보고 정한다(lib/verdict.ts).
 */

/** 지붕형(건물 위) · 지상형(땅 위). 이격거리 조례는 지상형에만 걸린다. */
export type Mode = 'roof' | 'ground';

/** 판정 네 단계 — 앞에서 뒤로 갈수록 나쁘다. */
export const LEVELS = ['ok', 'conditional', 'hard', 'banned'] as const;
export type Level = (typeof LEVELS)[number];

/**
 * 검사 하나의 상태.
 * - unknown: 자료를 못 받았다(키 없음·응답 실패·주소에 해당 자료 없음). 통과로 치지 않는다.
 * - skip: 이 방식에는 해당 없는 검사(지붕형의 이격거리 조례 등).
 */
export type CheckStatus = Level | 'unknown' | 'skip';

export type Fact = { label: string; value: string };

export type Check = {
  key: string;
  title: string;
  status: CheckStatus;
  /** 한 줄 결론 — 판정 사유로 그대로 쓴다. */
  summary: string;
  facts?: Fact[];
  /** 근거 법령·규정 한 줄 — 화면에는 걸린 항목(조건부·미달·불가)에만 보인다 */
  law?: string;
  source?: { name: string; asOf?: string; url?: string };
};

export type Verdict = {
  level: Level;
  /** 판정을 정한 검사들(가장 나쁜 상태의 것들). 모두 통과면 빈 배열. */
  because: Check[];
  /** 자료가 없어 판정에 못 쓴 검사들. */
  unknown: Check[];
};

export type Estimate = {
  /** 용량을 센 넓이(㎡) — 건축면적 · 고른 지붕 · 필지 · 설치면적의 넓이 그대로(이용률은 ㎡ 당 kW 에 들어 있다) */
  usableArea: number;
  capacityKw: number;
  assumptions: Fact[];
};

/** 검색창 아래 후보 한 줄 */
export type Suggestion = {
  kind: 'address' | 'place';
  /** 장소 이름(상호·건물명) — 주소 후보면 건물명이 있을 때만 */
  name: string | null;
  road: string | null;
  parcel: string | null;
  /** 장소 분류 마지막 칸(「카페」·「공장」) */
  category: string | null;
  lat: number;
  lng: number;
};

/**
 * 검토한 부지 — 위 칸들은 대표 필지(주소 칸의 첫째 — 건물명 · 도로명이 제안서에 간다)의 것이다.
 * 여러 필지를 한 부지로 묶으면(lib/solar/parcels — 「가나동 12, 12-3」) 필지마다는 parcels 에 있고, 검토 결과(건물 · 대장 ·
 * 용도지역 · 면적 · 계통 · 지도)는 그 모두를 합친 것이다.
 */
export type Place = {
  query: string;
  roadAddress: string | null;
  jibunAddress: string | null;
  buildingName: string | null;
  /** 필지 고유번호 19자리 */
  pnu: string | null;
  lat: number | null;
  lng: number | null;
  /** 한 부지로 묶은 필지 — 넣은 차례(첫째가 대표). 한 필지면 하나 */
  parcels: SiteParcel[];
};

export type SiteParcel = { pnu: string | null; jibunAddress: string | null; roadAddress: string | null };

/* ------------------------------------------------------------- 계통 */

export const GRID_LAYERS = ['substation', 'transformer', 'feeder'] as const;
export type GridLayerKey = (typeof GRID_LAYERS)[number];

/**
 * 한전 한 단계(변전소·주변압기·배전선로)의 용량, kW.
 * 접속기준용량(한도) = 접수기준 접속용량 + 여유용량 — 실응답에서 맞아떨어진다(변압기는 늘 50,000).
 */
export type GridLayer = {
  spareKw: number | null;
  /** 접수기준 접속용량 — 이미 붙었거나 접수된 발전설비의 합 */
  acceptedKw: number | null;
  /** 한도 — 여유가 0 이면 접수가 한도를 넘어 있어(나주SA 변전소 237,556kW) 한도를 알 수 없다 */
  limitKw: number | null;
};

export type GridRow = {
  substation: string;
  /** 주변압기 번호(「1」) */
  transformer: string | null;
  feeder: string;
  /** 셋 중 가장 작은 여유 — 하나라도 비면 모름 */
  spareKw: number | null;
  layers: Record<GridLayerKey, GridLayer>;
  /** 변전소 코드(「D360」) — 송전망 여유를 이 코드로 찾는다(사이버지점은 변전소 이름을 「풍*」으로 가려 준다) */
  code?: string | null;
  /**
   * 그 변전소의 송전망 여유 — 한전 사이버지점 「송전망 여유 현황」 지도(발전소의 154kV 연계 기준 · 반기마다 갱신, MW).
   * null 이면 물었는데 전국 지도에 이 변전소가 없다 · 없으면(undefined) 묻지 않았다
   */
  transmission?: { mw: number; year: string } | null;
};

/** 계통 칸이 그리는 것 — 판정(Check)은 한 줄 결론, 이것은 단계별 막대와 근거 */
export type GridView = {
  /** 배전 자료를 어디서 받았나 — 비면 개방포털 API, 'cyber' 면 그것이 안 돼 한전 사이버지점에서(openError 가 개방포털의 까닭) */
  source?: 'cyber';
  openError?: string;
  /** 송전망 여유를 못 받은 까닭(조회 실패) — 받았거나 묻지 않았으면 없다 */
  transmissionError?: string;
  rows: GridRow[];
  /** 판정에 쓴 줄(rows 의 차례) — 여유를 아는 줄이 없으면 null */
  best: number | null;
  /** 어느 번지의 한전 기록인가 */
  basis:
    | { kind: 'own' }
    | { kind: 'neighbor'; address: string; distanceM: number }
    | { kind: 'dong'; dong: string }
    | { kind: 'none' };
  /** 예상 설치 용량 — 막대에 얹는다 */
  capacityKw: number | null;
  /** 지역 계통 사정(호남 접수 재개 등) */
  region: string | null;
};

/* ------------------------------------------------------------- 지도 */

/** 지도에 그릴 것 — 좌표는 GeoJSON 처럼 [경도, 위도] */
export type SiteMap = {
  point: { lat: number; lng: number };
  parcel: PolygonCoords[];
  /** 필지 위 건물 모양 — 도로명주소를 붙일 때 그린 임시 네모는 뺐다(lib/buildings markProvisional) */
  buildings: { polygons: PolygonCoords[] }[];
  /** 지상형 — 200m 안에 든 주택 */
  houses: PolygonCoords[][];
  /** 건축물대장 주건축물 건축면적 합 — 지도 모양이 이것보다 많이 작으면 모양이 빠진 지붕이 있다 */
  registerArea: number | null;
  /** 패널 배치 방식 — 대장의 지붕 갈래로 정한다(기와는 지붕면 부착형, 나머지는 경사고정형) */
  roofStyle: LayoutStyle;
};

/**
 * 현장의 공적 자료 몇 칸 — 판정에는 안 쓰고 제안서의 「부지 검토」 표(에이치에너지 모햇)에 그대로 적는다. 모르면 null(빈 배열).
 * 땅은 토지특성(개별공시지가 조사 — 지목 · 토지 면적 · 용도지역), 건물은 건축물대장(주건축물).
 */
export type SiteFacts = {
  /** 용도지역(국토계획법 — 지구 · 구역은 빼고). 필지가 둘에 걸치면 둘 */
  zoning: string[];
  /** 지목 — 「공장용지」 · 「대」 */
  landCategory: string | null;
  /** 토지 면적 ㎡(토지특성 — 토지대장의 면적) */
  landAreaM2: number | null;
  /** 건축면적 ㎡ — 주건축물 합(대장) */
  buildingAreaM2: number | null;
  /** 주용도 — 건축면적이 가장 큰 동 */
  buildingUse: string | null;
  /** 사용승인일 yyyymmdd — 건축면적이 가장 큰 동 */
  approvedOn: string | null;
};

/**
 * 지붕형 — 용량을 센 건축면적이 어디서 왔나. 대장(register)이 아니면 지도의 건물 윤곽으로 쟀다: 대장을 못 받음(failed —
 * 포털이 끊음 · 다시 받을 만하다) · 대장에 이 지번 건물 · 건축면적이 없음(empty) · 대장 키 없음(nokey — 개발용). 화면의 근거 말이
 * 이것으로 갈린다(estimate roofBasisOf) — 대장을 못 받았는데 「건축물대장 면적 기준」이라고 적던 것(2026-12-07).
 */
export type RoofAreaSource = 'register' | 'failed' | 'empty' | 'nokey';

export type Report = {
  place: Place;
  mode: Mode;
  checks: Check[];
  verdict: Verdict;
  estimate: Estimate | null;
  /** 지붕형만 — 용량을 센 건축면적의 출처(RoofAreaSource) */
  roofArea?: RoofAreaSource;
  grid: GridView | null;
  map: SiteMap | null;
  site: SiteFacts;
  /** 화면이 고른 지붕으로 다시 셈할 때 쓰는 값 */
  inputs: {
    sido: string | null;
    /** 필지에 걸린 용도지역·지구 이름(접함 뺌) — 지상형 개발 인허가를 그린 네모 넓이로 다시 셀 때 */
    zones: string[];
  };
  checkedAt: string;
};
