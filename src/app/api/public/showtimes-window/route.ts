import { parseShowtimesWindowQuery } from '@/lib/showtimes/windowQuery'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { movieRowToMovie } from '@/lib/supabase/movieRow'
import { enforceRateLimit } from '@/lib/rateLimit/guard'
import { RATE_LIMIT_POLICIES } from '@/lib/rateLimit/policies'
import { SHOWTIME_API_CACHE } from '@/lib/http/cachePolicy'

export const dynamic = 'force-dynamic'

/**
 * 기간 내 활성 상영 시간표 + 영화/극장 조인 결과.
 * 여러 클라이언트 훅(심야/매진임박/지도/큐레이션 오늘회차)이 공유하는 단일 서버 라우트 —
 * 브라우저가 Supabase REST를 직접 조인 호출하던 걸 여기로 모아 CDN 캐시로 egress를 줄인다.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const result = parseShowtimesWindowQuery({
    from: searchParams.get('from'),
    to: searchParams.get('to'),
    theaterId: searchParams.get('theaterId'),
    minSeatTotal: searchParams.get('minSeatTotal'),
  }, new Date())
  if (result.error !== undefined) {
    return Response.json({ error: result.error }, { status: 400 })
  }
  const { from, to, theaterId, minSeatTotal } = result.query

  // 여기까지 오면 CDN 캐시 미스라는 뜻 — 미스 자체를 IP당 제한해 조인 쿼리 폭주를 끊는다.
  const limited = await enforceRateLimit(request, RATE_LIMIT_POLICIES.showtimesWindow)
  if (limited) return limited

  const supabase = createSupabaseAdminClient()
  let query = supabase
    .from('showtimes')
    .select(`
      id,
      theater_id,
      movie_id,
      show_date,
      show_time,
      seat_available,
      seat_total,
      booking_url,
      theaters(id, name, city, lat, lng),
      movies(id, title, original_title, year, poster_url, genre, director, nation, kmdb_id, tmdb_id)
    `)
    .eq('is_active', true)
    .gte('show_date', from)
    .lte('show_date', to)
    .order('show_date', { ascending: true })
    .order('show_time', { ascending: true })
    .limit(5000)

  if (theaterId) query = query.eq('theater_id', theaterId)
  if (minSeatTotal != null) query = query.gt('seat_total', minSeatTotal)

  const { data, error } = await query
  if (error) return Response.json({ error: error.message }, { status: 500 })

  const rows = (data ?? []).map((r) => {
    const m = r.movies as unknown as Record<string, unknown> | null
    const t = r.theaters as unknown as Record<string, unknown> | null
    return {
      id: r.id,
      theaterId: r.theater_id,
      movieId: r.movie_id,
      showDate: r.show_date,
      showTime: r.show_time,
      seatAvailable: r.seat_available == null ? undefined : Number(r.seat_available),
      seatTotal: r.seat_total == null ? undefined : Number(r.seat_total),
      bookingUrl: r.booking_url ?? undefined,
      theater: t ? {
        id: String(t.id),
        name: String(t.name),
        city: t.city ? String(t.city) : '',
        lat: t.lat == null ? undefined : Number(t.lat),
        lng: t.lng == null ? undefined : Number(t.lng),
      } : null,
      movie: m ? movieRowToMovie(m) : null,
    }
  })

  return Response.json(rows, {
    headers: {
      'Cache-Control': SHOWTIME_API_CACHE,
    },
  })
}
