import { describe, expect, it, vi } from 'vitest'
import type { AdminExternalMovie } from '@/types/admin'
import type { MovieRow } from './store/converters'
import { pickExactExternalMovie } from './externalMovieMatch'
import { resolveMovieByTitle } from './store'
import { resolveKobisFallbackMovie } from './kobisFallback'
import { hasDistinguishingPunctuation, narrowByPunctuatedTitle } from './titleEdition'
import { createKobisMovieSearcher } from '@/lib/kobis/searchMovie'

// 2026-12-13 「베헤모스!」(2026, 토니 길로이, KMDb F/69203, 127분, 15세)가 KMDb로 들어오지 못하고
// KOBIS로만 등록됐다. 느낌표를 지우는 대조 정규화 때문에 KMDb의 2015년 다큐 「베헤모스」(B/07272)와
// 동명 2편으로 묶이고, 회차에 연도가 없어 보류된 뒤 "베헤모스!" 문자열로 KOBIS가 그 보류를 넘었다.
// 2015년작 러닝타임(91분)은 판정 방향을 보이기 위한 가정값이다 — 실제 값은 이 세션에서 확인하지 못했다.

const kmdb = (movieId: string, movieSeq: string, title: string, originalTitle: string, year: number, runtimeMinutes?: number, certification?: string): AdminExternalMovie => ({
  provider: 'kmdb', externalId: `${movieId}:${movieSeq}`, movieId, movieSeq, title, originalTitle, year,
  genre: [], director: [], runtimeMinutes, certification,
})

const doc2015 = kmdb('B', '07272', '베헤모스', 'Behemoth', 2015, 91)
const film2026 = kmdb('F', '69203', '베헤모스!', 'Behemoth!', 2026, 127, '15세이상관람가')

describe('문장부호 판정 헬퍼', () => {
  it('! ?(전각 포함)만 동명을 가르는 문장부호로 본다', () => {
    expect(hasDistinguishingPunctuation('베헤모스!')).toBe(true)
    expect(hasDistinguishingPunctuation('베헤모스！')).toBe(true)
    expect(hasDistinguishingPunctuation('베헤모스')).toBe(false)
    expect(hasDistinguishingPunctuation('행잉록에서의 소풍: 디렉터스 컷')).toBe(false)
  })
  it('문장부호까지 같은 후보가 딱 한 편일 때만 좁힌다', () => {
    expect(narrowByPunctuatedTitle('베헤모스!', [doc2015, film2026])).toEqual([film2026])
    expect(narrowByPunctuatedTitle('베헤모스', [doc2015, film2026])).toEqual([doc2015, film2026])
    expect(narrowByPunctuatedTitle('베헤모스!', [film2026, { ...film2026, externalId: 'dup' }])).toHaveLength(2)
  })
})

describe('pickExactExternalMovie — KMDb 「베헤모스!」 대 2015년 「베헤모스」', () => {
  it('원인 재현: 문장부호 기준 없이 "베헤모스"로 찾으면 동명 2편이라 연도 없는 회차는 보류된다', () => {
    expect(pickExactExternalMovie('베헤모스', [doc2015, film2026])).toBeUndefined()
  })
  it('회차 제목이 "베헤모스!"면 문장부호를 뗀 검색어 결과에서도 F/69203을 고른다', () => {
    expect(pickExactExternalMovie('베헤모스', [doc2015, film2026], undefined, undefined, '베헤모스!')).toBe(film2026)
    expect(pickExactExternalMovie('베헤모스!', [doc2015, film2026], undefined, undefined, '베헤모스!')).toBe(film2026)
    expect(pickExactExternalMovie('베헤모스', [doc2015, film2026], 2026, { runtimeMinutes: 126, minAge: 15 }, '베헤모스!')).toBe(film2026)
    // dtryx 광고 포함 회차(+10분)
    expect(pickExactExternalMovie('베헤모스', [doc2015, film2026], undefined, { runtimeMinutes: 137 }, '베헤모스!')).toBe(film2026)
  })
  it('"베헤모스!"라도 상영 시간·등급·연도가 어긋나면 고르지 않는다', () => {
    expect(pickExactExternalMovie('베헤모스', [doc2015, film2026], undefined, { runtimeMinutes: 91 }, '베헤모스!')).toBeUndefined()
    expect(pickExactExternalMovie('베헤모스', [doc2015, film2026], undefined, { minAge: 0 }, '베헤모스!')).toBeUndefined()
    expect(pickExactExternalMovie('베헤모스', [doc2015, film2026], 2015, undefined, '베헤모스!')).toBeUndefined()
  })
  it('느낌표 없는 "베헤모스" 회차는 문장부호로 좁히지 않는다 — 2015년작으로도 2026년작으로도 찍지 않는다', () => {
    expect(pickExactExternalMovie('베헤모스', [doc2015, film2026], undefined, undefined, undefined)).toBeUndefined()
  })
  it('느낌표 없는 회차도 상영 시간이 가리키면 그 한 편을 고른다(기존 규칙 그대로)', () => {
    expect(pickExactExternalMovie('베헤모스', [doc2015, film2026], undefined, { runtimeMinutes: 92 })).toBe(doc2015)
    expect(pickExactExternalMovie('베헤모스', [doc2015, film2026], undefined, { runtimeMinutes: 128 })).toBe(film2026)
  })
})

const row = (id: string, title: string, originalTitle: string, year: number, runtime: number | null, certification: string | null = null): MovieRow => ({
  id, title, original_title: originalTitle, year, runtime_minutes: runtime, certification,
} as MovieRow)

describe('resolveMovieByTitle — DB에서 두 편이 섞이지 않는다', () => {
  const docRow = row('doc-2015', '베헤모스', 'Behemoth', 2015, 91)
  const filmRow = row('6be5d4ab', '베헤모스!', 'Behemoth!', 2026, 127, '15세이상관람가')

  it('"베헤모스!" 회차는 두 편이 다 있어도 「베헤모스!」에 붙는다', () => {
    expect(resolveMovieByTitle('베헤모스!', [docRow, filmRow])).toBe(filmRow)
  })
  it('"베헤모스!" 회차가 DB 2015년작 한 편과 상영 시간이 어긋나면 붙지 않는다', () => {
    expect(resolveMovieByTitle('베헤모스!', [docRow], undefined, { runtimeMinutes: 127 })).toBeUndefined()
  })
  it('"베헤모스" 회차는 두 편이 다 있으면 글자 그대로 같다는 이유로 2015년작을 찍지 않는다', () => {
    expect(resolveMovieByTitle('베헤모스', [docRow, filmRow])).toEqual([docRow, filmRow])
  })
  it('"베헤모스" 회차라도 상영 시간·연도가 가리키면 그 한 편', () => {
    expect(resolveMovieByTitle('베헤모스', [docRow, filmRow], undefined, { runtimeMinutes: 126 })).toBe(filmRow)
    expect(resolveMovieByTitle('베헤모스', [docRow, filmRow], undefined, { runtimeMinutes: 92 })).toBe(docRow)
    expect(resolveMovieByTitle('베헤모스', [docRow, filmRow], 2026)).toBe(filmRow)
  })
  it('DB에 「베헤모스!」만 있을 때 "베헤모스" 회차 — 상영 시간이 2015년 다큐 쪽이면 붙이지 않는다', () => {
    expect(resolveMovieByTitle('베헤모스', [filmRow], undefined, { runtimeMinutes: 91 })).toBeUndefined()
    // 극장이 느낌표만 빼먹은 경우(상영 시간 일치·광고 포함)는 그대로 붙는다
    expect(resolveMovieByTitle('베헤모스', [filmRow], undefined, { runtimeMinutes: 136 })).toBe(filmRow)
    expect(resolveMovieByTitle('베헤모스', [filmRow])).toBe(filmRow)
  })
})

describe('resolveKobisFallbackMovie — KMDb 보류를 문장부호 변형으로 넘지 않는다', () => {
  it('skip 목록은 정규화 제목으로 비교한다 — "베헤모스"가 걸렸으면 "베헤모스!"도 건너뛴다', async () => {
    const fetchJson = vi.fn(async () => ({ movieListResult: { totCnt: 0, movieList: [] } }))
    const searcher = createKobisMovieSearcher({ apiKey: 'k', fetchJson })
    const out = await resolveKobisFallbackMovie(['베헤모스!', '베헤모스'], {}, searcher, new Set(['베헤모스']))
    expect(out.movie).toBeUndefined()
    expect(fetchJson).not.toHaveBeenCalled()
  })
})
