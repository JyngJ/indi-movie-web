import { unstable_cache } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { addDaysIso, toKstIsoDate } from '@/lib/date'
import { INDEX_WINDOW_DAYS } from '@/lib/seo/indexPolicy'
import { pickLaterScreening, type LaterScreening, type LaterScreeningRow } from './laterScreening'

/**
 * 영화 상세 상영 구간(오늘~13일 뒤, getMovieTheaterShowtimes 기본값) 밖의 첫 상영 조회.
 * 구간 안에 상영이 없는 영화에서만 부른다 — 대부분의 영화는 이 조회를 타지 않는다.
 *
 * 24시간 캐시 + 날짜 키(자정이 지나면 구간 끝이 밀린다). 'movie-showtimes' 태그는 크롤 뒤
 * /api/revalidate가 무효화한다(getMovieShowtimesCached와 같은 주기).
 */
const TTL = 86400
/** 첫 상영일의 극장만 쓰니 넉넉한 상한이면 된다 */
const MAX_ROWS = 100

/** 구간 마지막 날 — 이 날보다 뒤의 상영이 "2주 뒤 상영"이다 */
export function laterScreeningAfter(today: string): string {
  return addDaysIso(today, INDEX_WINDOW_DAYS - 1)
}

async function fetchLaterRows(supabase: SupabaseClient, movieId: string, after: string): Promise<LaterScreeningRow[]> {
  const { data, error } = await supabase
    .from('showtimes')
    .select('show_date, theater_id, theaters(name)')
    .eq('movie_id', movieId)
    .eq('is_active', true)
    .gt('show_date', after)
    .order('show_date')
    .limit(MAX_ROWS)
  if (error) throw new Error(`getLaterScreening(${movieId}): ${error.message}`)
  const out: LaterScreeningRow[] = []
  for (const row of data ?? []) {
    const t = (Array.isArray(row.theaters) ? row.theaters[0] : row.theaters) as { name?: string | null } | null
    if (!row.theater_id || !t?.name) continue
    out.push({ showDate: String(row.show_date), theaterId: String(row.theater_id), theaterName: t.name })
  }
  return out
}

const getCached = unstable_cache(
  async (movieId: string, today: string): Promise<LaterScreening | null> =>
    pickLaterScreening(await fetchLaterRows(createSupabaseServerClient(), movieId, laterScreeningAfter(today))),
  ['catalog', 'later-screening'],
  { revalidate: TTL, tags: ['movie-showtimes'] },
)

/** 2주 구간 밖의 첫 상영. 없으면 null */
export function getLaterScreening(movieId: string): Promise<LaterScreening | null> {
  return getCached(movieId, toKstIsoDate(new Date()))
}

/**
 * 2주 구간 밖에만 상영이 있을 수 있는 영화 id 전체 — 사이트맵(getReopenedMovies)이 색인 기준에 쓴다.
 * 구간 안 상영 여부는 호출하는 쪽이 따로 거른다.
 */
export async function getLaterScreeningMovieIds(supabase: SupabaseClient, today: string): Promise<Set<string>> {
  const after = laterScreeningAfter(today)
  const ids = new Set<string>()
  const PAGE = 1000
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase
      .from('showtimes')
      .select('movie_id')
      .eq('is_active', true)
      .not('movie_id', 'is', null)
      .gt('show_date', after)
      .order('id')
      .range(offset, offset + PAGE - 1)
    if (error) throw new Error(`getLaterScreeningMovieIds: ${error.message}`)
    for (const row of data ?? []) ids.add(String(row.movie_id))
    if (!data || data.length < PAGE) break
  }
  return ids
}
