import { describe, expect, it } from 'vitest'
import { formatNearbyDistance, nearestTheatersShowingToday, summarizeTheaterPastMovies } from './theaterFallback'

describe('summarizeTheaterPastMovies', () => {
  const today = '2026-12-27'
  it('영화별로 묶고 마지막 상영이 늦은 영화부터, 오늘 이후 기록은 뺀다', () => {
    const rows = [
      { movieId: 'a', movieTitle: '가', year: 2026, showDate: '2026-11-02' },
      { movieId: 'a', movieTitle: '가', year: 2026, showDate: '2026-11-20' },
      { movieId: 'b', movieTitle: '나', year: null, showDate: '2026-12-01' },
      { movieId: 'c', movieTitle: '다', year: null, showDate: '2026-12-27' },
    ]
    const out = summarizeTheaterPastMovies(rows, today)
    expect(out.map((m) => m.movieId)).toEqual(['b', 'a'])
    expect(out[1]).toMatchObject({ firstDate: '2026-11-02', lastDate: '2026-11-20', period: '11월 2일 (월) ~ 11월 20일 (금)' })
    expect(out[0].period).toBe('12월 1일 (화)')
  })

  it('상한을 넘으면 자른다', () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({ movieId: `m${i}`, movieTitle: `영화${i}`, year: null, showDate: '2026-12-01' }))
    expect(summarizeTheaterPastMovies(rows, today, 5)).toHaveLength(5)
  })
})

describe('nearestTheatersShowingToday', () => {
  const origin = { id: 'self', lat: 37.5665, lng: 126.978 }
  it('자기 자신·오늘 상영 없는 곳·반경 밖은 빼고 가까운 순', () => {
    const out = nearestTheatersShowingToday(origin, [
      { id: 'self', name: '자기', lat: 37.5665, lng: 126.978, todayMovieCount: 3 },
      { id: 'near', name: '가까움', lat: 37.57, lng: 126.98, todayMovieCount: 2 },
      { id: 'mid', name: '중간', lat: 37.6, lng: 127.0, todayMovieCount: 1 },
      { id: 'zero', name: '없음', lat: 37.5666, lng: 126.9781, todayMovieCount: 0 },
      { id: 'far', name: '부산', lat: 35.1796, lng: 129.0756, todayMovieCount: 5 },
      { id: 'nogeo', name: '좌표 없음', lat: null, lng: null, todayMovieCount: 5 },
    ])
    expect(out.map((t) => t.id)).toEqual(['near', 'mid'])
    expect(out[0].distance).toMatch(/^\d+m$/)
    expect(out[1].distance).toMatch(/^\d+\.\dkm$/)
  })
})

describe('formatNearbyDistance', () => {
  it('100m 미만은 "100m 안", 1km 미만은 m, 그 위는 km 한 자리', () => {
    expect(formatNearbyDistance(0)).toBe('100m 안')
    expect(formatNearbyDistance(0.43)).toBe('430m')
    expect(formatNearbyDistance(3.24)).toBe('3.2km')
  })
})
