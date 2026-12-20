import type { MetadataRoute } from 'next'
import { describe, expect, it, vi } from 'vitest'
// 직렬화가 예전 app/robots.ts(Next 내장 직렬화)와 같은 글자를 내는지 대조하는 용도로만 쓴다 — 앱 코드는 이 내부 경로에 기대지 않는다
import { resolveRobots } from 'next/dist/build/webpack/loaders/metadata/resolve-route-data'

vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: () => ({}) }))
vi.mock('@/lib/seo/getIndexableMovies', () => ({ getIndexableMovies: async () => [] }))
vi.mock('@/lib/seo/getReopenedMovies', () => ({ getReopenedMovies: async () => [] }))

const { buildRobots, DAUM_WEBMASTER_TOOL_LINE, serializeRobotsTxt } = await import('./robots')

const sample: MetadataRoute.Robots = {
  rules: [
    { userAgent: '*', allow: '/', disallow: ['/admin', '/api/'] },
    { userAgent: ['GPTBot', 'ClaudeBot'], disallow: '/' },
  ],
  sitemap: ['https://example.com/sitemap.xml', 'https://example.com/movie/sitemap/0.xml'],
}

describe('robots.txt 직렬화', () => {
  it('추가 줄이 없으면 Next 내장 직렬화와 같은 본문이다', async () => {
    expect(serializeRobotsTxt(sample)).toBe(resolveRobots(sample))
    const real = await buildRobots()
    expect(serializeRobotsTxt(real)).toBe(resolveRobots(real))
  })

  it('다음 웹마스터도구 인증 줄은 사이트맵 뒤 맨 아래에 붙는다', () => {
    const body = serializeRobotsTxt(sample, [DAUM_WEBMASTER_TOOL_LINE])
    expect(body.startsWith(resolveRobots(sample))).toBe(true)
    expect(body.trimEnd().split('\n').at(-1)).toBe(DAUM_WEBMASTER_TOOL_LINE)
  })

  it('인증 줄은 다음이 요구하는 꼴(#DaumWebMasterTool:<64자 hex>:<base64>)이다', () => {
    expect(DAUM_WEBMASTER_TOOL_LINE).toMatch(/^#DaumWebMasterTool:[0-9a-f]{64}:[A-Za-z0-9+/]+=*$/)
  })

  it('실제 규칙: 전체 허용·학습 크롤러 차단·사이트맵이 그대로다', async () => {
    const body = serializeRobotsTxt(await buildRobots(), [DAUM_WEBMASTER_TOOL_LINE])
    expect(body).toContain('User-Agent: *\nAllow: /\nDisallow: /admin\n')
    expect(body).toContain('User-Agent: GPTBot\n')
    expect(body).toContain('User-Agent: Amazonbot\n')
    expect(body).toContain('User-Agent: SERankingBacklinksBot\n')
    expect(body).toMatch(/Sitemap: https:\/\/www\.xn--hq1bv8o5phw2d7wt\.com\/movie\/sitemap\/0\.xml\n/)
  })
})
