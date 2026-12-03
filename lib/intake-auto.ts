/**
 * 접수 ZIP 자동 처리 — 콘솔용.
 *
 * ZIP 하나를 받아서 두 가지를 한다:
 *   1) 안의 파일을 서류 종류(kind)별로 갈라 Blob 에 올린다
 *   2) 계약서에서 읽은 값으로 현장 정보를 채운다
 *
 * 서류를 한 장씩 검수하는 일은 여기서 하지 않는다 — 아래 review 자리의 설명을 보라.
 *
 * ★포털의 /api/intake 를 부르지 않는다.★ 그쪽은 노션에 페이지를 만드는 것이 필수 경로라
 * (createNotionEntry 실패 = 접수 실패) 콘솔이 부르면 현장 하나에 노션 페이지가 같이 생긴다.
 * 콘솔의 정본은 Postgres 다. 그래서 노션과 무관한 순수 부분만 골라 다시 조립했다 —
 * ZIP 해제(lib/files) · 분류(lib/claude) · 분할·병합(lib/notion buildUploadItems).
 *
 * 파일을 어디에 두는가: 현장이 아직 없어서 projects/{id}/… 에 못 넣는다. 임시 자리에
 * 올려두고, 접수가 끝나 현장 번호가 생기면 그 주소만 현장에 붙인다(파일을 다시 올리지 않는다).
 *
 * 서버 전용.
 */
import { contractDateOfFiles, repNameOf } from './fact-read';
import type { FileCategory, FileNote } from '@/types/intake';
import type { AutoDoc, AutoFields, AutoIntakeResult } from '@/types/intake-auto';
import type { IntakeNote } from './intake-validate';
import type {
  BizType, BuildingType, ContractParty, CpoName, InstallLoc, PowerType,
} from '@/types/project';
import { extractZip, isZipBuffer } from './files';
import { classifyInChunks, READ_MAX_TOTAL_BYTES, tooLargeMessage } from './claude-chunked';
import { uprightPdfFilesChecked } from './pdf-orient';
import { checkImagePhoto, checkPdfPhoto } from './photo-check';
import { buildUploadItems, type UploadItem } from './notion';
import { docxProblem, docxRefusal } from './docx-check';
import { isDocxName } from './file-kind';
import { demoteOldContracts, kindOfCategory, partyFromCategories, preInstallFromCategories } from './doc-category-map';
import { today } from './date';
import { docNameOf } from './doc-rules';
import { withRegionPrefix } from './region';
import { putBlob } from '@/lib/blob/server';

export type { AutoDoc, AutoFields, AutoIntakeResult };

const CPOS: CpoName[] = ['플러그링크', '나이스인프라', '현대엔지니어링', 'SK일렉링크', '에버온'];

/** 판독 전력인입 표기 → 도메인 수전방식 */
function toPowerType(v: string | null): PowerType | null {
  if (!v) return null;
  if (v === '한전수전') return '한전불입';
  if (v === '모자분리') return '모자분리';
  if (v === '모자분리 + 한전수전') return '한전불입+모자분리';
  return null;
}

/** 「7년」·「10」 같은 표기에서 연수만 꺼낸다. 5·7·10 이 아니면 버린다. */
function toTerm(v: string | null): number | null {
  if (!v) return null;
  const n = Number(v.replace(/[^0-9]/g, ''));
  return [5, 7, 10].includes(n) ? n : null;
}

/** 어디까지 왔는지 알리는 자리. 30초 넘게 도는 일이라 화면이 멈춘 것처럼 보이면 안 된다. */
export type IntakeProgress = (step: { phase: string; message: string; done?: number; total?: number }) => void;

/* 이미지로 낸 서류 — EXIF 만 본다(페이지 규격이라는 것이 없다) */
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/heic', 'image/heif']);

/**
 * 판독이 적은 설치위치를 세 값 중 하나로 — 결과서의 「실내, 지하」·「실외, 노상」 체크다.
 * 프롬프트가 세 값을 부탁하지만 「실내, 실외」·「실내/실외」처럼 적어 올 때가 있다.
 * 둘 다 안 보이면 null 이다 — 짐작해 채우면 틀린 값이 머리말에 굳는다.
 */
export function toInstallLoc(raw: string | null): InstallLoc | null {
  if (!raw) return null;
  const indoor = /실내|지하/.test(raw);
  const outdoor = /실외|노상|옥외/.test(raw);
  if (indoor && outdoor) return '실내·실외';
  if (indoor) return '실내';
  if (outdoor) return '실외';
  return null;
}

export async function autoIntakeFromZip(
  zip: Buffer,
  /** 임시 파일을 올릴 자리 — 접수자별로 갈라 남의 것과 섞이지 않게 한다 */
  stagePrefix: string,
  onProgress: IntakeProgress = () => {}
): Promise<AutoIntakeResult> {
  if (!isZipBuffer(zip)) throw new Error('ZIP 파일이 아닙니다.');

  onProgress({ phase: 'unzip', message: 'ZIP 을 푸는 중' });
  const extracted = await extractZip(zip);
  let files = extracted.files;
  if (files.length === 0) {
    // 다 빠졌으면 왜 빠졌는지가 곧 답이다 — 「없습니다」만으로는 낸 사람이 고칠 길이 없다
    const why = extracted.notes.map((n) => n.message).join(' / ');
    throw new Error(why ? `ZIP 안에 접수할 파일이 없습니다 — ${why}` : 'ZIP 안에 파일이 없습니다.');
  }
  onProgress({ phase: 'unzip', message: `파일 ${files.length}개를 꺼냈습니다` });

  const warnings: IntakeNote[] = [];
  /*
   * ★단계마다 못 한 것 · 손댄 것을 모은다★ (2026-12-03 「모든 종류의 케이스에 대응」) — ZIP 풀기 · 방향 · 판독 · 쪽 떼기가
   * 파일 이름과 함께 말한다(FileNote). 어느 칸에 앉았는지는 가른 뒤에야 알아서, 칸은 끝에서 단다(아래 「알릴 것의 칸」).
   */
  const fileNotes: FileNote[] = [...extracted.notes];

  /*
   * ── 방향 ────────────────────────────────────────────────
   * 거꾸로·옆으로 스캔된 묶음은 판독이 실패하지 않고 ★딴 현장을 만들어 낸다★
   * (실측: 180° 로 넣으면 형석아파트가 「충주시청자미디어센터」로 나왔다). 그래서
   * 판독 전에 페이지를 물리적으로 세운다 — lib/pdf-orient 의 머리말에 실측표가 있다.
   *
   * 세운 버퍼로 판독도 하고 저장도 한다 — 사람이 현장 상세에서 여는 서류도 바로 서 있다.
   */
  /*
   * ── 스캔본인가 사진인가 ─────────────────────────────────
   * ★방향 보정 앞에서 본다★ — 보정은 PDF 를 다시 써서 내보내므로, 원본이 들고 있던
   * 것을 보려면 여기가 마지막 자리다. 판정 자체는 결정적이고 값싸다(lib/photo-check).
   *
   * 막지 않는다. 짚어서 서류 칸에 붙이고, 반려는 사람이 누른다.
   */
  const photoBy = new Map<string, string[]>();
  for (const f of files) {
    const check = f.mimeType === 'application/pdf'
      ? await checkPdfPhoto(f.buffer)
      : IMAGE_TYPES.has(f.mimeType) ? checkImagePhoto(f.buffer) : null;
    if (check?.suspect) photoBy.set(f.name.normalize('NFC'), check.reasons);
  }
  /* 어느 칸에 앉을지는 가른 뒤에야 안다 — 줄을 들고 있다가 첫 칸을 단다(아래 「임시 자리」) */
  const photoNote: IntakeNote | null = photoBy.size > 0
    ? { message: `휴대폰으로 찍은 사진으로 보이는 파일이 ${photoBy.size}건입니다 — 스캔본인지 확인해주세요.` }
    : null;
  if (photoNote) warnings.push(photoNote);


  onProgress({ phase: 'orient', message: '스캔 방향을 보는 중' });
  const upright = await uprightPdfFilesChecked(files, 'intake');
  files = upright.files;
  fileNotes.push(...upright.notes);

  // ── 분류 ──────────────────────────────────────────────────
  const pdfs = files.filter((f) => f.mimeType === 'application/pdf');

  /*
   * ★20MB 를 넘으면 나눠 읽는다★ (2026-10-01, lib/claude-chunked) — 판독 요청 하나는
   * 32MB(base64 1.33배)가 한도라 전에는 여기서 접수를 통째로 거절했다. 이제는 나눠 읽고
   * 합친다. 아주 큰 묶음(READ_MAX_TOTAL_BYTES)만 줄여 달라고 돌려보낸다 — 이 거절은
   * 아래 try 밖이라 「자동 분류 실패」 경고로 삼켜지지 않고 화면에 그대로 뜬다.
   */
  const pdfBytes = pdfs.reduce((n, f) => n + f.buffer.length, 0);
  if (pdfBytes > READ_MAX_TOTAL_BYTES) throw new Error(tooLargeMessage(pdfBytes));
  let metadata = null as Awaited<ReturnType<typeof classifyInChunks>>['metadata'];
  /* 판독 단계가 이미 까닭을 말한 파일 — 아래 「판독 결과가 없는 파일」에 다시 적지 않는다 */
  const explained = new Set<string>();
  if (pdfs.length > 0) {
    // 여기가 제일 오래 걸린다(20~30초, 나눠 읽으면 묶음마다)
    onProgress({ phase: 'read', message: '계약서 읽는 중' });
    try {
      const read = await classifyInChunks(pdfs, (done, total) =>
        onProgress({ phase: 'read', message: `계약서 읽는 중 — ${done}/${total}묶음` }));
      metadata = read.metadata;
      fileNotes.push(...read.notes);
      for (const n of read.notes) if (n.file) explained.add(n.file.normalize('NFC'));
    } catch (err) {
      // 분류가 실패해도 파일은 올려준다 — 사람이 칸을 고르면 된다(아래 「자동 분류 실패」가 말한다)
      console.warn('[intake-auto] 분류 실패:', err);
    }
  }

  /*
   * ★건축물대장 열람용★ (한백 지시 2026-09-04 「열람용(워터마크) 있으면 계약접수 단계에서
   * 경고」). 열람용은 참고용이라 운영사·환경부 제출에 못 쓴다 — 발급용을 다시 받아야 한다.
   * 판독이 표제부에 인쇄된 글자를 옮겨 온 것이라(stamp) 판정이 아니라 사실이다.
   * 막지 않는다 — 접수는 되고 경고와 꼬리표만 붙는다(휴대폰 사진과 같은 방식).
   */
  const viewOnly = (metadata?.files ?? []).filter(
    (f) => f.category === '건축물대장' && f.stamp === '열람용'
  );
  if (viewOnly.length > 0) {
    warnings.push({
      message: '건축물대장이 ★열람용★입니다 — 제출용은 발급용이어야 합니다. 정부24에서 발급용으로 다시 받아주세요.',
      doc: kindOfCategory('건축물대장') ?? undefined,
    });
  }

  /*
   * 예전 계약서는 기설치 증빙이다 — 이번 계약서와 한 칸에 앉히지 않는다(doc-category-map
   * demoteOldContracts, 한백 지시 2026-10-01). 옮겼으면 말한다 — 날짜를 잘못 읽었을 수 있다.
   */
  if (metadata) {
    const demoted = demoteOldContracts(metadata.files ?? [], today());
    if (demoted.moved > 0) {
      metadata = { ...metadata, files: demoted.files };
      warnings.push({
        message: `예전 날짜의 계약서 ${demoted.moved}건을 「기설치 증빙자료」 칸에 넣었습니다 — 이번 계약서가 계약서 칸에 있는지 확인해주세요.`,
        doc: kindOfCategory('계약서') ?? undefined,
      });
    }
  }

  /*
   * ★판독 결과가 이어지지 않은 PDF 는 말한다★ (2026-11-27 HB-2026-298 서호e-TOWN아파트). 판독은 파일 이름(originalName)으로
   * 답하고 buildUploadItems 가 그 이름으로 짝을 찾는다 — 못 찾은 파일은 쪼개지지도 않고 이름 규칙 · 기타로 떨어진다. 그날
   * 윈도우 ZIP 의 깨진 이름(lib/files decodeZipName) 때문에 일곱 개가 다 그렇게 됐는데, 판독은 성공해 경고가 한 줄도 없었다.
   * 나눠 읽다 한 묶음이 실패한 경우도 같은 자리다.
   */
  /*
   * 한 묶음도 못 읽었으면(시간 초과 · 과부하 — 까닭을 말한 파일 빼고) 「자동 분류 실패」다. 그전에는 까닭을 말한 파일이
   * 하나라도 있으면 나머지 파일의 실패를 말하지 않았다(잠긴 PDF 하나 + 과부하로 못 읽은 묶음).
   */
  const notRead = metadata
    ? []
    : pdfs.filter((f) => !explained.has(f.name.normalize('NFC'))).map((f) => f.name);
  if (notRead.length > 0) {
    warnings.push({
      message: notRead.length === pdfs.length
        ? '자동 분류에 실패했습니다. 서류 칸을 직접 골라주세요.'
        : `자동 분류에 실패한 파일 ${notRead.length}건 — ${notRead.join(' · ')} — 서류 칸을 직접 골라주세요.`,
    });
  }
  if (metadata) {
    const answered = new Set((metadata.files ?? []).map((f) => f.originalName.normalize('NFC')));
    const missed = pdfs
      .filter((f) => !answered.has(f.name.normalize('NFC')) && !explained.has(f.name.normalize('NFC')))
      .map((f) => f.name);
    if (missed.length > 0) {
      console.error('[intake-auto] 판독 결과가 이어지지 않은 파일', missed.length, '/', pdfs.length);
      warnings.push({
        message: `판독 결과가 없는 파일 ${missed.length}건 — ${missed.join(' · ')} — 쪼개지 않고 그대로 올렸습니다. 서류 칸을 직접 확인해주세요.`,
      });
    }
  }

  // ── 분할·병합 (노션 호출 없는 순수 함수) ─────────────────────
  onProgress({ phase: 'split', message: '서류 종류별로 나누는 중' });
  /*
   * ★워드에서 안 열리는 워드는 칸에 앉히지 않는다★ (2026-12-03, lib/docx-check) — 서류 칸에 하나씩 올릴 때와 같은 규칙.
   * 빼고 까닭을 경고로 남긴다 — 접수 화면에서 그 칸에 고친 파일을 다시 고르면 된다.
   */
  const built = await buildUploadItems(files, metadata);
  fileNotes.push(...built.notes);
  const items: UploadItem[] = [];
  for (const item of built.items) {
    if (isDocxName(item.originalName)) {
      const problem = await docxProblem(item.buffer);
      if (problem) {
        console.warn('[intake] 깨진 워드 뺌', item.originalName, problem.detail);
        // 그 칸으로 데려간다 — 고친 파일을 다시 고를 자리다
        const kind = kindOfCategory(item.category);
        warnings.push({ message: docxRefusal(item.originalName.normalize('NFC'), problem.reason, kind), doc: kind ?? undefined });
        continue;
      }
    }
    items.push(item);
  }

  /*
   * 한 칸에 파일이 하나다(documents PK = project_id + kind).
   * 회의록 2종·사업자등록증/고유번호증·건축물대장/K-apt 는 두 카테고리가 한 칸으로 모이므로
   * 겹치면 뒤엣것이 앞엣것을 덮는다. 조용히 덮지 않고 알린다.
   */
  /*
   * ★같은 칸에 둘이 오면 둘 다 올린다★ (한백 지시 2026-08-31 — 수완지구 숲안에1차아파트).
   *
   * 그전에는 칸마다 하나만 남겼고 ★뒤엣것이 앞엣것을 덮었다.★ 설치신청서가 두 장 온
   * 현장에서 옛 신청서가 남아, 접수한 사람은 새것을 낸 줄 알고 한백은 옛것을 봤다.
   *
   * 칸 하나에 파일 여러 장이 붙는 것은 이미 되는 일이다(documents.files, migrations/0021) —
   * 회의록이 두 장으로 스캔되거나 사진대지가 동별로 갈려 오는 일이 흔해서 그렇게 만들었다.
   * 접수 길만 그 사실을 모르고 하나로 접고 있었다.
   *
   * 겹치는 자리는 두 갈래다. 둘 다 버릴 것이 아니다:
   *   · 같은 종류가 두 장   설치신청서 2장 — 실제로 두 장인 서류다
   *   · 다른 종류가 한 칸으로 회의록 2종 · 사업자등록증/고유번호증 · 건축물대장/K-apt
   */
  const byKind = new Map<string, { item: (typeof items)[number]; index: number }[]>();
  items.forEach((item, index) => {
    const kind = kindOfCategory(item.category);
    if (!kind) return;
    const list = byKind.get(kind) ?? [];
    list.push({ item, index });
    byKind.set(kind, list);
  });
  for (const [kind, list] of byKind) {
    /*
     * 잃는 것이 없으니 「덮인다」고 알리지 않는다. 대신 사실만 적는다 — 한 칸에 둘이
     * 앉는 것은 판독이 엇나간 신호일 수도 있어서, 사람이 한 번 보는 편이 낫다.
     */
    if (list.length > 1) {
      /*
       * ★사람이 읽는 이름으로 적는다★ (한백 지적 2026-09-17 「Etc칸이 뭔지 survey칸이
       * 뭔지 한글로 적어줘야지」). kind 는 저장하는 열쇠고(etc·survey) 화면에 그대로
       * 내보내면 어느 칸을 보라는 것인지 알 수 없다 — 이름의 정본은 doc-rules 다.
       *
       * 「둘 다」도 고쳤다 — 셋일 때가 있다(그때가 이 사고의 자리였다).
       */
      const label = docNameOf(kind) ?? kind;
      warnings.push({ message: `「${label}」 칸에 서류 ${list.length}건이 왔습니다 — 모두 올렸습니다. 맞는지 확인해주세요.`, doc: kind });
    }
  }

  // ── 임시 자리에 올린다 ────────────────────────────────────
  const docs: AutoDoc[] = [];
  const totalDocs = [...byKind.values()].reduce((n, l) => n + l.length, 0);
  for (const [kind, list] of byKind) {
    for (const { item, index } of list) {
    onProgress({
      phase: 'upload',
      message: `서류를 올리는 중 — ${item.standardName}`,
      done: docs.length,
      total: totalDocs,
    });
    const ext = (item.standardName.split('.').pop() ?? 'pdf').toLowerCase();
    /*
     * 같은 밀리초에 두 파일을 올려도 부딪히지 않게 순번을 붙인다.
     * allowOverwrite 기본값이 false 라 같은 이름이면 그냥 실패한다.
     */
    const pathname = `${stagePrefix}/${kind}-${index}.${ext}`;
    const blob = await putBlob(pathname, item.buffer, { contentType: item.contentType ?? 'application/pdf' });
    docs.push({
      kind, category: item.category, filename: item.standardName, blobUrl: blob.url,
      title: item.title ?? null,
      // 사진대지·기설치 증빙은 원래 사진이다 — 「휴대폰 사진으로 보임」을 붙이면 잘 낸 서류를 의심하게 한다 (감사 L18)
      photo: kind === 'survey' || kind === 'legacyev' ? null : (photoBy.get(item.originalName.normalize('NFC')) ?? null),
      stamp: item.stamp ?? null,
    });
    }
  }

  // 사진으로 짚힌 첫 칸으로 데려간다 — 짚힌 칸은 서류 구역에서 모두 주황이다
  if (photoNote) photoNote.doc = docs.find((d) => d.photo?.length)?.kind;

  /*
   * ── 알릴 것의 칸 ── 말이 가리키는 서류 종류가 있으면 그 칸, 없으면 그 파일이 앉은 첫 칸이다. 칸에 앉지 않은 파일
   * (뺀 파일 · 못 읽은 파일)은 칸 없이 띄운다. 단계 차례(풀기 → 방향 → 판독 → 떼기)대로 다른 알릴 것 앞에 둔다.
   */
  const firstKind = new Map<string, string>();
  for (const item of items) {
    const kind = kindOfCategory(item.category);
    const name = item.originalName.normalize('NFC');
    if (kind && !firstKind.has(name)) firstKind.set(name, kind);
  }
  warnings.unshift(...fileNotes.map((n): IntakeNote => {
    const doc = (n.category ? kindOfCategory(n.category) : null) ?? (n.file ? firstKind.get(n.file.normalize('NFC')) : undefined);
    return doc ? { message: n.message, doc } : { message: n.message };
  }));

  /*
   * ★접수 단계에서 서류를 한 장씩 AI 로 검수하지 않는다★ (lib/intake-review.ts 는 남겨둔다)
   *
   * 서류 수만큼 판독을 더 돌아서 접수가 1~2분씩 걸리는데, 얻는 것이 그만큼이 아니었다.
   * 시험에서 「계약일 2026-05-19 인데 합의서에는 05-13」처럼 사실이 아닌 지적을 내놨다.
   * 틀린 지적은 없는 것보다 나쁘다 — 접수하는 사람이 서류를 다시 뒤지게 만든다.
   *
   * 검수는 접수가 아니라 한백이 현장 상세에서 볼 일이다. 그때는 시간이 급하지 않다.
   */
  const review = null;

  // ── 현장 정보 ─────────────────────────────────────────────
  /*
   * 판독의 분류에 ★이름 규칙이 고친 분류★도 더한다 — 「회의록」 이름이 판독의 기타를 관리단
   * 회의록으로 바로잡으면(doc-category-map minutesFromFileName) 계약주체도 그것으로 서야 한다.
   */
  const categories = [
    ...(metadata?.files ?? []).map((f) => f.category),
    ...items.map((i) => i.category),
  ];
  const cpo = metadata?.CPO?.find((c) => (CPOS as string[]).includes(c)) as CpoName | undefined;

  const addr = metadata?.주소?.trim() ?? null;
  const rawName = metadata?.현장명?.trim() || null;

  const fields: AutoFields = {
    cpo: cpo ?? null,
    /*
     * 이름 앞에 지역을 붙인다 — 계약서의 현장명은 「태평아파트」처럼 지역이 없어서
     * 138건이 되면 어느 전주인지 구분되지 않는다(lib/region).
     */
    name: rawName ? withRegionPrefix(rawName, addr) : null,
    addr,
    bldgType: metadata?.건축물유형 ?? null,
    contractParty: partyFromCategories(categories),
    powerType: toPowerType(metadata?.전력인입 ?? null),
    bizType: metadata?.사업구분 ?? null,
    parkTotal: metadata?.총주차면수 ?? null,
    mgr: metadata?.현장담당자?.trim() || null,
    repName: repNameOf(metadata?.대표자),
    contractDate: contractDateOfFiles(metadata?.files),
    tel: metadata?.현장연락처?.trim() || null,
    mail: metadata?.현장이메일?.trim() || null,
    preInstall: categories.length > 0 ? preInstallFromCategories(categories) : null,
    termYears: toTerm(metadata?.계약기간 ?? null),
    qty: metadata?.계약대수 ?? null,
    installLoc: toInstallLoc(metadata?.설치위치 ?? null),
  };

  if (!fields.contractParty) {
    warnings.push({ message: '회의록이 없어 계약주체를 알 수 없습니다 — 직접 골라주세요.', field: 'contractParty' });
  }
  if (!fields.termYears || !fields.qty) {
    warnings.push({ message: '계약기간·대수를 읽지 못했습니다 — 직접 확인해주세요.', field: 'qty' });
  } else if (fields.powerType === '한전불입+모자분리') {
    // 총 대수만 읽힌다. 몇 기씩인지는 사람이 쪼개야 하므로 그 사실을 알린다.
    warnings.push({
      message: `한전불입과 모자분리가 섞인 현장입니다 (총 ${fields.qty}기) — 몇 기씩인지 직접 나눠 적어주세요.`,
      field: 'qty',
    });
  }
  return { fields, confidence: metadata?.confidence ?? {}, docs, review, warnings };
}
