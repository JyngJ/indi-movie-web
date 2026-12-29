import type { SupabaseClient } from '@supabase/supabase-js'
import { unstable_cache } from 'next/cache'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { festivalOnlyVenueIds } from './indexPolicy'

/**
 * 영화제 행사 장소 id 목록 — 기준은 indexPolicy.ts의 festivalOnlyVenueIds.
 * 사이트맵·극장 상세 robots·지역 페이지 극장 목록이 같은 목록을 쓴다(셋이 어긋나면 사이트맵엔 없는데
 * 색인되는 페이지가 생긴다).
 * 한계: anon 키로 읽으므로 RLS상 festival_theaters는 활성 영화제(is_active) 것만 보인다. 영화제를 비활성으로
 * 돌리면 그 장소는 이 목록에서 빠져 다시 색인 대상이 된다 — 그때는 극장 행을 정리하거나 이 조회를 바꿀 것.
 * 조회 실패는 throw — 빈 목록으로 넘어가면 행사 장소가 다시 색인 대상이 되는데, 그보다 직전 캐시가 낫다.
 */
export async function getFestivalOnlyVenueIds(supabase: SupabaseClient): Promise<string[]> {
  const { data: refs, error: refError } = await supabase
    .from('festival_theaters')
    .select('theater_id')
    .not('theater_id', 'is', null)
  if (refError) throw new Error(`getFestivalOnlyVenueIds(festival_theaters): ${refError.message}`)

  const festivalTheaterIds = [...new Set((refs ?? []).map((r) => String(r.theater_id)))]
  if (festivalTheaterIds.length === 0) return []

  /* 극장마다 따로 묻지 않고 테이블당 한 번에 묻는다. 예전엔 극장 12곳 × 2테이블 = 24요청이 상영 목록 캐시가
     다시 채워질 때마다 나가, 2026-12-28 showtimes 요청의 약 40%가 이것이었다.
     screening_days는 showtimes에서 못 찾은 극장만 묻는다 — 상영이 있는 극장의 행을 두 번 받지 않는다 */
  const withShowtimes = await theaterIdsWithRows(supabase, 'showtimes', festivalTheaterIds)
  const notYetFound = festivalTheaterIds.filter((id) => !withShowtimes.has(id))
  const withScreeningDays = notYetFound.length > 0
    ? await theaterIdsWithRows(supabase, 'screening_days', notYetFound)
    : new Set<string>()
  const withScreenings = new Set([...withShowtimes, ...withScreeningDays])

  return [...festivalOnlyVenueIds(festivalTheaterIds, withScreenings)].sort()
}

/** 한 번에 받는 행 수 — Supabase PostgREST 기본 max-rows(1000)와 같게 둔다. max-rows를 이보다 낮추면 같이 낮출 것 */
export const ROWS_PER_LOOKUP = 1000

/**
 * ids 가운데 table에 행이 한 줄이라도 있는 극장 id.
 * 행사 장소 후보 극장 전체의 theater_id만 한 번에 받는다. 받은 행이 상한(ROWS_PER_LOOKUP)에 닿으면
 * 아직 못 본 극장이 잘렸을 수 있으니, 찾은 극장을 빼고 남은 극장만 다시 묻는다 — 찾은 극장이 매번 줄어드니
 * 반드시 끝나고, 행이 적은 평소엔 한 번에 끝난다. 상한에 닿았다고 남은 극장을 "행 없음"으로 보면
 * 상영이 있는 극장이 행사 장소로 잘못 빠져 noindex가 된다.
 */
export async function theaterIdsWithRows(
  supabase: SupabaseClient,
  table: 'showtimes' | 'screening_days',
  ids: readonly string[],
): Promise<Set<string>> {
  const found = new Set<string>()
  let remaining = [...ids]
  while (remaining.length > 0) {
    const { data, error } = await supabase
      .from(table)
      .select('theater_id')
      .in('theater_id', remaining)
      .limit(ROWS_PER_LOOKUP)
    if (error) throw new Error(`getFestivalOnlyVenueIds(${table}): ${error.message}`)
    const rows = data ?? []
    for (const row of rows) found.add(String(row.theater_id))
    if (rows.length < ROWS_PER_LOOKUP) break
    remaining = remaining.filter((id) => !found.has(id))
  }
  return found
}

/* 극장 상세(24시간 ISR)와 같은 주기 — 짧게 잡으면 페이지 전체 재생성 주기가 따라 짧아진다(getTheaterDetail 주석) */
export const getFestivalOnlyVenueIdsCached = unstable_cache(
  () => getFestivalOnlyVenueIds(createSupabaseServerClient()),
  ['seo', 'festival-only-venues'],
  { revalidate: 86400, tags: ['screening-index'] },
)
