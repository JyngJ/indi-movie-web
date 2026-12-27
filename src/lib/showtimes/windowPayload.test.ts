import { describe, expect, it } from 'vitest'
import type { Movie } from '@/types/api'
import { compactShowtimesWindow, expandShowtimesWindow, type ShowtimesWindowRow } from './windowPayload'

const movie: Movie = {
  id: 'm1',
  title: '영화',
  year: 2026,
  posterUrl: 'https://example.com/p.jpg',
  genre: ['드라마'],
  director: ['감독'],
  nation: '한국',
}
const theater = { id: 't1', name: '극장', city: '서울', lat: 37.5, lng: 127 }

const rows: ShowtimesWindowRow[] = [
  { id: 's1', theaterId: 't1', movieId: 'm1', showDate: '2026-12-27', showTime: '10:00', seatAvailable: 3, seatTotal: 50, theater, movie },
  { id: 's2', theaterId: 't1', movieId: 'm1', showDate: '2026-12-27', showTime: '13:00', theater, movie },
  { id: 's3', theaterId: 't2', movieId: 'm2', showDate: '2026-12-28', showTime: '20:00', bookingUrl: 'https://example.com/b', theater: null, movie: null },
]

describe('compactShowtimesWindow', () => {
  it('영화·극장을 id별로 한 번씩만 싣는다', () => {
    const compact = compactShowtimesWindow(rows)
    expect(Object.keys(compact.movies)).toEqual(['m1'])
    expect(Object.keys(compact.theaters)).toEqual(['t1'])
    expect(compact.showtimes).toHaveLength(3)
    expect(compact.showtimes[0]).not.toHaveProperty('movie')
  })

  it('펼치면 원래 행과 같다(조인이 빠진 행은 null 그대로)', () => {
    expect(expandShowtimesWindow(compactShowtimesWindow(rows))).toEqual(rows)
  })

  it('JSON으로 보내도 펼친 결과가 같다', () => {
    const wire = JSON.parse(JSON.stringify(compactShowtimesWindow(rows)))
    expect(expandShowtimesWindow(wire)).toEqual(JSON.parse(JSON.stringify(rows)))
  })
})
