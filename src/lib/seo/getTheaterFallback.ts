import { unstable_cache } from 'next/cache'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { addDaysIso, toKstIsoDate } from '@/lib/date'
import {
  nearestTheatersShowingToday,
  summarizeTheaterPastMovies,
  type NearbyTheater,
  type TheaterPastDay,
  type TheaterPastMovie,
} from '@/lib/catalog/theaterFallback'

/**
 * 상영이 없는 극장 상세의 대체 본문 데이터 (SSR 전용) — 규칙은 catalog/theaterFallback.ts.
 * 상영이 있는 극장에서는 부르지 않는다(TheaterBody).
 *
 * 24시간 캐시 + 날짜 키 — 극장 상세 ISR 주기(24시간)보다 짧게 잡으면 페이지 재생성이 따라 잦아진다
 * (getTheaterDetail 주석). 'screening-index' 태그는 크롤 뒤 /api/revalidate가 무효화한다.
 * 조회가 실패하면 빈 목록 — 대체 본문이 없을 뿐 페이지는 그대로 그린다.
 */

export interface TheaterFallback {
  pastMovies: TheaterPastMovie[]
  nearby: NearbyTheater[]
}

/** 지난 상영작을 보는 기간 — screening_days는 2026-10-13부터 쌓였다 */
const PAST_WINDOW_DAYS = 180
const PAST_ROW_LIMIT = 2000

const compute = unstable_cache(
  async (theaterId: string, today: string): Promise<TheaterFallback> => {
    const supabase = createSupabaseServerClient()

    const [pastRes, theatersRes, todayRes] = await Promise.all([
      supabase
        .from('screening_days')
        .select('movie_id, show_date, movies(title, year)')
        .eq('theater_id', theaterId)
        .lt('show_date', today)
        .gte('show_date', addDaysIso(today, -PAST_WINDOW_DAYS))
        .order('show_date', { ascending: false })
        .limit(PAST_ROW_LIMIT),
      supabase.from('theaters').select('id, name, lat, lng'),
      supabase
        .from('showtimes')
        .select('theater_id, movie_id')
        .eq('is_active', true)
        .eq('show_date', today)
        .limit(5000),
    ])

    const pastRows: TheaterPastDay[] = []
    for (const row of pastRes.data ?? []) {
      const movie = (Array.isArray(row.movies) ? row.movies[0] : row.movies) as
        { title?: string | null; year?: number | null } | null
      if (!movie?.title || !row.movie_id) continue
      pastRows.push({
        movieId: String(row.movie_id),
        movieTitle: movie.title,
        year: movie.year ?? null,
        showDate: String(row.show_date),
      })
    }

    const moviesByTheater = new Map<string, Set<string>>()
    for (const row of todayRes.data ?? []) {
      if (!row.theater_id || !row.movie_id) continue
      const key = String(row.theater_id)
      const set = moviesByTheater.get(key) ?? new Set<string>()
      set.add(String(row.movie_id))
      moviesByTheater.set(key, set)
    }

    const points = (theatersRes.data ?? []).map((t) => ({
      id: String(t.id),
      name: String(t.name),
      lat: t.lat == null ? null : Number(t.lat),
      lng: t.lng == null ? null : Number(t.lng),
      todayMovieCount: moviesByTheater.get(String(t.id))?.size ?? 0,
    }))
    const self = points.find((p) => p.id === theaterId)

    return {
      pastMovies: summarizeTheaterPastMovies(pastRows, today),
      nearby: self ? nearestTheatersShowingToday(self, points) : [],
    }
  },
  ['seo', 'theater-fallback'],
  { revalidate: 86400, tags: ['screening-index'] },
)

export function getTheaterFallback(theaterId: string): Promise<TheaterFallback> {
  return compute(theaterId, toKstIsoDate(new Date()))
}
