import { describe, expect, it } from 'vitest'
import type { AreaScreenings } from './getAreaScreenings'
import type { ScreeningTheater } from './getScreeningIndex'
import {
  districtLinksOf,
  filterAreaScreenings,
  filterTheaters,
  findNeighborhood,
  isInNeighborhood,
  neighborhoodsWithTheaters,
  neighborhoodOfTheater,
  neighborhoodPath,
} from './neighborhoods'

const gwanghwamun = findNeighborhood('서울', '광화문-종로')!

function theater(id: string, name: string, address: string): ScreeningTheater {
  return { id, name, city: '서울', address, region: '서울', screenCount: null }
}

describe('동네 페이지', () => {
  it('광화문·종로는 서울 종로구 극장을 묶는다', () => {
    expect(gwanghwamun.name).toBe('광화문·종로')
    expect(isInNeighborhood('서울 종로구 새문안로 68', gwanghwamun)).toBe(true)
    expect(isInNeighborhood('서울특별시 종로구 돈화문로 13', gwanghwamun)).toBe(true)
    expect(isInNeighborhood('서울 중구 퇴계로 212', gwanghwamun)).toBe(false)
    expect(isInNeighborhood('', gwanghwamun)).toBe(false)
  })

  it('없는 동네·다른 지역은 찾지 않는다', () => {
    expect(findNeighborhood('서울', '홍대')).toBeUndefined()
    expect(findNeighborhood('부산', '광화문-종로')).toBeUndefined()
  })

  it('경로는 한글을 인코딩한다', () => {
    expect(neighborhoodPath(gwanghwamun)).toBe(`/films/area/${encodeURIComponent('서울')}/${encodeURIComponent('광화문-종로')}`)
    expect(districtLinksOf('서울')).toEqual({ 종로구: { href: neighborhoodPath(gwanghwamun), name: '광화문·종로' } })
    expect(districtLinksOf('부산')).toEqual({})
  })

  it('극장 목록과 오늘 회차를 동네로 거르고 합계를 다시 센다', () => {
    const theaters = [
      theater('a', '씨네큐브 광화문', '서울 종로구 새문안로 68'),
      theater('b', '서울아트시네마', '서울 중구 퇴계로 212'),
      theater('c', '낭만극장', '서울 종로구 종로 64'),
    ]
    expect(filterTheaters(theaters, gwanghwamun).map((t) => t.id)).toEqual(['a', 'c'])

    const area: AreaScreenings = {
      date: '2026-12-15',
      showtimeCount: 6,
      movieCount: 3,
      theaters: [
        { theaterId: 'a', name: '씨네큐브 광화문', address: '서울 종로구 새문안로 68', movies: [
          { movieId: 'm1', title: '호루몽', year: 2026, times: ['10:00', '13:40'] },
          { movieId: 'm2', title: '고래의 바다', year: 2026, times: ['11:55'] },
        ] },
        { theaterId: 'b', name: '서울아트시네마', address: '서울 중구 퇴계로 212', movies: [
          { movieId: 'm3', title: '다른 영화', year: null, times: ['14:00', '16:00'] },
        ] },
        { theaterId: 'c', name: '낭만극장', address: '서울 종로구 종로 64', movies: [
          { movieId: 'm1', title: '호루몽', year: 2026, times: ['19:00'] },
        ] },
      ],
    }
    const result = filterAreaScreenings(area, gwanghwamun)
    expect(result.theaters.map((t) => t.theaterId)).toEqual(['a', 'c'])
    expect(result.showtimeCount).toBe(4)
    expect(result.movieCount).toBe(2)
  })

  it('극장이 있는 동네만 고른다 — 지역이 다르거나 구가 다르면 뺀다', () => {
    expect(neighborhoodsWithTheaters([{ region: '서울', address: '서울 종로구 새문안로 68' }])).toEqual([gwanghwamun])
    expect(neighborhoodsWithTheaters([{ region: '서울', address: '서울 중구 삼일대로 1' }])).toEqual([])
    expect(neighborhoodsWithTheaters([{ region: '부산', address: '부산 종로구 가짜로 1' }])).toEqual([])
    expect(neighborhoodsWithTheaters([{ region: '서울', address: null }])).toEqual([])
  })

  it('극장 주소로 동네를 찾는다', () => {
    expect(neighborhoodOfTheater('서울', '서울 종로구 새문안로 68')).toEqual(gwanghwamun)
    expect(neighborhoodOfTheater('서울', '서울 중구 삼일대로 1')).toBeUndefined()
    expect(neighborhoodOfTheater('서울', null)).toBeUndefined()
  })
})
