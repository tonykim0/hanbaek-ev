// 지형 고도(DEM) — AWS Open Data 'Terrarium' 타일(키 불필요)을 브라우저에서 디코딩
export const TERRARIUM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

export interface Dem {
  /** 해발고도(m). 데이터 없으면 null */
  elevation(lon: number, lat: number): number | null;
  readonly label: string;
}

export class FlatDem implements Dem {
  readonly label: string;
  constructor(label = '평지 가정') {
    this.label = label;
  }
  elevation(): number {
    return 0;
  }
}

const TILE = 256;

function lonToX(lon: number, z: number) {
  return ((lon + 180) / 360) * 2 ** z;
}
function latToY(lat: number, z: number) {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
}

/** RGBA 픽셀 → 고도 (terrarium 인코딩) */
export function decodeTerrarium(rgba: Uint8ClampedArray | Uint8Array): Float32Array {
  const out = new Float32Array(rgba.length / 4);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = rgba[i] * 256 + rgba[i + 1] + rgba[i + 2] / 256 - 32768;
  return out;
}

export type TileDecoder = (url: string) => Promise<Float32Array>;

/** 브라우저용 디코더 */
export const browserDecoder: TileDecoder = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`DEM ${res.status}`);
  const bmp = await createImageBitmap(await res.blob());
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(TILE, TILE) : document.createElement('canvas');
  canvas.width = TILE;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  ctx.drawImage(bmp, 0, 0);
  return decodeTerrarium(ctx.getImageData(0, 0, TILE, TILE).data);
};

export class TerrariumDem implements Dem {
  readonly label: string;
  readonly zoom: number;
  private tiles = new Map<string, Float32Array>();
  private decoder: TileDecoder;
  private urlTemplate: string;
  constructor(zoom: number, decoder: TileDecoder = browserDecoder, urlTemplate = TERRARIUM_URL) {
    this.zoom = zoom;
    this.decoder = decoder;
    this.urlTemplate = urlTemplate;
    this.label = `지형 DEM (z${zoom})`;
  }

  /** bbox 를 덮는 타일 로드. 실패 타일 수 반환 */
  async load(minLon: number, minLat: number, maxLon: number, maxLat: number, maxTiles = 36): Promise<number> {
    const z = this.zoom;
    const x0 = Math.floor(lonToX(minLon, z)),
      x1 = Math.floor(lonToX(maxLon, z));
    const y0 = Math.floor(latToY(maxLat, z)),
      y1 = Math.floor(latToY(minLat, z));
    const jobs: Promise<void>[] = [];
    let failed = 0;
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const key = `${x}/${y}`;
        if (this.tiles.has(key)) continue;
        if (jobs.length >= maxTiles) break;
        const url = this.urlTemplate.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
        jobs.push(
          this.decoder(url)
            .then((d) => void this.tiles.set(key, d))
            .catch(() => void failed++),
        );
      }
    await Promise.all(jobs);
    return failed;
  }

  get tileCount() {
    return this.tiles.size;
  }

  private pixel(gx: number, gy: number): number | null {
    const tx = Math.floor(gx / TILE),
      ty = Math.floor(gy / TILE);
    const t = this.tiles.get(`${tx}/${ty}`);
    if (!t) return null;
    const px = gx - tx * TILE,
      py = gy - ty * TILE;
    return t[py * TILE + px];
  }

  elevation(lon: number, lat: number): number | null {
    const z = this.zoom;
    const gx = lonToX(lon, z) * TILE - 0.5;
    const gy = latToY(lat, z) * TILE - 0.5;
    const x0 = Math.floor(gx),
      y0 = Math.floor(gy);
    const fx = gx - x0,
      fy = gy - y0;
    const a = this.pixel(x0, y0),
      b = this.pixel(x0 + 1, y0),
      c = this.pixel(x0, y0 + 1),
      d = this.pixel(x0 + 1, y0 + 1);
    if (a == null || b == null || c == null || d == null) return a ?? b ?? c ?? d ?? null;
    return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
  }
}

/** 상세 DEM 우선, 없으면 광역 DEM */
export class LayeredDem implements Dem {
  readonly label: string;
  private layers: Dem[];
  constructor(layers: Dem[]) {
    this.layers = layers;
    this.label = layers.map((l) => l.label).join(' + ');
  }
  elevation(lon: number, lat: number): number | null {
    for (const l of this.layers) {
      const v = l.elevation(lon, lat);
      if (v != null) return v;
    }
    return null;
  }
}

/** 테스트·오프라인 데모용: 함수로 정의된 지형 */
export class FunctionDem implements Dem {
  private fn: (lon: number, lat: number) => number;
  readonly label: string;
  constructor(fn: (lon: number, lat: number) => number, label = '합성 지형') {
    this.fn = fn;
    this.label = label;
  }
  elevation(lon: number, lat: number) {
    return this.fn(lon, lat);
  }
}
