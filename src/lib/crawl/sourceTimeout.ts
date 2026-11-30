// ================================
// 수집처 한 곳에 주는 시간 (순수 함수)
// ================================

/**
 * 2026-11-30 고양영상미디어센터: screenshotOcr(Playwright 렌더 → 이미지 받기 → GPT OCR)가 공통 30초에 걸려
 * 11/8·9·20·21·22·29에 "소스 타임아웃 (30s)"으로 실패했다. 최근 30일 실측(crawl_runs finished-started):
 *   screenshotOcr(고양) 성공 22회 중앙값 25.9초 · 최대 29.7초, 실패 8회 전부 30.0초
 *   boardImageOcr        성공 28회 중앙값 11.6초 · 최대 22.5초
 * 성공 실행도 한도에 붙어 있었다 — 늘 30초 직전에서 끝나다가 조금만 느리면 넘쳤다.
 * 페이지 이동 한도만 30초(page.goto)이고 그 뒤 2초 대기 · 이미지 요청(장당 15초) · GPT 응답이 더해지므로
 * 30초는 구조적으로 모자란다. OCR 계열은 120초로 둔다(최악 단계 합 ≈ 30 + 2 + 15×2 + GPT).
 *
 * dtryx는 동시성 1 + 요청 지연으로 7일 × 영화 수를 순차 조회해 300초를 쓴다(#176 이후).
 */
export const DEFAULT_SOURCE_TIMEOUT_MS = 30_000
export const OCR_SOURCE_TIMEOUT_MS = 120_000
export const DTRYX_SOURCE_TIMEOUT_MS = 300_000

const OCR_PARSERS = new Set(['screenshotOcr', 'boardImageOcr'])

export function sourceTimeoutMs(parser: string): number {
  if (parser === 'dtryxReservationApi') return DTRYX_SOURCE_TIMEOUT_MS
  if (OCR_PARSERS.has(parser)) return OCR_SOURCE_TIMEOUT_MS
  return DEFAULT_SOURCE_TIMEOUT_MS
}
