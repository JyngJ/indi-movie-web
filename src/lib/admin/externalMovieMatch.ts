// ================================
// 외부 영화 DB(KMDb·KOBIS) 후보 판정 — 순수 함수
// ================================
//
// admin/store.ts에 있던 KMDb 판정 규칙을 그대로 옮겼다. KOBIS fallback(admin/kobisFallback)이
// 같은 규칙을 쓰도록 공유하기 위해서다. 동작은 바꾸지 않았다.

import type { AdminExternalMovie } from '@/types/admin'
import { isIdentityCompatible, pickByRuntime, type ListingIdentity } from '@/lib/admin/runtimeDisambiguation'
import { narrowByPunctuatedTitle } from '@/lib/admin/titleEdition'
import { normalizeLooseMovieTitle, normalizeMatchText } from '@/lib/text/movieTitleMatch'

export function isYearMatch(movieYear: number | null | undefined, expectedYear?: number) {
  if (movieYear == null || expectedYear == null) return false
  // ±2: movies.year는 제작연도, 크롤 release_year는 국내 개봉연도라 1~2년 시차가 흔함
  // (예: 사무라이 타임슬리퍼 — 제작 2024, 국내 개봉 2026)
  return Math.abs(movieYear - expectedYear) <= 2
}

// 후보가 여러 개면 개봉연도가 맞는 것을 우선한다. 후보가 1개뿐이고 연도가 어긋나면
// 동명이인 영화로 보고 매칭을 보류해 다음 단계로 넘긴다.
// 후보가 2개 이상인데 연도 정보가 없으면 어느 쪽인지 가릴 수 없으므로 보류한다.
export function pickExternalMovieMatch(matches: AdminExternalMovie[], expectedYear?: number, identity?: ListingIdentity) {
  if (matches.length === 0) return undefined
  // pickMovieMatch와 같은 이유로 상영 시간이 먼저 — KMDb는 동명 단편이 흔하다(최종면접 2012·2021·2026)
  const byRuntime = identity && pickByRuntime(matches, identity)
  if (byRuntime) return byRuntime
  if (matches.length === 1) {
    const only = matches[0]
    if (expectedYear != null && !isYearMatch(only.year, expectedYear)) return undefined
    return only
  }
  return matches.find((movie) => isYearMatch(movie.year, expectedYear))
}

type TitledMovie = { title: string; originalTitle?: string }

export function exactExternalTitleMatches<T extends TitledMovie>(title: string, movies: T[]) {
  const normalizedTitle = normalizeMatchText(title)
  const looseTitle = normalizeLooseMovieTitle(title)
  return movies.filter((movie) =>
    normalizeMatchText(movie.title) === normalizedTitle ||
    (movie.originalTitle ? normalizeMatchText(movie.originalTitle) === normalizedTitle : false) ||
    normalizeLooseMovieTitle(movie.title) === looseTitle ||
    (movie.originalTitle ? normalizeLooseMovieTitle(movie.originalTitle) === looseTitle : false),
  )
}

/**
 * pickExactExternalMovie가 보는 세 단계 후보군. 어느 단계에도 안 드는 후보는 절대 골라지지 않는다.
 * KOBIS fallback은 이걸로 상세 조회 대상을 미리 줄인다.
 */
export function externalTitleTiers<T extends TitledMovie>(title: string, movies: T[]) {
  const normalizedTitle = normalizeMatchText(title)
  const looseTitle = normalizeLooseMovieTitle(title)

  // 1순위: 정규화 exact match
  const exact = exactExternalTitleMatches(title, movies)

  // 2순위: 띄어쓰기/조사 차이 정도의 근접 제목만 허용한다.
  const fuzzy = movies.filter((movie) => {
    const candidates = [movie.title, movie.originalTitle].filter((value): value is string => Boolean(value))
    return candidates.some((candidate) => {
      const current = normalizeLooseMovieTitle(candidate)
      return current.length >= 6 && looseTitle.length >= 6 && titleSimilarity(current, looseTitle) >= 0.88
    })
  })

  // 3순위: 충분히 긴 검색어에 한해 부분 일치. 짧은 제목은 오매칭 위험이 커서 제외한다.
  const partial = normalizedTitle.length < 5 ? [] : movies.filter((movie) => {
    const t = normalizeMatchText(movie.title)
    const original = movie.originalTitle ? normalizeMatchText(movie.originalTitle) : ''
    return t.includes(normalizedTitle) ||
      normalizedTitle.includes(t) ||
      (original.length >= 5 && (original.includes(normalizedTitle) || normalizedTitle.includes(original)))
  })

  return { exact, fuzzy, partial }
}

// 재상영 판정. 크롤 release_year는 재개봉 연도라 고전은 제작연도와 수십 년 벌어진다
// (사탄탱고 1994 → 2026). ±2 연도 검사에 걸려 동명이인으로 버려지던 경우를 구제한다.
// KMDB에 같은 제목이 딱 한 편이고 그게 기대 연도보다 오래됐으면 동명 신작이 아니라 재상영으로 본다.
// 같은 제목이 여러 편이면(파멸 1961·1970·1988) 어느 쪽인지 가릴 수 없으니 사람 확인으로 넘긴다.
export function pickRereleaseExternalMovie(title: string, movies: AdminExternalMovie[], expectedYear?: number) {
  if (expectedYear == null) return undefined
  const exactMatches = exactExternalTitleMatches(title, movies)
  if (exactMatches.length !== 1) return undefined
  const only = exactMatches[0]
  if (only.year == null || only.year >= expectedYear) return undefined
  return only
}

/**
 * @param punctuatedTitle 회차 원래 제목 중 ! ?가 있는 것(예: "베헤모스!"). 검색어는 문장부호를 뗀
 *   "베헤모스"일 수 있어서 따로 받는다. 정확 단계의 동명 후보 중 문장부호까지 같은 게 한 편뿐이면
 *   그 한 편으로 좁히되, 상영 시간·등급이 회차와 어긋나면 고르지 않는다(근거: titleEdition 주석).
 */
export function pickExactExternalMovie(
  title: string,
  movies: AdminExternalMovie[],
  expectedYear?: number,
  identity?: ListingIdentity,
  punctuatedTitle?: string,
) {
  const tiers = externalTitleTiers(title, movies)
  const narrowed = narrowByPunctuatedTitle(punctuatedTitle, tiers.exact)
  if (narrowed.length === 1 && narrowed.length < tiers.exact.length) {
    const only = narrowed[0]
    return isIdentityCompatible(only, identity) ? pickExternalMovieMatch(narrowed, expectedYear, identity) : undefined
  }
  return pickExternalMovieMatch(tiers.exact, expectedYear, identity)
    ?? pickExternalMovieMatch(tiers.fuzzy, expectedYear, identity)
    ?? pickExternalMovieMatch(tiers.partial, expectedYear, identity)
}

export function titleSimilarity(a: string, b: string) {
  if (a === b) return 1
  const distance = levenshteinDistance(a, b)
  return 1 - distance / Math.max(a.length, b.length)
}

function levenshteinDistance(a: string, b: string) {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index)

  for (let i = 0; i < a.length; i++) {
    let northwest = previous[0]
    previous[0] = i + 1

    for (let j = 0; j < b.length; j++) {
      const deletion = previous[j + 1] + 1
      const insertion = previous[j] + 1
      const substitution = northwest + (a[i] === b[j] ? 0 : 1)
      northwest = previous[j + 1]
      previous[j + 1] = Math.min(deletion, insertion, substitution)
    }
  }

  return previous[b.length]
}
