// KOBIS 영화 검색 — KMDb가 못 잡은 영화의 자동 매칭 fallback용 어댑터
//
// searchMovieList(제목 → 후보 목록) → searchMovieInfo(movieCd → 상세) 두 단계를 호출하고,
// 결과를 KMDb와 같은 AdminExternalMovie 꼴로 돌려준다. 판정(어느 후보를 고를지)은 하지 않는다 —
// 그건 admin/kobisFallback이 KMDb와 같은 규칙으로 한다.
//
// 실패는 전부 "결과 없음"으로 삼킨다. KOBIS가 죽거나 키가 틀려도 크롤·자동 매칭은 계속 돌아야 한다.

import type { AdminExternalMovie } from '@/types/admin'
import { KOBIS_BASE, defaultKobisFetchJson, readKobisFault } from './client'
import type { KobisFetchJson } from './types'

/** searchMovieList 한 번에 받는 후보 수. KOBIS는 "포함" 검색이라 짧은 제목은 정확히 같은 제목이 뒤로 밀린다. */
export const KOBIS_LIST_ITEMS_PER_PAGE = 50

export interface KobisMovieListItem {
  movieCd: string
  movieNm: string
  movieNmEn?: string
  /** "YYYY" 또는 빈 문자열 */
  prdtYear?: string
  /** "YYYYMMDD" 또는 빈 문자열 */
  openDt?: string
}

export interface KobisMovieInfo extends KobisMovieListItem {
  movieNmOg?: string
  showTm?: string
  nations: string[]
  genres: string[]
  directors: string[]
  /** audits[].watchGradeNm — "12세이상관람가" 등 */
  watchGrades: string[]
}

/** 호출 결과. ok=false는 키 없음·HTTP 오류·타임아웃·faultInfo·형식 이상을 모두 포함한다. */
export type KobisResult<T> = { ok: true; value: T } | { ok: false; reason: string; fatal?: boolean }

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : ''
}

function names(list: unknown, ...keys: string[]): string[] {
  if (!Array.isArray(list)) return []
  const values = list.map((item) => {
    if (!item || typeof item !== 'object') return ''
    const record = item as Record<string, unknown>
    for (const key of keys) {
      const value = text(record[key])
      if (value) return value
    }
    return ''
  })
  return Array.from(new Set(values.filter(Boolean)))
}

/** 키 오류(3200xx)는 이번 실행 내내 같은 결과라 더 부르지 않는다 */
function isFatalFault(errorCode?: string) {
  return errorCode != null && /^3200\d\d$/.test(errorCode)
}

async function callKobis(url: string, fetchJson: KobisFetchJson): Promise<KobisResult<Record<string, unknown>>> {
  let json: unknown
  try {
    json = await fetchJson(url)
  } catch (error) {
    // 오류 메시지에 URL(키 포함)이 섞일 수 있어 이름만 남긴다
    const name = error instanceof Error ? (error.name === 'Error' ? error.message.replace(/key=[^&\s]+/g, 'key=***') : error.name) : 'unknown'
    return { ok: false, reason: `KOBIS 요청 실패: ${name}` }
  }
  const fault = readKobisFault(json)
  if (fault) {
    return { ok: false, reason: `KOBIS 오류 ${fault.errorCode ?? '?'}: ${fault.message ?? ''}`.trim(), fatal: isFatalFault(fault.errorCode) }
  }
  if (!json || typeof json !== 'object') return { ok: false, reason: 'KOBIS 응답 형식이 예상과 달라요' }
  return { ok: true, value: json as Record<string, unknown> }
}

function parseListItem(raw: unknown): KobisMovieListItem | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const record = raw as Record<string, unknown>
  const movieCd = text(record.movieCd)
  const movieNm = text(record.movieNm)
  if (!movieCd || !movieNm) return undefined
  return {
    movieCd,
    movieNm,
    movieNmEn: text(record.movieNmEn) || undefined,
    prdtYear: text(record.prdtYear) || undefined,
    openDt: text(record.openDt) || undefined,
  }
}

export async function searchKobisMovieList(
  apiKey: string,
  movieNm: string,
  fetchJson: KobisFetchJson = defaultKobisFetchJson,
  itemPerPage = KOBIS_LIST_ITEMS_PER_PAGE,
): Promise<KobisResult<KobisMovieListItem[]>> {
  const url = `${KOBIS_BASE}/movie/searchMovieList.json?key=${encodeURIComponent(apiKey)}&movieNm=${encodeURIComponent(movieNm)}&itemPerPage=${itemPerPage}`
  const res = await callKobis(url, fetchJson)
  if (!res.ok) return res
  const result = res.value.movieListResult
  if (!result || typeof result !== 'object') return { ok: false, reason: 'KOBIS 응답에 movieListResult가 없어요' }
  const list = (result as Record<string, unknown>).movieList
  if (list != null && !Array.isArray(list)) return { ok: false, reason: 'KOBIS movieList 형식이 예상과 달라요' }
  return { ok: true, value: (list ?? []).map(parseListItem).filter((item): item is KobisMovieListItem => Boolean(item)) }
}

export async function fetchKobisMovieInfo(
  apiKey: string,
  movieCd: string,
  fetchJson: KobisFetchJson = defaultKobisFetchJson,
): Promise<KobisResult<KobisMovieInfo>> {
  const url = `${KOBIS_BASE}/movie/searchMovieInfo.json?key=${encodeURIComponent(apiKey)}&movieCd=${encodeURIComponent(movieCd)}`
  const res = await callKobis(url, fetchJson)
  if (!res.ok) return res
  const result = res.value.movieInfoResult
  const info = result && typeof result === 'object' ? (result as Record<string, unknown>).movieInfo : undefined
  const base = parseListItem(info)
  if (!base) return { ok: false, reason: 'KOBIS movieInfo 형식이 예상과 달라요' }
  const record = info as Record<string, unknown>
  return {
    ok: true,
    value: {
      ...base,
      movieNmOg: text(record.movieNmOg) || undefined,
      showTm: text(record.showTm) || undefined,
      nations: names(record.nations, 'nationNm'),
      genres: names(record.genres, 'genreNm'),
      directors: names(record.directors, 'peopleNm'),
      watchGrades: names(record.audits, 'watchGradeNm'),
    },
  }
}

/** prdtYear, 없으면 openDt 앞 4자리. 1888~2100 정수가 아니면 undefined — 올해로 채우지 않는다. */
export function kobisYear(item: Pick<KobisMovieListItem, 'prdtYear' | 'openDt'>): number | undefined {
  for (const raw of [item.prdtYear, item.openDt?.slice(0, 4)]) {
    if (!raw || !/^\d{4}$/.test(raw)) continue
    const year = Number(raw)
    if (Number.isInteger(year) && year >= 1888 && year <= 2100) return year
  }
  return undefined
}

function kobisOpenDate(openDt?: string) {
  const compact = openDt?.replace(/-/g, '')
  if (!compact || !/^\d{8}$/.test(compact)) return undefined
  return `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`
}

function kobisRuntime(showTm?: string) {
  if (!showTm || !/^\d+$/.test(showTm)) return undefined
  const minutes = Number(showTm)
  return minutes > 0 && minutes < 1000 ? minutes : undefined
}

/**
 * 상세를 KMDb와 같은 꼴로 옮긴다. movieId·movieSeq는 비운다 — KOBIS movieCd를 KMDb 식별자
 * 자리에 두면 저장 경로에서 kmdb_id로 새어 들어갈 수 있다. movieCd는 externalId(`kobis:…`)에만 둔다.
 * 포스터는 KOBIS 상세에 없으므로 비운다. 연도를 알 수 없으면 undefined(저장·자동 매칭 불가).
 */
export function kobisInfoToExternalMovie(info: KobisMovieInfo): AdminExternalMovie | undefined {
  const year = kobisYear(info)
  if (year == null) return undefined
  return {
    provider: 'kobis',
    externalId: `kobis:${info.movieCd}`,
    movieId: '',
    movieSeq: '',
    title: info.movieNm,
    originalTitle: info.movieNmEn || info.movieNmOg || undefined,
    year,
    openDate: kobisOpenDate(info.openDt),
    genre: info.genres,
    director: info.directors,
    nation: info.nations[0] || undefined,
    runtimeMinutes: kobisRuntime(info.showTm),
    certification: info.watchGrades[0] || undefined,
  }
}

export function kobisMovieCdOf(movie: Pick<AdminExternalMovie, 'provider' | 'externalId'>) {
  return movie.provider === 'kobis' && movie.externalId.startsWith('kobis:') ? movie.externalId.slice('kobis:'.length) : undefined
}

export interface KobisMovieSearcher {
  /** 키가 있고 이번 실행에서 키 오류가 나지 않았는지 */
  readonly enabled: boolean
  list(title: string): Promise<KobisResult<KobisMovieListItem[]>>
  info(movieCd: string): Promise<KobisResult<KobisMovieInfo>>
}

export interface KobisMovieSearcherOptions {
  /** 기본은 process.env.KOBIS_API_KEY */
  apiKey?: string
  fetchJson?: KobisFetchJson
}

/**
 * 한 번의 실행(자동 매칭·승인 한 번) 동안 쓰는 검색기. 같은 제목·같은 movieCd는 실패까지 포함해
 * 다시 부르지 않는다. 키 오류(faultInfo 3200xx)가 한 번 나면 남은 호출을 모두 건너뛴다.
 * 모듈 전역이 아니라 실행마다 새로 만든다 — 장수 서버에서 부정 결과가 영원히 남지 않게.
 */
export function createKobisMovieSearcher(options: KobisMovieSearcherOptions = {}): KobisMovieSearcher {
  const apiKey = (options.apiKey ?? process.env.KOBIS_API_KEY ?? '').trim()
  const fetchJson = options.fetchJson ?? defaultKobisFetchJson
  const listCache = new Map<string, Promise<KobisResult<KobisMovieListItem[]>>>()
  const infoCache = new Map<string, Promise<KobisResult<KobisMovieInfo>>>()
  let disabledReason: string | undefined = apiKey ? undefined : 'KOBIS_API_KEY 없음'

  const guard = async <T>(run: () => Promise<KobisResult<T>>): Promise<KobisResult<T>> => {
    if (disabledReason) return { ok: false, reason: disabledReason }
    try {
      const res = await run()
      if (!res.ok && res.fatal) disabledReason = res.reason
      return res
    } catch {
      return { ok: false, reason: 'KOBIS 처리 중 예외' }
    }
  }

  return {
    get enabled() {
      return !disabledReason
    },
    list(title) {
      const key = title.trim().replace(/\s+/g, ' ')
      if (!key) return Promise.resolve({ ok: true, value: [] })
      let cached = listCache.get(key)
      if (!cached) {
        cached = guard(() => searchKobisMovieList(apiKey, key, fetchJson))
        listCache.set(key, cached)
      }
      return cached
    },
    info(movieCd) {
      let cached = infoCache.get(movieCd)
      if (!cached) {
        cached = guard(() => fetchKobisMovieInfo(apiKey, movieCd, fetchJson))
        infoCache.set(movieCd, cached)
      }
      return cached
    },
  }
}
