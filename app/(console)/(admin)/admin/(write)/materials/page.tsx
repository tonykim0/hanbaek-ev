import type { Metadata } from 'next';
import Link from 'next/link';
import MaterialsAdmin from '@/components/MaterialsAdmin';
import { Note, TEXT } from '@/components/ui';
import { getMaterials } from '@/lib/materials';

export const metadata: Metadata = {
  title: '자료실 관리',
  robots: { index: false, follow: false },
};

// 올린 파일이 바로 보이도록 매 요청마다 Blob에서 목록을 읽습니다
export const dynamic = 'force-dynamic';

export default async function MaterialsAdminPage() {
  const { groups, fileCount, storageMissing, error } = await getMaterials();

  return (
    <div className="max-w-[880px]">
        {/* 머리는 다른 콘솔 화면과 같다 — 되돌아가는 길 · 제목 · 곁글. 포털 시절의 로고는 걷었다(껍데기가 그린다) */}
        <header className="mb-5">
          <Link
            href="/library"
            className="mb-3 inline-flex items-center gap-1 text-base text-slate-500 transition hover:text-brand-700"
          >
            <span aria-hidden>←</span> 자료실로
          </Link>
          <h1 className="text-h1 font-black text-slate-900">자료실 관리</h1>
          <p className={`mt-1.5 ${TEXT.meta} tabular-nums`}>{fileCount}건</p>
        </header>

        {/* 옛 안내는 환경변수 이름 둘(공개 저장소 열쇠 · 관리자 비밀번호)을 적고 있었다 — 둘 다 지금은 아니다 */}
        {storageMissing && <Note className="mb-4">파일 저장소가 연결되지 않아 목록이 비어 있습니다.</Note>}
        {error && <Note tone="stop" className="mb-4">목록을 불러오지 못했습니다 — {error}</Note>}

        <MaterialsAdmin groups={groups} storageMissing={storageMissing} />
    </div>
  );
}
