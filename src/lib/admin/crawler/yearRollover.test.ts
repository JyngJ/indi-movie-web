import { afterEach, describe, expect, it, vi } from 'vitest'
import { crawlTinyticketEventManager } from './browser'
import { crawlKofaEvents } from '../event-crawler'
import { todayIsoDate } from './utils'

vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: () => ({}) }))
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
const context = { source: { listingUrl: 'https://fixture.test', id: 'source', theaterId: 'theater', theaterName: '극장' }, inputKind: 'url' } as const

function tinyDate(date: string, weekday: string) {
  return `<div class="dateLabel">${date} ${weekday}요일</div><button><span>radio_button_checked</span>영화 schedule 19:00-21:00 (잔여10/20) 1관</button>`
}
function kofaMonth(month: number, day: number) {
  return `<dl class="list-kofa-calendar-1"><dt class="txt-month">${month}월</dt><dl class="list-day-1"><dt class="txt-day">${day}.금</dt><ul class="list-detail-1"><span class="cm-icon-screen-1"></span><span class="icon-dot">19:00</span><p class="txt-1"><a>영화</a></p></ul></dl></dl>`
}

describe('신년 크롤러 날짜 경계', () => {
  it('TinyTicket 연말 목록의 다음 해 1월을 수집한다', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-31T14:00:00Z'))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(tinyDate('01/01', '금'))))
    const rows = await crawlTinyticketEventManager(context as never)
    expect(rows.map((row) => row.showDate)).toEqual(['2027-01-01'])
  })
  it('TinyTicket 한국 새해 자정에는 전날 회차를 제외한다', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-31T15:00:00Z'))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(tinyDate('12/31', '목') + tinyDate('01/01', '금'))))
    const rows = await crawlTinyticketEventManager(context as never)
    expect(rows.map((row) => row.showDate)).toEqual(['2027-01-01'])
    expect(todayIsoDate()).toBe('2027-01-01')
  })
  it('KOFA는 1월에 남아 있는 12월 행사를 올해 말로 되살리지 않는다', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-31T15:00:00Z'))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(kofaMonth(12, 31) + kofaMonth(1, 1))))
    const rows = await crawlKofaEvents(context as never)
    expect(rows.map((row) => row.eventDate)).toEqual(['2027-01-01'])
  })
})
