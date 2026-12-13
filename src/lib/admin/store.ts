import type {
  AdminExternalMovie,
  AdminTheaterSource,
  AdminTheaterSourceInput,
  AdminMovie,
  AdminMatchOptions,
  AdminMovieInput,
  AdminServiceShowtime,
  AdminShowtimeStatus,
  AdminShowtimeInput,
  AdminTheater,
  AdminTheaterInput,
  CandidateAutoMatchResult,
  CandidateMatchPayload,
  CrawledShowtimeCandidate,
  CrawlRun,
  ShowtimeApprovalResult,
  ShowtimeSeatUpdateInput,
} from '@/types/admin'
import { searchKmdbMovies } from '@/lib/admin/kmdb'
import { pickKmdbAlternatives } from '@/lib/admin/kmdbAlternatives'
import { confirmsRereleaseByRuntime, listingIdentity, pickByRuntime, type ListingIdentity } from '@/lib/admin/runtimeDisambiguation'
import { stripEditionSuffix, stripTrailingPunctuation } from '@/lib/admin/titleEdition'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { chunk, dedupeByKey, isMatchUnchanged, isMissingRpcError } from '@/lib/crawl/bulkWrites'
import { selectAutoMatchCandidates, summarizeAutoMatchOutcomes } from '@/lib/crawl/autoMatchSummary'
import { toKstIsoDate } from '@/lib/date'
import { normalizeSynopsis } from '@/lib/text/normalizeSynopsis'
import { normalizeLooseMovieTitle, normalizeMatchText } from '@/lib/text/movieTitleMatch'
import { notifyAmbiguousMovieMatches, titleHash, type ProviderListing } from '@/lib/admin/matchReviewDiscord'
import { extractListingHints, mergeListingHints, movieeBookingUrl, movieeMovieRef, parseRawJson, type MovieeMovieRef } from '@/lib/admin/matchReviewHints'
import { fetchMovieeMovieHints } from '@/lib/admin/crawler/movieeDetail'
import {
  candidateFromRow,
  candidateToRow,
  movieFromRow,
  normalizeInstagramUrl,
  normalizeTime,
  runFromRow,
  runToRow,
  serviceShowtimeFromRow,
  showtimeInputToRow,
  sourceFromRow,
  sourceToRow,
  theaterFromRow,
  theaterToRow,
  type CandidateRow,
  type CrawlRunRow,
  type CrawlSourceRow,
  type MovieRow,
  type ShowtimeRow,
  type TheaterRow,
} from './store/converters'

/* ── 감독 프로필 자동 수집 (Wikipedia) ──────────────────────────── */
const FILM_KEYWORDS = [
  '영화 감독', '감독', '영화인', '시나리오', '각본', '다큐멘터리',
  'director', 'filmmaker', 'film', 'cinema', '연출', '촬영감독',
]

async function fetchWikipediaBio(name: string): Promise<{ bio?: string; photoUrl?: string }> {
  try {
    const res = await fetch(
      `https://ko.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name)}`,
      { headers: { 'User-Agent': 'indi-movie-app/1.0' } },
    )
    if (!res.ok) return {}
    const json = await res.json() as {
      extract?: string; thumbnail?: { source?: string }
      type?: string; description?: string
    }
    if (json.type === 'disambiguation') return {}
    const combined = ((json.extract ?? '') + ' ' + (json.description ?? '')).toLowerCase()
    if (!FILM_KEYWORDS.some(kw => combined.includes(kw.toLowerCase()))) return {}
    return {
      bio: json.extract?.split('\n')[0]?.slice(0, 400) || undefined,
      photoUrl: json.thumbnail?.source || undefined,
    }
  } catch { return {} }
}

async function ensureDirectorProfiles(directors: string[]): Promise<void> {
  if (!directors.length) return
  const supabase = createSupabaseAdminClient()
  try {
    const { data: existing } = await supabase
      .from('directors').select('name').in('name', directors)
    const existingSet = new Set((existing ?? []).map((r: { name: string }) => r.name))
    const missing = directors.filter(d => !existingSet.has(d))
    for (const name of missing) {
      const { bio, photoUrl } = await fetchWikipediaBio(name)
      await supabase.from('directors').upsert({
        name,
        photo_url: photoUrl ?? null,
        bio: bio ?? null,
        source: bio || photoUrl ? 'wikipedia' : 'none',
        updated_at: new Date().toISOString(),
      }, { onConflict: 'name' })
      await new Promise(r => setTimeout(r, 300))
    }
  } catch (e) {
    console.error('[ensureDirectorProfiles] 실패:', (e as Error).message)
  }
}

interface MovieResolutionResult {
  movie?: MovieRow
  reason?: string
  /** 동명 영화가 여러 개라 연도로 못 가려서 보류된 경우의 후보 목록 (Discord 리뷰용) */
  ambiguous?: MovieRow[]
}

type ProviderMovieAliases = Map<string, string>

export async function listAdminSources() {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('crawl_sources')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) throw new Error(error.message)

  return ((data ?? []) as CrawlSourceRow[]).map(sourceFromRow)
}

export async function getAdminSource(sourceId: string) {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('crawl_sources')
    .select('*')
    .eq('id', sourceId)
    .maybeSingle()

  if (error) throw new Error(error.message)

  return data ? sourceFromRow(data as CrawlSourceRow) : undefined
}

export async function createAdminSource(input: AdminTheaterSourceInput) {
  const theaterName = input.theaterName.trim()
  const listingUrl = input.listingUrl.trim()
  const homepageUrl = input.homepageUrl.trim() || originFromUrl(listingUrl)

  if (!theaterName || !listingUrl) {
    throw new Error('극장명과 상영시간표 URL은 필수입니다.')
  }

  const source: AdminTheaterSource = {
    id: `${slugify(theaterName)}-homepage`,
    theaterId: slugify(theaterName),
    theaterName,
    matchedTheaterId: input.matchedTheaterId,
    homepageUrl,
    listingUrl,
    parser: input.parser,
    enabled: true,
    cadence: input.cadence,
    health: 'healthy',
    notes: input.notes?.trim(),
  }
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('crawl_sources')
    .insert(sourceToRow(source))
    .select()
    .single()

  if (error) {
    if (error.code === '23505') {
      throw new Error('이미 같은 극장명으로 등록된 크롤링 소스가 있습니다.')
    }

    throw new Error(error.message)
  }

  return sourceFromRow(data as CrawlSourceRow)
}

export async function updateAdminSource(sourceId: string, input: AdminTheaterSourceInput) {
  const normalizedSourceId = sourceId.trim()
  const theaterName = input.theaterName.trim()
  const listingUrl = input.listingUrl.trim()
  const homepageUrl = input.homepageUrl.trim() || originFromUrl(listingUrl)

  if (!normalizedSourceId) throw new Error('수정할 크롤링 소스 ID가 필요합니다.')
  if (!theaterName || !listingUrl) {
    throw new Error('극장명과 상영시간표 URL은 필수입니다.')
  }

  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('crawl_sources')
    .update({
      theater_id: slugify(theaterName),
      theater_name: theaterName,
      matched_theater_id: input.matchedTheaterId?.trim() || null,
      homepage_url: homepageUrl,
      listing_url: listingUrl,
      parser: input.parser,
      cadence: input.cadence,
      notes: input.notes?.trim() || null,
    })
    .eq('id', normalizedSourceId)
    .select()
    .single()

  if (error) throw new Error(error.message)

  return sourceFromRow(data as CrawlSourceRow)
}

export async function deleteAdminSource(sourceId: string) {
  const normalizedSourceId = sourceId.trim()
  if (!normalizedSourceId) throw new Error('삭제할 크롤링 소스 ID가 필요합니다.')

  const supabase = createSupabaseAdminClient()
  const { error: candidateError } = await supabase
    .from('showtime_candidates')
    .delete()
    .eq('source_id', normalizedSourceId)

  if (candidateError) throw new Error(candidateError.message)

  const { error: runError } = await supabase
    .from('crawl_runs')
    .delete()
    .eq('source_id', normalizedSourceId)

  if (runError) throw new Error(runError.message)

  const { error: sourceError } = await supabase
    .from('crawl_sources')
    .delete()
    .eq('id', normalizedSourceId)

  if (sourceError) throw new Error(sourceError.message)

  return { id: normalizedSourceId }
}

export async function saveCrawlRun(run: CrawlRun) {
  const supabase = createSupabaseAdminClient()
  const { error: runError } = await supabase
    .from('crawl_runs')
    .insert(runToRow(run))

  if (runError) throw new Error(runError.message)

  if (run.candidates.length > 0) {
    const source = await getAdminSource(run.sourceId)
    const { error: candidateError } = await supabase
      .from('showtime_candidates')
      .upsert(run.candidates.map((candidate) => candidateToRow(candidate, source?.matchedTheaterId)), {
        onConflict: 'fingerprint',
      })

    if (candidateError) throw new Error(candidateError.message)
  }

  return run
}

export async function listCrawlRuns(limit = 20) {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('crawl_runs')
    .select('*')
    .order('started_at', { ascending: false })
    .limit(limit)

  if (error) throw new Error(error.message)

  return ((data ?? []) as CrawlRunRow[]).map(runFromRow)
}

export async function listReviewCandidates(status?: AdminShowtimeStatus, offset: number = 0, limit: number = 1000) {
  const supabase = createSupabaseAdminClient()

  let query = supabase
    .from('showtime_candidates')
    .select('*')
    .neq('status', 'rejected')
    .neq('status', 'approved')
    .order('show_date', { ascending: true })
    .order('show_time', { ascending: true })

  if (status) {
    query = query.eq('status', status)
  }

  const { data: candidates, error } = await query

  if (error) throw new Error(error.message)

  // 기존 showtimes 조회 (극장, 영화, 날짜, 시간으로 중복 감지)
  const { data: showtimes, error: showError } = await supabase
    .from('showtimes')
    .select('theater_id, movie_id, screen_name, show_date, show_time, is_active')
    .eq('is_active', true)

  if (showError) throw new Error(showError.message)

  // 모든 영화 제목 조회 (캐싱)
  const { data: movies, error: movieError } = await supabase
    .from('movies')
    .select('id, title')

  if (movieError) throw new Error(movieError.message)

  const movieTitleById = new Map<string, string>()
  movies?.forEach((movie: { id: string; title: string }) => {
    movieTitleById.set(movie.id, movie.title)
  })

  // showtimes를 Map으로 구성: "theater_id|movie_title|screen|date|time"
  const existingShowtimes = new Map<string, true>()
  showtimes?.forEach((st) => {
    const movieTitle = movieTitleById.get(st.movie_id) || ''
    const key = `${st.theater_id}|${movieTitle}|${st.screen_name}|${st.show_date}|${st.show_time}`
    existingShowtimes.set(key, true)
  })

  // candidates 중복 제거: 이미 showtimes에 있는 것은 필터링
  const filtered = ((candidates ?? []) as CandidateRow[]).filter((candidate) => {
    const key = `${candidate.theater_id}|${candidate.movie_title}|${candidate.screen_name}|${candidate.show_date}|${candidate.show_time}`
    return !existingShowtimes.has(key)
  })

  // 페이지네이션 적용
  const paginated = filtered.slice(offset, offset + limit)

  return paginated.map(candidateFromRow).sort((a, b) => {
    const statusOrder = scoreStatus(a.status) - scoreStatus(b.status)
    if (statusOrder !== 0) return statusOrder
    return `${a.showDate} ${a.showTime}`.localeCompare(`${b.showDate} ${b.showTime}`)
  })
}

export async function listAdminMatchOptions(): Promise<AdminMatchOptions> {
  const supabase = createSupabaseAdminClient()
  const [{ data: theaterRows, error: theaterError }, { data: movieRows, error: movieError }] = await Promise.all([
    supabase.from('theaters').select('id, name, city').order('name', { ascending: true }).limit(500),
    supabase.from('movies').select('id, title, year').order('title', { ascending: true }).limit(1000),
  ])

  if (theaterError) throw new Error(theaterError.message)
  if (movieError) throw new Error(movieError.message)

  return {
    theaters: ((theaterRows ?? []) as TheaterRow[]).map((theater) => ({
      id: theater.id,
      label: theater.name,
      description: theater.city ?? undefined,
    })),
    movies: ((movieRows ?? []) as MovieRow[]).map((movie) => ({
      id: movie.id,
      label: movie.title,
      description: movie.year ? String(movie.year) : undefined,
    })),
  }
}

export async function searchLocalMovies(query: string): Promise<AdminExternalMovie[]> {
  const q = query.trim()
  if (!q) return []

  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('movies')
    .select('id, title, original_title, year, kmdb_id, kmdb_movie_seq, poster_url, genre, director, nation')
    .ilike('title', `%${q}%`)
    .order('title', { ascending: true })
    .limit(20)

  if (error) throw new Error(error.message)

  return ((data ?? []) as MovieRow[]).map((row) => ({
    provider: 'local' as const,
    externalId: `local:${row.id}`,
    movieId: row.kmdb_id ?? '',
    movieSeq: row.kmdb_movie_seq ?? '',
    localId: row.id,
    title: row.title,
    originalTitle: row.original_title ?? undefined,
    year: row.year ?? new Date().getFullYear(),
    genre: [],
    director: Array.isArray(row.director) ? (row.director as string[]) : [],
    nation: row.nation ?? undefined,
    posterUrl: row.poster_url ?? undefined,
  }))
}

export async function listAdminMovies(): Promise<AdminMovie[]> {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('movies')
    .select('id, title, original_title, year, kmdb_id, kmdb_movie_seq, poster_url, genre, director, nation, movie_details(synopsis, runtime_minutes, certification)')
    .order('title', { ascending: true })
    .limit(1000)

  if (error) throw new Error(error.message)

  return ((data ?? []) as unknown as (MovieRow & { movie_details: { synopsis?: string | null; runtime_minutes?: number | null; certification?: string | null } | null })[]).map((row) => {
    const details = Array.isArray(row.movie_details) ? row.movie_details[0] : row.movie_details
    return movieFromRow({ ...row, ...details })
  })
}

export async function updateAdminMovie(input: AdminMovieInput) {
  if (!input.id) throw new Error('수정할 영화 ID가 필요합니다.')
  const title = input.title.trim()

  if (!title) throw new Error('영화 제목은 필수입니다.')
  if (!Number.isInteger(input.year) || input.year < 1888 || input.year > 2100) {
    throw new Error('영화 연도는 1888년부터 2100년 사이의 정수여야 합니다.')
  }

  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('movies')
    .update({
      title,
      original_title: input.originalTitle?.trim() || null,
      year: input.year,
      kmdb_id: input.kmdbId?.trim() || null,
      kmdb_movie_seq: input.kmdbMovieSeq?.trim() || null,
      poster_url: input.posterUrl?.trim() || null,
      genre: input.genre ?? [],
      director: input.director ?? [],
      nation: input.nation?.trim() || null,
    })
    .eq('id', input.id)
    .select('id, title, original_title, year, kmdb_id, kmdb_movie_seq, poster_url, genre, director, nation')
    .single()

  if (error) throw new Error(error.message)

  const hasDetails = input.synopsis || input.runtimeMinutes || input.certification
  if (hasDetails) {
    await supabase.from('movie_details').upsert({
      movie_id: input.id,
      synopsis: normalizeSynopsis(input.synopsis) || null,
      runtime_minutes: input.runtimeMinutes ?? null,
      certification: input.certification?.trim() || null,
    }, { onConflict: 'movie_id' })
  }

  return movieFromRow(data as MovieRow)
}

export async function listAdminTheaters(): Promise<AdminTheater[]> {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('theaters')
    .select('id, name, lat, lng, address, city, phone, website, instagram_url, screen_count, seat_count')
    .order('name', { ascending: true })

  if (error) throw new Error(error.message)

  return ((data ?? []) as TheaterRow[]).map(theaterFromRow)
}

export async function createAdminTheater(input: AdminTheaterInput) {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('theaters')
    .insert(theaterToRow(input))
    .select('id, name, lat, lng, address, city, phone, website, instagram_url, screen_count, seat_count')
    .single()

  if (error) throw new Error(error.message)

  return theaterFromRow(data as TheaterRow)
}

export async function updateAdminTheater(input: AdminTheaterInput) {
  if (!input.id) throw new Error('수정할 극장 ID가 필요합니다.')

  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('theaters')
    .update(theaterToRow(input))
    .eq('id', input.id)
    .select('id, name, lat, lng, address, city, phone, website, instagram_url, screen_count, seat_count')
    .single()

  if (error) throw new Error(error.message)

  return theaterFromRow(data as TheaterRow)
}

export async function listAdminServiceShowtimes(theaterId?: string): Promise<AdminServiceShowtime[]> {
  const supabase = createSupabaseAdminClient()
  let query = supabase
    .from('showtimes')
    .select(`
      id,
      theater_id,
      movie_id,
      screen_name,
      show_date,
      show_time,
      end_time,
      format_type,
      language,
      seat_available,
      seat_total,
      price,
      booking_url,
      is_active,
      theaters(name),
      movies(title)
    `)
    .order('show_date', { ascending: true })
    .order('show_time', { ascending: true })
    .limit(200)

  if (theaterId) {
    query = query.eq('theater_id', theaterId)
  }

  const { data, error } = await query

  if (error) throw new Error(error.message)

  return ((data ?? []) as unknown as ShowtimeRow[]).map(serviceShowtimeFromRow)
}

export async function updateAdminServiceShowtime(input: AdminShowtimeInput) {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('showtimes')
    .update(showtimeInputToRow(input))
    .eq('id', input.id)
    .select(`
      id,
      theater_id,
      movie_id,
      screen_name,
      show_date,
      show_time,
      end_time,
      format_type,
      language,
      seat_available,
      seat_total,
      price,
      booking_url,
      is_active,
      theaters(name),
      movies(title)
    `)
    .single()

  if (error) throw new Error(error.message)

  return serviceShowtimeFromRow(data as unknown as ShowtimeRow)
}

export async function updateShowtimeSeatsOnly(theaterId: string, updates: ShowtimeSeatUpdateInput[]) {
  const supabase = createSupabaseAdminClient()

  const results = await Promise.all(
    updates.map(async (update) => {
      const { error } = await supabase
        .from('showtimes')
        .update({
          seat_available: update.seatAvailable,
          seat_total: update.seatTotal,
        })
        .eq('id', update.id)
        .eq('theater_id', theaterId)

      if (error) throw new Error(`${update.id}: ${error.message}`)
    }),
  )

  return { updated: updates.length }
}

export async function deleteCandidates(ids: string[]) {
  const supabase = createSupabaseAdminClient()
  const { error } = await supabase
    .from('showtime_candidates')
    .delete()
    .in('id', ids)

  if (error) throw new Error(error.message)
}

export async function deleteExpiredCandidates() {
  const supabase = createSupabaseAdminClient()
  const today = new Date().toISOString().slice(0, 10)
  const { count, error } = await supabase
    .from('showtime_candidates')
    .delete({ count: 'exact' })
    .lt('show_date', today)
    .neq('status', 'approved')
  if (error) throw new Error(error.message)
  return { deleted: count ?? 0 }
}

export async function updateCandidateStatuses(ids: string[], status: AdminShowtimeStatus) {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('showtime_candidates')
    .update({ status })
    .in('id', ids)
    .select()

  if (error) throw new Error(error.message)

  return ((data ?? []) as CandidateRow[]).map(candidateFromRow)
}

export async function updateCandidateMatch(input: CandidateMatchPayload) {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('showtime_candidates')
    .update({
      matched_theater_id: input.matchedTheaterId ?? null,
      matched_movie_id: input.matchedMovieId ?? null,
      status: 'needs_review',
    })
    .eq('id', input.candidateId)
    .select()
    .single()

  if (error) throw new Error(error.message)

  return candidateFromRow(data as CandidateRow)
}

// Discord "동명 영화 매칭 보류" 알림에서 사람이 후보를 골랐을 때 호출.
// 같은 제목 해시(titleHash)를 가진, 아직 확정 안 된(matched_movie_id null) 후보를 모두 찾아
// 골라진 movieId로 일괄 반영한 뒤 승인 파이프라인(approveShowtimeCandidates)에 태운다.
export async function resolveAmbiguousMovieMatch(titleHashValue: string, movieId: string) {
  const supabase = createSupabaseAdminClient()
  const { data: pending, error: fetchError } = await supabase
    .from('showtime_candidates')
    .select('id, movie_title')
    .is('matched_movie_id', null)
    .in('status', ['needs_review', 'draft'])

  if (fetchError) throw new Error(fetchError.message)

  const matchingIds = (pending ?? [])
    .filter((row) => titleHash(row.movie_title) === titleHashValue)
    .map((row) => row.id)

  if (matchingIds.length === 0) {
    return { updatedCount: 0, approved: [], failed: [] }
  }

  const { error: updateError } = await supabase
    .from('showtime_candidates')
    .update({ matched_movie_id: movieId })
    .in('id', matchingIds)

  if (updateError) throw new Error(updateError.message)

  const approvalResult = await approveShowtimeCandidates(matchingIds, null)
  return { updatedCount: matchingIds.length, ...approvalResult }
}

async function fetchAutoMatchInputs(supabase: ReturnType<typeof createSupabaseAdminClient>, ids?: string[]) {
  const todayKst = toKstIsoDate(new Date())
  // Fingerprint upsert overwrites status and matched_movie_id, so an existing needs_review row
  // cannot safely be treated as unchanged. Keep retrying current candidates until writes are tracked.
  let query = supabase
    .from('showtime_candidates')
    .select('*')
    .neq('status', 'approved')
    .neq('status', 'rejected')

  if (ids?.length) {
    query = query.in('id', Array.from(new Set(ids)))
  } else {
    query = query.gte('show_date', todayKst)
  }

  const [
    { data: candidateRows, error: candidateError },
    { data: theaterRows, error: theaterError },
    { data: movieRows, error: movieError },
    { data: aliasRows, error: aliasError },
  ] = await Promise.all([
    query,
    supabase.from('theaters').select('id, name'),
    supabase.from('movies').select(MATCH_MOVIE_COLUMNS),
    supabase
      .from('showtime_candidates')
      .select('raw_text, matched_movie_id')
      .not('matched_movie_id', 'is', null),
  ])

  if (candidateError) throw new Error(candidateError.message)
  if (theaterError) throw new Error(theaterError.message)
  if (movieError) throw new Error(movieError.message)
  if (aliasError) throw new Error(aliasError.message)

  return {
    candidates: selectAutoMatchCandidates(
      ((candidateRows ?? []) as CandidateRow[]).map(candidateFromRow),
      todayKst,
      Boolean(ids?.length),
    ),
    theaters: (theaterRows ?? []) as TheaterRow[],
    movies: flattenMatchMovies(movieRows),
    providerMovieAliases: buildProviderMovieAliases((aliasRows ?? []) as Pick<CandidateRow, 'raw_text' | 'matched_movie_id'>[]),
  }
}

// 러닝타임·등급은 동명 영화를 회차 길이로 가리고(pickByRuntime) 검수 알림에서 상영관 표기와 대조하는 데 쓴다
const MATCH_MOVIE_COLUMNS = 'id, title, original_title, year, kmdb_id, kmdb_movie_seq, director, movie_details(runtime_minutes, certification)'

type MatchMovieDetails = { runtime_minutes?: number | null; certification?: string | null }

function flattenMatchMovies(rows: unknown[] | null): MovieRow[] {
  return ((rows ?? []) as (MovieRow & { movie_details?: MatchMovieDetails | MatchMovieDetails[] | null })[])
    .map(({ movie_details, ...movie }) => {
      const details = Array.isArray(movie_details) ? movie_details[0] : movie_details
      return { ...movie, runtime_minutes: details?.runtime_minutes ?? null, certification: details?.certification ?? null }
    })
}

// 예매 상태성 경고(매진/예매 종료/예매 불가/판매 중지/상영관 확인)는 상영 정보의 정체성에는
// 문제가 없으므로 자동 승인을 막지 않는다. 영화 제목 확인·행사/강연·매칭 실패 등 정체성 관련
// 경고는 계속 검토 대기(needs_review)로 남긴다.
function isBenignWarning(warning: string): boolean {
  return /매진|판매\s*중지|예매\s*종료|예매\s*불가|상영관을\s*확인/.test(warning)
}

interface ListingDraft extends ProviderListing {
  moviee?: MovieeMovieRef
}

interface AmbiguousGroupDraft {
  title: string
  options: MovieRow[]
  /** 상영관 이름 → 그 상영관의 원문 표기 */
  listings: Map<string, ListingDraft>
  alreadyNotified: boolean
}

function addListing(group: AmbiguousGroupDraft, candidate: CrawledShowtimeCandidate) {
  const raw = parseRawJson(candidate.rawText)
  const hints = extractListingHints(raw, candidate.releaseYear)
  // 러닝타임 필드가 없는 수집처(dtryx)는 종료 − 시작을 보여 준다
  hints.runtimeMinutes ??= listingIdentity(candidate).runtimeMinutes
  const existing = group.listings.get(candidate.theaterName)
  if (existing) {
    existing.showCount += 1
    if (candidate.showDate < existing.firstDate) existing.firstDate = candidate.showDate
    if (candidate.showDate > existing.lastDate) existing.lastDate = candidate.showDate
    existing.hints = mergeListingHints(existing.hints, hints)
    return
  }
  const moviee = movieeMovieRef(raw, candidate.sourceUrl)
  group.listings.set(candidate.theaterName, {
    theaterName: candidate.theaterName,
    rawTitle: candidate.movieTitle,
    hints,
    firstDate: candidate.showDate,
    lastDate: candidate.showDate,
    showCount: 1,
    bookingUrl: moviee ? movieeBookingUrl(moviee) : candidate.bookingUrl || candidate.sourceUrl,
    moviee,
  })
}

// 무비이는 회차 목록에 러닝타임·장르가 없어 알림 보낼 때만 영화 상세를 한 번 부른다.
// 실패해도 알림은 보낸다 — 제목·기간만으로도 검수는 가능하다. 요청은 순차(동시성 1).
async function finalizeListings(group: AmbiguousGroupDraft): Promise<ProviderListing[]> {
  const listings: ProviderListing[] = []
  for (const { moviee, ...listing } of group.listings.values()) {
    if (moviee) {
      try {
        listing.hints = mergeListingHints(listing.hints, await fetchMovieeMovieHints(moviee))
      } catch (error) {
        console.warn('[autoMatch] 무비이 영화 상세 조회 실패:', (error as Error).message)
      }
    }
    listings.push(listing)
  }
  return listings
}

export async function autoMatchShowtimeCandidates(ids?: string[]): Promise<CandidateAutoMatchResult> {
  const supabase = createSupabaseAdminClient()
  const { candidates, theaters, movies, providerMovieAliases } = await fetchAutoMatchInputs(supabase, ids)

  const movieResolutionCache = new Map<string, MovieResolutionResult>()
  const ambiguousGroups = new Map<string, AmbiguousGroupDraft>()
  // 판정은 메모리에서 다 끝낸 뒤 DB에는 묶어서 쓴다 — 후보마다 요청 2번씩 보내던 것이
  // 크롤러 Supabase 요청의 대부분이었다(2026-10 로그 실측). 결과가 그대로인 후보는 쓰지 않는다.
  const outcomes: { candidate: CrawledShowtimeCandidate; kind: 'autoApproved' | 'matchedNeedsReview' | 'unmatched'; showtime?: ShowtimeRow }[] = []
  const matchUpdates: CandidateMatchUpdate[] = []

  for (const candidate of candidates) {
    const theater = resolveTheater(candidate, theaters)
    const movieResult = await resolveMovieForApproval(candidate, movies, movieResolutionCache, providerMovieAliases)
    const movie = movieResult.movie
    const warnings = mergeWarnings(candidate.warnings, [
      theater ? undefined : `자동 극장 매칭 실패: ${candidate.theaterName}`,
      movie ? undefined : movieResult.reason ?? `자동 영화 매칭 실패: ${candidate.movieTitle}`,
    ])

    if (movieResult.ambiguous) {
      const key = candidate.movieTitle.trim()
      const alreadyNotified = candidate.warnings.some((w) => w.startsWith('동명 영화'))
      const group = ambiguousGroups.get(key) ?? { title: key, options: movieResult.ambiguous, listings: new Map(), alreadyNotified: true }
      addListing(group, candidate)
      group.alreadyNotified = group.alreadyNotified && alreadyNotified
      ambiguousGroups.set(key, group)
    }

    // 자동 승인 기준: theater + movie 둘 다 매칭 + 정체성 관련 경고 없음 + confidence 충족.
    // 크롤러는 경고가 하나라도 있으면 confidence를 0.82/0.78로 낮추므로, 양성 경고(매진·예매 종료 등)만
    // 있는 회차는 0.9 문턱에 걸려 자동 승인되지 못한다 — 이 경우 문턱을 0.78로 완화한다.
    // (행사/강연·제목 확인 등 정체성 경고는 blockingWarnings에 남아 자동 승인이 차단된다.)
    const blockingWarnings = warnings.filter((w) => !isBenignWarning(w))
    const hasOnlyBenignWarnings = warnings.length > 0 && blockingWarnings.length === 0
    const minConfidence = hasOnlyBenignWarnings ? 0.78 : 0.9
    const canAutoApprove = Boolean(theater && movie && blockingWarnings.length === 0 && candidate.confidence >= minConfidence)
    const newStatus: AdminShowtimeStatus = canAutoApprove ? 'approved' : 'needs_review'

    const next = { matchedTheaterId: theater?.id ?? null, matchedMovieId: movie?.id ?? null, warnings, status: newStatus }
    if (!isMatchUnchanged(candidate, next)) {
      matchUpdates.push({
        id: candidate.id,
        matched_theater_id: next.matchedTheaterId,
        matched_movie_id: next.matchedMovieId,
        warnings,
        status: newStatus,
      })
    }

    outcomes.push({
      candidate: { ...candidate, matchedTheaterId: theater?.id, matchedMovieId: movie?.id, warnings, status: newStatus },
      kind: canAutoApprove ? 'autoApproved' : theater && movie ? 'matchedNeedsReview' : 'unmatched',
      showtime: canAutoApprove && theater && movie ? showtimeRowFromCandidate(candidate, theater.id, movie.id) : undefined,
    })
    rememberProviderMovieAlias(candidate, movie, providerMovieAliases)
  }

  const failedIds = await writeCandidateMatches(supabase, matchUpdates)
  // 후보 갱신에 실패한 회차는 예전처럼 showtimes에 넣지 않고 검토필요로 센다 — 다음 실행에 다시 판정된다
  const written = outcomes.filter((o) => !failedIds.has(o.candidate.id))
  await writeShowtimeRows(supabase, written.flatMap((o) => (o.showtime ? [o.showtime] : [])))

  const updated = written.map((o) => o.candidate)
  const summary = summarizeAutoMatchOutcomes(outcomes.map((outcome) => ({
    kind: failedIds.has(outcome.candidate.id) ? 'writeFailed' as const : outcome.kind,
    movieTitle: outcome.candidate.movieTitle,
    theaterName: outcome.candidate.theaterName,
    missing: !outcome.candidate.matchedTheaterId && !outcome.candidate.matchedMovieId ? 'both' as const
      : !outcome.candidate.matchedTheaterId ? 'theater' as const : 'movie' as const,
  })))

  // 경고 기반 판정은 같은 후보 행에만 유효 — 크롤마다 새 행이 생기면 리셋돼
  // 같은 동명 그룹이 반복 게시됐다. discord_match_notices(제목 해시 영구 기록)로 한 번만 알린다.
  const newAmbiguousGroups = Array.from(ambiguousGroups.values()).filter((g) => !g.alreadyNotified)
  if (newAmbiguousGroups.length > 0) {
    let toNotify = newAmbiguousGroups
    let noticeTableOk = false
    const hashes = newAmbiguousGroups.map((g) => titleHash(g.title))
    const { data: seen, error: seenError } = await supabase
      .from('discord_match_notices')
      .select('title_hash')
      .in('title_hash', hashes)
    if (seenError) {
      // 테이블 미생성(마이그레이션 전) 등 — 기존 동작으로 폴백
      console.error('[autoMatch] discord_match_notices 조회 실패 — dedup 없이 전송:', seenError.message)
    } else {
      noticeTableOk = true
      const seenSet = new Set((seen ?? []).map((r) => r.title_hash as string))
      toNotify = newAmbiguousGroups.filter((g) => !seenSet.has(titleHash(g.title)))
    }
    if (toNotify.length > 0) {
      const groups = []
      for (const g of toNotify) {
        const listings = await finalizeListings(g)
        groups.push({ title: g.title, listings, options: g.options, kmdbOptions: await findKmdbAlternatives(g.title, g.options, listings) })
      }
      await notifyAmbiguousMovieMatches(groups)
      if (noticeTableOk) {
        const { error: insertError } = await supabase
          .from('discord_match_notices')
          .upsert(toNotify.map((g) => ({ title_hash: titleHash(g.title), title: g.title })), { onConflict: 'title_hash', ignoreDuplicates: true })
        if (insertError) console.error('[autoMatch] discord_match_notices 기록 실패:', insertError.message)
      }
    }
  }

  return { ...summary, updated }
}

interface CandidateMatchUpdate {
  id: string
  matched_theater_id: string | null
  matched_movie_id: string | null
  warnings: string[]
  status: AdminShowtimeStatus
}

const BULK_CHUNK = 500

/**
 * 자동매칭 결과를 apply_candidate_matches RPC로 묶어 쓴다(docs/SUPABASE_BULK_WRITES.sql).
 * RPC가 아직 없으면(SQL 실행 전) 예전처럼 한 건씩 쓴다. 실패한 후보 id를 돌려준다.
 */
async function writeCandidateMatches(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  updates: CandidateMatchUpdate[],
): Promise<Set<string>> {
  const failed = new Set<string>()
  for (const part of chunk(updates, BULK_CHUNK)) {
    const { error } = await supabase.rpc('apply_candidate_matches', { updates: part })
    if (!error) continue
    if (!isMissingRpcError(error)) {
      console.error('[autoMatch] 후보 묶음 갱신 실패:', error.message)
      for (const u of part) failed.add(u.id)
      continue
    }
    for (const u of part) {
      const { id, ...fields } = u
      const { error: rowError } = await supabase.from('showtime_candidates').update(fields).eq('id', id)
      if (rowError) failed.add(id)
    }
  }
  return failed
}

/** 자동 승인된 회차를 showtimes에 배열 upsert로 넣는다 — 한 요청 안의 충돌 키 중복은 미리 걷어낸다 */
async function writeShowtimeRows(supabase: ReturnType<typeof createSupabaseAdminClient>, rows: ShowtimeRow[]) {
  const unique = dedupeByKey(rows, (r) => [r.theater_id, r.movie_id, r.show_date, r.show_time, r.screen_name].join('|'))
  for (const part of chunk(unique, BULK_CHUNK)) {
    const { error } = await supabase
      .from('showtimes')
      .upsert(part, { onConflict: 'theater_id,movie_id,show_date,show_time,screen_name' })
    if (error) console.error('[autoMatch] showtimes 묶음 upsert 실패:', error.message)
  }
}

/** 동명 영화 검수 메시지에 붙일 DB 밖 KMDb 후보 — 검색 실패는 후보 없이 보낸다 */
async function findKmdbAlternatives(title: string, options: MovieRow[], listings: ProviderListing[]) {
  try {
    const years = listings.flatMap((l) => (l.hints.year ? [l.hints.year] : []))
    return pickKmdbAlternatives(await searchKmdbMovies(title), title, options, years)
  } catch (error) {
    console.error('[autoMatch] KMDb 동명 후보 검색 실패:', (error as Error).message)
    return []
  }
}

export async function createAdminMovie(input: AdminMovieInput) {
  const title = input.title.trim()
  const originalTitle = input.originalTitle?.trim()

  if (!title) {
    throw new Error('영화 제목은 필수입니다.')
  }

  if (!Number.isInteger(input.year) || input.year < 1888 || input.year > 2100) {
    throw new Error('영화 연도는 1888년부터 2100년 사이의 정수여야 합니다.')
  }

  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('movies')
    .insert({
      title,
      original_title: originalTitle || null,
      year: input.year,
      genre: input.genre ?? [],
      director: input.director ?? [],
      kmdb_id: input.kmdbId?.trim() || null,
      kmdb_movie_seq: input.kmdbMovieSeq?.trim() || null,
      poster_url: input.posterUrl?.trim() || null,
      nation: input.nation?.trim() || null,
    })
    .select('id, title, original_title, year, kmdb_id, kmdb_movie_seq, poster_url, genre, director, nation')
    .single()

  if (error) {
    if (error.code === '23505') {
      throw new Error('이미 등록된 영화 식별자가 있습니다.')
    }

    throw new Error(error.message)
  }

  const movie = data as MovieRow

  const hasDetails = input.synopsis || input.runtimeMinutes || input.certification
  if (hasDetails) {
    await supabase.from('movie_details').upsert({
      movie_id: movie.id,
      synopsis: normalizeSynopsis(input.synopsis) || null,
      runtime_minutes: input.runtimeMinutes ?? null,
      certification: input.certification?.trim() || null,
    }, { onConflict: 'movie_id' })
  }

  const directors = (input.director ?? []).filter(Boolean)
  void ensureDirectorProfiles(directors)

  return {
    id: movie.id,
    label: movie.title,
    description: movie.year ? String(movie.year) : undefined,
  }
}

export async function importAdminExternalMovie(input: AdminExternalMovie) {
  const supabase = createSupabaseAdminClient()
  const isCine21 = input.provider === 'cine21'
  const movieRow = {
    title: input.title,
    original_title: input.originalTitle ?? null,
    year: input.year,
    kmdb_id: isCine21 ? null : input.movieId,
    kmdb_movie_seq: isCine21 ? null : input.movieSeq,
    poster_url: input.posterUrl ?? null,
    genre: input.genre,
    director: input.director,
    nation: input.nation ?? null,
  }

  // cine21은 제목+연도로 중복 확인
  let existing: { id: string } | null = null
  let existingError: { message: string } | null = null
  if (isCine21) {
    const res = await supabase.from('movies').select('id').eq('title', input.title).maybeSingle()
    existing = res.data as { id: string } | null
    existingError = res.error
  } else {
    const res = await supabase.from('movies').select('id').eq('kmdb_id', input.movieId).eq('kmdb_movie_seq', input.movieSeq).maybeSingle()
    existing = res.data as { id: string } | null
    existingError = res.error
  }

  if (existingError) throw new Error(existingError.message)

  const query = existing
    ? supabase.from('movies').update(movieRow).eq('id', (existing as { id: string }).id)
    : supabase.from('movies').insert(movieRow)
  const { data, error } = await query
    .select('id, title, year, kmdb_id, kmdb_movie_seq')
    .single()

  if (error) throw new Error(error.message)

  const movie = data as MovieRow

  const hasDetails = input.synopsis || input.runtimeMinutes || input.certification
  if (hasDetails) {
    const detailsRow: {
      movie_id: string
      synopsis?: string | null
      runtime_minutes?: number | null
      certification?: string | null
    } = {
      movie_id: movie.id,
    }
    if (input.synopsis) detailsRow.synopsis = normalizeSynopsis(input.synopsis)
    if (input.runtimeMinutes) detailsRow.runtime_minutes = input.runtimeMinutes
    if (input.certification) detailsRow.certification = input.certification
    await supabase.from('movie_details').upsert(detailsRow, { onConflict: 'movie_id' })
  }

  void ensureDirectorProfiles(input.director ?? [])

  return {
    id: movie.id,
    label: movie.title,
    description: movie.year ? `KMDB ${movie.kmdb_id ?? ''}${movie.kmdb_movie_seq ?? ''} · ${movie.year}` : `KMDB ${movie.kmdb_id ?? ''}${movie.kmdb_movie_seq ?? ''}`,
  }
}

export async function approveShowtimeCandidates(
  ids: string[],
  approvedBy: string | null,
): Promise<ShowtimeApprovalResult> {
  const supabase = createSupabaseAdminClient()
  const uniqueIds = Array.from(new Set(ids))

  if (uniqueIds.length === 0) {
    return { approved: [], failed: [] }
  }

  const { data: candidateRows, error: candidateError } = await supabase
    .from('showtime_candidates')
    .select('*')
    .in('id', uniqueIds)

  if (candidateError) throw new Error(candidateError.message)

  const candidates = ((candidateRows ?? []) as CandidateRow[]).map(candidateFromRow)
  const missingIds = uniqueIds.filter((id) => !candidates.some((candidate) => candidate.id === id))
  const result: ShowtimeApprovalResult = {
    approved: [],
    failed: missingIds.map((candidateId) => ({ candidateId, reason: '후보 레코드를 찾을 수 없습니다.' })),
  }

  const [
    { data: theaterRows, error: theaterError },
    { data: movieRows, error: movieError },
    { data: aliasRows, error: aliasError },
  ] = await Promise.all([
    supabase.from('theaters').select('id, name'),
    supabase.from('movies').select(MATCH_MOVIE_COLUMNS),
    supabase
      .from('showtime_candidates')
      .select('raw_text, matched_movie_id')
      .not('matched_movie_id', 'is', null),
  ])

  if (theaterError) throw new Error(theaterError.message)
  if (movieError) throw new Error(movieError.message)
  if (aliasError) throw new Error(aliasError.message)

  const theaters = (theaterRows ?? []) as TheaterRow[]
  const movies = flattenMatchMovies(movieRows)
  const movieResolutionCache = new Map<string, MovieResolutionResult>()
  const providerMovieAliases = buildProviderMovieAliases((aliasRows ?? []) as Pick<CandidateRow, 'raw_text' | 'matched_movie_id'>[])

  for (const candidate of candidates) {
    const theater = resolveTheater(candidate, theaters)
    const movieResult = await resolveMovieForApproval(candidate, movies, movieResolutionCache, providerMovieAliases)
    const movie = movieResult.movie

    if (!theater || !movie) {
      result.failed.push({
        candidateId: candidate.id,
        reason: [
          theater ? null : `극장 매칭 실패: ${candidate.theaterName}`,
          movie ? null : movieResult.reason,
        ].filter(Boolean).join(' / '),
      })
      continue
    }

    const showtime = showtimeRowFromCandidate(candidate, theater.id, movie.id)
    const { data: upserted, error: upsertError } = await supabase
      .from('showtimes')
      .upsert(showtime, {
        onConflict: 'theater_id,movie_id,show_date,show_time,screen_name',
      })
      .select('id')
      .maybeSingle()

    if (upsertError) {
      result.failed.push({ candidateId: candidate.id, reason: upsertError.message })
      continue
    }

    const { error: updateError } = await supabase
      .from('showtime_candidates')
      .update({
        status: 'approved',
        matched_theater_id: theater.id,
        matched_movie_id: movie.id,
        approved_at: new Date().toISOString(),
        approved_by: approvedBy,
      })
      .eq('id', candidate.id)

    if (updateError) {
      if (isMissingUpdatedAtTriggerError(updateError.message)) {
        result.approved.push({
          candidateId: candidate.id,
          showtimeId: (upserted as { id?: string } | null)?.id,
        })
        continue
      }

      result.failed.push({ candidateId: candidate.id, reason: updateError.message })
      continue
    }

    result.approved.push({
      candidateId: candidate.id,
      showtimeId: (upserted as { id?: string } | null)?.id,
    })
    rememberProviderMovieAlias(candidate, movie, providerMovieAliases)
  }

  return result
}

function resolveTheater(candidate: CrawledShowtimeCandidate, theaters: TheaterRow[]) {
  if (candidate.matchedTheaterId) {
    const matched = theaters.find((theater) => theater.id === candidate.matchedTheaterId)
    if (matched) return matched
  }

  const exact = theaters.find((theater) => theater.name.trim() === candidate.theaterName.trim())
  if (exact) return exact

  const normalizedName = normalizeMatchText(candidate.theaterName)
  return theaters.find((theater) => normalizeMatchText(theater.name) === normalizedName)
}

function resolveMovie(candidate: CrawledShowtimeCandidate, movies: MovieRow[], providerMovieAliases?: ProviderMovieAliases): MovieRow | MovieRow[] | null {
  if (candidate.matchedMovieId) {
    const matched = movies.find((movie) => movie.id === candidate.matchedMovieId)
    if (matched) return matched
  }

  const providerMovieId = resolveProviderMovieAlias(candidate, movies, providerMovieAliases)
  if (providerMovieId) return providerMovieId

  const identity = listingIdentity(candidate)
  for (const title of candidateMovieTitleCandidates(candidate.movieTitle)) {
    const movie = resolveMovieByTitle(title, movies, candidate.releaseYear, identity)
    if (movie) return movie
  }
  return null
}

async function resolveMovieForApproval(
  candidate: CrawledShowtimeCandidate,
  movies: MovieRow[],
  cache?: Map<string, MovieResolutionResult>,
  providerMovieAliases?: ProviderMovieAliases,
): Promise<MovieResolutionResult> {
  const identity = listingIdentity(candidate)
  const localMovie = resolveMovie(candidate, movies, providerMovieAliases)
  if (localMovie) {
    if (Array.isArray(localMovie)) {
      return { movie: undefined, ambiguous: localMovie, reason: `동명 영화 ${localMovie.length}개 — 확인 필요: ${candidate.movieTitle}` }
    }
    return { movie: localMovie }
  }

  const titles = candidateMovieTitleCandidates(candidate.movieTitle)
  // "데미트리우스 (1954)"처럼 제목에 연도가 박혀 있으면 그것이 제작연도의 근거로
  // 크롤 release_year(국내 개봉연도)보다 정확하다 — 고전 기획전 매칭에 필수
  const titleYear = extractTitleYear(candidate.movieTitle)
  const expectedYear = titleYear ?? candidate.releaseYear
  for (const title of titles) {
    const localByCleanTitle = resolveMovieByTitle(title, movies, expectedYear, identity)
    if (localByCleanTitle) {
      if (Array.isArray(localByCleanTitle)) {
        return { movie: undefined, ambiguous: localByCleanTitle, reason: `동명 영화 ${localByCleanTitle.length}개 — 확인 필요: ${candidate.movieTitle}` }
      }
      return { movie: localByCleanTitle }
    }
  }

  // 같은 제목이라도 회차 길이가 다르면 다른 영화를 고를 수 있으니 상영 시간까지 키에 넣는다
  const cacheKey = `${movieResolutionCacheKey(titles, expectedYear)}~${identity.runtimeMinutes ?? ''}`
  const cached = cache?.get(cacheKey)
  if (cached) return cached

  try {
    for (const title of titles) {
      const externalMovies = await searchKmdbMovies(title)
      const externalMovie = pickExactExternalMovie(title, externalMovies, expectedYear, identity)
        // 제목에 연도가 박혀 있으면 그 연도가 맞는 것이므로 재상영 구제를 하지 않는다
        ?? (titleYear == null ? pickRereleaseExternalMovie(title, externalMovies, expectedYear) : undefined)
      if (!externalMovie) continue

      // 이미 들어와 있는 영화면(재상영 구제 경로) 새로 만들지 않고 그대로 쓴다
      const local = movies.find((m) => m.kmdb_id === externalMovie.movieId && m.kmdb_movie_seq === externalMovie.movieSeq)
      if (local) {
        const result = { movie: local }
        cache?.set(cacheKey, result)
        rememberProviderMovieAlias(candidate, local, providerMovieAliases)
        return result
      }

      const imported = await importAdminExternalMovie(externalMovie)
      const movie = {
        id: imported.id,
        title: imported.label,
        kmdb_id: externalMovie.movieId,
        kmdb_movie_seq: externalMovie.movieSeq,
      }
      movies.push(movie)
      const result = { movie }
      cache?.set(cacheKey, result)
      rememberProviderMovieAlias(candidate, movie, providerMovieAliases)
      return result
    }
  } catch {
    // KMDB 실패 (키 없음 포함) → 씨네21 fallback으로 계속
  }

  // KMDB에 없으면 씨네21에서 검색 후 자동 임포트
  try {
    for (const title of titles) {
      const cine21Movie = await searchAndImportCine21(title, createSupabaseAdminClient())
      if (!cine21Movie) continue
      movies.push(cine21Movie)
      const result = { movie: cine21Movie }
      cache?.set(cacheKey, result)
      rememberProviderMovieAlias(candidate, cine21Movie, providerMovieAliases)
      return result
    }
  } catch {
    // 씨네21 실패는 무시
  }

  const result = { movie: undefined, reason: `영화 매칭 실패: ${candidate.movieTitle}` }
  cache?.set(cacheKey, result)
  return result
}

function isYearMatch(movieYear: number | null | undefined, expectedYear?: number) {
  if (movieYear == null || expectedYear == null) return false
  // ±2: movies.year는 제작연도, 크롤 release_year는 국내 개봉연도라 1~2년 시차가 흔함
  // (예: 사무라이 타임슬리퍼 — 제작 2024, 국내 개봉 2026)
  return Math.abs(movieYear - expectedYear) <= 2
}

// 후보가 여러 개면 개봉연도가 맞는 것을 우선한다. 후보가 1개뿐이고 연도가 어긋나면
// 동명이인 영화로 보고 매칭을 보류해 다음 단계(다음 타이틀 후보, KMDB 검색 등)로 넘긴다.
// 후보가 2개 이상인데 연도 정보가 없으면(크롤 원문에 제작연도가 안 찍히는 경우가 흔함)
// 어느 쪽인지 가릴 수 없으므로 첫 번째를 임의로 찍지 않고, 후보 전체를 반환해 사람 확인으로 넘긴다.
function pickMovieMatch(matches: MovieRow[], expectedYear?: number, identity?: ListingIdentity): MovieRow | MovieRow[] | undefined {
  if (matches.length === 0) return undefined
  // 동명이 여럿이면 상영 시간이 연도보다 앞선다 — release_year는 상영 연도라
  // 128분 「알파」(2025) 회차가 같은 제목 2026년 5분 단편에 붙었다(2026-10 실측 32회차)
  const byRuntime = identity && pickByRuntime(matches, identity, movieIdentity)
  if (byRuntime) return byRuntime
  if (matches.length === 1) {
    const only = matches[0]
    if (expectedYear != null && only.year != null && !isYearMatch(only.year, expectedYear)) {
      // 연도만 어긋난 단일 후보 — 상영 시간까지 맞는 재상영이면 받아들인다(근거: confirmsRereleaseByRuntime 주석)
      if (identity && confirmsRereleaseByRuntime({ ...movieIdentity(only), year: only.year }, identity, expectedYear)) return only
      return undefined
    }
    return only
  }
  const yearMatch = matches.find((movie) => isYearMatch(movie.year, expectedYear))
  if (yearMatch) return yearMatch
  return matches
}

function movieIdentity(movie: MovieRow) {
  return { runtimeMinutes: movie.runtime_minutes, certification: movie.certification }
}

export function resolveMovieByTitle(title: string, movies: MovieRow[], expectedYear?: number, identity?: ListingIdentity): MovieRow | MovieRow[] | undefined {
  const exactMatches = movies.filter((movie) => movie.title.trim() === title.trim())
  const exact = pickMovieMatch(exactMatches, expectedYear, identity)
  if (exact) return exact

  const normalizedTitle = normalizeMatchText(title)
  const looseTitle = normalizeLooseMovieTitle(title)

  const looseMatches = movies.filter((movie) =>
    normalizeMatchText(movie.title) === normalizedTitle ||
    (movie.original_title ? normalizeMatchText(movie.original_title) === normalizedTitle : false) ||
    normalizeLooseMovieTitle(movie.title) === looseTitle ||
    (movie.original_title ? normalizeLooseMovieTitle(movie.original_title) === looseTitle : false),
  )
  return pickMovieMatch(looseMatches, expectedYear, identity)
}

function buildProviderMovieAliases(rows: Array<Pick<CandidateRow, 'raw_text' | 'matched_movie_id'>>) {
  const aliases: ProviderMovieAliases = new Map()

  for (const row of rows) {
    if (!row.matched_movie_id) continue
    const key = extractProviderMovieKey(row.raw_text)
    if (key) aliases.set(key, row.matched_movie_id)
  }

  return aliases
}

function resolveProviderMovieAlias(
  candidate: CrawledShowtimeCandidate,
  movies: MovieRow[],
  aliases?: ProviderMovieAliases,
) {
  const key = extractProviderMovieKey(candidate.rawText)
  const movieId = key ? aliases?.get(key) : undefined
  return movieId ? movies.find((movie) => movie.id === movieId) : undefined
}

function rememberProviderMovieAlias(
  candidate: CrawledShowtimeCandidate,
  movie: MovieRow | undefined,
  aliases?: ProviderMovieAliases,
) {
  if (!movie?.id || !aliases) return
  const key = extractProviderMovieKey(candidate.rawText)
  if (key) aliases.set(key, movie.id)
}

function extractProviderMovieKey(rawText: string) {
  try {
    const raw = JSON.parse(rawText) as {
      MovieCd?: unknown
      M_ID?: unknown
    }
    if (raw.MovieCd) return `dtryx:${String(raw.MovieCd)}`
    if (raw.M_ID) return `moviee:${String(raw.M_ID)}`
  } catch {
    return undefined
  }
}

/**
 * "데미트리우스 (1954)" → 1954. 제목 끝 괄호 연도만 인정한다.
 * 연도 뒤에 화질·판본 꼬리표가 더 붙은 "워킹 걸 (1988) (4K)"도 꼬리표를 떼고 본다.
 */
export function extractTitleYear(title: string): number | undefined {
  const m = stripEditionSuffix(title).match(/\((\d{4})\)\s*$/)
  if (!m) return undefined
  const year = Number(m[1])
  return year >= 1888 && year <= 2100 ? year : undefined
}

export function candidateMovieTitleCandidates(title: string) {
  const base = title.trim()
  const decoratedBase = stripMovieTitleDecorations(base)

  // "영화 + 시네토크" / "영화 + GV" → + 앞부분만
  const beforePlus = base.split(/\s*\+\s*/)[0].trim()
  // 더블 피처 분리: "A + B" → A, B 각각
  const plusParts = base.split(/\s*\+\s*/).map(s => s.trim()).filter(Boolean)

  // "영화 with 감독이름" / "영화 with Q&A" → with 앞부분만
  const beforeWith = base.replace(/\s+with\b.*/i, '').trim()

  // "만춘 (1949)" → "만춘"  (제목 뒤 연도 괄호 제거)
  const withoutYear = base.replace(/\s*\(\d{4}\)\s*$/, '').trim()
  // "영화제목_기획전명" → "영화제목"  (_ 이후 제거)
  const beforeUnderscore = base.split('_')[0].trim()
  const beforeDashEvent = base.replace(/\s*[-–—]\s*(?:GV|시네토크|씨네토크|관객과의\s*대화|무대인사|해설|강연).*$/i, '').trim()
  const knownProgramTitle = stripKnownProgramPrefix(decoratedBase)
  const slashParts = base.split(/\s*\/\s*/).map(s => s.trim()).filter(Boolean)
  // 미지의 괄호 내용 포함한 모든 trailing 괄호 제거: "마더(고려극장기획)" → "마더"
  const beforeAnyParen = base.includes('(') ? base.replace(/\s*\(.*$/, '').trim() : base
  // 선행 괄호 토큰 제거: "(더빙)토이 스토리 5" → "토이 스토리 5" (더빙/자막/리플레이 등)
  const afterLeadingParen = base.replace(/^\s*[(\[][^)\]]{1,12}[)\]]\s*/, '').trim()
  // 판본·화질 꼬리표 제거: "행잉록에서의 소풍: 디렉터스 컷" → "행잉록에서의 소풍",
  // "워킹 걸 (1988) (4K)" → "워킹 걸 (1988)" → "워킹 걸". 원제가 먼저 시도되고 판정 규칙은 그대로다.
  const withoutEdition = stripEditionSuffix(decoratedBase)
  const withoutEditionYear = withoutEdition.replace(/\s*\(\d{4}\)\s*$/, '').trim()
  // 검색어 문장부호: "베헤모스!" → "베헤모스" (KMDb 검색어용. 대조 정규화는 원래 문장부호를 무시한다)
  const withoutTrailingPunctuation = stripTrailingPunctuation(base)

  const variants = [
    base,
    decoratedBase !== base ? decoratedBase : undefined,
    // + 앞부분 (시네토크, GV 등 부가 행사 제거)
    beforePlus !== base ? beforePlus : undefined,
    beforePlus !== base ? stripMovieTitleDecorations(beforePlus) : undefined,
    // with 앞부분
    beforeWith !== base ? beforeWith : undefined,
    beforeWith !== base ? stripMovieTitleDecorations(beforeWith) : undefined,
    // 연도 괄호 제거
    withoutYear !== base ? withoutYear : undefined,
    // _ 이후 제거
    beforeUnderscore !== base ? beforeUnderscore : undefined,
    beforeUnderscore !== base ? stripMovieTitleDecorations(beforeUnderscore) : undefined,
    // 행사 설명 제거
    beforeDashEvent !== base ? stripMovieTitleDecorations(beforeDashEvent) : undefined,
    // 알려진 프로그램 접두어 제거
    knownProgramTitle !== decoratedBase ? knownProgramTitle : undefined,
    // 날짜 패턴 제거 (05/15, 5월 15일)
    base.replace(/\s+(?:\d{1,2}[./-]\d{1,2})(?:\s.*)?$/, '').trim(),
    base.replace(/\s+(?:\d{1,2}월\s*\d{1,2}일)(?:\s.*)?$/, '').trim(),
    // 파트 표시 제거 (1부, 2부, 상, 하)
    base.replace(/\s+(?:\d+,\s*\d+부|\d+부|상편|하편|[상하])\s*$/, '').trim(),
    base.replace(/,?\s*\d+[,\s]*\d*부?\s*$/, '').trim(),
    // 선행 괄호 토큰 제거
    afterLeadingParen && afterLeadingParen !== base ? afterLeadingParen : undefined,
    afterLeadingParen && afterLeadingParen !== base ? stripMovieTitleDecorations(afterLeadingParen) : undefined,
    // 미지의 괄호 내용 포함 trailing 괄호 전체 제거
    beforeAnyParen !== base && beforeAnyParen !== decoratedBase ? beforeAnyParen : undefined,
    beforeAnyParen !== base && beforeAnyParen !== decoratedBase ? stripMovieTitleDecorations(beforeAnyParen) : undefined,
    // 판본·화질 꼬리표 제거(+ 그 뒤 연도 괄호 제거)
    withoutEdition !== decoratedBase ? withoutEdition : undefined,
    withoutEditionYear !== withoutEdition ? withoutEditionYear : undefined,
    // 끝 문장부호 제거 — 검색어 변형
    withoutTrailingPunctuation !== base ? withoutTrailingPunctuation : undefined,
    // 더블 피처: + 앞/뒤 각 영화 제목
    ...(plusParts.length > 1 ? plusParts.flatMap((part) => [part, stripMovieTitleDecorations(part)]) : []),
    // 단편 묶음: 각 작품 제목도 후보로 둔다.
    ...(slashParts.length > 1 && slashParts.length <= 5 ? slashParts.flatMap((part) => [part, stripMovieTitleDecorations(part)]) : []),
  ]
  return Array.from(new Set(variants.filter((v): v is string => Boolean(v))))
}

// 후보가 여러 개면 개봉연도가 맞는 것을 우선한다. 후보가 1개뿐이고 연도가 어긋나면
// 동명이인 영화로 보고 매칭을 보류해 다음 단계로 넘긴다.
// 후보가 2개 이상인데 연도 정보가 없으면 어느 쪽인지 가릴 수 없으므로 보류한다.
function pickExternalMovieMatch(matches: AdminExternalMovie[], expectedYear?: number, identity?: ListingIdentity) {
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

function exactExternalTitleMatches(title: string, movies: AdminExternalMovie[]) {
  const normalizedTitle = normalizeMatchText(title)
  const looseTitle = normalizeLooseMovieTitle(title)
  return movies.filter((movie) =>
    normalizeMatchText(movie.title) === normalizedTitle ||
    (movie.originalTitle ? normalizeMatchText(movie.originalTitle) === normalizedTitle : false) ||
    normalizeLooseMovieTitle(movie.title) === looseTitle ||
    (movie.originalTitle ? normalizeLooseMovieTitle(movie.originalTitle) === looseTitle : false),
  )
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

function pickExactExternalMovie(title: string, movies: AdminExternalMovie[], expectedYear?: number, identity?: ListingIdentity) {
  const normalizedTitle = normalizeMatchText(title)
  const looseTitle = normalizeLooseMovieTitle(title)

  // 1순위: 정규화 exact match
  const exactMatches = exactExternalTitleMatches(title, movies)
  const exact = pickExternalMovieMatch(exactMatches, expectedYear, identity)
  if (exact) return exact

  // 2순위: 띄어쓰기/조사 차이 정도의 근접 제목만 허용한다.
  const fuzzyMatches = movies.filter((movie) => {
    const candidates = [movie.title, movie.originalTitle].filter((value): value is string => Boolean(value))
    return candidates.some((candidate) => {
      const current = normalizeLooseMovieTitle(candidate)
      return current.length >= 6 && looseTitle.length >= 6 && titleSimilarity(current, looseTitle) >= 0.88
    })
  })
  const fuzzy = pickExternalMovieMatch(fuzzyMatches, expectedYear, identity)
  if (fuzzy) return fuzzy

  // 3순위: 충분히 긴 검색어에 한해 부분 일치. 짧은 제목은 오매칭 위험이 커서 제외한다.
  if (normalizedTitle.length < 5) return undefined
  const partialMatches = movies.filter((movie) => {
    const t = normalizeMatchText(movie.title)
    const original = movie.originalTitle ? normalizeMatchText(movie.originalTitle) : ''
    return t.includes(normalizedTitle) ||
      normalizedTitle.includes(t) ||
      (original.length >= 5 && (original.includes(normalizedTitle) || normalizedTitle.includes(original)))
  })
  return pickExternalMovieMatch(partialMatches, expectedYear, identity)
}

function movieResolutionCacheKey(titles: string[], expectedYear?: number) {
  const base = titles.map(normalizeLooseMovieTitle).filter(Boolean).join('|')
  return expectedYear != null ? `${base}#${expectedYear}` : base
}

async function searchAndImportCine21(
  title: string,
  supabase: ReturnType<typeof createSupabaseAdminClient>,
): Promise<{ id: string; title: string; kmdb_id: string; kmdb_movie_seq: string } | null> {
  const cleanText = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

  // 씨네21 검색
  const searchRes = await fetch(
    `https://cine21.com/search/result/?q=${encodeURIComponent(title)}`,
    { headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' }, signal: AbortSignal.timeout(8000) },
  )
  const searchHtml = await searchRes.text()
  const movieIds = [...searchHtml.matchAll(/movie_id=(\d+)/g)].map(m => m[1])
  const movieId = movieIds[0]
  if (!movieId) return null

  // 상세 페이지
  const detailRes = await fetch(
    `https://cine21.com/movie/info/?movie_id=${movieId}`,
    { headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' }, signal: AbortSignal.timeout(8000) },
  )
  const html = await detailRes.text()

  const parsedTitle = html.match(/영화 \[(.+?)\]/)?.[1]?.trim()
  if (!parsedTitle) return null

  // 이름 정규화 비교
  // 부분 일치는 충분히 긴 검색어에 한해 허용 — 짧은 제목("탑" 등)은 무관한 영화에 포함되어 오매칭될 위험이 크다.
  const normalize = (s: string) => s.replace(/\s+/g, '').toLowerCase()
  const normalizedTitle = normalize(title)
  const normalizedParsed = normalize(parsedTitle)
  const isMatch = normalizedTitle === normalizedParsed ||
    (normalizedTitle.length >= 5 && (normalizedParsed.includes(normalizedTitle) || normalizedTitle.includes(normalizedParsed)))
  if (!isMatch) return null

  const directors = [...html.matchAll(/감독<\/p>[\s\S]{0,400}?<a[^>]+>([^<]+)<\/a>/g)]
    .map(m => m[1].trim()).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i)
  const genreBlock = html.match(/장르<\/p>\s*([\s\S]{0,200}?)<\/li>/)?.[1] ?? ''
  const genres = cleanText(genreBlock).split(/[,，]/).map(s => s.trim()).filter(Boolean)
  const nationBlock = html.match(/국가<\/p>\s*([\s\S]{0,100}?)<\/li>/)?.[1] ?? ''
  const nations = cleanText(nationBlock).split(/[,，]/).map(s => s.trim()).filter(Boolean)
  // cine21 페이지 개편으로 "제작연도" 표기 사라짐 — "개봉" 날짜에서 연도 추출
  const yearMatch = html.match(/개봉<\/p>\s*(\d{4})-\d{2}-\d{2}/)
  const year = yearMatch ? parseInt(yearMatch[1]) : new Date().getFullYear()

  const { data: existing } = await supabase.from('movies').select('id, title').eq('title', parsedTitle).maybeSingle()
  if (existing) return { id: existing.id as string, title: parsedTitle, kmdb_id: '', kmdb_movie_seq: '' }

  const { data, error } = await supabase.from('movies').insert({
    title: parsedTitle,
    director: directors,
    genre: genres,
    nation: nations[0] ?? null,
    year,
  }).select('id').single()
  if (error || !data) return null

  return { id: data.id as string, title: parsedTitle, kmdb_id: '', kmdb_movie_seq: '' }
}

function showtimeRowFromCandidate(
  candidate: CrawledShowtimeCandidate,
  theaterId: string,
  movieId: string,
): ShowtimeRow {
  return {
    theater_id: theaterId,
    movie_id: movieId,
    screen_name: candidate.screenName,
    show_date: candidate.showDate,
    show_time: candidate.showTime,
    end_time: candidate.endTime ?? null,
    format_type: candidate.formatType,
    language: candidate.language,
    seat_available: candidate.seatAvailable,
    seat_total: candidate.seatTotal,
    price: candidate.price,
    booking_url: candidate.bookingUrl ?? null,
    is_active: true,
  }
}

function stripMovieTitleDecorations(value: string) {
  let next = value
    .trim()
    .replace(/^\[[^\]]+\]\s*/, '')
    .replace(/\s*\+\s*(?:시네토크|씨네토크|GV|관객과의\s*대화|무대인사|해설|강연).*/i, '')
    .replace(/\s+with\s+(?:Q&A|GV|시네토크|씨네토크|관객과의\s*대화).*/i, '')

  for (let index = 0; index < 4; index++) {
    const stripped = next
      .replace(/\s*\((?:2D|3D|4D|영문자막|한글자막|자막|더빙|굿즈패키지|GV|시네토크|씨네토크|관객과의\s*대화|무대인사|해설|강연|CT|SIAFF|공연)(?:\s*[-/·,]\s*(?:2D|3D|4D|영문자막|한글자막|자막|더빙|굿즈패키지|GV|시네토크|씨네토크|관객과의\s*대화|무대인사|해설|강연|CT|SIAFF|공연))*\)\s*$/i, '')
      .trim()
    if (stripped === next) break
    next = stripped
  }

  return next
}

function stripKnownProgramPrefix(value: string) {
  return value
    .replace(/^(?:다양한\s*시선|지역영화상영회|메이드\s*인\s*광주|넥스트\s*웨이브|한국\s*단편\s*쇼케이스\s*\d*|수요단편극장)\s*[:：]\s*/i, '')
    .trim()
}

function titleSimilarity(a: string, b: string) {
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

function isMissingUpdatedAtTriggerError(message: string) {
  return message.includes('record "new" has no field "updated_at"')
}

function mergeWarnings(current: string[], next: Array<string | undefined>) {
  const filteredCurrent = current.filter(
    (warning) =>
      !warning.startsWith('자동 극장 매칭 실패:') &&
      !warning.startsWith('자동 영화 매칭 실패:') &&
      !warning.startsWith('영화 매칭 실패:') &&
      !warning.startsWith('KMDB 자동 매칭 실패:') &&
      !warning.startsWith('동명 영화'),
  )

  return Array.from(new Set([...filteredCurrent, ...next.filter((warning): warning is string => Boolean(warning))]))
}

function scoreStatus(status: AdminShowtimeStatus) {
  if (status === 'needs_review') return 0
  if (status === 'draft') return 1
  if (status === 'approved') return 2
  return 3
}

function slugify(value: string) {
  const romanized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, '-')
    .replace(/^-+|-+$/g, '')

  return romanized || `source-${Date.now().toString(36)}`
}

function originFromUrl(value: string) {
  try {
    return new URL(value).origin
  } catch {
    return value
  }
}
