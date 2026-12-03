'use client';

/**
 * 글자 파일(txt)을 읽어 그 자리에 보인다 — 창(iframe)에 띄우지 않는다.
 *
 * ★왜★ 저장소가 txt 를 받기(attachment)로 내줘서 창에 띄우면 내려받기가 시작됐다 — 서류 칸의 덧창은 손을 얹을
 * 때마다, 미리보기 창(FileViewer)은 열 때마다 받았다(2026-12-03, lib/file-kind isTextFile). fetch 는 받기 표시를
 * 따르지 않고 글자만 가져온다 — 파일 문(/api/files)의 302 를 따라가고, 서명 주소는 CORS 가 열려 있다.
 *
 * 비어 있으면 「빈 파일」이라고 말한다 — 서류 칸에 빈 txt 가 앉은 현장이 있다(그 칸은 찬 것으로 세어진다).
 */
import { useEffect, useState } from 'react';
import { Err } from '@/components/ui';
import { decodeText } from '@/lib/file-kind';

type Got = { text: string; bytes: number } | 'fail' | null;

export function TextFile({ src, className = '' }: { src: string; className?: string }) {
  const [got, setGot] = useState<Got>(null);

  useEffect(() => {
    let live = true;
    setGot(null);
    void (async () => {
      try {
        const res = await fetch(src);
        if (!res.ok) throw new Error(String(res.status));
        const buf = await res.arrayBuffer();
        if (live) setGot({ text: decodeText(buf), bytes: buf.byteLength });
      } catch {
        if (live) setGot('fail');
      }
    })();
    return () => { live = false; };
  }, [src]);

  return (
    <div className={`h-full w-full overflow-auto bg-white p-3 ${className}`}>
      {got === null ? (
        <p className="text-small text-slate-500">읽는 중…</p>
      ) : got === 'fail' ? (
        <Err>파일을 읽지 못했습니다</Err>
      ) : got.text.trim() === '' ? (
        <p className="text-small font-bold text-amber-700">
          빈 파일 <span className="font-normal text-amber-800">{got.bytes === 0 ? '0바이트' : '글자 없음'}</span>
        </p>
      ) : (
        <pre className="whitespace-pre-wrap break-words font-sans text-small text-slate-800">{got.text}</pre>
      )}
    </div>
  );
}
