import { parseShowtimesWindowQuery } from '@/lib/showtimes/windowQuery'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { movieRowToMovie } from '@/lib/supabase/movieRow'
import { enforceRateLimit } from '@/lib/rateLimit/guard'
import { RATE_LIMIT_POLICIES } from '@/lib/rateLimit/policies'
import type { ShowtimesWindowRow } from './windowPayload'

/** 쿼리 파싱·레이트 리밋·조회·정규화. 오류면 Response를, 성공이면 펼친 행을 돌려준다.
 *  /api/public/showtimes-window(펼친 형식)와 ./compact(압축 형식)가 같이 쓴다.
 *  (라우트 파일은 GET 같은 HTTP 핸들러만 내보낼 수 있어 여기에 둔다.) */
export async function loadShowtimesWindow(request: Request): Promise<ShowtimesWindowRow[] | Response> {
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
  return rows
}
