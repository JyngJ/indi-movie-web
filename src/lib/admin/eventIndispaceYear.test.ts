import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: () => ({}) }))

import { crawlIndispaceEvents } from './event-crawler'

// 인디스페이스 인디토크: 포스트 description의 "일시 : 12월 3일(수) 오후 7시 30분".
// 예전 정규식은 [^가-힣]로 요일 칸을 건너뛰려 해서 "(수)"가 있으면 매치조차 안 됐고,
// 연도는 "올해, 30일 넘게 지났으면 내년" 규칙이었다.
const LIST_URL = 'https://indiespace.kr/category/list'

function post(title: string, when: string) {
  const desc = `인디토크 안내\\n일시 : ${when}\\n참석 : 감독 홍길동, 배우 김아무개`
  return `<html><head><meta property="og:title" content="&lt;${title}&gt; 인디토크">
<script type="application/ld+json">{"description":"${desc}"}</script></head></html>`
}

const posts: Record<string, string> = {
  'https://indiespace.kr/101': post('올해작', '12월 3일(목) 오후 7시 30분'), // 2026-12-03 목
  'https://indiespace.kr/102': post('작년작', '12월 3일(수) 오후 7시'), // 2025-12-03 수 → 지난 일정
  'https://indiespace.kr/103': post('요일없음', '12월 10일 오후 2시'),
}

const listHtml = `<script type="application/ld+json">{"itemListElement":[${Object.keys(posts)
  .map((u) => `{"@id":"${u}"}`)
  .join(',')}]}</script>`

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-29T20:00:00Z'))
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = String(input instanceof Request ? input.url : input)
      const body = url === LIST_URL ? listHtml : posts[url]
      return new Response(body ?? '', { status: body ? 200 : 404 })
    }),
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('crawlIndispaceEvents 연도·요일', () => {
  it('요일이 맞는 올해 글은 수집하고, 작년 글(요일 불일치)은 버린다', async () => {
    const out = await crawlIndispaceEvents({ source: { listingUrl: LIST_URL } } as never)
    const byUrl = new Map(out.map((c) => [c.sourceUrl, c]))

    expect(byUrl.get('https://indiespace.kr/101')?.eventDate).toBe('2026-12-03')
    expect(byUrl.get('https://indiespace.kr/101')?.eventTime).toBe('19:30')
    expect(byUrl.has('https://indiespace.kr/102')).toBe(false)
    // 요일 없는 글은 예전 규칙 그대로
    expect(byUrl.get('https://indiespace.kr/103')?.eventDate).toBe('2026-12-10')
  })
})
