import { describe, expect, it } from 'vitest'
import { toMovieTitle } from './toMovieTitle'

describe('toMovieTitle', () => {
  it('상영 중이면 상영관 수를 싣는다', () => {
    expect(toMovieTitle('호루몽', 12)).toBe('호루몽 상영관 12곳 · 상영시간표·예매 | 영화볼지도')
  })

  it('상영이 없으면 수를 빼고 검색 낱말만 남긴다', () => {
    expect(toMovieTitle('호루몽', 0)).toBe('호루몽 상영관·상영시간표·예매 | 영화볼지도')
  })
})
