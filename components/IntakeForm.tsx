'use client';

/**
 * 접수 폼 — 현장을 만든다.
 *
 * 소속은 화면에 없다. 서버가 접수자의 계정에서 가져다 쓴다(createProject) — 협력사가
 * 자기 회사 이름을 적을 자리를 두면 「에코일렉」과 「에코일렉 」이 갈리고, 그 현장이
 * 자기 목록에서 사라진다. 적을 자리가 없으면 그 사고가 아예 안 난다.
 *
 * ZIP 을 올리면 여기 대부분이 자동으로 채워진다(/api/projects/intake-zip). 자동으로 채운 값은
 * 표시가 붙고 사람이 고칠 수 있다 — 판독은 참고값이라 스캔 품질에 따라 틀린다. 고친 값을
 * 다시 덮지 않으려고 「어떤 칸을 사람이 만졌는가」를 따로 들고 있다.
 *
 * ★파일은 고르는 순간 올라간다.★
 * 현장 번호가 없으면 파일이 앉을 자리(projects/{현장}/…)가 정해지지 않으므로, 우선 임시
 * 자리에 올려둔다(lib/intake-stage). 그래서 접수 버튼이 하는 일은 현장을 만들고 그 주소들을
 * 넘기는 것뿐이다 — 접수가 스캔본 업로드를 기다리지 않는다.
 *
 * 필요한 서류는 고정 목록이 아니다. 운영사·계약주체·수전방식에 따라 바뀌므로
 * 고르는 대로 아래 목록이 다시 계산된다(lib/doc-rules.ts). 접수 뒤에 「그 서류도
 * 필요합니다」를 듣는 것보다 여기서 보이는 편이 낫다.
 */
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type {
  BizType, BuildingType, ContractParty, CpoName, InstallLoc, IntakeDraft, PowerType, PreInstall, ReplType,
} from '@/types/project';
import { bizLabel, CONTRACT_PARTIES, MAX_DOC_BYTES, MAX_INTAKE_ZIP_BYTES, NOTE_MAX, replLabel } from '@/types/project';
import { carryQty, cellKey, cellsOf, linesOf, powerColsOf, replRowsOf } from '@/lib/intake-qty';
import type { IntakePrefill } from '@/lib/site-survey';
import { canShrink, shrink } from '@/lib/shrink';
import { isDocxName } from '@/lib/file-kind';
import { uploadIntakeFile, uploadIntakeZip } from '@/lib/intake-upload';
import { otherArchiveOf } from '@/lib/archive-ext';
import { buildDocContext, evaluateDocs } from '@/lib/doc-rules';
import { checkDraft, type IntakeIssueField, type IntakeNote } from '@/lib/intake-validate';
import { regionPrefixOf, withRegionPrefix } from '@/lib/region';
import { useLeaveGuard } from '@/lib/use-leave-guard';
// 부품은 콘솔·포털이 같이 쓴다 — 같은 일에 같은 모양이어야 접수 폼이 다른 앱처럼 보이지 않는다
import { Alerts, Btn, FIELD } from '@/components/ui';
import { Card, Field, OrgPicks, QtyGrid, Select } from './intake/parts';
import { DocSection } from './intake/DocSection';
import type { DocReview } from '@/types/intake-auto';
import { useFileDragging } from '@/components/DocFiles';

const CPOS: CpoName[] = ['플러그링크', '나이스인프라', '현대엔지니어링', 'SK일렉링크', '에버온'];
const BLDG: BuildingType[] = ['공동주택', '상업시설'];
const POWERS: PowerType[] = ['한전불입', '모자분리', '한전불입+모자분리'];
const BIZ: BizType[] = ['환경부', '자체투자', '기설치 연동'];
const PRE: PreInstall[] = ['없음', '있음'];
const TERMS = [5, 7, 10];

interface Line {
  termYears: number;
  qty: number;
  powerType: Exclude<PowerType, '한전불입+모자분리'> | null;
  replType: ReplType | null;
  memo: string | null;
}

/** 임시 자리에 올라간 파일 한 장 — 칸 하나에 여러 장이 붙는다 */
export interface StagedFile {
  filename: string;
  blobUrl: string;
  /** 판독기가 읽은 문서 제목 — ZIP 에서 온 것에만 있다 */
  title?: string | null;
  /** 휴대폰 사진으로 보이는 근거 — lib/photo-check */
  photo?: string[] | null;
  /** 건축물대장에 인쇄된 용도 — 「열람용」이면 제출용이 아니다(types/intake ClassifiedFileInfo.stamp) */
  stamp?: string | null;
}

export default function IntakeForm({ org, isAdmin = false, knownOrgs = [], prefill }: {
  /** 세션의 소속. 협력사는 화면에 적지 않는다 — 서버가 접수자의 소속으로 현장을 만든다. */
  org: string | null;
  /**
   * 한백이 대신 접수하는 중인가.
   *
   * 계정 없는 업체의 건을 간혹 한백이 받는다. 그때만 업체 이름을 적는 칸이 나온다 —
   * 협력사에게는 그 칸이 없다(자기 소속으로 자동이고, 남의 이름을 적을 자리를 두면 안 된다).
   */
  isAdmin?: boolean;
  /**
   * 이미 쓰이고 있는 업체 이름 (계정의 소속이 먼저 온다).
   *
   * 손으로 적으면 「에코일렉」과 「에코일렉 」이 갈리고, 그 현장이 그 업체에게 영구히
   * 안 보인다 — 접근 판정이 이 문자열의 일치다. 그래서 눌러 넣는 길을 둔다.
   */
  knownOrgs?: string[];
  /**
   * 실사관리의 「계약 접수하기」에서 왔으면 그 실사가 아는 값(2026-12-01) — 운영사 · 현장명 · 주소 · 주차면 · 전력인입 · 사업구분 ·
   * 연락처 · 대수(칸이 하나로 정해질 때만). 처음 채울 뿐이고 고칠 수 있다(서류 판독도 그대로 덮어 쓴다).
   * ★영업사 · 시공사는 실사의 것이다★ — 서버가 실사에서 정한다(store createProject). 그래서 한백의 「접수 업체」 칸도 서지 않는다.
   */
  prefill?: IntakePrefill;
}) {
  const router = useRouter();

  const [cpo, setCpo] = useState<CpoName>(prefill?.cpo ?? '플러그링크');
  const [name, setName] = useState(prefill?.name ?? '');
  const [addr, setAddr] = useState(prefill?.addr ?? '');
  const [bldgType, setBldgType] = useState<BuildingType | null>('공동주택');
  const [contractParty, setContractParty] = useState<ContractParty | null>(null);
  const [powerType, setPowerType] = useState<PowerType | null>(prefill?.powerType ?? null);
  /**
   * 사업구분이 위에 있고 교체유형이 그 아래로 갈린다.
   *   환경부   → 신규 하나뿐이다
   *   자체투자 → 제자리교체와 신규위치가 섞인다. 몇 기씩인지 따로 받는다.
   */
  const [bizType, setBizType] = useState<BizType | null>(prefill ? prefill.bizType : '환경부');
  const [preInstall, setPreInstall] = useState<PreInstall>('없음');
  const [preNote, setPreNote] = useState('');
  const [parkTotal, setParkTotal] = useState(prefill?.parkTotal ? String(prefill.parkTotal) : '');
  /*
   * 현장 담당자는 화면에 칸이 없다. 계약서에서 판독으로 나오는 값이라 사람이 적을 일이
   * 없고, 접수 화면을 길게 만들 이유도 없다 — 읽힌 값은 그대로 실어 보내고, 틀렸으면
   * 현장 상세에서 고친다.
   */
  const [mgr, setMgr] = useState('');
  /* 대표자도 칸이 없다 — 사업자등록증·고유번호증에서 판독이 읽어 싣는다(한백 지시 2026-10-08, 현장 상세에서 고친다) */
  const [repName, setRepName] = useState<string | null>(null);
  /* 계약일도 칸이 없다 — 판독이 이번 계약서(가장 최근 계약일)에서 읽어 싣는다(현장 상세 머리말에서 고친다) */
  const [contractDate, setContractDate] = useState<string | null>(null);
  /* 설치위치도 칸이 없다 — 결과서의 실내/실외 체크를 판독이 읽어 그대로 싣는다(현장 상세에서 고친다) */
  const [installLoc, setInstallLoc] = useState<InstallLoc | null>(null);
  const [tel, setTel] = useState(prefill?.tel ?? '');
  const [mail, setMail] = useState('');
  const [note, setNote] = useState('');
  /** 한백이 대신 접수할 때 적는 업체 이름. 협력사 접수에서는 쓰지 않는다. */
  const [salesOrg, setSalesOrg] = useState('');
  const [gcOrg, setGcOrg] = useState('');
  const [termYears, setTermYears] = useState(10);
  /*
   * 대수를 수전방식별로 받는다.
   *
   * 한전불입과 모자분리가 섞인 현장은 계약을 둘로 쪼개야 한다 — 단가 케이스가 수전방식별로
   * 갈리기 때문이다(lib/pricing-match.ts). 한 칸에 「7대」로 받아두면 그 7대에 어느 케이스를
   * 붙여야 하는지 알 수 없고, 나중에 사람이 기억으로 쪼개게 된다.
   */
  /**
   * 대수는 (교체유형 × 수전방식) 칸별로 받는다.
   *
   * 두 축이 다 갈리는 현장이 있다 — 자체투자로 일부는 제자리, 일부는 신규위치이고
   * 그 안에서 한전불입과 모자분리가 또 갈린다. 총 대수 하나로 받으면 어느 대수에
   * 어느 단가를 붙일지 알 수 없다. 축이 하나뿐인 현장은 칸도 하나만 나온다.
   *
   * 키: `${replType}|${powerType}`
   */
  const [qty, setQty] = useState<Record<string, number>>(() => {
    // 실사의 설치 희망 대수 — 대수 칸이 하나로 정해질 때만 넣는다(칸이 여럿이면 어느 칸에 몇 기인지 모른다 · lib/intake-qty carryQty 와 같은 규칙)
    if (!prefill?.qty) return {};
    const cells = cellsOf(prefill.bizType, prefill.cpo ?? '플러그링크', prefill.powerType);
    return cells.length === 1 ? { [cells[0]]: prefill.qty } : {};
  });
  /*
   * 고른 파일은 들고 있지 않는다 — 고르는 순간 임시 자리에 올려 staged 에 넣는다.
   * 여기 남는 것은 「지금 올라가는 중인 칸」의 진행률뿐이다.
   */
  const [picking, setPicking] = useState<Record<string, { pct: number; done: number; total: number }>>({});

  /**
   * ZIP 에서 나온 파일 — 이미 Blob 에 있어서 다시 올리지 않는다.
   *
   * ★칸 하나가 여러 장을 든다★ (한백 지시 2026-08-31 — 수완지구 숲안에1차아파트에서
   * 설치신청서가 두 장이었는데 옛것만 남았다). 칸에 파일이 쌓이는 것은 이미 되는
   * 일이고(documents.files), 접수 길만 그것을 모른 채 칸마다 하나로 접고 있었다.
   */
  const [staged, setStaged] = useState<Record<string, StagedFile[]>>({});
  /** 자동으로 채운 칸. 사람이 고치면 여기서 빠진다. */
  const [auto, setAuto] = useState<Set<string>>(new Set());
  const [review, setReview] = useState<DocReview | null>(null);
  const [notes, setNotes] = useState<IntakeNote[]>([]);

  const [busy, setBusy] = useState<string | null>(null);
  /** 이미 만든 현장 번호 — 서류 붙이기가 끊겨 다시 누를 때 현장을 또 만들지 않는다 */
  const [madeId, setMadeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /*
   * ★ZIP 의 실패는 ZIP 놓는 자리 밑에 뜬다★ (화면 규칙 9 · 2026-10-01) — 전에는 맨 아래
   * 접수 단추 옆의 error 한 칸에 떠서, 화면 위에서 ZIP 을 놓은 사람은 「스캔 중」 뒤에
   * 아무 일도 없는 줄 알았다(PDF 42MB 거절이 그렇게 묻혔다).
   */
  const [zipError, setZipError] = useState<string | null>(null);

  /*
   * 올려 두고 나가려 하면 한 번 묻는다 (한백 지시 2026-08-26).
   *
   * 파일은 저장소에 이미 올라가 있지만 접수 단추를 누르기 전에는 현장이 없다 — 그대로
   * 나가면 올린 사람은 낸 줄 알고, 콘솔에는 아무것도 없다. 현장이 만들어진 뒤에는(madeId)
   * 묻지 않는다: 그때부터는 나가도 남는다.
   */
  /*
   * ★올리는 도중이 가장 아까운 순간인데 안 막혀 있었다★ (한백 지시 2026-08-31).
   * 올려 둔 것이 있는가(staged)만 보고 있어서, ZIP 을 읽는 20~30초 동안이나 파일이
   * 올라가는 중에는 staged 가 아직 비어 있어 그냥 나가졌다 — 도는 요청이 끊긴다.
   * 말도 갈라 적는다: 도는 중이면 「중단됩니다」, 다 올렸으면 「사라집니다」.
   */
  const uploading = busy !== null || Object.keys(picking).length > 0;
  useLeaveGuard(
    !madeId && (uploading || Object.keys(staged).length > 0),
    uploading
      ? '서류를 올리는 중입니다. 지금 나가면 올리던 것이 중단됩니다 — 나가시겠습니까?'
      : '올린 서류가 아직 접수되지 않았습니다. 이 페이지를 벗어나면 사라집니다 — 나가시겠습니까?'
  );

  /** 자동으로 채운 뒤 사람이 만진 칸을 표시에서 뺀다 */
  const touched = (key: string) => setAuto((a) => {
    if (!a.has(key)) return a;
    const next = new Set(a);
    next.delete(key);
    return next;
  });

  async function applyZip(zip: File) {
    setError(null);
    setZipError(null);
    setNotes([]);
    /* 올리기 전에 잰다 — 몇 분 올리고 나서 튕기면 그 시간이 버려진다 */
    if (zip.size > MAX_INTAKE_ZIP_BYTES) {
      setZipError(
        `ZIP 이 ${Math.round(zip.size / 1024 / 1024)}MB 입니다(최대 ${Math.round(MAX_INTAKE_ZIP_BYTES / 1024 / 1024)}MB). `
        + '스캔 해상도를 낮춰(200dpi·흑백 권장) 파일을 줄이거나 ZIP 을 나눠 올려 주세요.'
      );
      return;
    }
    try {
      const data = await uploadIntakeZip(zip, setBusy);

      const filled = new Set<string>();
      const fill = <T,>(key: string, v: T | null, set: (v: T) => void) => {
        if (v === null || v === undefined || v === '') return;
        set(v);
        filled.add(key);
      };
      const f = data.fields;
      fill('cpo', f.cpo, setCpo);
      fill('name', f.name, setName);
      fill('addr', f.addr, setAddr);
      fill('bldgType', f.bldgType, setBldgType);
      fill('contractParty', f.contractParty, setContractParty);
      fill('powerType', f.powerType, setPowerType);
      fill('parkTotal', f.parkTotal, (v) => setParkTotal(String(v)));
      fill('mgr', f.mgr, setMgr);
      // 설치위치처럼 판독값으로 덮는다 — 다른 ZIP 의 대표자가 남지 않게
      setRepName(f.repName ?? null);
      setContractDate(f.contractDate ?? null);
      // 다른 ZIP 을 다시 올리면 앞 값이 남지 않게 판독값으로 덮는다(못 읽었으면 비운다)
      setInstallLoc(f.installLoc ?? null);
      fill('tel', f.tel, setTel);
      fill('mail', f.mail, setMail);
      // 메모는 채우지 않는다 — 사람이 쓰는 칸이다(영업비 차감·프로모션 조건)
      /*
       * 기설치는 화면에 칸이 없다 — 서류가 있으면 「있음」이라 사람이 고를 값이 아니다.
       * ★「있음」인데 현황이 비면 접수가 영구히 막힌다★(checkDraft 가 사유를 요구한다).
       * 채울 칸이 없으니 판독의 근거를 그대로 적어 둔다.
       */
      if (f.preInstall) {
        setPreInstall(f.preInstall);
        if (f.preInstall === '있음') setPreNote('기설치 증빙자료가 첨부되어 있습니다.');
      }
      // 사업구분은 판독으로 나온다. 자체투자면 교체유형이 갈리므로 대수는 사람이 나눈다.
      if (f.bizType) {
        setBizType(f.bizType);
        filled.add('bizType');
      }
      if (f.termYears) {
        setTermYears(f.termYears);
        filled.add('termYears');
      }
      /*
       * 대수를 칸에 넣는 것은 ★칸이 하나뿐일 때★다.
       *
       * 판독은 총 대수 하나만 준다(ExtractedMetadata.계약대수). 칸이 여럿이면 어느 칸에
       * 몇 기인지 알 수 없다 — 한 칸에 몰아넣으면 화면이 계약서와 다른 말을 하고, 그대로
       * 접수되면 단가가 통째로 틀어진다.
       *
       * ★칸 목록은 화면과 같은 함수에게 묻는다★(replRowsOf) — 손으로 「환경부 신규」라
       * 박아 두었던 탓에 기설치 연동의 대수가 없는 칸으로 들어가 사라졌다.
       * ★못 채웠으면 말한다★ — 조용히 비워 두면 사람이 그대로 접수한다(HB-2026-184).
       */
      /* 판독이 못 읽은 축은 화면의 지금 값이다 — fill 이 그 칸을 바꾸지 않는다. 옛 코드는 못 읽으면 환경부·미지정으로 봐서
         사람이 이미 고른 수전방식과 다른 칸 이름에 대수를 넣었다(2026-10-29) */
      const power = f.powerType ?? powerType;
      const rows = replRowsOf(f.bizType ?? bizType, (f.cpo ?? cpo) as CpoName);
      const onePower = power !== '한전불입+모자분리';
      const col = power === '모자분리' || power === '한전불입' ? power : null;
      if (f.qty && rows.length === 1 && onePower) {
        setQty({ [cellKey(rows[0], col)]: f.qty });
        filled.add('qty');
      } else {
        setQty({});
        if (f.qty) {
          data.warnings.push({
            message: `계약서에서 ${f.qty}기를 읽었지만 칸이 여럿이라 못 넣었습니다`
              + ` — ${rows.length > 1 ? '교체유형' : '수전방식'}별로 몇 기인지 직접 적어주세요.`,
            field: 'qty',
          });
        }
      }

      /* 같은 칸에 둘이 와도 둘 다 담는다 — 접었다가 옛 서류가 남는 자리였다 */
      const byKind: Record<string, StagedFile[]> = {};
      for (const d of data.docs) {
        (byKind[d.kind] ??= []).push({
          filename: d.filename, blobUrl: d.blobUrl, title: d.title, photo: d.photo, stamp: d.stamp,
        });
      }
      // 먼저 손으로 올려 둔 서류를 지우지 않는다 — 칸마다 합치고 같은 파일(blobUrl)은 한 번만 (감사 L19)
      setStaged((prev) => {
        const next = { ...prev };
        for (const [k, list] of Object.entries(byKind)) {
          const have = prev[k] ?? [];
          next[k] = [...have, ...list.filter((f) => !have.some((p) => p.blobUrl === f.blobUrl))];
        }
        return next;
      });
      setAuto(filled);
      setReview(data.review);
      setNotes(data.warnings);
      // 판독이 못 채운 칸이 곧 할 일이다 — 바로 짚는다
      setReveal(true);
    } catch (err) {
      setZipError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  /*
   * 주소에 지역이 있고 이름에 그것이 없으면, 붙인 이름. 붙일 것이 없으면 null.
   * 판독이 채웠으면 이미 붙어 있어서 저절로 사라진다.
   */
  const namedRegion = (() => {
    const next = withRegionPrefix(name, addr);
    return next && next !== name.trim() ? next : null;
  })();

  /**
   * 고른 것을 그 자리에서 임시 자리에 올린다 — ★한 번에 여러 장을 고른다★
   * (한백 지시 2026-09-04).
   *
   * 접수 버튼을 누른 뒤에 올리면, 접수가 스캔본 업로드를 기다리는 단계가 된다.
   * 고른 시점부터 접수까지는 어차피 화면을 채우는 시간이 있으니 그 사이에 올려둔다.
   *
   * ★겹쳐 올리지 않는다★ — 칸의 목록에 한 장을 더해 다시 담으므로(setStaged) 두 개가
   * 같이 들어오면 나중 것이 앞의 것을 덮는다. 현장 상세의 서류 칸과 같은 이유·같은
   * 방식이다(components/DocFiles 의 uploadAll).
   */
  async function pick(kind: string, files: File[]) {
    setError(null);
    for (const [i, file] of files.entries()) {
      // 한 장이 막히면 멈춘다 — 왜 막혔는지(용량·형식) 다음 장에도 똑같이 걸린다
      if (!(await pickOne(kind, file, i, files.length))) break;
    }
    setPicking((p) => {
      const next = { ...p };
      delete next[kind];
      return next;
    });
  }

  /** 한 장을 올린다 — 올렸으면 true. 막힌 이유는 화면에 남긴다 */
  async function pickOne(kind: string, picked: File, done: number, total: number): Promise<boolean> {
    setPicking((p) => ({ ...p, [kind]: { pct: 0, done, total } }));
    try {
      /*
       * ★큰 파일은 그 자리에서 줄인다★ (한백 지시 2026-09-04) — 현장 상세의 서류 칸과
       * 같은 규칙이다(components/DocFiles 의 upload 주석). 100MB 를 넘는 실사보고서·
       * 사진대지는 줄이지 않은 휴대폰 원본 사진 묶음이라 수십 분의 일이 된다.
       */
      let file = picked;
      if (file.size > MAX_DOC_BYTES && canShrink(file)) {
        const small = await shrink(file);
        if (small) file = small.file;
      }
      if (file.size > MAX_DOC_BYTES) {
        throw new Error(`${Math.round(file.size / 1024 / 1024)}MB — 최대 ${Math.round(MAX_DOC_BYTES / 1024 / 1024)}MB까지입니다. 나눠서 올려 주세요.`);
      }
      /* 워드에서 안 열리는 워드는 받지 않는다 — 현장 상세의 서류 칸과 같은 규칙(lib/docx-check) */
      if (isDocxName(file.name)) {
        const { docxProblem, docxRefusal } = await import('@/lib/docx-check');
        const problem = await docxProblem(await file.arrayBuffer());
        if (problem) throw new Error(docxRefusal(file.name, problem.reason, kind));
      }
      const up = await uploadIntakeFile(kind, file, (pct) => setPicking((p) => ({ ...p, [kind]: { pct, done, total } })));
      /* 갈아치우지 않고 쌓는다 — 현장 상세의 서류 칸과 같은 규칙이다(2026-08-25) */
      setStaged((st) => ({ ...st, [kind]: [...(st[kind] ?? []), up] }));
      return true;
    } catch (err) {
      setError(`${labelOf(kind)}: ${(err as Error).message}`);
      return false;
    }
  }

  /** 대수 칸의 줄(교체유형)·열(수전방식) — 규칙은 lib/intake-qty(판독 자동채움과 같은 답) */
  const replRows: ReplType[] = replRowsOf(bizType, cpo);
  const powerCols = powerColsOf(powerType);

  /*
   * ★적어 둔 대수를 지금 칸으로 옮겨 보인다★ (한백 지적 2026-10-29 「전력인입을 바꾸면 입력된 계약대수가 사라지는 오류」) —
   * 대수는 「교체유형|수전방식」 칸 이름에 붙어 있어 수전방식·사업구분·운영사를 바꾸면 새 칸이 비었다. 갈 곳이 여럿이라 못
   * 옮긴 수는 대수 칸이 말한다. 축을 바꾸는 단추는 바꾸기 전에 지금 보이는 값을 상태로 굳힌다(settleQty) — 그래야 다음
   * 변경이 처음 적은 칸이 아니라 보이던 칸에서 옮긴다.
   */
  const carried = useMemo(() => carryQty(qty, cellsOf(bizType, cpo, powerType)), [qty, bizType, cpo, powerType]);
  const settleQty = () => setQty({ ...carried.qty, ...carried.rest });

  /** 대수가 들어간 칸만 계약 라인이 된다 */
  const lines: Line[] = useMemo(
    () => linesOf(carried.qty, bizType, cpo, powerType, termYears),
    [carried, bizType, cpo, powerType, termYears]
  );

  /*
   * 현장 대표 교체유형은 라인이 전부 같을 때만 채운다.
   * 섞인 현장에 하나를 골라 넣으면 그 값이 절반의 라인에 대해 거짓이 된다.
   */
  const projectRepl: ReplType | null =
    lines.length > 0 && lines.every((l) => l.replType === lines[0].replType)
      ? lines[0].replType
      : null;

  const docs = useMemo(
    () =>
      evaluateDocs(
        buildDocContext({
          cpo, contractParty, bldgType, projectPowerType: powerType,
          // 아직 안 낸 계약이다 — 지금 생긴 필수 칸까지 다 받는다
          linePowerTypes: lines.map((l) => l.powerType), preInstall, bizType, submittedOn: null,
        })
      ),
    [cpo, contractParty, bldgType, powerType, lines, preInstall, bizType]
  );

  const draft: IntakeDraft = useMemo(
    () => ({
      cpo, name, addr: addr || null, bldgType, installLoc, contractParty,
      // 협력사가 보내도 서버가 무시한다 — 실제로 쓰이는 것은 한백이 접수할 때뿐이다
      salesOrg: isAdmin ? salesOrg.trim() || null : null,
      gcOrg: isAdmin ? gcOrg.trim() || null : null,
      parkTotal: parkTotal ? Number(parkTotal) : null,
      mgr: mgr || null, repName, contractDate, tel: tel || null, mail: mail || null,
      preInstall, preNote: preNote || null,
      powerType, replType: projectRepl, bizType, note: note || null,
      lines,
      surveyId: prefill?.surveyId ?? null,
      // ZIP 에서 나온 것이든 사람이 고른 것이든 이미 임시 자리에 올라가 있다 — 한 곳만 본다
      documents: Object.entries(staged).flatMap(([kind, list]) =>
        list.map((d) => ({ kind, filename: d.filename }))),
    }),
    [cpo, name, addr, bldgType, installLoc, contractParty, parkTotal, mgr, repName, contractDate, tel, mail, preInstall, preNote,
      powerType, projectRepl, bizType, note, lines, staged, isAdmin, salesOrg, gcOrg, prefill]
  );

  // 화면과 서버가 같은 함수를 본다 — 「왜 안 되는지」가 어긋나지 않는다
  const check = useMemo(() => checkDraft(draft), [draft]);

  /*
   * ★막힌 칸을 그 칸에서 짚는다★ (한백 지적 2026-10-01 「서류를 다 채웠어도 현장정보가
   * 누락되면 접수 버튼이 안 켜지는데, 왜 안 되는지 안 떠」). 이유는 단추 밑 회색 목록에만
   * 있어서, 화면 위쪽 현장정보의 어느 칸인지 사람이 짝을 지어야 했다.
   *
   * 빈 폼을 처음 열자마자 칸마다 붉게 칠하지는 않는다 — 아직 아무것도 안 한 사람을
   * 나무라는 화면이 된다. ZIP 을 읽은 뒤(판독이 못 채운 칸이 곧 할 일이다)나 막힌 단추를
   * 누른 뒤부터 짚는다.
   */
  const [reveal, setReveal] = useState(false);
  const issueOf = (f: IntakeIssueField) =>
    reveal ? check.issues.find((i) => i.field === f)?.message : undefined;
  const anchorOf = (f: IntakeIssueField) => `intake-${f}`;
  /** 단추 이름에 적는 칸 이름 — 막는 이유를 단추가 말한다(화면 규칙 3) */
  const ISSUE_LABEL: Record<IntakeIssueField, string> = {
    name: '현장명', cpo: '운영사', contractParty: '계약주체', powerType: '수전방식',
    bizType: '사업구분', qty: '대수', termYears: '계약연수', preNote: '기설치 현황', note: '메모',
  };
  const blockedBy = [...new Set(check.issues.map((i) => ISSUE_LABEL[i.field]))];

  /*
   * 확인할 것 — 판독이 알려 준 것(notes)과 검증의 경고(빠진 필수 서류 등)를 한 목록으로.
   * 막지는 않는다(한백 지시 2026-09-14 「기본 현장정보만 입력해서 일단 계약접수 할 수 있게」)
   * 그래도 그려야 한다 — 경고를 만들고 안 그려서 대수 0 인 현장이 말없이 나간 적이 있다
   * (HB-2026-184, 2026-09-22).
   *
   * ★같은 말을 두 번 하지 않는다★ — 판독의 「대수를 못 읽었습니다」·「계약주체를 알 수 없습니다」는
   * 막는 것(issues)에 같은 칸이 이미 있으면 뺀다. 위아래로 같은 말이 뜨던 자리다(2026-10-01).
   */
  const hasIssue = (f: IntakeIssueField) => check.issues.some((i) => i.field === f);
  const reviewItems = [
    ...notes.filter((n) => !(
      (n.message.startsWith('계약기간·대수를 읽지 못했습니다') && (hasIssue('qty') || hasIssue('termYears')))
      || (n.message.startsWith('회의록이 없어 계약주체를') && hasIssue('contractParty'))
    )),
    ...check.warnings,
  ].filter((n, i, all) => all.findIndex((m) => m.message === n.message) === i);
  const reviewCount = reviewItems.length;
  const goToReview = () =>
    document.getElementById('intake-review')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  /** 서류 칸으로 데려간다 — 그 칸이 지금 안 그려지면(조건이 안 맞는 칸) 서류 구역으로 */
  const goToDoc = (kind: string) =>
    (document.getElementById(`intake-doc-${kind}`) ?? document.getElementById('intake-docs'))
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  /** 그 칸으로 데려가 바로 고칠 수 있게 입력칸에 커서를 둔다 */
  const goTo = (f: IntakeIssueField) => {
    setReveal(true);
    const el = document.getElementById(anchorOf(f));
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true });
  };
  /** 알릴 것 한 줄이 데려갈 자리 — 서류 칸이 먼저(그 줄이 말하는 것이 서류다), 없으면 현장정보 칸 */
  const placeOf = (n: IntakeNote) => {
    const { doc, field } = n;
    if (doc) return () => goToDoc(doc);
    if (field) return () => goTo(field);
    return undefined;
  };

  /** 칸 이름 — 오류 문구에 쓴다 */
  const labelOf = (kind: string) => docs.find((d) => d.key === kind)?.label ?? kind;

  async function submit() {
    setError(null);
    /*
     * ★한 번 만든 현장을 기억한다.★
     * 서류를 한 장씩 붙이는 도중에 한 번 끊기면 사람이 다시 누른다. 그때 현장을 또 만들면
     * 반쪽짜리 현장이 둘이 되고, 나중에 지울 방법도 없다. 두 번째부터는 같은 현장에
     * 못 붙은 서류만 이어 붙인다(붙은 칸은 서버가 그냥 성공으로 답한다).
     *
     * 이 함수 안에서 쓰는 값은 지역 변수다 — setMadeId 는 다음 렌더에야 보이므로,
     * 이번 시도에서 만든 번호를 catch 에서 읽으려면 여기 들고 있어야 한다.
     */
    let id = madeId;
    try {
      if (!id) {
        setBusy('현장을 만드는 중…');
        const res = await fetch('/api/projects', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(draft),
        });
        const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
        if (!res.ok || !data.id) throw new Error(data.error ?? '접수하지 못했습니다.');
        id = data.id;
        setMadeId(id);
      }

      /*
       * 서류는 이미 다 올라가 있다 — ZIP 에서 나온 것도, 사람이 고른 것도 고르는 순간 올렸다.
       * 그래서 여기서 넘기는 것은 주소 목록 하나뿐이고, 옮기는 일은 서버가 한 번에 한다.
       * 칸마다 요청을 보내던 때는 11칸에 12초였다.
       */
      const docs = Object.entries(staged).flatMap(([kind, list]) =>
        list.map((d) => ({
          kind, filename: d.filename, blobUrl: d.blobUrl, title: d.title ?? null,
          photo: d.photo ?? undefined,
        })));
      if (docs.length > 0) {
        setBusy(`서류 ${docs.length}건을 붙이는 중…`);
        const res = await fetch(`/api/projects/${id}/documents`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ docs }),
        });
        const b = (await res.json().catch(() => ({}))) as
          { attached?: number; failed?: Array<{ kind: string; error: string }>; error?: string };
        if (!res.ok) {
          const first = b.failed?.[0];
          throw new Error(
            first ? `${labelOf(first.kind)}: ${first.error}` : (b.error ?? '서류를 붙이지 못했습니다.')
          );
        }
      }
      router.push(`/projects/${id}`);
    } catch (err) {
      setError(
        id
          ? `${(err as Error).message} (현장 ${id} 은 이미 만들어졌습니다 — 다시 누르면 서류만 이어 붙입니다)`
          : (err as Error).message
      );
      setBusy(null);
    }
  }

  /*
   * ZIP 을 끌어다 놓는 자리 (한백 지시 2026-08-31).
   *
   * ★한 개만 받는다.★ 이 화면이 하는 일은 「묶음 하나를 푸는 것」이고, 여러 개를 놓으면
   * 어느 것을 풀었는지 말할 수 없다. 여러 개가 오면 첫 개를 쓰지 않고 그대로 알린다 —
   * 조용히 하나만 고르면 나머지가 사라진 것을 사람이 모른다.
   *
   * ★ZIP 이 아니면 받지 않는다.★ 여기서 안 막으면 PDF 한 장을 놓았을 때 서버까지 갔다가
   * 「ZIP 파일이 아닙니다」로 돌아온다 — 그 왕복이 20초다. 서류 한 장은 아래 서류 칸이
   * 받는 자리라, 그 말을 그대로 적는다(화면 규칙 3: 막는 것을 그 자리에 적는다).
   */
  const [overZip, setOverZip] = useState(false);
  const filesInFlight = useFileDragging();
  const zipDropOpen = filesInFlight && busy === null;

  /* ★FileList 가 아니라 File[] 을 받는다★ — 이유는 아래 pickZip 에 적었다 */
  const takeZip = (list: File[]) => {
    if (list.length === 0) return;
    if (list.length > 1) {
      // 낱장 여러 개를 놓은 것과 묶음 여러 개를 놓은 것은 고칠 길이 다르다
      setZipError(list.some((f) => /\.zip$/i.test(f.name))
        ? 'ZIP 하나만 놓아주세요 — 여러 묶음은 한 번에 풀지 않습니다.'
        : '여러 파일은 ZIP 하나로 묶어 놓아주세요 — 한 장씩은 아래 서류 칸에 놓을 수 있습니다.');
      return;
    }
    const f = list[0];
    if (!/\.zip$/i.test(f.name)) {
      // 다른 압축(알집 egg · 반디집 · rar …)은 서류 한 장이 아니다 — 다시 압축하라고 말한다(lib/archive-ext)
      const archive = otherArchiveOf(f.name);
      setZipError(archive
        ? `${f.name} 은(는) ${archive} 압축이라 풀지 못합니다 — ZIP 으로 다시 압축해 놓아주세요.`
        : `${f.name} 은(는) ZIP 이 아닙니다 — 서류 한 장은 아래 서류 칸에 놓아주세요.`);
      return;
    }
    void applyZip(f);
  };

  /*
   * ★목록을 먼저 복사하고 나서 비운다★ (실사고 2026-09-10).
   *
   * `input.value = ''` 는 「선택된 파일 목록을 비운다」인데, 그 목록이 바로 조금 전
   * `e.target.files` 가 돌려준 ★그★ FileList 다 — 사본이 아니라 입력칸이 들고 있는
   * 물건이라, 참조만 쥐고 있으면 비운 뒤에 빈 목록을 읽는다. 그래서 창에서 ZIP 을 골라도
   * 아무 일도 안 일어났다: takeZip 이 빈 목록을 받고 조용히 돌아섰다(에코일렉 2026-09-10 —
   * 세 건을 손으로 접수했다). 끌어다 놓기는 dataTransfer 라 멀쩡했다.
   *
   * 8/31 「끌어다 놓기」 전까지 이 자리는 `e.target.files?.[0]` 으로 ★File 을 먼저★
   * 꺼내고 있었다 — 두 길을 하나로 합치면서 FileList 를 그대로 넘기게 됐다.
   * 이 저장소의 나머지 파일 입력 여덟 곳은 전부 먼저 꺼낸다(test/conventions/file-input).
   */
  const pickZip = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = [...(e.target.files ?? [])];
    e.target.value = ''; // 같은 파일을 다시 고를 수 있게 비운다
    takeZip(picked);
  };

  const catchZip = {
    onDragEnter: (e: React.DragEvent) => { e.preventDefault(); setOverZip(true); },
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOverZip(true); },
    onDragLeave: (e: React.DragEvent) => {
      // 자식으로 들어간 것은 떠난 것이 아니다 — 안 걸러내면 깜빡인다
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      setOverZip(false);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setOverZip(false);
      if (busy !== null) return;
      /* 폴더를 놓으면 브라우저는 폴더 이름의 빈 파일 하나를 준다 — 「ZIP 이 아닙니다」 대신 압축하라고 말한다 */
      if ([...e.dataTransfer.items].some((item) => item.webkitGetAsEntry?.()?.isDirectory)) {
        setZipError('폴더는 ZIP 으로 압축해 놓아주세요.');
        return;
      }
      takeZip([...e.dataTransfer.files]);
    },
  };

  const autoCount = auto.size;
  const issueCount = review?.findings.filter((f) => !f.ok).length ?? 0;

  return (
    /*
     * ★두 칸이다 — 왼쪽은 적는 칸, 오른쪽은 알릴 것과 접수 단추★ (한백 지적 2026-12-03 「맨 아래에 있는 메시지를 각 위치에
     * 맞게 화면 오른쪽에 알람을 … 지금은 맨 아래 있어서 다시 스크롤 하면 보이지도 않고」). 알릴 것은 2026-10-01 에 접수 단추
     * 바로 위 한 자리로 모았는데(위아래로 흩어져 안 보였다), 그 자리가 폼 맨 아래라 위쪽 칸을 고치는 동안에는 화면 밖이었다.
     * 넓은 화면(xl)에서는 오른쪽 칸이 상단 바 밑에 붙어 따라오고, 줄을 누르면 그 칸 · 그 서류로 데려간다. 좁은 화면은 오른쪽
     * 칸을 놓을 폭이 없어 그대로 폼 밑이다. 폭은 폼 880 + 틈 24 + 오른쪽 288 = 1192px.
     */
    <div className="xl:grid xl:max-w-[1192px] xl:grid-cols-[minmax(0,1fr)_18rem] xl:items-start xl:gap-6">
    <div className="flex min-w-0 max-w-[880px] flex-col gap-6">
      {/*
        * ★상자째로 놓는 자리이자 누르는 자리다★ (한백 지시 2026-08-31 「끌어다 놓기」 →
        * 「클릭해서 올릴 수도 있게」). 처음부터 점선 테두리라 놓는 자리처럼 보였는데
        * 실제로는 안쪽 단추만 받았다 — 보이는 것과 되는 것이 달랐다.
        *
        * 그래서 ★상자 자체를 label 로 둔다.★ 파일 입력 하나를 상자가 물고 있으므로
        * 어디를 눌러도 같은 창이 열린다 — 조준할 것이 없어진다(서류 칸에서 덮개를 칸
        * 전체로 넓힌 것과 같은 이유, 2026-08-30). 안쪽 단추는 이제 label 이 아니라
        * 그냥 보이는 것이다: label 을 겹쳐 두면 창이 두 번 열린다.
        *
        * 끌 때 뜨는 덮개도 label 이 아니라 div 다 — 바깥 label 이 이미 클릭을 받는다.
        * 덮개는 끌고 있을 때만 뜬다: 평소에 깔아 두면 안쪽 글자를 가리고, 올리는 중에는
        * 진행 문구가 보여야 한다.
        */}
      <label
        {...catchZip}
        className={`group relative block rounded-2xl border-2 border-dashed p-5 transition ${
          busy ? 'cursor-default opacity-60' : 'cursor-pointer'
        } ${overZip ? 'border-brand-500 bg-brand-50' : 'border-brand-300 bg-brand-50/40'}`}
      >
        <input
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          disabled={busy !== null}
          onChange={pickZip}
        />
        {zipDropOpen && (
          <div
            className={`absolute inset-0 z-10 flex items-center justify-center rounded-2xl border-2 border-dashed text-small font-bold transition ${
              overZip
                ? 'border-brand-500 bg-brand-50/95 text-brand-800'
                : 'border-slate-300 bg-white/90 text-slate-500'
            }`}
          >
            여기에 ZIP 을 놓기
          </div>
        )}
        <h2 className="text-base font-black tracking-[-0.02em] text-slate-900">
          계약서 묶음 올리기
        </h2>
        <p className="mt-0.5 text-small leading-relaxed text-slate-500">
          ZIP 하나를 올리면 서류가 칸별로 갈리고, 계약서에서 읽은 값으로 아래가 채워집니다.
          주소가 서류마다 어긋나지 않는지도 함께 봅니다. 채워진 값은 고칠 수 있습니다.
        </p>
        {/* 누르는 자리는 상자 전체다 — 이것은 「여기를 누르면 된다」를 보이는 표지다 */}
        <span
          className={`mt-3 inline-flex items-center rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-bold text-white transition ${
            busy ? '' : 'group-hover:bg-brand-700'
          }`}
        >
          {busy ?? 'ZIP 고르기 · 끌어다 놓기'}
        </span>
        {autoCount > 0 && (
          <p className="mt-2 text-base font-bold text-brand-800">
            {autoCount}개 칸을 자동으로 채웠습니다 · 서류{' '}
            {Object.values(staged).reduce((n, l) => n + l.length, 0)}건 첨부
            {/* 넓은 화면에서는 오른쪽 칸에 늘 보인다 — 같은 말을 두 번 두지 않는다 */}
            {reviewCount > 0 && (
              <span className="xl:hidden">
                {' · '}
                {/* 상자 전체가 label 이라 그냥 누르면 파일 창이 열린다 — 기본 동작을 막는다 */}
                <button
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); goToReview(); }}
                  className="text-amber-800 underline decoration-amber-400 underline-offset-2 hover:decoration-amber-700"
                >
                  확인할 것 {reviewCount}건 — 아래에서 보기
                </button>
              </span>
            )}
          </p>
        )}
      </label>

      {/*
        * ★위에는 ZIP 올리기의 실패만 남는다★ (한백 지적 2026-10-01 「위에도 떠 있고 아래도 떠 있고」).
        * 판독이 알려 준 것(notes)은 접수 단추 위 한 자리로 옮겼다 — 같은 말(「대수를 못 읽었다」·
        * 「대수를 적어주세요」)이 위아래로 두 번 떠서 어느 것을 봐야 할지 몰랐다.
        */}
      {zipError && <Alerts tone="stop" title="ZIP 을 읽지 못했습니다" items={[{ text: zipError }]} />}

      <Card title="현장정보">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="운영사" required auto={auto.has('cpo')} issue={issueOf('cpo')} anchor={anchorOf('cpo')}>
            <Select value={cpo} onChange={(v) => { settleQty(); setCpo(v as CpoName); touched('cpo'); }} options={CPOS} />
          </Field>
          <Field label="현장명" required auto={auto.has('name')} issue={issueOf('name')} anchor={anchorOf('name')}>
            <input value={name} onChange={(e) => { setName(e.target.value); touched('name'); }} placeholder="서울 강남 행복아파트" className={FIELD} />
            {/*
              * 판독이 채운 이름에는 이미 지역이 붙어 있다(lib/region). 사람이 직접 칠 때만
              * 이 자리가 나타난다 — 치는 중에 이름을 몰래 고치지는 않는다.
              */}
            {namedRegion && (
              <button
                type="button"
                onClick={() => { setName(namedRegion); touched('name'); }}
                className="mt-1 text-tiny font-bold text-brand-700 underline decoration-brand-300 hover:text-brand-800"
              >
                「{regionPrefixOf(addr)}」 앞에 붙이기
              </button>
            )}
          </Field>
          <Field label="주소" span auto={auto.has('addr')}>
            <input value={addr} onChange={(e) => { setAddr(e.target.value); touched('addr'); }} placeholder="서울 강남구 역삼동 123" className={FIELD} />
          </Field>
          <Field label="건축물유형" auto={auto.has('bldgType')}>
            <Select value={bldgType ?? ''} onChange={(v) => { setBldgType((v || null) as BuildingType | null); touched('bldgType'); }} options={BLDG} blank />
          </Field>
          <Field label="총 주차면수" auto={auto.has('parkTotal')}>
            <input value={parkTotal} onChange={(e) => { setParkTotal(e.target.value.replace(/\D/g, '')); touched('parkTotal'); }} inputMode="numeric" placeholder="120" className={FIELD} />
          </Field>
          <Field label="계약연수" required auto={auto.has('termYears')} issue={issueOf('termYears')} anchor={anchorOf('termYears')}>
            <select
              value={termYears}
              onChange={(e) => { setTermYears(Number(e.target.value)); touched('termYears'); }}
              className={FIELD}
            >
              {TERMS.map((t) => <option key={t} value={t}>{t}년</option>)}
            </select>
          </Field>
          <Field label="계약주체" required auto={auto.has('contractParty')} hint="회의록 종류가 여기서 정해집니다" issue={issueOf('contractParty')} anchor={anchorOf('contractParty')}>
            <Select value={contractParty ?? ''} onChange={(v) => { setContractParty((v || null) as ContractParty | null); touched('contractParty'); }} options={CONTRACT_PARTIES} blank />
          </Field>
          <Field
            label="사업구분"
            required
            auto={auto.has('bizType')}
            issue={issueOf('bizType')}
            anchor={anchorOf('bizType')}
            hint={bizType === '자체투자' ? '제자리교체·신규위치를 대수 칸에서 나눕니다'
              : bizType === '기설치 연동' ? '이미 깔린 충전기를 운영사 시스템에 붙이는 사업입니다' : undefined}
          >
            <Select
              value={bizType ?? ''}
              onChange={(v) => { settleQty(); setBizType((v || null) as BizType | null); touched('bizType'); }}
              options={BIZ}
              labelOf={(v) => bizLabel(v as BizType)}
              blank
            />
          </Field>
          <Field label="수전방식" required auto={auto.has('powerType')} issue={issueOf('powerType')} anchor={anchorOf('powerType')}>
            <Select value={powerType ?? ''} onChange={(v) => { settleQty(); setPowerType((v || null) as PowerType | null); touched('powerType'); }} options={POWERS} blank />
          </Field>
          <Field
            label="대수"
            required
            span
            auto={auto.has('qty')}
            /* 못 옮긴 대수는 사람이 축을 바꾼 바로 그 순간의 일이라 reveal 을 기다리지 않는다(화면 규칙 9) */
            issue={carried.unplaced > 0
              ? `앞서 적은 ${carried.unplaced}기 — 칸이 바뀌어 어느 칸인지 모릅니다. 칸마다 몇 기인지 다시 적어주세요`
              : issueOf('qty')}
            anchor={anchorOf('qty')}
            hint={
              replRows.length > 1 || powerCols.length > 1
                ? '단가가 교체유형·수전방식별로 갈립니다 — 칸마다 몇 기인지 적어주세요'
                : undefined
            }
          >
            <QtyGrid
              rows={replRows}
              rowLabel={(r) => replLabel(cpo, r)}
              cols={powerCols}
              value={carried.qty}
              keyOf={cellKey}
              onChange={(k, n) => { setQty({ ...carried.qty, [k]: n }); touched('qty'); }}
            />
          </Field>
        </div>
      </Card>

      <DocSection
        docs={docs}
        check={check}
        issueCount={issueCount}
        review={review}
        staged={staged}
        picking={picking}
        onPick={pick}
        /* 장 단위로 뺀다 — 칸을 통째로 비우면 두 장 중 하나만 잘못 온 경우에 다시 다 올려야 한다 */
        onRemove={(kind: string, i: number) => setStaged((st) => {
          const list = (st[kind] ?? []).filter((_, j) => j !== i);
          const next = { ...st };
          if (list.length === 0) delete next[kind];
          else next[kind] = list;
          return next;
        })}
      />

      {/*
        * 한백이 대신 접수하는 자리.
        *
        * 계정 없는 업체의 건을 간혹 받는다. 그 한 건 때문에 계정을 만들 이유는 없으므로
        * 이름만 적어 둔다 — 계정이 없으니 그 업체는 이 시스템에 못 들어오고, 이 현장은
        * 한백만 본다. 나중에 그 업체가 계정을 받으면 같은 이름으로 이어진다.
        *
        * 비워도 접수된다. 그러면 「어느 업체도 아닌 현장」이 된다.
        */}
      {isAdmin && !prefill && (
        <Card
          title="접수 업체"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="영업사">
              <input
                value={salesOrg}
                onChange={(e) => setSalesOrg(e.target.value)}
                placeholder="계정 없는 업체면 이름만"
                className={FIELD}
              />
              <OrgPicks names={knownOrgs} onPick={setSalesOrg} />
            </Field>
            <Field label="시공사">
              <input
                value={gcOrg}
                onChange={(e) => setGcOrg(e.target.value)}
                placeholder="영업과 같으면 같은 이름"
                className={FIELD}
              />
              <OrgPicks names={knownOrgs} onPick={setGcOrg} />
            </Field>
          </div>
        </Card>
      )}

      {/*
        * ★메모 — 접수하면 계약 탭 「진행현황 및 메모」의 첫 글이 된다★ (한백 지시 2026-12-01 「비고 란 … 메모란으로 바꿔주고
        * 올리면 진행현황 및 메모으로 들어가게」). 그전 「비고」는 현장 정보 밑 한 줄로만 남아 아무도 답하거나 고칠 수 없었다 —
        * 진행현황의 글이면 한백에게 알림이 가고, 쓴 쪽이 고치고 지운다(store createProject · migrations/0143 이 옛 비고를 옮겼다).
        */}
      <Card title="메모" note="영업비 차감하여 프로모션 적용 시 기재 필수 · 접수하면 계약 탭 「진행현황 및 메모」에 남습니다">
        <div id={anchorOf('note')} className="scroll-mt-24">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            maxLength={NOTE_MAX}
            placeholder="영업비 차감하여 프로모션을 적용했다면 그 내용을 적어주세요"
            className={FIELD}
          />
        </div>
      </Card>

    </div>

      {/*
        * ★알릴 것은 여기 한 자리다 — 접수 단추 바로 위★ (한백 지적 2026-10-01). 위아래로 흩어져
        * 노랑 작은 글씨로 떠서 안 보였다. 순서는 무게 순: 접수가 실패한 이유 → 접수를 막는 것
        * (빨강, 누르면 그 칸으로) → 막지는 않지만 확인할 것(주황 — 판독이 알려 준 것 + 빠진 서류,
        * 누르면 그 서류 칸 · 그 칸으로 — 2026-12-03).
        *
        * 넓은 화면에서는 이 칸이 상단 바 밑에 붙어 따라온다(위 머리말). 목록이 화면보다 길면 목록만 밀리고 단추는 늘 보인다.
        * 막는 것은 검증이 내는 문구 그대로다(lib/intake-validate) — 서버가 거절할 때와 같은 말이다.
        */}
      <aside className="mt-6 flex max-w-[880px] flex-col gap-3 xl:sticky xl:top-[calc(var(--console-top)+1rem)] xl:mt-0 xl:max-h-[calc(100vh-var(--console-top)-2rem)]">
      {(error || check.issues.length > 0 || reviewItems.length > 0) && (
        <div className="flex min-h-0 flex-col gap-3 xl:overflow-y-auto">
          {error && <Alerts tone="stop" title="접수하지 못했습니다" items={[{ text: error }]} />}
          <Alerts
            tone="stop"
            title={`접수를 막는 것 ${check.issues.length}건`}
            items={check.issues.map((i) => ({ text: i.message, onClick: () => goTo(i.field) }))}
          />
          <Alerts
            id="intake-review"
            tone="warn"
            title={`확인할 것 ${reviewItems.length}건`}
            items={reviewItems.map((n) => ({ text: n.message, onClick: placeOf(n) }))}
          />
        </div>
      )}

      <div className="flex shrink-0 flex-wrap items-center gap-3">
        {/*
          * ★막혔어도 누를 수 있다 — 누르면 그 칸으로 데려간다★ (한백 지적 2026-10-01). 흐린 단추는
          * 눌러 볼 수도 없어서, 이름에 「n건 남음」이 있어도 무엇을 고치라는지 찾아갈 길이 없었다.
          * 이름이 무엇이 비었는지 말하고(화면 규칙 3), 누르면 첫 칸으로 가 붉게 짚는다.
          * 올리는 중·소속 없음은 사람이 지금 고칠 수 있는 일이 아니라 그대로 잠근다.
          */}
        <Btn
          kind={check.issues.length > 0 && !uploading ? 'side' : 'do'}
          className="xl:w-full"
          onClick={() => (check.issues.length > 0 ? goTo(check.issues[0].field) : void submit())}
          disabled={uploading ||   /* 임시 자리로 올라가는 중(picking)에도 잠근다 — 올리던 파일이 빠진 채 접수됐다 (감사 M25) */ (!isAdmin && !org)}
        >
          {/*
            * ★못 하는 이유를 단추 이름에 적는다★ (화면 규칙 3 · 한백 지적 2026-09-14
            * 「필수 서류 없이도 접수 가능하게 해달라고 했는데 안 된 거 같네」 — 서류는 이미
            * 안 막고 있었고, 실제로 막던 것은 안 고른 별표 칸이었다. 단추가 흐리기만 하고
            * 까닭을 안 적으니 앞서 고친 서류 쪽이 안 된 줄로 읽혔다).
            */}
          {busy
            /* 올리는 중에 흐린 「접수하기」만 서 있으면 왜 안 눌리는지 모른다 */
            ?? (Object.keys(picking).length > 0 ? '서류 올리는 중 — 끝나면 접수할 수 있습니다'
              : blockedBy.length > 0
                ? `접수 불가 — ${blockedBy.slice(0, 3).join('·')}${blockedBy.length > 3 ? ` 외 ${blockedBy.length - 3}건` : ''} 확인`
                : '접수하기')}
        </Btn>
        {!isAdmin && !org && (
          <span className="text-xs text-slate-500">소속이 없는 계정이라 접수할 수 없습니다</span>
        )}
      </div>
      </aside>
    </div>
  );
}
