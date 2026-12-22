import { describe, expect, it } from 'vitest'
import { activeMovieSubtitle } from './activeMovieSubtitle'

describe('activeMovieSubtitle', () => {
  it('편수를 모르면 0편 대신 편수를 뺀다', () => {
    expect(activeMovieSubtitle(null, undefined)).toBe('지금 만날 수 있는 영화')
    expect(activeMovieSubtitle('서울', undefined)).toBe('서울에서 지금 만날 수 있는 영화')
  })
  it('편수를 알면 보여 준다', () => {
    expect(activeMovieSubtitle(null, 247)).toBe('지금 만날 수 있는 영화 247편')
    expect(activeMovieSubtitle('서울', 80)).toBe('서울에서 지금 만날 수 있는 영화 80편')
  })
  it('조회 결과가 실제로 0이면 0편이다', () => {
    expect(activeMovieSubtitle('제주', 0)).toBe('제주에서 지금 만날 수 있는 영화 0편')
  })
})
