import { calculateDistanceKm } from '@/lib/map/distanceUtils'
import { pastScreeningDateLabel } from './pastScreenings'

/**
 * 상영이 없는 극장 상세의 대체 본문 (2026-12) — 순수 모듈, Next·Supabase를 모른다.
 *
 * 상영 없는 극장 86곳(2026-12-26)이 "오늘은 등록된 상영이 없어요"뿐인 같은 틀로 색인돼 있었다.
 * 그래도 지난 30일 검색 유입이 약 1,570회라 색인에서 빼기보다 이 사이트에만 있는 내용을 채운다:
 * 이 극장에서 지난번에 상영한 영화(screening_days), 근처에서 오늘 상영 중인 극장, 극장 공식 채널.
 * 영화 상세의 '지난 상영'(pastScreenings.ts)과 같은 판단이다.
 */

export interface TheaterPastDay {
  movieId: string
  movieTitle: string
  year: number | null
  /** YYYY-MM-DD */
  showDate: string
}

export interface TheaterPastMovie {
  movieId: string
  movieTitle: string
  year: number | null
  firstDate: string
  lastDate: string
  /** 화면 문구 — "11월 2일 (일) ~ 11월 20일 (목)" */
  period: string
}

/** 지난 상영작 목록 상한 */
export const PAST_MOVIE_LIMIT = 12

/** 오늘 이전 기록을 영화별로 묶고 마지막 상영이 늦은 영화부터 */
export function summarizeTheaterPastMovies(
  rows: readonly TheaterPastDay[],
  today: string,
  limit = PAST_MOVIE_LIMIT,
): TheaterPastMovie[] {
  const byMovie = new Map<string, Omit<TheaterPastMovie, 'period'>>()
  for (const r of rows) {
    if (r.showDate >= today) continue
    const m = byMovie.get(r.movieId)
    if (!m) {
      byMovie.set(r.movieId, { movieId: r.movieId, movieTitle: r.movieTitle, year: r.year, firstDate: r.showDate, lastDate: r.showDate })
      continue
    }
    if (r.showDate < m.firstDate) m.firstDate = r.showDate
    if (r.showDate > m.lastDate) m.lastDate = r.showDate
  }
  return [...byMovie.values()]
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.movieTitle.localeCompare(b.movieTitle))
    .slice(0, limit)
    .map((m) => ({
      ...m,
      period: m.firstDate === m.lastDate
        ? pastScreeningDateLabel(m.firstDate, today)
        : `${pastScreeningDateLabel(m.firstDate, today)} ~ ${pastScreeningDateLabel(m.lastDate, today)}`,
    }))
}

export interface TheaterPoint {
  id: string
  name: string
  lat: number | null
  lng: number | null
  /** 오늘 상영 편수 */
  todayMovieCount: number
}

export interface NearbyTheater {
  id: string
  name: string
  /** 화면 문구 — "3.2km" (화면 문구 규범: 숫자와 단위 붙여쓰기) */
  distance: string
  todayMovieCount: number
}

/** 근처 극장 상한과 반경 — 반경 밖은 "근처"라고 부르기 어렵다 */
export const NEARBY_LIMIT = 3
export const NEARBY_MAX_KM = 50

/** "100m 안" · "430m" · "3.2km" — 같은 건물의 극장(좌표가 거의 같음)이 "0m"로 보이지 않게 한다 */
export function formatNearbyDistance(km: number): string {
  if (km < 0.1) return '100m 안'
  if (km < 1) return `${Math.round(km * 1000)}m`
  return `${km.toFixed(1)}km`
}

/** 오늘 상영이 있는 다른 극장 중 가까운 순 */
export function nearestTheatersShowingToday(
  origin: { id: string; lat: number | null; lng: number | null },
  theaters: readonly TheaterPoint[],
  limit = NEARBY_LIMIT,
  maxKm = NEARBY_MAX_KM,
): NearbyTheater[] {
  const out: { t: TheaterPoint; km: number }[] = []
  for (const t of theaters) {
    if (t.id === origin.id || t.todayMovieCount <= 0) continue
    const km = calculateDistanceKm(origin.lat, origin.lng, t.lat, t.lng)
    if (km == null || km > maxKm) continue
    out.push({ t, km })
  }
  return out
    .sort((a, b) => a.km - b.km)
    .slice(0, limit)
    .map(({ t, km }) => ({
      id: t.id,
      name: t.name,
      distance: formatNearbyDistance(km),
      todayMovieCount: t.todayMovieCount,
    }))
}
