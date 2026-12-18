/**
 * NICE (나이스인프라) docx template filler.
 */

import JSZip from 'jszip';
import {
  NiceFormData,
  buildNiceSdtMaps,
  buildNiceParagraphReplacements,
  buildNiceTextReplacements,
  buildNiceHeaderTableMap,
  niceRemovedSdtIds,
  NICE_AGREEMENT_IDS,
} from './schema-nice';

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const W14_NS = 'http://schemas.microsoft.com/office/word/2010/wordml';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';

const CHECKED_GLYPH = '\u25A0';
const UNCHECKED_GLYPH = '\u2610';
const CHECKED_FONT = '맑은 고딕';
// 사전현장컨설팅 결과서 등 문서 전체를 맑은 고딕으로 통일 (체크박스 글리프 포함)
const UNCHECKED_FONT = '맑은 고딕';
const FILLED_TEXT_SIZE = '16'; // 8pt in Word half-point units

function getSdtId(sdt: Element): string | null {
  const sdtPrList = sdt.getElementsByTagNameNS(W_NS, 'sdtPr');
  if (sdtPrList.length === 0) return null;
  const ids = sdtPrList[0].getElementsByTagNameNS(W_NS, 'id');
  if (ids.length === 0) return null;
  return ids[0].getAttributeNS(W_NS, 'val');
}

function isCheckboxSdt(sdt: Element): boolean {
  const sdtPrList = sdt.getElementsByTagNameNS(W_NS, 'sdtPr');
  if (sdtPrList.length === 0) return false;
  return sdtPrList[0].getElementsByTagNameNS(W14_NS, 'checkbox').length > 0;
}

function findAncestor(node: Node, localName: string): Element | null {
  let current = node.parentNode;
  while (current) {
    if (current.nodeType === 1 && (current as Element).localName === localName) {
      return current as Element;
    }
    current = current.parentNode;
  }
  return null;
}

function getDirectChild(parent: Element, localName: string): Element | null {
  let child = parent.firstElementChild;
  while (child) {
    if (child.namespaceURI === W_NS && child.localName === localName) return child;
    child = child.nextElementSibling;
  }
  return null;
}

function ensureRunProperties(run: Element): Element {
  const existing = getDirectChild(run, 'rPr');
  if (existing) return existing;

  const rPr = run.ownerDocument!.createElementNS(W_NS, 'w:rPr');
  run.insertBefore(rPr, run.firstChild);
  return rPr;
}

function setRunPropertyValue(rPr: Element, localName: string, value: string): void {
  let prop = getDirectChild(rPr, localName);
  if (!prop) {
    prop = rPr.ownerDocument!.createElementNS(W_NS, `w:${localName}`);
    rPr.appendChild(prop);
  }
  prop.setAttributeNS(W_NS, 'w:val', value);
}

function setFilledTextSize(run: Element): void {
  const rPr = ensureRunProperties(run);
  setRunPropertyValue(rPr, 'sz', FILLED_TEXT_SIZE);
  setRunPropertyValue(rPr, 'szCs', FILLED_TEXT_SIZE);
}

function setFilledTextSizeForText(text: Element): void {
  const run = findAncestor(text, 'r');
  if (run) setFilledTextSize(run);
}

// 본문 흐름에 들어가는 SDT — 주변 문장과 폰트 크기를 맞추기 위해
// 채움 시 8pt(FILLED_TEXT_SIZE) 강제를 건너뛰고 템플릿 크기를 유지한다.
const KEEP_TEMPLATE_SIZE_IDS = new Set<string>(Object.values(NICE_AGREEMENT_IDS)); // 별첨 합의서 단가 줄

function fillTextSdt(sdt: Element, value: string): boolean {
  const keepSize = (() => {
    const id = getSdtId(sdt);
    return id != null && KEEP_TEMPLATE_SIZE_IDS.has(id);
  })();
  const sdtPrList = sdt.getElementsByTagNameNS(W_NS, 'sdtPr');
  if (sdtPrList.length > 0) {
    const showings = sdtPrList[0].getElementsByTagNameNS(W_NS, 'showingPlcHdr');
    while (showings.length > 0) {
      showings[0].parentNode?.removeChild(showings[0]);
    }
  }

  const contents = sdt.getElementsByTagNameNS(W_NS, 'sdtContent');
  if (contents.length === 0) return false;
  const content = contents[0];

  const texts = content.getElementsByTagNameNS(W_NS, 't');
  if (texts.length === 0) return false;

  texts[0].textContent = value;
  texts[0].setAttributeNS(XML_NS, 'xml:space', 'preserve');
  for (let i = 1; i < texts.length; i++) {
    texts[i].textContent = '';
  }

  const runs = content.getElementsByTagNameNS(W_NS, 'r');
  for (let i = 0; i < runs.length; i++) {
    const rpr = ensureRunProperties(runs[i]);
    const tagsToRemove = ['i', 'iCs', 'color', 'u', 'rStyle'];
    for (const tag of tagsToRemove) {
      const elems = rpr.getElementsByTagNameNS(W_NS, tag);
      while (elems.length > 0) {
        elems[0].parentNode?.removeChild(elems[0]);
      }
    }
    if (!keepSize) setFilledTextSize(runs[i]);
  }
  return true;
}

function toggleCheckboxSdt(sdt: Element, checked: boolean): boolean {
  const checkedEls = sdt.getElementsByTagNameNS(W14_NS, 'checked');
  if (checkedEls.length === 0) return false;
  checkedEls[0].setAttributeNS(W14_NS, 'w14:val', checked ? '1' : '0');

  const contents = sdt.getElementsByTagNameNS(W_NS, 'sdtContent');
  if (contents.length === 0) return false;
  const texts = contents[0].getElementsByTagNameNS(W_NS, 't');
  if (texts.length === 0) return false;
  texts[0].textContent = checked ? CHECKED_GLYPH : UNCHECKED_GLYPH;

  const runs = contents[0].getElementsByTagNameNS(W_NS, 'r');
  for (let i = 0; i < runs.length; i++) {
    const rprList = runs[i].getElementsByTagNameNS(W_NS, 'rPr');
    if (rprList.length === 0) continue;
    const fonts = rprList[0].getElementsByTagNameNS(W_NS, 'rFonts');
    const font = checked ? CHECKED_FONT : UNCHECKED_FONT;
    if (fonts.length > 0) {
      const f = fonts[0];
      const themedAttrs = ['asciiTheme', 'hAnsiTheme', 'eastAsiaTheme', 'cstheme'];
      for (const a of themedAttrs) {
        if (f.hasAttributeNS(W_NS, a)) f.removeAttributeNS(W_NS, a);
      }
      f.setAttributeNS(W_NS, 'w:ascii', font);
      f.setAttributeNS(W_NS, 'w:eastAsia', font);
      f.setAttributeNS(W_NS, 'w:hAnsi', font);
      f.setAttributeNS(W_NS, 'w:hint', 'eastAsia');
    }
  }
  return true;
}

function collectText(node: Element): string {
  const texts = node.getElementsByTagNameNS(W_NS, 't');
  let result = '';
  for (let i = 0; i < texts.length; i++) {
    result += texts[i].textContent || '';
  }
  return result;
}

function findRunProperties(node: Element): Element | null {
  const rPrs = node.getElementsByTagNameNS(W_NS, 'rPr');
  return rPrs.length > 0 ? rPrs[0] : null;
}

function appendTextRun(doc: Document, para: Element, value: string, styleSource: Element): void {
  const run = doc.createElementNS(W_NS, 'w:r');
  const rPr = findRunProperties(styleSource);
  if (rPr) run.appendChild(rPr.cloneNode(true));
  setFilledTextSize(run);

  const tElem = doc.createElementNS(W_NS, 'w:t');
  tElem.setAttributeNS(XML_NS, 'xml:space', 'preserve');
  tElem.textContent = value;
  run.appendChild(tElem);
  para.appendChild(run);
}

function setParagraphText(para: Element, value: string): void {
  const texts = para.getElementsByTagNameNS(W_NS, 't');
  if (texts.length === 0) {
    const runs = para.getElementsByTagNameNS(W_NS, 'r');
    if (runs.length === 0) return;
    appendTextRun(para.ownerDocument!, para, value, para);
    return;
  }
  texts[0].textContent = value;
  texts[0].setAttributeNS(XML_NS, 'xml:space', 'preserve');
  setFilledTextSizeForText(texts[0]);
  for (let i = 1; i < texts.length; i++) {
    texts[i].textContent = '';
  }
}

function fillEmptyCell(doc: Document, cell: Element, value: string): boolean {
  const paras = cell.getElementsByTagNameNS(W_NS, 'p');
  if (paras.length === 0) return false;
  const para = paras[0];
  const texts = para.getElementsByTagNameNS(W_NS, 't');
  if (texts.length > 0) {
    texts[0].textContent = value;
    texts[0].setAttributeNS(XML_NS, 'xml:space', 'preserve');
    setFilledTextSizeForText(texts[0]);
    for (let i = 1; i < texts.length; i++) {
      texts[i].textContent = '';
    }
    return true;
  }
  appendTextRun(doc, para, value, cell);
  return true;
}

function fillHeaderTable(doc: Document, labelMap: Record<string, string>): number {
  let filled = 0;
  const tables = doc.getElementsByTagNameNS(W_NS, 'tbl');
  if (tables.length === 0) return 0;

  const table = tables[0];
  const rows = table.getElementsByTagNameNS(W_NS, 'tr');

  for (let r = 0; r < rows.length; r++) {
    const cells = rows[r].getElementsByTagNameNS(W_NS, 'tc');
    for (let c = 0; c < cells.length - 1; c++) {
      const labelText = collectText(cells[c]).trim();
      if (labelText in labelMap) {
        const valueCell = cells[c + 1];
        const existing = collectText(valueCell).trim();
        if (existing) continue;
        if (fillEmptyCell(doc, valueCell, labelMap[labelText])) filled++;
      }
    }
  }
  return filled;
}

/**
 * Drop <w:lock> from every content control so the recipient can retype a field
 * in Word (템플릿의 완속충전기 수량 SDT가 contentLocked 상태로 들어 있다).
 */
function unlockSdts(doc: Document): void {
  const locks = doc.getElementsByTagNameNS(W_NS, 'lock');
  for (let i = locks.length - 1; i >= 0; i--) {
    locks[i].parentNode?.removeChild(locks[i]);
  }
}

/**
 * Drop any document-level protection (읽기 전용 / 쓰기 보호) from settings.xml
 * so the filled contract stays editable in Word.
 */
async function unlockDocument(zip: JSZip): Promise<void> {
  const settingsFile = zip.file('word/settings.xml');
  if (!settingsFile) return;
  const xml = await settingsFile.async('string');

  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) return;

  let changed = false;
  for (const tag of ['documentProtection', 'writeProtection']) {
    const elems = doc.getElementsByTagNameNS(W_NS, tag);
    for (let i = elems.length - 1; i >= 0; i--) {
      elems[i].parentNode?.removeChild(elems[i]);
      changed = true;
    }
  }
  if (!changed) return;

  zip.file('word/settings.xml', new XMLSerializer().serializeToString(doc));
}

export interface FillResult {
  blob: Blob;
  filledSdtText: number;
  filledSdtCheckbox: number;
  filledTextReplace: number;
  filledHeaderCells: number;
  totalSdt: number;
  unmatchedIds: string[];
}

export async function fillNiceTemplate(form: NiceFormData): Promise<FillResult> {
  // 사업구분에 따라 보조금/자체투자 문서 선택 (필드는 동일)
  // 자체투자본은 표지 우상단 '26년 기후부 스마트형 배지가 제거된 버전
  const templatePath =
    form.businessType === 'invest'
      ? '/nice/template_invest.docx'
      : '/nice/template.docx';
  const response = await fetch(templatePath);
  if (!response.ok) {
    throw new Error(`템플릿 파일을 불러올 수 없습니다 (${response.status})`);
  }
  const buffer = await response.arrayBuffer();

  const zip = await JSZip.loadAsync(buffer);
  const documentFile = zip.file('word/document.xml');
  if (!documentFile) throw new Error('템플릿에서 document.xml을 찾을 수 없습니다');
  const documentXml = await documentFile.async('string');

  const parser = new DOMParser();
  const doc = parser.parseFromString(documentXml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error('XML 파싱 실패');
  }

  const { text: textMap, checkbox: cbMap } = buildNiceSdtMaps(form);
  // 합의서에서 걷을 줄 — 프로모션 7년의 ②, 고정요금제의 ② · 공시요금 줄
  const removedIds = niceRemovedSdtIds(form);

  const sdts = doc.getElementsByTagNameNS(W_NS, 'sdt');
  let sdtTextFilled = 0;
  let sdtCbFilled = 0;
  const seenIds = new Set<string>();
  const paragraphsToRemove: Element[] = [];

  for (let i = 0; i < sdts.length; i++) {
    const sdt = sdts[i];
    const sdtId = getSdtId(sdt);
    if (!sdtId) continue;
    seenIds.add(sdtId);

    if (isCheckboxSdt(sdt)) {
      if (sdtId in cbMap && toggleCheckboxSdt(sdt, cbMap[sdtId])) sdtCbFilled++;
    } else {
      if (removedIds.has(sdtId)) {
        const paragraph = findAncestor(sdt, 'p');
        if (paragraph) paragraphsToRemove.push(paragraph);
        sdtTextFilled++;
      } else if (sdtId in textMap && fillTextSdt(sdt, textMap[sdtId])) {
        sdtTextFilled++;
      }
    }
  }

  for (const paragraph of paragraphsToRemove) {
    paragraph.parentNode?.removeChild(paragraph);
  }

  const allMapped = [...Object.keys(textMap), ...Object.keys(cbMap), ...removedIds];
  const unmatchedIds = allMapped.filter((id) => !seenIds.has(id));
  // 합의서 단가 줄은 고객과 맺는 조건이다 — 칸 하나라도 못 찾으면(낡은 틀) 다른 요금제 문구가 남으니 만들지 않는다
  const missingAgreement = Object.values(NICE_AGREEMENT_IDS).filter((id) => !seenIds.has(id));
  if (missingAgreement.length > 0) {
    throw new Error('합의서 칸을 찾지 못했습니다 — 화면을 새로고침한 뒤 다시 만들어 주세요');
  }

  const headerMap = buildNiceHeaderTableMap(form);
  const filledHeaderCells = fillHeaderTable(doc, headerMap);

  // 계약행 수량·계약금액은 SDT(900000041/042)로,
  // 제3조 계약기간·설치위치·별첨합의서 단가 줄은 SDT(900000048/043/049~052)로 채워짐.
  let textReplaceFilled = 0;

  // Paragraph-level replacements (multi-run)
  const paraRepls = buildNiceParagraphReplacements(form);
  const paras = doc.getElementsByTagNameNS(W_NS, 'p');
  for (let i = 0; i < paras.length; i++) {
    const combined = collectText(paras[i]);
    for (const r of paraRepls) {
      if (combined === r.find) {
        setParagraphText(paras[i], r.replace);
        textReplaceFilled++;
        break;
      }
    }
  }

  // Single-<w:t> replacements
  const textRepls = buildNiceTextReplacements(form);
  const allTexts = doc.getElementsByTagNameNS(W_NS, 't');
  for (let i = 0; i < allTexts.length; i++) {
    const t = allTexts[i];
    const content = t.textContent || '';
    for (const r of textRepls) {
      if (content === r.find) {
        t.textContent = r.replace;
        setFilledTextSizeForText(t);
        textReplaceFilled++;
        break;
      }
    }
  }

  unlockSdts(doc);

  const serializer = new XMLSerializer();
  const newXml = serializer.serializeToString(doc);
  zip.file('word/document.xml', newXml);

  await unlockDocument(zip);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    compression: 'DEFLATE',
  });

  return {
    blob,
    filledSdtText: sdtTextFilled,
    filledSdtCheckbox: sdtCbFilled,
    filledTextReplace: textReplaceFilled,
    filledHeaderCells,
    totalSdt: sdts.length,
    unmatchedIds,
  };
}
