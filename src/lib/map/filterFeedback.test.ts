import { describe, expect, it } from 'vitest'
import { buildMapFilterFeedback, mapMovieFilterFailures, type MapMovieCriteria } from './filterFeedback'
import type { TheaterPosterMovie } from './posterLogic'
const criteria: MapMovieCriteria = { movieId: null, directorName: null, genres: [], nations: [], bookable: false, favorites: false }
const movie: TheaterPosterMovie = { id: 'film', title: '영화', genre: ['드라마'], director: ['감독'], nation: '한국 / 일본', showtimeCount: 3, hasAvailableSeats: true, matchesFilter: true }
const theaters = [{ id: 'seoul', city: '서울' }, { id: 'busan', city: '부산' }]
const posters = new Map([['seoul', [movie]], ['busan', [{ ...movie, showtimeCount: 2 }]]])
const input = { theaters, posters, criteria, regionId: null, isFavorite: () => false }

describe('지도 필터 피드백', () => {
  it('지역 안에서 실제 일치하는 극장과 회차만 센다', () => {
    expect(buildMapFilterFeedback({ ...input, regionId: '서울' })).toMatchObject({ theaterCount: 1, showtimeCount: 3, emptyFilters: [], message: '필터를 적용해 극장 1곳·상영 3회를 표시했어요' })
  })
  it('같은 극장의 여러 영화는 극장 수에 중복 합산하지 않는다', () => {
    const result = buildMapFilterFeedback({ ...input, theaters: [theaters[0]], posters: new Map([['seoul', [movie, { ...movie, id: 'second' }]]]) })
    expect(result).toMatchObject({ theaterCount: 1, showtimeCount: 6 })
  })
  it('해제하면 결과가 돌아오는 필터만 빈 결과 원인으로 표시한다', () => {
    expect(buildMapFilterFeedback({ ...input, regionId: '서울', criteria: { ...criteria, genres: ['스릴러/호러'] } }).emptyFilters).toEqual(['genre'])
  })
  it('지역 밖에만 상영이 있으면 지역 칩을 지목한다', () => {
    expect(buildMapFilterFeedback({ ...input, regionId: '대구' }).emptyFilters).toEqual(['region'])
  })
  it('여러 필터가 함께 막으면 단일 원인을 추측하지 않는다', () => {
    expect(buildMapFilterFeedback({ ...input, criteria: { ...criteria, genres: ['스릴러/호러'], nations: ['미국'] } }).emptyFilters).toEqual([])
  })
  it('서로 다른 해제 경로가 있으면 복구 가능한 조건을 모두 표시한다', () => {
    const other = { ...movie, id: 'other', genre: ['공포'], nation: '미국' }
    const result = buildMapFilterFeedback({ ...input, posters: new Map([['seoul', [movie, other]]]), criteria: { ...criteria, genres: ['스릴러/호러'], nations: ['한국'] } })
    expect(result.emptyFilters.sort()).toEqual(['genre', 'nation'])
  })
  it('결과가 조금이라도 있으면 다른 지역의 불일치 칩을 빨갛게 하지 않는다', () => {
    expect(buildMapFilterFeedback({ ...input, regionId: '서울' }).emptyFilters).toEqual([])
  })
  it('회차가 없는 기간은 임의의 필터 탓으로 돌리지 않는다', () => {
    expect(buildMapFilterFeedback({ ...input, posters: new Map() })).toMatchObject({ theaterCount: 0, showtimeCount: 0, emptyFilters: [] })
  })
  it('관심 극장이거나 관심 영화면 관심 필터를 통과한다', () => {
    expect(buildMapFilterFeedback({ ...input, criteria: { ...criteria, favorites: true }, isFavorite: (type, id) => type === 'theater' && id === 'seoul' })).toMatchObject({ theaterCount: 1, showtimeCount: 3 })
  })
  it('국가·감독·영화·좌석 조건도 핀 판정과 같은 규칙으로 검사한다', () => {
    expect(mapMovieFilterFailures(movie, { ...criteria, nations: ['일본'], directorName: '감독' }, false)).toEqual([])
    expect(mapMovieFilterFailures({ ...movie, hasAvailableSeats: false }, { ...criteria, movieId: 'other', bookable: true, favorites: true }, false)).toEqual(['movie', 'bookable', 'favorites'])
  })
})
