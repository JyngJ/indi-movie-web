import { describe, expect, it, vi } from 'vitest'
import {
  createKobisMovieSearcher,
  fetchKobisMovieInfo,
  kobisInfoToExternalMovie,
  kobisMovieCdOf,
  kobisYear,
  searchKobisMovieList,
  type KobisMovieInfo,
} from './searchMovie'

const info = (over: Partial<KobisMovieInfo> = {}): KobisMovieInfo => ({
  movieCd: '20240001', movieNm: '작은 영화', nations: [], genres: [], directors: [], watchGrades: [], ...over,
})

describe('searchKobisMovieList', () => {
  it('movieNm·itemPerPage로 부르고 목록을 정리해 돌려준다', async () => {
    const fetchJson = vi.fn(async (_url: string) => ({
      movieListResult: { movieList: [
        { movieCd: '1', movieNm: '작은 영화', prdtYear: '2024', openDt: '20250301' },
        { movieCd: '', movieNm: '코드 없음' },
      ] },
    }))
    const res = await searchKobisMovieList('k', '작은 영화', fetchJson, 50)
    expect(fetchJson.mock.calls[0][0]).toContain('searchMovieList.json?key=k&movieNm=%EC%9E%91%EC%9D%80%20%EC%98%81%ED%99%94&itemPerPage=50')
    expect(res).toEqual({ ok: true, value: [{ movieCd: '1', movieNm: '작은 영화', movieNmEn: undefined, prdtYear: '2024', openDt: '20250301' }] })
  })

  it('faultInfo(유효하지 않은 키 320010)는 실패이고 치명적이다', async () => {
    const res = await searchKobisMovieList('bad', '제목', async () => ({ faultInfo: { message: '유효하지않은 키값입니다.', errorCode: '320010' } }))
    expect(res.ok).toBe(false)
    expect(res.ok === false && res.fatal).toBe(true)
  })

  it('fetch가 던져도(4xx/5xx·타임아웃) 던지지 않고 실패로 돌려준다', async () => {
    const res = await searchKobisMovieList('k', '제목', async () => { throw new Error('KOBIS API 503') })
    expect(res).toMatchObject({ ok: false })
    const timeout = await searchKobisMovieList('k', '제목', async () => { throw new DOMException('timed out', 'TimeoutError') })
    expect(timeout).toMatchObject({ ok: false })
  })

  it('형식이 예상과 다르면 실패', async () => {
    expect((await searchKobisMovieList('k', '제목', async () => ({ foo: 1 }))).ok).toBe(false)
    expect((await searchKobisMovieList('k', '제목', async () => 'html')).ok).toBe(false)
    expect((await searchKobisMovieList('k', '제목', async () => ({ movieListResult: { movieList: 'x' } }))).ok).toBe(false)
  })
})

describe('fetchKobisMovieInfo · kobisInfoToExternalMovie', () => {
  const raw = {
    movieInfoResult: { movieInfo: {
      movieCd: '20231234', movieNm: '작은 영화', movieNmEn: 'Small Film', movieNmOg: '', showTm: '94',
      prdtYear: '2023', openDt: '20240410', prdtStatNm: '개봉', typeNm: '장편',
      nations: [{ nationNm: '한국' }], genres: [{ genreNm: '드라마' }, { genreNm: '가족' }],
      directors: [{ peopleNm: '홍길동', peopleNmEn: 'HONG' }], actors: [], showTypes: [], companys: [],
      audits: [{ auditNo: '2024-1', watchGradeNm: '12세이상관람가' }],
    } },
  }

  it('명세한 필드로 옮기고 movieCd를 KMDb 식별자 자리에 두지 않는다', async () => {
    const res = await fetchKobisMovieInfo('k', '20231234', async () => raw)
    expect(res.ok).toBe(true)
    const movie = res.ok ? kobisInfoToExternalMovie(res.value) : undefined
    expect(movie).toMatchObject({
      provider: 'kobis', externalId: 'kobis:20231234', movieId: '', movieSeq: '',
      title: '작은 영화', originalTitle: 'Small Film', year: 2023, openDate: '2024-04-10',
      genre: ['드라마', '가족'], director: ['홍길동'], nation: '한국', runtimeMinutes: 94, certification: '12세이상관람가',
    })
    expect(movie?.posterUrl).toBeUndefined()
    expect(movie && kobisMovieCdOf(movie)).toBe('20231234')
  })

  it('prdtYear가 없으면 openDt 연도, 둘 다 없으면 연도 없음(올해로 채우지 않는다)', () => {
    expect(kobisYear({ prdtYear: '', openDt: '20190101' })).toBe(2019)
    expect(kobisYear({ prdtYear: undefined, openDt: '' })).toBeUndefined()
    expect(kobisYear({ prdtYear: '0000' })).toBeUndefined()
    expect(kobisInfoToExternalMovie(info({ prdtYear: undefined, openDt: undefined }))).toBeUndefined()
  })

  it('showTm이 숫자가 아니면 러닝타임을 비운다', () => {
    expect(kobisInfoToExternalMovie(info({ prdtYear: '2020', showTm: '약 90분' }))?.runtimeMinutes).toBeUndefined()
  })
})

describe('createKobisMovieSearcher', () => {
  it('KOBIS_API_KEY가 없으면 아무것도 부르지 않고 실패로 돌려준다', async () => {
    const fetchJson = vi.fn()
    const searcher = createKobisMovieSearcher({ apiKey: '', fetchJson })
    expect(searcher.enabled).toBe(false)
    expect((await searcher.list('제목')).ok).toBe(false)
    expect(fetchJson).not.toHaveBeenCalled()
  })

  it('환경변수도 없으면 꺼진다', async () => {
    const prev = process.env.KOBIS_API_KEY
    delete process.env.KOBIS_API_KEY
    try {
      expect(createKobisMovieSearcher({ fetchJson: vi.fn() }).enabled).toBe(false)
    } finally {
      if (prev != null) process.env.KOBIS_API_KEY = prev
    }
  })

  it('같은 제목은 실패(부정 결과)까지 캐시해 다시 부르지 않는다', async () => {
    const fetchJson = vi.fn(async () => { throw new Error('KOBIS API 500') })
    const searcher = createKobisMovieSearcher({ apiKey: 'k', fetchJson })
    await searcher.list('제목')
    await searcher.list(' 제목 ')
    expect(fetchJson).toHaveBeenCalledTimes(1)
    expect(searcher.enabled).toBe(true)
  })

  it('키 오류가 한 번 나면 남은 호출을 모두 건너뛴다', async () => {
    const fetchJson = vi.fn(async () => ({ faultInfo: { errorCode: '320010', message: '유효하지않은 키값입니다.' } }))
    const searcher = createKobisMovieSearcher({ apiKey: 'bad', fetchJson })
    expect((await searcher.list('가')).ok).toBe(false)
    expect(searcher.enabled).toBe(false)
    expect((await searcher.list('나')).ok).toBe(false)
    expect((await searcher.info('1')).ok).toBe(false)
    expect(fetchJson).toHaveBeenCalledTimes(1)
  })
})
