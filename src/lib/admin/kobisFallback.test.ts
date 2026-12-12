import { describe, expect, it, vi } from 'vitest'
import type { AdminExternalMovie } from '@/types/admin'
import { KOBIS_MAX_INFO_LOOKUPS, pickKobisFallbackMovie, resolveKobisFallbackMovie } from './kobisFallback'
import { createKobisMovieSearcher } from '@/lib/kobis/searchMovie'

type Film = { movieCd: string; movieNm: string; movieNmEn?: string; prdtYear?: string; openDt?: string; showTm?: string; grade?: string }

/** URL을 보고 목록·상세 fixture를 돌려주는 가짜 KOBIS */
function fakeKobis(films: Film[]) {
  return vi.fn(async (url: string) => {
    const params = new URL(url).searchParams
    if (url.includes('searchMovieList')) {
      const q = params.get('movieNm')!.replace(/\s+/g, '')
      return { movieListResult: { totCnt: 0, movieList: films
        .filter((f) => f.movieNm.replace(/\s+/g, '').includes(q))
        .map(({ movieCd, movieNm, movieNmEn, prdtYear, openDt }) => ({ movieCd, movieNm, movieNmEn, prdtYear: prdtYear ?? '', openDt: openDt ?? '' })) } }
    }
    const film = films.find((f) => f.movieCd === params.get('movieCd'))!
    return { movieInfoResult: { movieInfo: {
      movieCd: film.movieCd, movieNm: film.movieNm, movieNmEn: film.movieNmEn ?? '', movieNmOg: '',
      showTm: film.showTm ?? '', prdtYear: film.prdtYear ?? '', openDt: film.openDt ?? '',
      nations: [{ nationNm: '한국' }], genres: [{ genreNm: '드라마' }], directors: [{ peopleNm: '감독' }],
      audits: film.grade ? [{ watchGradeNm: film.grade }] : [],
    } } }
  })
}

const run = (films: Film[], titles: string[], ctx: Parameters<typeof resolveKobisFallbackMovie>[1] = {}, skip?: Set<string>) => {
  const fetchJson = fakeKobis(films)
  const searcher = createKobisMovieSearcher({ apiKey: 'k', fetchJson })
  return { fetchJson, result: resolveKobisFallbackMovie(titles, ctx, searcher, skip) }
}

const ext = (externalId: string, title: string, year: number, runtimeMinutes?: number): AdminExternalMovie => ({
  provider: 'kobis', externalId, movieId: '', movieSeq: '', title, year, genre: [], director: [], runtimeMinutes,
})

describe('resolveKobisFallbackMovie — 제목', () => {
  it('띄어쓰기·문장부호만 다른 제목을 같은 제목으로 친다', async () => {
    const { result } = run([{ movieCd: 'A', movieNm: '바다로 가자!', prdtYear: '2025' }], ['바다로가자'], { expectedYear: 2026 })
    expect((await result).movie?.externalId).toBe('kobis:A')
  })

  it('짧은 제목은 부분 일치로 고르지 않는다', async () => {
    const { result } = run([{ movieCd: 'A', movieNm: '탑건', prdtYear: '2026' }], ['탑'], { expectedYear: 2026 })
    expect((await result).movie).toBeUndefined()
  })
})

describe('resolveKobisFallbackMovie — 연도', () => {
  it('±2 안이면 고른다', async () => {
    const { result } = run([{ movieCd: 'A', movieNm: '작은 영화', prdtYear: '2024' }], ['작은 영화'], { expectedYear: 2026 })
    expect((await result).movie?.year).toBe(2024)
  })

  it('±2 밖이고 재상영 구제 대상이 아니면 보류한다(제목 괄호 연도 있음)', async () => {
    const { result } = run([{ movieCd: 'A', movieNm: '작은 영화', prdtYear: '1990' }], ['작은 영화'], { expectedYear: 1980, titleYear: 1980 })
    expect((await result).movie).toBeUndefined()
  })

  it('±2 밖이고 후보가 기대 연도보다 새것이면 보류한다', async () => {
    const { result } = run([{ movieCd: 'A', movieNm: '작은 영화', prdtYear: '2026' }], ['작은 영화'], { expectedYear: 2020 })
    expect((await result).movie).toBeUndefined()
  })

  it('같은 제목이 한 편뿐이고 더 오래됐으면 KMDb처럼 재상영으로 본다', async () => {
    const { result } = run([{ movieCd: 'A', movieNm: '사탄탱고', prdtYear: '1994' }], ['사탄탱고'], { expectedYear: 2026 })
    expect((await result).movie?.year).toBe(1994)
  })

  it('prdtYear·openDt 둘 다 없으면 보류한다', async () => {
    const { result } = run([{ movieCd: 'A', movieNm: '작은 영화' }], ['작은 영화'], { expectedYear: 2026 })
    expect((await result).movie).toBeUndefined()
  })

  it('prdtYear가 없으면 openDt 연도로 판정한다', async () => {
    const { result } = run([{ movieCd: 'A', movieNm: '작은 영화', openDt: '20251105' }], ['작은 영화'], { expectedYear: 2026 })
    expect((await result).movie?.year).toBe(2025)
  })
})

describe('resolveKobisFallbackMovie — 동명 후보', () => {
  it('같은 제목이 기대 연도 ±2 안에 둘 이상이면 보류한다', async () => {
    const { result } = run([
      { movieCd: 'A', movieNm: '최종면접', prdtYear: '2025' },
      { movieCd: 'B', movieNm: '최종면접', prdtYear: '2026' },
    ], ['최종면접'], { expectedYear: 2026 })
    expect((await result).movie).toBeUndefined()
  })

  it('기대 연도가 없고 동명이 여럿이면 보류한다', async () => {
    const { result } = run([
      { movieCd: 'A', movieNm: '최종면접', prdtYear: '2012' },
      { movieCd: 'B', movieNm: '최종면접', prdtYear: '2026' },
    ], ['최종면접'], {})
    expect((await result).movie).toBeUndefined()
  })

  it('연도가 없는 동명 후보가 하나라도 있으면 다른 후보 하나를 확정하지 않는다', async () => {
    const { result } = run([
      { movieCd: 'A', movieNm: '최종면접', prdtYear: '2010' },
      { movieCd: 'B', movieNm: '최종면접' },
    ], ['최종면접'], { expectedYear: 2026 })
    expect((await result).movie).toBeUndefined()
  })

  it('동명 중 기대 연도에 드는 게 하나뿐이면 그걸 고른다', async () => {
    const { result } = run([
      { movieCd: 'A', movieNm: '욕쟁이 할머니', prdtYear: '2010' },
      { movieCd: 'B', movieNm: '욕쟁이 할머니', prdtYear: '2026' },
    ], ['욕쟁이 할머니'], { expectedYear: 2026 })
    expect((await result).movie?.externalId).toBe('kobis:B')
  })

  it('연도로는 못 가려도 러닝타임이 한 편만 맞으면 고른다', async () => {
    const { result } = run([
      { movieCd: 'A', movieNm: '알파', prdtYear: '2025', showTm: '128' },
      { movieCd: 'B', movieNm: '알파', prdtYear: '2026', showTm: '5' },
    ], ['알파'], { expectedYear: 2026, identity: { runtimeMinutes: 128 } })
    expect((await result).movie?.externalId).toBe('kobis:A')
  })

  it('러닝타임이 경쟁 후보와 겹치면(광고 포함 범위) 고르지 않는다', async () => {
    const { result } = run([
      { movieCd: 'A', movieNm: '알파', prdtYear: '2025', showTm: '100' },
      { movieCd: 'B', movieNm: '알파', prdtYear: '2026', showTm: '92' },
    ], ['알파'], { expectedYear: 2026, identity: { runtimeMinutes: 100 } })
    expect((await result).movie).toBeUndefined()
  })

  it(`제목이 그럴듯한 후보가 ${KOBIS_MAX_INFO_LOOKUPS}편을 넘으면 상세를 부르지 않고 보류한다`, async () => {
    const films = Array.from({ length: KOBIS_MAX_INFO_LOOKUPS + 1 }, (_, i) => ({ movieCd: `C${i}`, movieNm: '같은제목', prdtYear: String(1990 + i) }))
    const { result, fetchJson } = run(films, ['같은제목'], { expectedYear: 2026 })
    expect((await result).movie).toBeUndefined()
    expect(fetchJson.mock.calls.every(([url]) => url.includes('searchMovieList'))).toBe(true)
  })
})

describe('resolveKobisFallbackMovie — fail-safe', () => {
  it('키가 없으면 부르지 않고 보류', async () => {
    const fetchJson = vi.fn()
    const out = await resolveKobisFallbackMovie(['작은 영화'], { expectedYear: 2026 }, createKobisMovieSearcher({ apiKey: '', fetchJson }))
    expect(out.movie).toBeUndefined()
    expect(fetchJson).not.toHaveBeenCalled()
  })

  it('fetch 실패·faultInfo·상세 실패는 던지지 않고 보류', async () => {
    const fail = createKobisMovieSearcher({ apiKey: 'k', fetchJson: async () => { throw new Error('network') } })
    await expect(resolveKobisFallbackMovie(['작은 영화'], {}, fail)).resolves.not.toHaveProperty('movie')

    const fault = createKobisMovieSearcher({ apiKey: 'k', fetchJson: async () => ({ faultInfo: { errorCode: '320010', message: '유효하지않은 키값입니다.' } }) })
    await expect(resolveKobisFallbackMovie(['작은 영화', '다른 제목'], {}, fault)).resolves.not.toHaveProperty('movie')

    const infoFails = createKobisMovieSearcher({ apiKey: 'k', fetchJson: async (url) => {
      if (url.includes('searchMovieList')) return { movieListResult: { movieList: [{ movieCd: 'A', movieNm: '작은 영화', prdtYear: '2026' }] } }
      throw new Error('KOBIS API 502')
    } })
    await expect(resolveKobisFallbackMovie(['작은 영화'], { expectedYear: 2026 }, infoFails)).resolves.not.toHaveProperty('movie')
  })

  it('KMDb에 같은 제목이 있었던 제목은 KOBIS로 다시 찾지 않는다', async () => {
    const { result, fetchJson } = run([{ movieCd: 'A', movieNm: '파멸', prdtYear: '2026' }], ['파멸'], { expectedYear: 2026 }, new Set(['파멸']))
    expect((await result).movie).toBeUndefined()
    expect(fetchJson).not.toHaveBeenCalled()
  })
})

describe('pickKobisFallbackMovie', () => {
  it('KMDb 판정이 첫 연도 일치를 찍는 경우에도 동명 연도 일치가 둘이면 보류한다', () => {
    const movies = [ext('kobis:A', '동명', 2025), ext('kobis:B', '동명', 2027)]
    expect(pickKobisFallbackMovie('동명', movies, { expectedYear: 2026 })).toBeUndefined()
  })

  it('부분 일치 단계에서 후보가 여럿이고 둘 다 연도가 맞으면 보류한다', () => {
    const movies = [ext('kobis:A', '아주 긴 영화 제목 하나', 2026), ext('kobis:B', '아주 긴 영화 제목 둘', 2026)]
    expect(pickKobisFallbackMovie('아주 긴 영화 제목', movies, { expectedYear: 2026 })).toBeUndefined()
  })
})
