/**
 * 시공 서류 배지의 분모 — ★화면이 실제로 그리는 것만 센다★ (2026-09-08 검증).
 *
 * 전에는 PROCESS_DOCS 전체에서 조건(only)만 걸러 셌다. 그런데 화면이 그리는 것은
 * 그보다 좁다:
 *   ① 옛 「준공서류」(completion) 칸은 ★이미 올린 현장에만★ 그려진다
 *   ② 그 사업구분이 안 지나는 칸의 상자는 아예 안 그려진다(연동의 발주 상자)
 *
 * 그래서 아무도 안 쓴 옛 칸 하나 때문에 프로덕션 159건 전부가 N/N 에 못 닿았다
 * (실측 2026-09-08: completion 을 쓴 현장 0건). 세는 곳과 그리는 곳을 한 함수로 묶어
 * (shownProcessDocs) 다시 갈리지 않게 했다.
 */
import { describe, expect, it } from 'vitest';
import { docSlotKept, groupsByStatus, shownProcessDocs } from '@/components/project/construction/milestones';
import type { GateContext } from '@/lib/process';
import type { ProjectDetail } from '@/types/project';

const P = (o: Record<string, unknown> = {}) =>
  ({ docs: [], status: '준공서류 접수/검토', ...o }) as unknown as ProjectDetail['process'];
const ctxOf = (bizType: '환경부' | '자체투자' | '기설치 연동'): GateContext =>
  ({ subsidized: bizType === '환경부', powerType: '모자분리', bizType, cpo: '플러그링크' });
const keys = (p: ReturnType<typeof P>, b: Parameters<typeof ctxOf>[0]) =>
  shownProcessDocs(p, ctxOf(b)).map((d) => d.key);

describe('배지 분모는 화면이 그리는 서류다', () => {
  it('★옛 「준공서류」 칸은 안 센다★ — 안 그려지는 칸이라 N/N 에 못 닿게 만들었다', () => {
    expect(keys(P(), '환경부')).not.toContain('completion');
  });

  it('그 칸을 실제로 쓴 현장은 다시 센다 — 파일이 화면에서 사라지면 안 된다', () => {
    const legacy = P({ docs: [{ kind: 'completion', status: 'uploaded', files: [{}] }] });
    expect(keys(legacy, '환경부')).toContain('completion');
    /* 옛 칸 하나만큼 늘어난다 */
    expect(keys(legacy, '환경부').length).toBe(keys(P(), '환경부').length + 1);
  });

  it('기설치 연동은 안 지나는 칸의 서류를 안 센다 — 올릴 자리가 없는 것들이다', () => {
    const link = keys(P(), '기설치 연동');
    expect(link).not.toContain('orderQuote');       // 견적서 — 발주 상자
    expect(link).not.toContain('installNotice');    // 충전시설 설치 신고서 — 발주 상자
    /* 표준 흐름은 그대로 센다 */
    expect(keys(P(), '환경부')).toContain('installNotice');
  });

  it('★발주 견적서(일렉링크_공사원가조사서)는 SK 현장에만 — 다른 현장은 이미 올렸을 때만 남는다★', () => {
    const sk = shownProcessDocs(P(), { ...ctxOf('환경부'), cpo: 'SK일렉링크' }).map((d) => d.key);
    expect(sk).toContain('orderQuote');
    expect(keys(P(), '환경부')).not.toContain('orderQuote');
    expect(keys(P({ docs: [{ kind: 'orderQuote', status: 'uploaded', files: [{}] }] }), '환경부')).toContain('orderQuote');
  });

  it('★통신확인(플러그링크_deviceid 파일)은 플러그링크 현장에만 — 다른 현장은 이미 올렸을 때만★', () => {
    expect(keys(P(), '환경부')).toContain('comm'); // ctxOf 의 운영사가 플러그링크다
    const nice = { ...ctxOf('환경부'), cpo: '나이스인프라' as const };
    expect(shownProcessDocs(P(), nice).map((d) => d.key)).not.toContain('comm');
    expect(shownProcessDocs(P({ docs: [{ kind: 'comm', status: 'uploaded', files: [{}] }] }), nice).map((d) => d.key)).toContain('comm');
  });

  it('★설치완료보고서 칸은 걷었다 — 이미 올린 현장에만 남는다★', () => {
    expect(keys(P(), '환경부')).not.toContain('installReport');
    expect(keys(P({ docs: [{ kind: 'installReport', status: 'uploaded', files: [{}] }] }), '환경부')).toContain('installReport');
  });

  it('「(환경부)」 준공서류 둘도 사업구분을 따른다 — doc-rules 의 조건이 여기까지 온다', () => {
    expect(keys(P(), '환경부')).toContain('completeConfirm');
    expect(keys(P(), '자체투자')).not.toContain('completeConfirm');
    expect(keys(P(), '자체투자')).not.toContain('costSurvey');
  });

  it('★견적서 (SK) 칸은 걷었다 (2026-12-05) — 이미 올린 SK 현장에만 남는다★', () => {
    const SK = { ...ctxOf('환경부'), cpo: 'SK일렉링크' as const };
    expect(shownProcessDocs(P(), SK).map((d) => d.key)).not.toContain('skQuote');
    const had = P({ docs: [{ kind: 'skQuote', status: 'uploaded', files: [{}] }], notifySkippedAt: '2026-10-13' });
    expect(shownProcessDocs(had, SK).map((d) => d.key)).toContain('skQuote');
    /* 「대상 아님」을 골라도 남는다 — 행위신고 상자 밖의 따로 선 구역이다 */
    const own = groupsByStatus(had, SK)['행위신고']?.find((g) => g.docs?.includes('skQuote'));
    expect(own?.need).toBeUndefined();
  });

  it('★반려된 칸은 걷은 칸이어도 남는다 — 파일이 없는 보완요청도 칸 · 사유 · 다시 올릴 자리가 있어야 한다★', () => {
    const SK = { ...ctxOf('환경부'), cpo: 'SK일렉링크' as const };
    const NICE = { ...ctxOf('환경부'), cpo: '나이스인프라' as const };
    const rejected = (kind: string, files: unknown[] = []) => ({ kind, status: 'rejected', files, rejectReason: '다시 올려주세요' });
    /* 걷은 칸 다섯이 같은 판정(docSlotKept)을 쓴다 */
    expect(shownProcessDocs(P({ docs: [rejected('skQuote')] }), SK).map((d) => d.key)).toContain('skQuote');
    expect(shownProcessDocs(P({ docs: [rejected('orderQuote')] }), NICE).map((d) => d.key)).toContain('orderQuote');
    expect(shownProcessDocs(P({ docs: [rejected('installReport')] }), SK).map((d) => d.key)).toContain('installReport');
    expect(shownProcessDocs(P({ docs: [rejected('comm')] }), NICE).map((d) => d.key)).toContain('comm');
    expect(shownProcessDocs(P({ docs: [rejected('completion')] }), SK).map((d) => d.key)).toContain('completion');
    /* 반려된 skQuote 의 구역은 행위신고 상자 밖에서 그대로 선다 */
    const own = groupsByStatus(P({ docs: [rejected('skQuote')], notifySkippedAt: '2026-10-13' }), SK)['행위신고']
      ?.find((g) => g.docs?.includes('skQuote'));
    expect(own).toBeDefined();
    /* 파일도 반려도 없는 빈 칸(미제출)은 여전히 걷힌다 */
    expect(shownProcessDocs(P({ docs: [{ kind: 'skQuote', status: 'none', files: [] }] }), SK).map((d) => d.key)).not.toContain('skQuote');
    expect(docSlotKept(undefined)).toBe(false);
    expect(docSlotKept({ files: [{}], status: 'uploaded' })).toBe(true);
    expect(docSlotKept({ files: [], status: 'rejected' })).toBe(true);
  });

  it('분모가 사업구분마다 다르다 — 연동이 가장 좁다', () => {
    const n = (b: Parameters<typeof ctxOf>[0]) => keys(P(), b).length;
    expect(n('환경부')).toBeGreaterThan(n('자체투자'));
    expect(n('자체투자')).toBeGreaterThan(n('기설치 연동'));
  });
});
