import { describe, expect, it } from 'vitest'
import { parseSeoulArtDate } from './crawler'

// 서울아트시네마 시간표 라벨은 "12.03.Thu"처럼 영어 요일이 붙는다(parseSeoulArtTimetable).
// 예전엔 요일을 버리고 "올해, 30일 넘게 지났으면 내년"만 봤다.
const now = new Date('2026-11-29T20:00:00Z') // 2026-11-30 05:00 KST

describe('parseSeoulArtDate', () => {
  it('요일이 맞는 해를 고른다 — 12.03.Thu → 2026-12-03', () => {
    expect(parseSeoulArtDate('12.03.Thu', now)).toBe('2026-12-03')
  })

  it('작년 요일이면 작년 날짜 — 호출부가 지난 날짜로 거른다', () => {
    expect(parseSeoulArtDate('12.03.Wed', now)).toBe('2025-12-03')
  })

  it('연말에 다음 해 1월 라벨 — 01.05.Tue → 2027-01-05', () => {
    expect(parseSeoulArtDate('01.05.Tue', now)).toBe('2027-01-05')
  })

  it('어느 해와도 안 맞는 요일은 버린다', () => {
    expect(parseSeoulArtDate('12.03.Mon', now)).toBeUndefined()
  })

  it('요일 없는 라벨은 예전 규칙', () => {
    expect(parseSeoulArtDate('12.03.', now)).toBe('2026-12-03')
    expect(parseSeoulArtDate('없음', now)).toBeUndefined()
  })
})
