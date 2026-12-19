// ================================
// KOBIS fallback — KMDb가 못 잡은 회차 제목을 KOBIS에서 찾는다
// ================================
//
// 씨네21 검색 페이지가 서버 렌더 결과를 안 줘서(JS 셸) 씨네21 fallback이 늘 null이었다.
// 그 자리를 KOBIS OpenAPI로 바꾼다. 판정은 KMDb와 같은 규칙(externalMovieMatch)에
// "확신 없으면 보류"를 하나 더 얹는다 — KOBIS는 상업·독립·단편을 다 담아 동명작이 훨씬 많다.
//
// 이 모듈은 고르기만 한다. 저장은 kobisImport가 한다. 어떤 실패도 밖으로 던지지 않는다.

import type { AdminExternalMovie } from '@/types/admin'
import { pickByRuntime, type ListingIdentity } from '@/lib/admin/runtimeDisambiguation'
import {
  exactExternalTitleMatches,
  externalTitleTiers,
  isYearMatch,
  pickExactExternalMovie,
  pickRereleaseExternalMovie,
} from '@/lib/admin/externalMovieMatch'
import { normalizeMatchText } from '@/lib/text/movieTitleMatch'
import { kobisInfoToExternalMovie, type KobisMovieListItem, type KobisMovieSearcher } from '@/lib/kobis/searchMovie'

/** 제목이 그럴듯한 후보가 이보다 많으면 상세를 다 부르지 않고 보류한다(호출량·오매칭 둘 다 막는다) */
export const KOBIS_MAX_INFO_LOOKUPS = 5

export interface KobisPickContext {
  /** 크롤 release_year 또는 제목 괄호 연도 */
  expectedYear?: number
  /** 제목 끝 괄호 연도 — 있으면 재상영 구제를 하지 않는다(KMDb 경로와 같음) */
  titleYear?: number
  identity?: ListingIdentity
}

/** 동명 판정용 후보 — 연도가 없어 저장 못 하는 KOBIS 후보도 담는다 */
export interface KobisPoolEntry {
  externalId: string
  title: string
  originalTitle?: string
  year?: number
  runtimeMinutes?: number
  certification?: string
}

export type KobisFallbackOutcome =
  | { movie: AdminExternalMovie; reason?: undefined }
  | { movie?: undefined; reason: string }

/**
 * KMDb와 같은 판정(pickExactExternalMovie → 재상영 구제)을 한 뒤, 같은 제목 후보가 여럿이면
 * 러닝타임이 그 한 편을 가리켰거나 기대 연도(±2)에 드는 게 딱 하나일 때만 받아들인다.
 *
 * @param movies 연도가 있는(저장 가능한) 후보 — 상세 조회까지 끝난 것
 * @param sameTitlePool 연도가 없어 저장은 못 해도 "같은 제목이 또 있다"는 사실은 세야 하는 후보까지 포함한 전체
 */
export function pickKobisFallbackMovie(
  title: string,
  movies: AdminExternalMovie[],
  context: KobisPickContext = {},
  sameTitlePool: KobisPoolEntry[] = movies,
): AdminExternalMovie | undefined {
  const { expectedYear, titleYear, identity } = context
  const picked = pickExactExternalMovie(title, movies, expectedYear, identity)
    ?? (titleYear == null ? pickRereleaseExternalMovie(title, movies, expectedYear) : undefined)
  if (!picked) return undefined

  // 경쟁 후보: 고른 영화가 나온 제목 단계(정확·근접·부분)의 후보 + 고른 영화와 제목이 같은 후보.
  // 연도가 없어 저장 못 하는 후보도 "또 있다"는 사실은 센다.
  const tiers = externalTitleTiers(title, sameTitlePool)
  const tier = [tiers.exact, tiers.fuzzy, tiers.partial].find((rows) => rows.some((row) => sameMovie(row, picked))) ?? []
  const group = uniqueMovies([...tier, ...exactExternalTitleMatches(picked.title, sameTitlePool)])
  if (group.length <= 1) return picked

  const byRuntime = identity ? pickByRuntime(group, identity) : undefined
  if (byRuntime && sameMovie(byRuntime, picked)) return picked

  if (expectedYear == null) return undefined
  const yearMatches = group.filter((movie) => isYearMatch(movie.year, expectedYear))
  if (yearMatches.length !== 1 || !sameMovie(yearMatches[0], picked)) return undefined
  return picked
}

function uniqueMovies<T extends object>(rows: T[]) {
  const seen = new Set<string | T>()
  return rows.filter((row) => {
    const externalId = (row as { externalId?: unknown }).externalId
    const key = typeof externalId === 'string' ? externalId : row
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function sameMovie(a: object, b: AdminExternalMovie) {
  if (a === b) return true
  const externalId = (a as { externalId?: unknown }).externalId
  return typeof externalId === 'string' && externalId === b.externalId
}

/**
 * 제목 후보들을 순서대로 KOBIS에서 찾아 한 편을 고른다. 못 고르면 이유와 함께 보류.
 * - skipTitles: KMDb에 같은 제목이 있었던 제목 — KMDb가 일부러 보류한 동명 판단을 KOBIS가 뒤집지 않게 건너뛴다.
 *   정규화 제목으로 비교한다 — "베헤모스"가 걸렸으면 "베헤모스!"도 같은 제목이다.
 */
export async function resolveKobisFallbackMovie(
  titles: string[],
  context: KobisPickContext,
  searcher: KobisMovieSearcher,
  skipTitles: ReadonlySet<string> = new Set(),
): Promise<KobisFallbackOutcome> {
  if (!searcher.enabled) return { reason: 'KOBIS fallback 꺼짐(키 없음 또는 키 오류)' }

  const skipKeys = new Set(Array.from(skipTitles, (title) => normalizeMatchText(title)))
  let lastReason = 'KOBIS 후보 없음'
  for (const title of titles) {
    if (skipKeys.has(normalizeMatchText(title))) continue
    try {
      const list = await searcher.list(title)
      if (!list.ok) {
        lastReason = list.reason
        if (!searcher.enabled) break
        continue
      }

      const tiers = externalTitleTiers(title, list.value.map(listItemAsTitled))
      const plausible = uniqueByCd([...tiers.exact, ...tiers.fuzzy, ...tiers.partial])
      if (plausible.length === 0) continue
      if (plausible.length > KOBIS_MAX_INFO_LOOKUPS) {
        lastReason = `KOBIS 후보 ${plausible.length}편 — 확인 필요: ${title}`
        continue
      }

      const movies: AdminExternalMovie[] = []
      const pool: KobisPoolEntry[] = []
      let infoFailed = false
      for (const item of plausible) {
        const info = await searcher.info(item.item.movieCd)
        if (!info.ok) {
          infoFailed = true
          lastReason = info.reason
          break
        }
        const movie = kobisInfoToExternalMovie(info.value)
        if (movie) movies.push(movie)
        pool.push(movie ?? {
          externalId: `kobis:${info.value.movieCd}`,
          title: info.value.movieNm,
          originalTitle: info.value.movieNmEn || info.value.movieNmOg,
        })
      }
      // 상세를 일부라도 못 받으면 동명 판정이 불완전하다 — 고르지 않는다
      if (infoFailed) {
        if (!searcher.enabled) break
        continue
      }

      const picked = pickKobisFallbackMovie(title, movies, context, pool)
      if (picked) return { movie: picked }
      lastReason = `KOBIS 후보를 가릴 수 없음 — 확인 필요: ${title}`
    } catch {
      lastReason = 'KOBIS 처리 중 예외'
    }
  }
  return { reason: lastReason }
}

function listItemAsTitled(item: KobisMovieListItem) {
  return { item, title: item.movieNm, originalTitle: item.movieNmEn }
}

function uniqueByCd<T extends { item: KobisMovieListItem }>(rows: T[]) {
  const seen = new Set<string>()
  return rows.filter((row) => {
    if (seen.has(row.item.movieCd)) return false
    seen.add(row.item.movieCd)
    return true
  })
}
