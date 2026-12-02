import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminEventSource } from '@/types/admin'

vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: () => ({}) }))

import { crawlDeosupEvents, parseKoreanSlashDate } from './event-crawler'

const card = (idx: string, text: string) =>
  `<div class="card"><a class="post_link_wrap _fade_link" href="/25/?q=x&bmode=view&idx=${idx}&t=board"><p>${text}</p></a></div>`

// 목록 앞 65%는 메뉴·배너라 파서가 뒤쪽만 본다 — 패딩으로 같은 구조를 만든다
const listing = (cards: string[]) => `<html><body>${'<div>menu</div>'.repeat(400)}${cards.join('')}</body></html>`

const source = {
  id: 'evt-deosup-events', theaterName: '더숲 아트시네마', homepageUrl: 'https://deosup.com',
  listingUrl: 'https://deosup.com/25', parser: 'deosupEvents', enabled: true,
} as unknown as AdminEventSource

describe('더숲 아트시네마 — 연도 없는 M/D(요일) 공지', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-29T20:00:00Z')) // 2026-11-30 05:00 KST
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('parseKoreanSlashDate는 요일로 작년 글을 가려낸다', () => {
    expect(parseKoreanSlashDate('12/3', '수')).toBe('2025-12-03')
    expect(parseKoreanSlashDate('12/3', '목')).toBe('2026-12-03')
    expect(parseKoreanSlashDate('12/3')).toBe('2026-12-03')
  })

  it('2025년 글 "12/3(수) 오후 7시"는 2026-12-03으로 수집하지 않는다 — 제보 749b575c', async () => {
    const html = listing([
      card('168758671', '숲톡: &lt;럭키 데이 인 파리&gt; 12/3(수) 오후 7시'),
      card('170000001', '숲톡: &lt;올해 영화&gt; 12/5(토) 오후 2시'),
    ])
    vi.stubGlobal('fetch', vi.fn(async () => new Response(html, { status: 200 })))
    const out = await crawlDeosupEvents({ source } as never)
    expect(out.map((c) => [c.movieTitle, c.eventDate, c.eventTime])).toEqual([['올해 영화', '2026-12-05', '14:00']])
    expect(out.some((c) => c.movieTitle === '럭키 데이 인 파리')).toBe(false)
  })
})
