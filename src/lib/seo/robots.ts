import { MetadataRoute } from 'next'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { getIndexableMovies } from '@/lib/seo/getIndexableMovies'
import { getReopenedMovies } from '@/lib/seo/getReopenedMovies'

/*
 * robots.txt 내용. 2026-12 다음(카카오) 웹마스터도구 소유권 인증 때문에 app/robots.ts(MetadataRoute)에서
 * app/robots.txt/route.ts(텍스트 응답)로 옮겼다 — Next의 Robots 객체는 `#`로 시작하는 줄을 넣을 수 없는데,
 * 다음은 HTML 파일·메타 태그가 아니라 robots.txt 하단의 `#DaumWebMasterTool:…` 줄로만 인증한다.
 * 규칙은 그대로 이 객체로 만들고, 직렬화(serializeRobotsTxt)와 인증 줄 덧붙이기만 새로 한다.
 */

// movie sitemap은 generateSitemaps로 페이지네이션된다(/movie/sitemap/0.xml, 1.xml, …).
// 정적 robots.txt에 0.xml만 하드코딩돼 있어 페이지가 늘면 뒤쪽 sitemap이 검색엔진에
// 발견되지 않았다 — 영화 상세 상당수가 미색인. movie 수를 조회해 모든 페이지를 나열한다.
// sitemap <loc>와 동일하게 raw 한글 도메인은 피하고 퓨니코드 사용.
// (sitemap.ts / next.config.ts와 같은 이유 — 네이버 서치어드바이저 형식 거부 방지)
const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.xn--hq1bv8o5phw2d7wt.com'
const PAGE_SIZE = 1000

export async function buildRobots(): Promise<MetadataRoute.Robots> {
  // 영화 사이트맵과 같은 목록(상영 있는 영화 + 다시 연 영화)으로 페이지 수를 센다 — movie/sitemap.ts
  const movies = await getIndexableMovies(createSupabaseServerClient())
    .then(async (upcoming) => [...upcoming, ...(await getReopenedMovies(upcoming).catch(() => []))])
    .catch(() => [])
  const pageCount = Math.max(1, Math.ceil(movies.length / PAGE_SIZE))
  const movieSitemaps = Array.from(
    { length: pageCount },
    (_, i) => `${BASE_URL}/movie/sitemap/${i}.xml`,
  )

  // /design-system은 내부 문서라 색인 대상이 아니다(각 페이지 metadata에도 noindex).
  const disallow = ['/admin', '/api/', '/dev/', '/design-system']

  return {
    rules: [
      { userAgent: '*', allow: '/', disallow },
      /* 답변형 AI 크롤러를 명시적으로 허용한다. `*` 규칙으로도 통과하지만,
         일부 크롤러는 자기 이름의 규칙이 있는지부터 보고 없으면 보수적으로 굴며
         WAF·CDN 쪽에서 UA 기준으로 막히는 사고도 흔하다. 의도를 문서로 남기는 의미도 있다.
         (OAI-SearchBot/ChatGPT-User=ChatGPT 검색·인용, Claude-SearchBot/Claude-User=Claude 검색·인용)
         Google-Extended·Applebot-Extended는 크롤러가 아니라 "학습에 써도 되나"를 묻는 표식이라
         여기 둬도 트래픽이 늘지 않는다. */
      {
        userAgent: [
          'OAI-SearchBot',
          'ChatGPT-User',
          'PerplexityBot',
          'Perplexity-User',
          'Claude-User',
          'Claude-SearchBot',
          'Google-Extended',
          'Applebot-Extended',
          'Bingbot',
        ],
        allow: '/',
        disallow,
      },
      /* 학습 전용 크롤러는 막는다(2026-09). 답변에 이 사이트를 인용하는 경로는 위 검색용 봇이
         따로 맡고, 이쪽은 사이트 전체를 훑어 가기만 한다. 영화·감독 상세가 수천 쪽이라 한 번
         훑을 때마다 캐시가 식은 페이지를 다시 그리게 되고, 그게 Vercel CPU로 나간다.
         robots.txt를 따르는 봇에만 통한다 — 무시하는 봇은 Vercel Firewall에서 막아야 한다. */
      {
        /* Amazonbot(2026-12 추가): 한국어 검색 유입이 없고 Alexa·AI 학습용이다. 한 주에 상세 재렌더 534건 —
           영화·극장 상세 ISR 쓰기의 약 4%였다. */
        userAgent: ['GPTBot', 'ClaudeBot', 'CCBot', 'Bytespider', 'meta-externalagent', 'Amazonbot'],
        disallow: '/',
      },
      /* SEO 분석 도구 크롤러도 막는다(2026-12). 검색 노출·인용과 무관하게 타사 백링크 지표를
         만들려고 긴 꼬리의 상세 페이지를 훑는다 — 2026-12 한 주에 semrush·ahrefs만 상세 재렌더
         (캐시 MISS·STALE) 약 1,100건을 일으켰고, 재렌더는 Active CPU와 ISR 쓰기로 나간다.
         같은 부류(Moz · Majestic · Serpstat · SE Ranking · MegaIndex 등)도 함께 둔다 — 실측에 아직 안
         보이지만 robots.txt를 지키는 봇이라 미리 막아 두면 비용 없이 끝난다.
         자체 사이트 감사 도구(Ahrefs Webmaster Tools 등)를 쓰게 되면 그 봇 이름만 여기서 뺀다. */
      {
        userAgent: [
          'SemrushBot', 'SiteAuditBot', 'SplitSignalBot',
          'AhrefsBot', 'AhrefsSiteAudit',
          'rogerbot', 'DotBot',
          'MJ12bot',
          // SE Ranking 백링크 봇의 토큰은 SERankingBacklinksBot이다 — SeRankingBot만 적었을 땐
          // 일치하지 않아 2026-12 한 주에 1,164건(상세 재렌더 561건)이 그대로 들어왔다.
          'DataForSeoBot', 'serpstatbot', 'SeRankingBot', 'SERankingBacklinksBot', 'BLEXBot', 'Barkrowler',
          'MegaIndex.ru', 'linkdexbot', 'SEOkicks',
        ],
        disallow: '/',
      },
    ],
    sitemap: [`${BASE_URL}/sitemap.xml`, ...movieSitemaps],
  }
}

/**
 * 다음 웹마스터도구 소유권 인증 줄. 비밀이 아니다 — robots.txt에 공개로 걸어야 인증되는 값이다.
 * 2026-12-14 발급. 사이트 주소를 한글이 아니라 퓨니코드(https://www.xn--hq1bv8o5phw2d7wt.com)로 등록해야
 * 인증된다 — 한글 주소로 받은 PIN은 "서버에 접근이 가능해야 합니다"로 실패했다. 다시 발급받으면 이 값을 바꾼다.
 * 지우면 다음 웹마스터도구 인증이 풀린다.
 * 다음 검색 결과는 카카오톡 `#` 검색에도 쓰인다.
 */
export const DAUM_WEBMASTER_TOOL_LINE =
  '#DaumWebMasterTool:0a51ba57d0c1211e0eccbdcae9e97ab8bc74d1d80435369e0840ec41707bfe80:1A5u7eMXIdHic+ydal5Maw=='

const toArray = <T,>(value: T | T[] | undefined): T[] => (value === undefined ? [] : Array.isArray(value) ? value : [value])

/**
 * Robots 객체 → robots.txt 본문. Next 내장 직렬화(resolveRobots)와 같은 꼴로 쓴다 —
 * 그 함수는 공개 API가 아니라 내부 경로라 가져다 쓰지 않는다.
 * extraLines는 맨 아래(사이트맵 뒤)에 붙인다. 다음 웹마스터도구가 "하단에 기입"을 요구한다.
 */
export function serializeRobotsTxt(robots: MetadataRoute.Robots, extraLines: string[] = []): string {
  let content = ''
  for (const rule of toArray(robots.rules)) {
    for (const agent of toArray(rule.userAgent ?? '*')) content += `User-Agent: ${agent}\n`
    for (const item of toArray(rule.allow)) content += `Allow: ${item}\n`
    for (const item of toArray(rule.disallow)) content += `Disallow: ${item}\n`
    if (rule.crawlDelay) content += `Crawl-delay: ${rule.crawlDelay}\n`
    content += '\n'
  }
  if (robots.host) content += `Host: ${robots.host}\n`
  for (const item of toArray(robots.sitemap)) content += `Sitemap: ${item}\n`
  if (extraLines.length > 0) content += `\n${extraLines.join('\n')}\n`
  return content
}
