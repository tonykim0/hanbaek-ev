'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import FileViewer, { downloadHref } from '@/components/FileViewer';
import { Btn, Confirm, Err, GroupHead } from '@/components/ui';
import { FILE_SLOT_LABEL, fileSlotOf, type FileSlot } from '@/lib/solar/progress';
import { uploadSiteFile } from '@/lib/solar/site-upload';
import type { SiteFile } from '@/lib/solar/sites';
import { uploadEach } from '@/lib/upload-each';
import { useAction } from '@/lib/use-action';
import FileRow from './FileRow';

/** 받침이 있으면 「을」, 없으면 「를」 — 「첨부파일을」 · 「계약서를」(자리 이름이 넷이라 되묻는 말에 「을(를)」을 쓰지 않는다) */
const eulReul = (w: string): string => {
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  return `${w}${c >= 0 && c <= 11171 && c % 28 !== 0 ? '을' : '를'}`;
};

/**
 * 현장의 첨부파일 (한백 지시 2026-11-03 「파일 > 첨부파일 · 파일 미리보기 가능하게」).
 *
 * ★미리보기★ — 사진은 줄에 작은 그림이 서고, 이름을 누르면 이 화면 위에 미리보기 창이 뜬다(사진 · PDF · txt — 브라우저가
 * 그릴 수 있는 것, 판정은 lib/file-kind 로 전기차 서류 칸과 같다). 엑셀 · 워드 · 한글은 그릴 수 없어 이름이 곧 받기다.
 * 창에서 「새 탭」 · 「받기」로 이어 간다. 올리기는 묶음 머리의 단추(여러 장을 한 번에), 빼기는 줄의 반대쪽 끝이고 되묻는다
 * (화면 규칙 8 · Blob 에서도 지워져 되돌릴 수 없다). 열람 전용 · 남의 현장에는 올리기 · 빼기가 없다.
 *
 * ★자리가 셋이다★(2026-12-07 실사 · 계약 · 시공 — lib/solar/progress FileSlot): 실사보고서 · 계약 서류 · 시공 서류. 현장의 파일은
 * 한 목록(solar_sites.files)이고 자리마다 이 부품 하나가 제 자리의 장만 그린다. 올리고 빼는 쪽은 자리마다 다르다(실사보고서는 실사 협력사 ·
 * 나머지는 담당 협력사 · 한백 관리자는 다) — 부르는 쪽이 canEdit 으로 넘긴다. ★상담 첨부파일은 여기 없다★(2026-12-11 — 진행현황 및 메모의
 * 글에 붙는다, components/NoteThread · migrations/0154).
 */
export default function SiteFiles({
  siteId,
  files: all,
  canEdit,
  slot,
}: {
  siteId: string;
  /** 현장의 파일 전부 — 이 자리의 것만 그린다 */
  files: SiteFile[];
  canEdit: boolean;
  slot: Exclude<FileSlot, 'consult'>;
}) {
  const files = all.filter((f) => fileSlotOf(f.slot) === slot);
  const title = FILE_SLOT_LABEL[slot];
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<SiteFile | null>(null);
  const del = useAction();
  const [viewing, setViewing] = useState<SiteFile | null>(null);

  async function upload(list: File[]) {
    if (!list.length) return;
    setError(null);
    const { failed } = await uploadEach(list, (f, onPct) => uploadSiteFile(siteId, f, onPct, slot), (i, n, pct) => setBusy(`올리는 중 ${i + 1}/${n} · ${pct}%`));
    setBusy(null);
    router.refresh();
    if (failed.length) setError(failed.join(' · '));
  }

  async function remove(f: SiteFile) {
    if (await del.run({ url: `/api/solar/sites/${siteId}/files`, method: 'DELETE', body: { url: f.url }, fail: '빼지 못했습니다.' })) setAsking(null);
  }

  return (
    <div>
      <GroupHead
        title={title}
        meta={`${files.length}건`}
        action={
          canEdit && (
            <Btn kind="side" size="sm" busy={busy !== null} busyLabel={busy ?? undefined} onClick={() => picker.current?.click()}>
              올리기
            </Btn>
          )
        }
      />
      {canEdit && (
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            const list = [...(e.target.files ?? [])];
            e.target.value = ''; // 같은 파일을 다시 골라도 바뀜으로 잡히게
            void upload(list);
          }}
        />
      )}
      {files.length > 0 && (
        <ul className="mt-2">
          {files.map((f) => (
            <FileRow key={f.url} file={f} at={f.at} download={downloadHref(f)} onView={() => setViewing(f)} onRemove={canEdit ? () => setAsking(f) : undefined} />
          ))}
        </ul>
      )}
      <Err className="mt-1.5 block">{error}</Err>
      {viewing && <FileViewer file={viewing} onClose={() => setViewing(null)} />}
      <Confirm
        open={asking !== null}
        title={`${eulReul(title)} 뺄까요?`}
        detail={asking ? `${asking.name} 이(가) 이 현장에서 빠지고 저장소에서도 지워집니다.` : undefined}
        confirmLabel="빼기"
        busy={del.busy}
        busyLabel="빼는 중…"
        error={del.error}
        onConfirm={() => asking && void remove(asking)}
        onCancel={() => {
          setAsking(null);
          del.setError(null);
        }}
      />
    </div>
  );
}

