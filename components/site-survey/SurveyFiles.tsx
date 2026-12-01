'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import FileViewer, { downloadHref } from '@/components/FileViewer';
import FileRow from '@/components/solar/FileRow';
import { Btn, Confirm, Err, GroupHead } from '@/components/ui';
import type { SurveyFile } from '@/lib/site-survey';
import { uploadSurveyFile } from '@/lib/site-survey-upload';
import { uploadEach } from '@/lib/upload-each';
import { useAction } from '@/lib/use-action';

/**
 * 실사보고서 · 사진 — 시공팀이 결과와 함께 올린다(조건부 가능은 한 장 이상이 있어야 결과를 올린다 — lib/site-survey reportNeeded).
 * 영업사 · 한백은 미리보기(사진 · PDF)와 받기만 한다. 올리기는 묶음 머리의 단추(여러 장을 한 번에), 빼기는 줄의 반대쪽 끝이고 되묻는다
 * (Blob 에서도 지워져 되돌릴 수 없다). 줄 모양은 태양광 현장 첨부파일과 같다(components/solar/FileRow).
 */
export default function SurveyFiles({ surveyId, files, canEdit, need }: { surveyId: string; files: SurveyFile[]; canEdit: boolean; need?: boolean }) {
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<SurveyFile | null>(null);
  const [viewing, setViewing] = useState<SurveyFile | null>(null);
  const del = useAction();

  async function upload(list: File[]) {
    if (!list.length) return;
    setError(null);
    const { failed } = await uploadEach(list, (f, onPct) => uploadSurveyFile(surveyId, f, onPct), (i, n, pct) => setBusy(`올리는 중 ${i + 1}/${n} · ${pct}%`));
    setBusy(null);
    router.refresh();
    if (failed.length) setError(failed.join(' · '));
  }

  async function remove(f: SurveyFile) {
    if (await del.run({ url: `/api/site-surveys/${surveyId}/files`, method: 'DELETE', body: { url: f.url }, fail: '빼지 못했습니다.' })) setAsking(null);
  }

  return (
    <div>
      <GroupHead
        title={
          <>
            실사보고서 · 사진
            {need && <span className="ml-1 text-red-700">*</span>}
          </>
        }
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
        title="파일을 뺄까요?"
        detail={asking ? `${asking.name} 이(가) 이 실사에서 빠지고 저장소에서도 지워집니다.` : undefined}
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
