/**
 * 패스스루 집행 글 초안을 짓는다 — 정산 담당의 agit_passthru_post(답 라우트의 손)가 부른다. [서버 전용]
 * (한백 2026-11-28 「[긴급] 플러그링크 2026년 10월 패스스루 집행 이것도 주기적으로 올리는데 자동화」)
 *
 * 한백이 정산 담당 대화에 한백사업내역리스트 엑셀과 하도급사 세금계산서(와 공사하도급계약 등 증빙)를 넘기면 담당은 어느 파일이 엑셀 · 세금계산서 ·
 * 그 밖의 증빙인지만 골라 부른다 → 콘솔이 엑셀을 칸으로 읽고(lib/agit/passthru-read — 판독 없음) 차를 가르고(lib/agit/passthru passthruReadOf —
 * 매입내역 지급 줄 · EPC 잔금 · 지급일) ★세금계산서를 읽어(lib/agit/fee-read — 판독) 매입내역 줄과 맞추고 엑셀 줄을 세금계산서마다 한 줄로 다시
 * 짓는다(passthruInvoiceRowsOf — 한백 2026-11-29 「세금계산서 내역과 엑셀이 일치해야해」)★ → 글을 지어(agitPassthruPostOf) 초안으로 세운다
 * (store/agit draftAgitPost — 구분 「패스스루」 · 재료는 agit_posts.passthru). 그 뒤는 열린구매 글과 같은 길이다: 카드의 「승인하고 올리기」 ·
 * 대화의 agit_publish → lib/agit/publish. 승인 때는 줄에 둔 재료(맞춘 줄)로 다시 짓는다 — 세금계산서를 다시 읽지 않는다.
 */
import { getRepository } from '@/lib/data';
import type { Actor } from '@/lib/auth/types';
import { AGIT_PASSTHRU_KIND, type AgitPostRecord } from './post';
import {
  agitPassthruPostOf, passthruInvoiceRowsOf, passthruReadOf, type AgitPassthruInput, type PassthruFile, type PassthruInvoiceRead, type PassthruRead,
} from './passthru';
import type { TaxInvoiceRead } from './fee';
import { PASSTHRU_INVOICE_TAG, readTaxInvoice } from './fee-read';
import { passthruBookOf } from './passthru-read';
import { fetchOurBlob } from './bundle-zip';

export interface PassthruDraftRequest {
  /** 한백사업내역리스트(xlsx) */
  sheetFile: PassthruFile;
  /** 하도급사가 한백에 끊은 세금계산서(PDF) — 읽어 매입내역 줄과 맞추고 zip 에 넣는다. 없으면 짓지 않는다 */
  invoices: PassthruFile[];
  /** 그 밖에 zip 에 넣을 증빙 — 공사하도급계약 · 기성산출물 */
  attach: PassthruFile[];
  /** 차수 — 빼면 매입내역의 가장 큰 차 */
  round: number | null;
  /** 플러그링크 입금 예정일 YYYY-MM-DD — 한백이 다른 날을 말했을 때만(빼면 엑셀 총괄 시트의 그 차 「수금일자」) */
  inDate: string | null;
  /** 지급 요청일 — 빼면 매입내역 「지급일」(없으면 던진다) */
  payDate: string | null;
  /** 이미 올린 그 지급일의 패스스루 글을 다시 올리는 초안 */
  again: boolean;
}

/** 읽는 손 — 엑셀(칸) · 세금계산서(판독). 시험은 가짜를 넣는다 */
export interface PassthruReaders {
  sheet(file: PassthruFile, round: number | null): Promise<PassthruRead>;
  invoice(file: PassthruFile): Promise<TaxInvoiceRead>;
}

/** 엑셀 파일 하나를 받아 읽는다 — 우리 Blob 의 xlsx 만 */
export async function readPassthruSheet(file: PassthruFile, round: number | null): Promise<PassthruRead> {
  if (!/\.xlsx$/i.test(file.name)) throw new Error(`${file.name} — 한백사업내역리스트는 xlsx 로 넘겨 주세요.`);
  return passthruReadOf(await passthruBookOf(await fetchOurBlob(file.url)), round);
}

/** 세금계산서 하나를 판독에 보낸다 — 위탁운영수수료 글과 같은 판독(Opus) · 로그 갈래만 따로 */
export const readPassthruInvoice = (file: PassthruFile): Promise<TaxInvoiceRead> => readTaxInvoice(file, PASSTHRU_INVOICE_TAG);

/** 세금계산서를 다 읽는다 — 나란히(판독만 · DB 없음). 못 읽은 것은 모아 한 번에 던진다 */
async function readInvoices(files: readonly PassthruFile[], read: PassthruReaders['invoice']): Promise<PassthruInvoiceRead[]> {
  const got = await Promise.allSettled(files.map((file) => read(file)));
  const bad = got.flatMap((r, i) => (r.status === 'rejected' ? [`- ${files[i].name} — ${(r.reason as Error)?.message ?? r.reason}`] : []));
  if (bad.length) throw new Error(['세금계산서를 읽지 못해 짓지 않았습니다.', ...bad].join('\n'));
  return got.map((r, i) => ({ file: files[i], read: (r as PromiseFulfilledResult<TaxInvoiceRead>).value }));
}

export async function draftAgitPassthruPost(actor: Actor, q: PassthruDraftRequest, hands: Partial<PassthruReaders> = {}): Promise<{
  post: AgitPostRecord; plan: 'create' | 'refresh' | 'keep'; input: AgitPassthruInput; read: PassthruRead;
  /** 입금 예정일을 어디서 — 한백이 말한 날 · 엑셀 총괄 시트의 수금일자 · 없음(미정) */
  inDateFrom: 'said' | 'sheet' | null;
}> {
  const read: PassthruReaders = { sheet: hands.sheet ?? readPassthruSheet, invoice: hands.invoice ?? readPassthruInvoice };
  const urls = new Set(q.invoices.map((f) => f.url));
  if (q.attach.some((f) => f.url === q.sheetFile.url) || urls.has(q.sheetFile.url)) {
    throw new Error('한백사업내역리스트를 세금계산서 · 첨부로도 골랐습니다 — 내부 장부라 zip 에 넣지 않습니다. 빼 주세요.');
  }
  if (urls.size !== q.invoices.length) throw new Error('같은 세금계산서 파일을 두 번 골랐습니다 — 한 번만 줍니다.');
  if (q.attach.some((f) => urls.has(f.url))) throw new Error('세금계산서를 첨부(그 밖의 증빙)로도 골랐습니다 — 세금계산서 칸에만 줍니다.');
  if (q.invoices.length === 0) {
    throw new Error('하도급사 세금계산서가 없습니다 — 엑셀(하도급 지급요청)의 줄을 세금계산서와 맞춰야 짓습니다. 한백에게 세금계산서 PDF 를 받아 주세요.');
  }
  const got = await read.sheet(q.sheetFile, q.round);
  const payDate = q.payDate ?? got.payDate;
  if (!payDate) {
    throw new Error(`매입내역 HB${got.round}차 줄에 지급일이 없습니다 — 한백에게 지급 요청일을 묻고 pay_date 로 줍니다.`);
  }
  /* 세금계산서 — 매입내역 줄과 맞추고, 엑셀 줄을 세금계산서마다 한 줄로(합친 세금계산서면 그 줄들이 한 줄) */
  const matched = passthruInvoiceRowsOf(got.round, got.rows, await readInvoices(q.invoices, read.invoice));
  /* 입금 예정일 — 한백이 말한 날이 이긴다(엑셀이 덜 고쳐졌을 수 있다). 엑셀과 다르면 짚는다 */
  const inDate = q.inDate ?? got.inDate;
  const notes = [
    ...got.notes,
    ...matched.notes,
    ...(q.inDate && got.inDate && q.inDate !== got.inDate
      ? [`한백이 말한 입금 예정일(${q.inDate})이 엑셀 총괄 시트의 HB${got.round} 수금일자(${got.inDate})와 다릅니다 — 한백이 말한 날로 지었습니다.`]
      : []),
  ];
  const input: AgitPassthruInput = {
    round: got.round, month: got.month, receive: got.receive, inDate, rows: matched.rows, sheet: q.sheetFile, invoices: matched.invoices,
    attach: q.attach,
  };
  const draft = agitPassthruPostOf(payDate, input);
  const { post, plan } = await getRepository().draftAgitPost({
    payDate, kind: AGIT_PASSTHRU_KIND, body: draft.text, total: draft.total, batches: draft.batches, again: q.again, messageId: null,
    urgent: draft.urgent, passthru: input,
  }, actor);
  return { post, plan, input, read: { ...got, notes }, inDateFrom: q.inDate ? 'said' : got.inDate ? 'sheet' : null };
}
