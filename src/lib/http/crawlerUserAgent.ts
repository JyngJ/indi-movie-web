/**
 * User-Agent로 크롤러를 가르는 순수 함수들.
 *
 * 미들웨어(proxy)로 일괄 차단하지 않는 이유: 미들웨어는 걸린 경로의 모든 요청마다 실행돼
 * 그 자체가 Vercel 호출·CPU를 쓴다. 비용이 나는 지점(OG 카드 렌더, 분석 비콘)에서만 가른다.
 * UA는 위조할 수 있으므로 보안 경계로 쓰지 않는다 — 비용을 줄이는 용도로만 쓴다.
 */

/**
 * OG 카드를 그려 줄 이유가 없는 봇.
 *
 * 2026-12 실측(12/7~13 한 주): `/api/og` 요청 2,183건 중 1,981건이 `meta-webindexer`였고
 * 전부 URL마다 처음 그리는 카드(MISS)였다. 카드 한 장이 satori 렌더로 수백 ms CPU를 쓴다.
 * 이 봇은 robots.txt의 `Disallow: /api/`를 og:image 수집에는 적용하지 않았다.
 *
 * 링크 미리보기를 만드는 봇(kakaotalk-scrap · facebookexternalhit · Twitterbot · Discordbot ·
 * Slackbot · TelegramBot · LinkedInBot · WhatsApp)과 검색엔진은 여기에 넣지 않는다 — 공유 미리보기와
 * 검색 결과 썸네일이 깨진다.
 */
const OG_SKIP_PATTERN = new RegExp(
  [
    'meta-webindexer',
    // SEO 분석 도구 — robots.ts의 같은 그룹과 맞춘다
    'semrushbot', 'siteauditbot', 'splitsignalbot', 'ahrefsbot', 'ahrefssiteaudit', 'rogerbot',
    'dotbot', 'mj12bot', 'dataforseobot', 'serpstatbot', 'seranking', 'blexbot', 'barkrowler',
    'megaindex', 'linkdexbot', 'seokicks',
    // 학습 전용 크롤러
    'bytespider', 'gptbot', 'claudebot', 'ccbot',
  ].join('|'),
  'i',
)

export function shouldSkipOgCard(userAgent: string | null | undefined): boolean {
  if (!userAgent) return false
  return OG_SKIP_PATTERN.test(userAgent)
}

/**
 * 자바스크립트를 실행하는 크롤러(렌더링 봇)로 보이는가.
 *
 * Vercel Web Analytics는 봇 비콘을 202로 받고 집계에서 버린다. 그래도 요청 자체는 CDN 요청
 * 한도에 잡힌다 — 2026-12 한 주에 사람 비콘 4,086건 옆에 봇 비콘 약 5,500건(meta-webindexer ·
 * Yeti · Googlebot …)이 함께 들어왔다.
 *
 * `bot` 한 단어로 거르지 않는다 — 휴대폰 제조사 'CUBOT'처럼 사람 UA에도 들어간다.
 */
const CRAWLER_PATTERN = new RegExp(
  [
    'googlebot', 'google-inspectiontool', 'storebot-google', 'mediapartners-google', 'adsbot-google',
    'google-read-aloud', 'googleother', 'bingbot', 'bingpreview', 'yeti', 'daum', 'applebot',
    'yandex', 'baiduspider', 'duckduckbot', 'meta-webindexer', 'meta-externalagent',
    'meta-externalads', 'facebookexternalhit', 'semrushbot', 'siteauditbot', 'ahrefsbot',
    'ahrefssiteaudit', 'rogerbot', 'serpstatbot', 'petalbot', 'mj12bot', 'dotbot', 'gptbot', 'oai-searchbot', 'claudebot', 'claude-searchbot',
    'perplexitybot', 'bytespider', 'amazonbot', 'ccbot', 'headlesschrome', 'chrome-lighthouse',
  ].join('|'),
  'i',
)

export function isLikelyCrawler(userAgent: string | null | undefined): boolean {
  if (!userAgent) return false
  return CRAWLER_PATTERN.test(userAgent)
}
