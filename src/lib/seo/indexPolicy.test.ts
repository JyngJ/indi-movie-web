import { describe, expect, it } from 'vitest'
import { festivalOnlyVenueIds, robotsForMovie, robotsForTheater, shouldIndexMovie, sitemapLastModified } from './indexPolicy'

describe('shouldIndexMovie', () => {
  const rich = { hasUpcoming: false, synopsisLength: 200, sameDirectorNowShowing: 1, pastScreeningDays: 0 }
  const empty = { hasUpcoming: false, synopsisLength: 0, sameDirectorNowShowing: 0, pastScreeningDays: 0 }

  it('상영이 있으면 언제나 색인', () => {
    expect(shouldIndexMovie({ ...empty, hasUpcoming: true })).toBe(true)
  })

  it('상영이 없어도 시놉시스가 있고 같은 감독 영화가 상영 중이면 색인', () => {
    expect(shouldIndexMovie(rich)).toBe(true)
  })

  it('시놉시스가 짧거나 같은 감독 상영작이 없으면 색인 제외', () => {
    expect(shouldIndexMovie({ ...rich, synopsisLength: 40 })).toBe(false)
    expect(shouldIndexMovie({ ...rich, sameDirectorNowShowing: 0 })).toBe(false)
  })

  it('지난 상영이 3일 이상이면 다른 조건 없이 색인, 2일 이하는 제외', () => {
    expect(shouldIndexMovie({ ...empty, pastScreeningDays: 3 })).toBe(true)
    expect(shouldIndexMovie({ ...empty, pastScreeningDays: 2 })).toBe(false)
  })

  it('2주 구간 밖에만 상영이 있어도 색인', () => {
    expect(shouldIndexMovie({ ...empty, hasLaterScreening: true })).toBe(true)
    expect(shouldIndexMovie({ ...empty, hasLaterScreening: false })).toBe(false)
  })

  it('robots — 색인 대상이면 기본값, 아니면 noindex·follow', () => {
    expect(robotsForMovie(rich)).toBeUndefined()
    expect(robotsForMovie({ ...rich, sameDirectorNowShowing: 0 })).toEqual({ index: false, follow: true })
  })
})

describe('sitemapLastModified', () => {
  it('마지막 상영일(KST 자정)이 더 늦으면 그 날', () => {
    expect(sitemapLastModified('2026-07-07T10:47:54.323Z', '2026-11-15')).toBe('2026-11-14T15:00:00.000Z')
  })

  it('정보 수정일이 더 늦거나 상영 기록이 없으면 정보 수정일', () => {
    expect(sitemapLastModified('2026-11-16T02:00:00+00:00', '2026-11-15')).toBe('2026-11-16T02:00:00.000Z')
    expect(sitemapLastModified('2026-07-07T10:47:54.323Z', null)).toBe('2026-07-07T10:47:54.323Z')
  })
})

describe('festivalOnlyVenueIds', () => {
  it('영화제 장소로 쓰였고 일반 상영이 한 번도 없으면 행사 장소', () => {
    const venues = festivalOnlyVenueIds(['cgv-centum', 'artnine'], new Set(['artnine', 'indiespace']))
    expect([...venues]).toEqual(['cgv-centum'])
  })

  it('영화제 장소가 아닌 극장은 상영이 없어도 행사 장소가 아니다', () => {
    expect(festivalOnlyVenueIds([], new Set()).size).toBe(0)
  })

  it('robots — 행사 장소면 noindex·follow, 아니면 기본값', () => {
    expect(robotsForTheater({ festivalOnlyVenue: true })).toEqual({ index: false, follow: true })
    expect(robotsForTheater({ festivalOnlyVenue: false })).toBeUndefined()
  })
})
