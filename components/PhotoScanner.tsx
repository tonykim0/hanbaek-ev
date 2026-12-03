'use client';

/**
 * 사진 → 스캔본 — 휴대폰으로 찍은 서류를 스캐너로 민 것처럼 만든다.
 *
 * ★왜 있는가★ 접수에서 「휴대폰 사진으로 보임」을 짚어 반려하게 만들었는데(lib/photo-check,
 * 2026-08-31), 반려당한 사람이 할 수 있는 일이 없었다 — 스캐너를 다시 찾아가는 것뿐이다.
 * 짚기만 하고 고칠 길을 안 주면 그 표는 잔소리가 된다. 이 화면이 그 길이다(한백 지시).
 *
 * ★서버를 쓰지 않는다.★ 전부 브라우저 캔버스에서 돈다 — 원본 사진이 우리 저장소로 갈
 * 이유가 없고(개인 책상·손이 같이 찍힌다), 판독 비용도 안 나가고, 무엇보다 네 점을
 * 끌면서 결과를 바로 볼 수 있다. 계산은 lib/scanify 가 하고 여기서는 그리고 받는다.
 *
 * 차례는 셋이다: 사진을 넣는다 → 네 점을 맞춘다(자동으로 잡아 두고 사람이 고친다) →
 * A4 PDF 로 받는다. 여러 장이면 한 묶음으로 나온다.
 *
 * ★장은 가로로 나란히 선다 — 더한 장은 오른쪽 끝이다★ (2026-12-03 사용자 「페이지를 추가하면 오른쪽에 새로운걸
 * 넣어줘. 이전 장 다음장하지 말고」). 그전에는 한 장만 크게 보이고 「이전 장 · 다음 장」으로 넘겼다 — 장을 더하면
 * 화면이 새 장으로 바뀌어 앞 장이 사라졌고, 몇 장이 어떤 차례로 묶이는지 한눈에 안 보였다. 지금은 장마다 카드
 * 하나가 PDF 의 차례대로 왼쪽부터 서고, 더하는 칸이 늘 그 오른쪽 끝(새 장이 설 자리)에 있다.
 *
 * ★색은 늘 살린다★ (같은 날 「무조건 색은 있어야해. 흑백은 지워」) — 고르던 흑백(기본값이었다)을 걷었다(lib/scanify flatten).
 */
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { downloadBlob } from '@/lib/download';
import { PDFDocument } from 'pdf-lib';
import {
  estimateQuad, flatten, orderQuad, outputSize, warpToRect, type Bitmap, type Pt,
} from '@/lib/scanify';
import { useFileDragging } from '@/components/DocFiles';
import { pdfPages } from '@/lib/pdf-render';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { Btn, Err, SectionHead, TEXT } from '@/components/ui';

/** 한 장 — 원본 그림과 사람이 맞춘 네 점 */
interface Shot {
  id: string;
  name: string;
  /** 화면에 그릴 작업본 — 줄여서 들고 있는다. 네 점을 끄는 동안 쓰는 것이 이것이다 */
  bmp: Bitmap;
  quad: Pt[];
  /**
   * ★PDF 를 만들 때만 원본으로 되돌아간다★ (한백 지적 2026-09-21 「스캔하면 화질이 많이
   * 떨어지는」).
   *
   * 그전에는 줄여 둔 작업본(bmp)에서 곧바로 펴서 PDF 로 구웠다 — 아이폰 4032px 사진이
   * 읽히는 순간 2000px 이 되고, 그 뒤로 원본은 어디에도 없었다. 출력 해상도를 아무리
   * 올려도 그 2000px 을 늘리는 것뿐이라 화질이 돌아오지 않는다.
   *
   * 그래서 원본을 다시 여는 길을 들고 있는다. 미리 굽지 않는다 — 20장을 한꺼번에 원본으로
   * 들면 4천만 화소 × 20 이라 브라우저가 죽는다. 만들 때 한 장씩 열고 그 자리에서 버린다.
   * 실패하면(브라우저가 큰 캔버스를 거절) 작업본으로 되돌아간다 — 화질보다 만들어지는 것이
   * 먼저다.
   */
  full: () => Promise<Bitmap>;
}

/**
 * 장마다의 열쇠 — ★같은 사진을 두 번 넣어도 두 장이다★.
 * 파일 이름 · 크기로 지으면 둘이 한 열쇠가 되어, 카드가 나란히 선 뒤로는 하나를 빼면 둘 다 빠진다.
 */
let shotSeq = 0;
const nextShotId = () => `shot-${(shotSeq += 1)}`;

/**
 * ★화면에서 끌 때만★ 이만큼으로 줄여 들고 있는다.
 *
 * 요즘 휴대폰 사진은 4000×3000 이 예사인데, 그대로 두면 네 점을 끌 때마다 4천만 화소를
 * 다시 그린다 — 손가락을 따라오지 못한다.
 *
 * ★결과물은 이 값을 안 본다★ (2026-09-21) — 만들 때 원본을 다시 열어 거기서 편다(Shot.full).
 * 그전에는 이 작업본이 곧 결과물의 출처여서, 여기서 깎인 화소가 영영 돌아오지 않았다.
 */
const WORK_MAX = 2000;

/**
 * 카드에 그리는 사진의 긴 변 — ★작업본을 그대로 그리지 않는다★ (2026-12-03 장을 나란히 세우며).
 *
 * 장마다 카드가 서니 캔버스도 장 수만큼 생긴다. 작업본(2000px) 그대로면 20장에 캔버스만 2억 바이트를 넘어
 * iOS 사파리의 캔버스 한도에 닿고, 넘으면 오류 없이 사진이 하얗게 빈다. 카드는 폭 20rem 이라 화면 배율 3 에서도
 * 이만큼이면 넉넉하다. 귀퉁이 좌표는 그대로 작업본의 것이다 — 이 캔버스는 보이기만 한다.
 */
const PREVIEW_MAX = 1200;

/**
 * 원본을 다시 열 때의 상한 — 한 변과 총 화소, 둘 다 본다.
 *
 * 300dpi A4 가 3508×2480(8.7백만 화소)이라 그보다 넉넉해야 한다. 종이가 사진의 일부만
 * 차지하므로 원본은 그보다 커야 결과가 300dpi 에 닿는다.
 *
 * ★총 화소를 따로 막는 이유★ — iOS 사파리는 캔버스 넓이를 1,670만 화소쯤에서 자르는데,
 * 넘으면 오류를 던지지 않고 ★빈 흰 그림★을 준다. 48메가픽셀로 찍는 요즘 아이폰(8064×6048)
 * 은 한 변만 재면 그 선을 넘어선다 — 그러면 협력사는 백지 스캔본을 받고 왜인지 알 수 없다.
 * 1,200만으로 잡아 그 선에서 멀찍이 떨어뜨린다(옛 작업본 300만 화소의 네 곱이다).
 */
const FULL_MAX = 5000;
const FULL_AREA = 12_000_000;

/**
 * Bitmap → ImageData.
 *
 * ★한 번 베낀다★ — ImageData 는 ArrayBuffer 로 뒷받침된 배열만 받는데(형이 그렇게 좁다),
 * 우리 Bitmap 은 어디서 왔는지 모르는 배열이다. 베끼지 않으면 형이 안 맞고, 억지로 맞추면
 * 브라우저에 따라 SharedArrayBuffer 가 들어와 조용히 깨질 자리를 남긴다.
 */
const asImageData = (b: Bitmap) =>
  new ImageData(new Uint8ClampedArray(b.data), b.width, b.height);

/**
 * 한 장 이상으로 읽는다 — ★PDF 면 장마다 하나씩★.
 *
 * ★PDF 로 감싼 사진이 실제로 온다★ (한백 지시 2026-08-31). 접수에서 잡아내는 「휴대폰
 * 사진」의 상당수가 그 꼴이다(페이지가 용지 규격이 아니고 4:3, lib/photo-check).
 * 그런데 고치는 화면이 PDF 를 안 받으면 ★딱지가 붙은 파일을 정작 고칠 수 없다★ —
 * 짚기만 하고 길이 없는 자리가 된다.
 *
 * 이미 스캔된 PDF 를 넣어도 상관없다: 종이가 반듯하면 네 점이 가장자리에 서고 결과는
 * 거의 그대로다. 「사진인지 아닌지」를 여기서 판정하지 않는다 — 넣은 사람이 안다.
 */
async function readPdf(file: File): Promise<{ shots: Shot[]; dropped: number }> {
  const { pages, total } = await pdfPages(await file.arrayBuffer(), {
    maxPx: WORK_MAX,
    /* 스캔 묶음을 통째로 넣으면 수십 장을 굽다가 화면이 얼어붙는다 */
    maxPages: 20,
  });
  return {
    shots: pages.map((bmp, i) => ({
      id: nextShotId(),
      name: total > 1 ? `${file.name} (${i + 1}쪽)` : file.name,
      bmp,
      quad: orderQuad(estimateQuad(bmp)),
      /*
       * 그 쪽 하나만 높은 해상도로 다시 그린다 — 20쪽을 통째로 다시 굽지 않는다.
       * pdfPages 는 「원본보다 크게 그리지 않는다」를 이미 지킨다(scale 을 2 로 막는다).
       */
      full: async () => {
        const r = await pdfPages(await file.arrayBuffer(), {
          maxPx: FULL_MAX,
          maxPages: i + 1,
          /* 300dpi = 72dpi × 4.17 — A4 한 장이 3508×2480(8.7백만 화소)이라 넉넉히 들어간다 */
          maxScale: 300 / 72,
        });
        return r.pages[i] ?? bmp;
      },
    })),
    dropped: Math.max(0, total - pages.length),
  };
}

/** 그림 파일 하나를 캔버스에 그려 Bitmap 으로 — maxPx 는 상한이고 원본보다 키우지 않는다 */
async function drawFile(file: File, maxPx: number, area = Infinity): Promise<Bitmap> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`${file.name} 을(를) 읽지 못했습니다.`));
      el.src = url;
    });
    const scale = Math.min(
      1,
      maxPx / Math.max(img.naturalWidth, img.naturalHeight),
      /* 총 화소 한도 — 넘으면 브라우저가 말없이 빈 그림을 준다(위 FULL_AREA) */
      Math.sqrt(area / Math.max(1, img.naturalWidth * img.naturalHeight))
    );
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    if (!ctx) throw new Error('이 브라우저에서는 그림을 다룰 수 없습니다.');
    ctx.drawImage(img, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h) as unknown as Bitmap;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function readShot(file: File): Promise<Shot> {
  const bmp = await drawFile(file, WORK_MAX);
  return {
    id: nextShotId(),
    name: file.name,
    bmp,
    quad: orderQuad(estimateQuad(bmp)),
    /* 만들 때 다시 연다 — 파일은 브라우저가 들고 있고 우리는 손잡이만 쥔다 */
    full: () => drawFile(file, FULL_MAX, FULL_AREA),
  };
}

/** Bitmap 을 캔버스에 그려 JPEG 로 짜낸다 — PDF 에 넣을 꼴 */
async function toJpeg(bmp: Bitmap, quality: number): Promise<Uint8Array> {
  const cv = document.createElement('canvas');
  cv.width = bmp.width;
  cv.height = bmp.height;
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('이 브라우저에서는 그림을 다룰 수 없습니다.');
  ctx.putImageData(asImageData(bmp), 0, 0);
  const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/jpeg', quality));
  if (!blob) throw new Error('그림을 만들지 못했습니다.');
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * 작업본을 카드 크기(PREVIEW_MAX)로 줄여 그린다.
 * 줄이려면 작업본을 한 번 캔버스에 올려야 한다 — 그 큰 캔버스는 그린 뒤 바로 비운다(iOS 는 버린 캔버스의 메모리를 늦게 돌려준다).
 */
function drawPreview(cv: HTMLCanvasElement, bmp: Bitmap) {
  const k = Math.min(1, PREVIEW_MAX / Math.max(bmp.width, bmp.height));
  cv.width = Math.max(1, Math.round(bmp.width * k));
  cv.height = Math.max(1, Math.round(bmp.height * k));
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  if (k === 1) {
    ctx.putImageData(asImageData(bmp), 0, 0);
    return;
  }
  const work = document.createElement('canvas');
  work.width = bmp.width;
  work.height = bmp.height;
  try {
    work.getContext('2d')?.putImageData(asImageData(bmp), 0, 0);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(work, 0, 0, cv.width, cv.height);
  } finally {
    work.width = 0;
    work.height = 0;
  }
}

/** 사진·PDF 고르기 — 빈 화면의 넣는 자리와 띠 끝의 더하는 칸이 같이 쓴다 */
function PickInput({ disabled, onPick }: { disabled: boolean; onPick: (files: File[]) => void }) {
  return (
    <input
      type="file"
      accept="image/*,application/pdf"
      multiple
      className="hidden"
      disabled={disabled}
      /*
       * ★목록을 먼저 복사하고 나서 비운다★ (실사고 2026-09-10 — 접수 ZIP 이 같은
       * 모양으로 깨져 있었다). `input.value = ''` 는 `e.target.files` 가 돌려준 ★그★
       * FileList 를 비운다 — 참조만 쥐고 있으면 빈 목록을 읽는다. 여기서는 조용히
       * 넘어가지도 않고 「사진이나 PDF 를 넣어주세요」라는 ★틀린★ 말이 떴다.
       */
      onChange={(e) => {
        const picked = [...(e.target.files ?? [])];
        e.target.value = '';
        onPick(picked);
      }}
    />
  );
}

export default function PhotoScanner() {
  const [shots, setShots] = useState<Shot[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  /** 지금 모양 그대로 내려받았는가 — 받은 뒤 장·모서리를 바꾸면 다시 false(감사 L25) */
  const [saved, setSaved] = useState(false);
  const dragging = useFileDragging();
  const strip = useRef<HTMLDivElement>(null);
  const count = useRef(0);

  /* 만들다 만 것을 두고 나가면 다시 찍어야 한다 — 파일이 우리 쪽에 없다. 받았으면 묻지 않는다(받은 뒤에도 「아직」이라 했다) */
  useLeaveGuard(
    shots.length > 0 && !saved,
    '아직 스캔본을 내려받지 않았습니다. 이 페이지를 벗어나면 사라집니다 — 나가시겠습니까?'
  );
  useEffect(() => { setSaved(false); }, [shots]);

  /*
   * ★더한 장이 보이게 띠를 민다★ — 새 장은 끝에 붙는데, 앞 장이 많으면 그 자리가 화면 밖이다.
   * 새로 들어온 첫 장을 띠의 왼쪽에 세운다 — 끝까지 밀면 폰에서는 더하는 칸만 보이고 새 장은 반쯤 잘렸다.
   * 오른쪽 자리가 넉넉하면 브라우저가 끝에서 멈춘다(앞 장 · 새 장 · 더하는 칸이 같이 보인다).
   * 처음 넣은 묶음은 그대로 둔다(띠가 막 생겨 1장부터 보인다) · 빼서 줄 때도 그대로다.
   */
  useEffect(() => {
    const before = count.current;
    count.current = shots.length;
    if (before === 0 || shots.length <= before) return;
    strip.current?.children[before]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
  }, [shots.length]);

  /* ★FileList 가 아니라 File[] 을 받는다★ — 이유는 PickInput 에 적었다 */
  const take = useCallback(async (files: File[]) => {
    const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
    /* HEIC 는 윈도우에서 type 이 비어 오는 일이 많다 — 확장자로도 받는다 */
    const isHeic = (f: File) => /hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name);
    const picked = files.filter((f) => f.type.startsWith('image/') || isHeic(f) || isPdf(f));
    if (picked.length === 0) {
      setError('사진(JPG·PNG)이나 PDF 를 넣어주세요.');
      return;
    }
    setError(null);
    setBusy(`${picked.length}개 읽는 중…`);
    /*
     * ★한 장이 안 읽혀도 나머지는 받는다★ (감사 M28) — 한 묶음 try 라 한 파일이 실패하면 이미 읽은 장까지 다 버렸다.
     * 못 읽은 것은 이름을 모아 말한다. HEIC 는 크롬·엣지가 못 연다 — 실사보고서 사진 칸(PhotoSlots)과 같은 말로 길을 준다.
     */
    const read: Shot[] = [];
    const failed: string[] = [];
    const heic: string[] = [];
    let dropped = 0;
    for (const f of picked) {
      try {
        if (isPdf(f)) {
          const r = await readPdf(f);
          read.push(...r.shots);
          dropped += r.dropped;
        } else {
          read.push(await readShot(f));
        }
      } catch {
        (isHeic(f) ? heic : failed).push(f.name);
      }
    }
    const why = [
      heic.length ? `${heic.join(', ')} — 이 브라우저는 HEIC 사진을 못 엽니다. JPG 로 바꿔 넣어주세요(아이폰 설정 › 카메라 › 포맷 › 호환성 우선).` : '',
      failed.length ? `${failed.join(', ')} 을(를) 읽지 못했습니다.` : '',
      /* ★자른 것은 말한다★ — 조용히 20장만 가져오면 나머지가 사라진 것을 사람이 모른다 */
      dropped > 0 ? `장이 많아 앞 20장만 가져왔습니다 — ${dropped}장은 빠졌습니다.` : '',
    ].filter(Boolean).join(' ');
    if (why) setError(why);
    /* 더한 장은 오른쪽 끝에 선다 — 넣은 차례가 곧 PDF 의 차례다 */
    if (read.length > 0) setShots((prev) => [...prev, ...read]);
    setBusy(null);
  }, []);

  const setQuad = useCallback((id: string, quad: Pt[]) => {
    setShots((prev) => prev.map((s) => (s.id === id ? { ...s, quad } : s)));
  }, []);
  const resetQuad = useCallback((id: string) => {
    setShots((prev) => prev.map((s) => (s.id === id ? { ...s, quad: orderQuad(estimateQuad(s.bmp)) } : s)));
  }, []);
  const removeShot = useCallback((id: string) => {
    setShots((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const make = async () => {
    if (shots.length === 0) return;
    setError(null);
    setBusy('스캔본 만드는 중…');
    try {
      const pdf = await PDFDocument.create();
      let n = 0;
      for (const s of shots) {
        n += 1;
        setBusy(shots.length > 1 ? `스캔본 만드는 중… (${n}/${shots.length})` : '스캔본 만드는 중…');
        /*
         * ★원본에서 편다★ (한백 지적 2026-09-21) — 화면이 들고 있는 작업본은 2000px 로
         * 줄여 둔 것이라, 거기서 펴면 출력 해상도를 올려도 없는 화소를 늘릴 뿐이다.
         * 네 점은 작업본의 좌표라 원본 크기에 맞춰 같은 배로 키운다(가로세로 배율이 같다).
         * 원본을 못 열면 작업본으로 만든다 — 화질보다 만들어지는 것이 먼저다.
         */
        const src = await s.full().catch(() => s.bmp);
        const k = src.width / s.bmp.width;
        const quad = k === 1 ? s.quad : s.quad.map((p) => ({ x: p.x * k, y: p.y * k }));
        const size = outputSize(quad);
        const flat = flatten(warpToRect(src, quad, size.w, size.h));
        const jpg = await toJpeg(flat, 0.92);
        const img = await pdf.embedJpg(jpg);
        /* 종이 크기를 A4(포인트)로 못 박는다 — 장마다 크기가 다르면 인쇄가 어긋난다 */
        const [pw, ph] = size.w > size.h ? [841.89, 595.28] : [595.28, 841.89];
        const page = pdf.addPage([pw, ph]);
        page.drawImage(img, { x: 0, y: 0, width: pw, height: ph });
      }
      const bytes = await pdf.save();
      const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
      /* 공용 내려받기 — 곧바로 주소를 거두면 브라우저에 따라 조용히 안 받아졌다(감사 M27, 1초 뒤에 거둔다) */
      downloadBlob(blob, `스캔본_${shots.length}장.pdf`);
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const catchDrop = {
    onDragEnter: (e: React.DragEvent) => { e.preventDefault(); setOver(true); },
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(true); },
    onDragLeave: (e: React.DragEvent) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      setOver(false);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(false);
      if (busy) return;
      void take([...e.dataTransfer.files]);
    },
  };

  if (shots.length === 0) {
    return (
      <div className="flex max-w-3xl flex-col gap-5">
        {/* 넣는 자리 — 접수 화면의 ZIP 상자와 같은 꼴이다(상자째 누르고, 끌어다 놓는다) */}
        <label
          {...catchDrop}
          className={`relative block rounded-2xl border-2 border-dashed p-5 transition ${
            busy ? 'cursor-default opacity-60' : 'cursor-pointer'
          } ${over ? 'border-brand-500 bg-brand-50' : 'border-brand-300 bg-brand-50/40'}`}
        >
          <PickInput disabled={busy !== null} onPick={(files) => void take(files)} />
          {dragging && !busy && (
            <div
              className={`absolute inset-0 z-10 flex items-center justify-center rounded-2xl border-2 border-dashed text-small font-bold transition ${
                over ? 'border-brand-500 bg-brand-50/95 text-brand-800' : 'border-slate-300 bg-white/90 text-slate-500'
              }`}
            >
              여기에 사진·PDF 를 놓기
            </div>
          )}
          <h2 className="text-base font-black tracking-[-0.02em] text-slate-900">사진 넣기</h2>
          <p className="mt-0.5 text-small leading-relaxed text-slate-500">
            찍은 서류 사진을 넣으면 종이만 잘라 반듯하게 펴고, 그림자를 걷어 스캔본처럼 만듭니다.
            ★사진으로 만든 PDF 도 됩니다★ — 장마다 갈라서 받습니다. 여러 장은 한 PDF 로 묶입니다.
          </p>
          <span className="mt-3 inline-flex items-center rounded-xl bg-brand-fill px-4 py-2.5 text-sm font-bold text-brand-on-fill">
            {busy ?? '사진·PDF 고르기 · 끌어다 놓기'}
          </span>
        </label>
        <Err className="block">{error}</Err>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <SectionHead title="네 귀퉁이 맞추기" />
      {/*
        장이 왼쪽부터 PDF 의 차례대로 서고, 넘치면 띠가 가로로 밀린다. 띠는 화면 끝까지 닿는다(본문 여백만큼
        밖으로) — 카드가 가장자리에서 잘려 보여야 옆에 장이 더 있는 줄 안다. 띠 어디에 놓아도 끝에 더한다.
      */}
      <div
        ref={strip}
        {...catchDrop}
        className={`-mx-5 flex items-start gap-3 overflow-x-auto px-5 pb-3 pt-1 transition sm:-mx-7 sm:px-7 ${
          over ? 'bg-brand-50' : ''
        }`}
      >
        {shots.map((s, i) => (
          <ShotCard key={s.id} shot={s} n={i + 1} onQuad={setQuad} onReset={resetQuad} onRemove={removeShot} />
        ))}
        {/* 더하는 칸 — 늘 띠의 오른쪽 끝, 새 장이 설 자리다 */}
        <label
          className={`flex w-40 shrink-0 flex-col items-center justify-center gap-1 self-stretch rounded-box border-2 border-dashed px-3 py-6 text-center transition ${
            busy ? 'cursor-default' : 'cursor-pointer hover:border-brand-500 hover:bg-brand-50'
          } ${(dragging || over) && !busy ? 'border-brand-500 bg-brand-50' : 'border-brand-300 bg-brand-50/40'}`}
        >
          <PickInput disabled={busy !== null} onPick={(files) => void take(files)} />
          <span className="text-small font-bold text-brand-800">
            {busy ?? (dragging ? '여기에 놓기' : '＋ 사진·PDF 더하기')}
          </span>
          {!busy && !dragging && <span className={TEXT.meta}>고르기 · 끌어다 놓기</span>}
        </label>
      </div>
      <Err className="block">{error}</Err>
      <div>
        <Btn busy={busy !== null} busyLabel={busy ?? '만드는 중…'} onClick={() => void make()}>
          A4 PDF 로 받기 · {shots.length}장
        </Btn>
      </div>
    </div>
  );
}

/**
 * 장 하나의 카드 — 차례 · 이름 · 빼기, 그 밑에 네 귀퉁이.
 *
 * memo 로 감싼다: 귀퉁이를 끄는 동안 손가락이 움직일 때마다 장 목록이 바뀌는데, 끌지 않는 카드까지 다시 그리면
 * 장이 많을 때 손을 못 따라온다. 그래서 부르는 쪽이 넘기는 함수는 장의 열쇠를 받고 바뀌지 않는다(useCallback).
 */
const ShotCard = memo(function ShotCard({ shot, n, onQuad, onReset, onRemove }: {
  shot: Shot;
  /** PDF 의 차례 — 1부터 */
  n: number;
  onQuad: (id: string, quad: Pt[]) => void;
  onReset: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="w-[min(20rem,82vw)] shrink-0 scroll-ml-5 rounded-box border border-slate-200 bg-white p-3 sm:scroll-ml-7">
      <div className="mb-2 flex items-center gap-2">
        <span className="inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-slate-800 px-1 text-tiny font-black tabular-nums text-white">
          {n}
        </span>
        <span className={`min-w-0 flex-1 truncate ${TEXT.meta}`} title={shot.name}>{shot.name}</span>
        {/* 빼기는 줄의 반대쪽 끝이다 — 자주 누르는 「자동으로 다시 잡기」와 붙여 두지 않는다(화면 규칙 8) */}
        <Btn size="sm" kind="undo" onClick={() => onRemove(shot.id)}>빼기</Btn>
      </div>
      <QuadEditor shot={shot} onChange={(quad) => onQuad(shot.id, quad)} />
      <div className="mt-2">
        <Btn size="sm" kind="quiet" onClick={() => onReset(shot.id)}>자동으로 다시 잡기</Btn>
      </div>
    </div>
  );
});

/* ── 네 점 끌기 ───────────────────────────────────────────────────────────
 * 사진을 캔버스에 그리고 그 위에 이은 선(SVG)과 점 넷(손잡이)을 얹는다.
 * 좌표는 작업본 화소 기준으로 들고, 화면 크기는 틀이 맞춘다 — 창을 줄여도 점이 어긋나지 않는다.
 *
 * ★손잡이는 화면 크기로 그린다★ (2026-12-03 장을 나란히 세우며) — 예전에는 SVG 안의 원이라 반지름이 사진의 화소
 * 단위였다(폭의 1/60). 카드 폭(20rem)으로 줄면 원이 지름 10px 남짓이 되어 손가락으로 못 집는다. 그래서 손잡이는
 * 사진 위에 얹은 칸이고 크기가 고정이다(보이는 원 18px · 잡히는 자리 40px).
 *
 * ★손잡이에만 터치 스크롤을 막는다(touch-none)★ — 사진 전체를 막으면 폰에서 사진 위를 쓸어도 띠가 안 밀린다.
 */
function QuadEditor({ shot, onChange }: { shot: Shot; onChange: (q: Pt[]) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const { bmp } = shot;
  const { width: W, height: H } = bmp;

  /* 사진은 장이 들어올 때 한 번만 그린다 — 귀퉁이를 끄는 동안 다시 그리지 않는다 */
  useEffect(() => {
    if (canvas.current) drawPreview(canvas.current, bmp);
  }, [bmp]);

  const move = (i: number, e: React.PointerEvent) => {
    const box = frame.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return;
    /* 그림 밖으로는 못 나간다 — 나가면 편 결과에 흰 삼각형이 생긴다 */
    const x = Math.max(0, Math.min(W, ((e.clientX - box.left) / box.width) * W));
    const y = Math.max(0, Math.min(H, ((e.clientY - box.top) / box.height) * H));
    onChange(shot.quad.map((q, j) => (j === i ? { x, y } : q)));
  };

  return (
    <div
      ref={frame}
      className="relative mx-auto"
      /* 카드 폭을 채우되 키가 화면의 55% 를 넘지 않게 — 긴 영수증 한 장이 띠 전체를 늘리지 않는다 */
      style={{ aspectRatio: `${W} / ${H}`, width: `min(100%, ${((55 * W) / H).toFixed(2)}vh)` }}
    >
      <canvas ref={canvas} className="absolute inset-0 h-full w-full rounded-ctl bg-slate-100" />
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        aria-hidden
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <polygon
          points={shot.quad.map((p) => `${p.x},${p.y}`).join(' ')}
          className="fill-brand-500/15 stroke-brand-500"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {shot.quad.map((p, i) => (
        <div
          key={i}
          className="absolute flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
          style={{ left: `${(p.x / W) * 100}%`, top: `${(p.y / H) * 100}%` }}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            setDrag(i);
          }}
          onPointerMove={(e) => { if (drag === i) move(i, e); }}
          onPointerUp={() => setDrag(null)}
          onPointerCancel={() => setDrag(null)}
          onLostPointerCapture={() => setDrag(null)}
        >
          <span
            className={`block h-[18px] w-[18px] rounded-full border-2 border-brand-600 ${
              drag === i ? 'bg-brand-600' : 'bg-white'
            }`}
          />
        </div>
      ))}
    </div>
  );
}
