/**
 * POST /api/materials/delete
 *
 * 자료실 파일 삭제. 한백 관리자만 — 보관 자리로 옮긴 뒤 Blob 에서 지웁니다.
 * 자료실 경로(materials/…) 밖의 파일은 삭제하지 않습니다.
 */
import { NextResponse } from 'next/server';
import {
  archivePathOf, archiveStamp, isValidMaterialPath, MATERIALS_PREFIX,
} from '@/lib/materials-meta';
import { requireAdmin } from '@/lib/auth/guard';
import { copyBlob, deleteBlobs, statBlob } from '@/lib/blob/server';

export async function POST(request: Request) {
  // 페이지 게이트만으로는 부족하다 — API 는 직접 호출될 수 있다
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: '관리자만 사용할 수 있습니다.' }, { status: 403 });
  }

    /*
     * ★따로 쓰는 관리자 비밀번호는 걷었다★ (2026-12-03 사용자 「자료실 관리 비밀번호 없애」) — 포털 시절 로그인이
     * 없던 때의 문이었다. 지금은 위 requireAdmin(콘솔 로그인 + 한백 관리자)이 문이고, 태양광 자료실과 같다.
     */
  try {
    const { url } = (await request.json()) as { url?: string };

    if (!url) {
      return NextResponse.json(
        { error: '삭제할 파일이 지정되지 않았습니다.' },
        { status: 400 }
      );
    }

    // URL이 실제로 자료실 경로의 파일인지 확인한 뒤 삭제
    const info = await statBlob(url);
    if (
      !info.pathname.startsWith(MATERIALS_PREFIX) ||
      !isValidMaterialPath(info.pathname)
    ) {
      return NextResponse.json(
        { error: '자료실 파일이 아닙니다.' },
        { status: 400 }
      );
    }

    /*
     * ★지우기 전에 보관 자리로 옮겨 둔다★ (2026-08-29). Blob 의 삭제는 영구다 —
     * 공식 문서가 「permanent and cannot be undone」이라 적는다. 자료실 삭제는 의도해서
     * 누르는 것이지만, 잘못 고른 한 줄이 되돌릴 수 없는 일이 될 이유는 없다.
     * 보관에 실패하면 ★지우지 않는다★ — 여기서는 보관이 조건이다(올리기와 다르다:
     * 그쪽은 새 파일이 들어오지만 이쪽은 아무것도 남지 않는다).
     */
    await copyBlob(url, archivePathOf(info.pathname, archiveStamp()), {
      addRandomSuffix: false,
      contentType: info.contentType,
    });
    await deleteBlobs(url);

    return NextResponse.json({ ok: true, pathname: info.pathname });
  } catch (error) {
    if ((error as Error)?.name === 'BlobNotFoundError') {
      return NextResponse.json({ error: '이미 옮겨졌거나 지워진 자료입니다 — 화면을 새로 고쳐 주세요.' }, { status: 404 });
    }
    console.error('[materials/delete] 삭제 실패:', error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
