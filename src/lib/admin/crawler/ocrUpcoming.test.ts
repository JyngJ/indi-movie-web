import { describe, expect, it } from 'vitest'
import { filterUpcomingOcrShowtimes } from './ocr'

const st = (showDate: string, showTime = '14:00', movieTitle = '스파이') => ({ movieTitle, showDate, showTime })

describe('filterUpcomingOcrShowtimes', () => {
  // 크롤은 KST 05:00 = 전날 20:00 UTC에 돈다
  const kst0500Nov27 = new Date('2026-11-26T20:00:00Z')

  it('기준일은 KST — 05:00 크롤에서 전날(11-26) 회차는 뺀다 (예전 UTC 기준은 남겼다)', () => {
    const out = filterUpcomingOcrShowtimes([st('2026-11-26'), st('2026-11-27', '11:00', '나쁜 피')], kst0500Nov27)
    expect(out.map((s) => s.showDate)).toEqual(['2026-11-27'])
  })

  it('오늘 회차는 남기고, 제목이 없거나 시각 형식이 아니면 뺀다', () => {
    const out = filterUpcomingOcrShowtimes([st('2026-11-27'), st('2026-11-28', '125분'), st('2026-11-28', '14:00', ' ')], kst0500Nov27)
    expect(out).toEqual([st('2026-11-27')])
  })
})
