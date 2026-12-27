import type { Movie } from '@/types/api'

/**
 * /api/public/showtimes-window 응답 형식.
 *
 * 펼친 형식(Expanded)은 회차마다 영화·극장 객체를 통째로 싣는다. 영화 한 편에 회차가 수십 개라
 * 같은 영화 정보가 수십 번 반복돼, 지도(7일 구간) 응답 하나가 수백 KB였다(2026-12 Fast Origin
 * Transfer 상위 1위). 압축 형식(Compact)은 영화·극장을 id별로 한 번씩만 싣고 회차는 id로 가리킨다.
 * 필드는 하나도 빼지 않는다 — 클라이언트가 expand로 펼치면 예전과 같은 행이 된다.
 */
export interface ShowtimesWindowTheater {
  id: string
  name: string
  city: string
  lat?: number
  lng?: number
}

export interface ShowtimesWindowRow {
  id: string
  theaterId: string
  movieId: string
  showDate: string
  showTime: string
  seatAvailable?: number
  seatTotal?: number
  bookingUrl?: string
  theater: ShowtimesWindowTheater | null
  movie: Movie | null
}

export type CompactShowtime = Omit<ShowtimesWindowRow, 'theater' | 'movie'>

export interface CompactShowtimesWindow {
  showtimes: CompactShowtime[]
  movies: Record<string, Movie>
  theaters: Record<string, ShowtimesWindowTheater>
}

export function compactShowtimesWindow(rows: ShowtimesWindowRow[]): CompactShowtimesWindow {
  const movies: Record<string, Movie> = {}
  const theaters: Record<string, ShowtimesWindowTheater> = {}
  const showtimes: CompactShowtime[] = []
  for (const { movie, theater, ...rest } of rows) {
    if (movie && !(rest.movieId in movies)) movies[rest.movieId] = movie
    if (theater && !(rest.theaterId in theaters)) theaters[rest.theaterId] = theater
    showtimes.push(rest)
  }
  return { showtimes, movies, theaters }
}

export function expandShowtimesWindow(payload: CompactShowtimesWindow): ShowtimesWindowRow[] {
  return payload.showtimes.map((s) => ({
    ...s,
    movie: payload.movies[s.movieId] ?? null,
    theater: payload.theaters[s.theaterId] ?? null,
  }))
}
