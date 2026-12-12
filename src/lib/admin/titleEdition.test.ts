import { describe, expect, it } from 'vitest'
import type { MovieRow } from './store/converters'
import { candidateMovieTitleCandidates, extractTitleYear, resolveMovieByTitle } from './store'
import { stripEditionSuffix, stripTrailingPunctuation } from './titleEdition'

describe('stripEditionSuffix — 판본·화질 꼬리표', () => {
  it('콜론 뒤 판본 표기를 뗀다 (2026-12-13 실측 제목)', () => {
    expect(stripEditionSuffix('행잉록에서의 소풍: 디렉터스 컷')).toBe('행잉록에서의 소풍')
    expect(stripEditionSuffix('거짓말: 4K 무삭제 완전판')).toBe('거짓말')
    expect(stripEditionSuffix('화양연화 - 4K 리마스터링')).toBe('화양연화')
  })
  it('괄호 판본 표기를 뗀다 — 연도 괄호는 남긴다', () => {
    expect(stripEditionSuffix('샤프트 (4K)')).toBe('샤프트')
    expect(stripEditionSuffix('워킹 걸 (1988) (4K)')).toBe('워킹 걸 (1988)')
    expect(stripEditionSuffix('블레이드 러너 [디렉터스 컷]')).toBe('블레이드 러너')
  })
  it('구분자 없이 붙은 판본 표기도 뗀다', () => {
    expect(stripEditionSuffix('아마데우스 감독판')).toBe('아마데우스')
    expect(stripEditionSuffix('지옥의 묵시록 재개봉')).toBe('지옥의 묵시록')
  })
  it('판본 표기가 아니면 그대로 둔다', () => {
    expect(stripEditionSuffix('블레이드 러너: 파이널 컷')).toBe('블레이드 러너: 파이널 컷')
    expect(stripEditionSuffix('컷')).toBe('컷')
    expect(stripEditionSuffix('암살자(들)')).toBe('암살자(들)')
    // 판본 단어가 제목 안쪽에 있으면 건드리지 않는다
    expect(stripEditionSuffix('감독판 만들기의 기술')).toBe('감독판 만들기의 기술')
  })
  it('꼬리표만 있는 제목은 비우지 않는다', () => {
    expect(stripEditionSuffix('4K')).toBe('4K')
  })
})

describe('stripTrailingPunctuation — 검색어 문장부호', () => {
  it('끝 느낌표·물음표를 뗀다', () => {
    expect(stripTrailingPunctuation('베헤모스!')).toBe('베헤모스')
    expect(stripTrailingPunctuation('누가 그녀를 죽였나?')).toBe('누가 그녀를 죽였나')
  })
  it('문장부호만이면 그대로 둔다', () => {
    expect(stripTrailingPunctuation('!')).toBe('!')
  })
})

describe('candidateMovieTitleCandidates — 판본·문장부호 변형', () => {
  it('원제가 언제나 첫 후보다', () => {
    expect(candidateMovieTitleCandidates('행잉록에서의 소풍: 디렉터스 컷')[0]).toBe('행잉록에서의 소풍: 디렉터스 컷')
    expect(candidateMovieTitleCandidates('베헤모스!')[0]).toBe('베헤모스!')
  })
  it('판본을 뗀 제목과 연도까지 뗀 제목을 후보로 둔다', () => {
    expect(candidateMovieTitleCandidates('행잉록에서의 소풍: 디렉터스 컷')).toContain('행잉록에서의 소풍')
    const working = candidateMovieTitleCandidates('워킹 걸 (1988) (4K)')
    expect(working).toContain('워킹 걸 (1988)')
    expect(working).toContain('워킹 걸')
  })
  it('끝 느낌표를 뗀 검색어 후보를 둔다', () => {
    expect(candidateMovieTitleCandidates('베헤모스!')).toContain('베헤모스')
  })
})

describe('extractTitleYear — 연도 뒤 화질 꼬리표', () => {
  it('"(1988) (4K)"에서 1988을 읽는다', () => {
    expect(extractTitleYear('워킹 걸 (1988) (4K)')).toBe(1988)
  })
  it('꼬리표만 있고 연도가 없으면 undefined', () => {
    expect(extractTitleYear('샤프트 (4K)')).toBeUndefined()
  })
})

const movie = (id: string, title: string, year: number, runtime: number | null, certification: string | null = null): MovieRow => ({
  id, title, year, runtime_minutes: runtime, certification,
} as MovieRow)

describe('resolveMovieByTitle — 로컬 재상영 구제(상영 시간 확인)', () => {
  const passion = movie('passion', '열정', 2008, 115)
  const picnic = movie('picnic', '행잉 록에서의 소풍', 1975, 108)
  const lies = movie('lies', '거짓말', 1999, 95)

  it('제목이 한 편뿐이고 상영 시간이 ±2분이면 연도가 멀어도 고른다', () => {
    expect(resolveMovieByTitle('열정', [passion], 2026, { runtimeMinutes: 115 })).toBe(passion)
    expect(resolveMovieByTitle('열정', [passion], 2026, { runtimeMinutes: 117 })).toBe(passion)
    expect(resolveMovieByTitle('행잉록에서의 소풍', [picnic], 2026, { runtimeMinutes: 108 })).toBe(picnic)
  })
  it('상영 시간이 없거나 어긋나면 지금처럼 보류한다', () => {
    expect(resolveMovieByTitle('열정', [passion], 2026, {})).toBeUndefined()
    expect(resolveMovieByTitle('열정', [passion], 2026, { runtimeMinutes: 125 })).toBeUndefined()
    // 무삭제판처럼 판본이 달라 길이가 바뀐 경우
    expect(resolveMovieByTitle('거짓말', [lies], 2026, { runtimeMinutes: 112 })).toBeUndefined()
    // DB 쪽 러닝타임이 비어 있으면 확인할 수 없다(피닉스 2014 실측)
    expect(resolveMovieByTitle('피닉스', [movie('phoenix', '피닉스', 2014, null)], 2021, { runtimeMinutes: 98 })).toBeUndefined()
  })
  it('DB 영화가 상영 연도보다 새것이면 고르지 않는다 — 재상영 방향만', () => {
    expect(resolveMovieByTitle('열정', [movie('future', '열정', 2030, 115)], 2026, { runtimeMinutes: 115 })).toBeUndefined()
  })
  it('관람 등급이 양쪽에 있고 다르면 고르지 않는다', () => {
    const rated = movie('rated', '열정', 2008, 115, '청소년관람불가')
    expect(resolveMovieByTitle('열정', [rated], 2026, { runtimeMinutes: 115, minAge: 12 })).toBeUndefined()
  })
  it('동명 후보가 둘 이상이면 이 구제를 쓰지 않는다 — 기존 동명 판정 그대로', () => {
    const other = movie('other', '열정', 2016, 115)
    const result = resolveMovieByTitle('열정', [passion, other], 2026, { runtimeMinutes: 115 })
    // 둘 다 115분이라 상영 시간으로 못 가리고, 연도(±2)도 둘 다 어긋나 사람 확인으로 넘어간다
    expect(Array.isArray(result)).toBe(true)
  })
  it('연도가 맞는 단일 후보는 예전처럼 고른다', () => {
    expect(resolveMovieByTitle('열정', [passion], 2009, {})).toBe(passion)
  })
})
