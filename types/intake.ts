// 분류 카테고리 (HANDOFF.md §4)
export type FileCategory =
  | '계약서'
  /* 나이스인프라가 따로 받는 워드 판 — 판독을 타지 않고 확장자·운영사로만 온다(doc-category-map wordCategory) */
  | '계약서 초안'
  | '합의서'
  | '직인사용 동의서'
  | '전기차충전시설 설치신청서'
  | '개인정보 동의서'
  | '사전현장컨설팅 결과서'
  | '사진대지'
  | '입주자대표회의 회의록'
  | '관리단 회의록'
  | '한전 전기요금 청구서'
  | '건축물대장'
  | 'K-apt 스크린샷'
  | '사업자등록증'
  | '고유번호증'
  | '실사보고서'
  | '기설치 충전기 설치이력'
  | '기설치 증빙자료'
  | '별지2 사전체크리스트'
  | '설치승인서'
  /* 건물 쪽이 내주는 설치 승낙 — 운영사가 내주는 「설치승인서」와 한 글자 차이다 */
  | '설치승낙서'
  | '견적서'
  | '기타';

// 노션 select 옵션 (HANDOFF.md §6)
export type CPOName =
  | '플러그링크'
  | '대영채비'
  | '신세계아이앤씨'
  | '에버온'
  | '파킹클라우드'
  | '한화솔루션'
  | 'LG U+'
  | '현대엔지니어링'
  | '한솔엠에스'
  | 'SK일렉링크'
  | '나이스인프라';

export type SojaejiName =
  | '서울' | '경기' | '강원' | '인천' | '경북' | '대구' | '경남'
  | '울산' | '부산' | '광주' | '전남' | '전북' | '대전' | '세종'
  | '충남' | '충북' | '제주';

export type BuildingType = '공동주택' | '상업시설';

export type PowerInlet =
  | '모자분리 + 한전수전'
  | '한전수전'
  | '모자분리';

export type BusinessType = '환경부' | '자체투자';

// Claude가 반환하는 각 파일의 분류 결과
export interface ClassifiedFileInfo {
  originalName: string;
  category: FileCategory;
  date: string; // YYYYMMDD
  pages?: number[]; // 통합 PDF 분할용 페이지 번호 (1-based)
  /**
   * 문서에 적힌 제목 — ★「기타」가 무슨 서류인지 말하는 유일한 자리다★ (2026-08-31).
   * 스무 카테고리는 이름이 곧 내용이지만 기타는 「그 스무 개가 아니다」는 말뿐이고,
   * 통합 PDF 에서 잘려 나온 조각은 원본 파일명도 없다. 판독기가 이미 문서를 읽고
   * 있으므로 제목을 같이 받아 파일명에 싣는다(buildStandardName).
   * 판독이 실패했거나 이름 규칙만으로 분류된 파일에는 없다.
   */
  title?: string | null;
  /**
   * 건축물대장에 인쇄된 용도 — 「열람용」 · 「발급용」 · null(안 보임).
   * ★열람용은 운영사·환경부에 못 낸다★ (한백 2026-09-04) — 접수에서 짚어 준다.
   * title 과 같은 성격이다: 판정이 아니라 표제부에 찍힌 글자를 옮긴 것.
   */
  stamp?: string | null;
}

/**
 * 접수 · PDF 분류가 파일을 다루다 생긴 일 — 못 읽은 파일 · 앞 서류에 붙인 쪽 · 떼지 못한 서류 (2026-12-03).
 * 화면은 message 를 그대로 띄우고, file · category 로 그 서류 칸을 찾아 데려간다(lib/intake-auto).
 */
export interface FileNote {
  message: string;
  /** 원본 파일 이름(ZIP 안 이름) */
  file?: string;
  /** 이 말이 가리키는 서류 종류 — 있으면 그 칸이다(없으면 그 파일이 앉은 첫 칸) */
  category?: FileCategory;
}

// Claude가 반환하는 전체 추출 결과
export interface ExtractedMetadata {
  현장명: string;
  주소: string | null;
  우편번호: string | null;
  CPO: CPOName[];
  계약대수: number | null;
  계약기간: string | null;
  총주차면수: number | null;
  건축물유형: BuildingType | null;
  전력인입: PowerInlet | null;
  소재지: SojaejiName | null;
  사업구분: BusinessType | null;
  현장담당자: string | null;
  /** 사업자등록증·고유번호증의 대표자 성명 — 옛 판독 결과에는 없다 */
  대표자?: string | null;
  현장연락처: string | null;
  현장이메일: string | null;
  설치위치: string | null;
  비고: string | null;
  files: ClassifiedFileInfo[];
  confidence: Record<string, number>;
}

// 표준 네이밍이 적용된 최종 파일 정보
export interface ClassifiedFile {
  originalName: string;
  category: FileCategory;
  date: string;
  standardName: string; // {현장명}_{카테고리}_{날짜}.pdf
  hash: string;         // SHA256 hex
}

// POST /api/intake 성공 응답
export interface IntakeSuccessResponse {
  success: true;
  intakeId: string;           // HBPI-XXXX
  notionUrl: string;
  classifiedFiles: ClassifiedFile[];
  warnings: string[];
}

// POST /api/intake 실패 응답
export interface IntakeErrorResponse {
  success: false;
  error: string;
  code: string;
}

export type IntakeResponse = IntakeSuccessResponse | IntakeErrorResponse;

export type IntakeProgressPhase =
  | 'extracting'
  | 'classifying'
  | 'splitting'
  | 'notion'
  | 'attaching';

export interface IntakeProgressEvent {
  phase: IntakeProgressPhase;
  message: string;
  fileCount?: number;
  totalFiles?: number;
  current?: number;
  total?: number;
  fileName?: string;
}

export interface IntakeDoneEvent {
  phase: 'done';
  data: IntakeSuccessResponse;
}

export interface IntakeStreamErrorEvent {
  phase: 'error';
  error: string;
  code: string;
}

export type IntakeStreamEvent =
  | IntakeProgressEvent
  | IntakeDoneEvent
  | IntakeStreamErrorEvent;
