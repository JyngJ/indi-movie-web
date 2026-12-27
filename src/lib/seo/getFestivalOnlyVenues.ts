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

  /* 극장마다 한 줄이면 충분하다 — 상영이 많은 극장(아트나인 등)의 전체 회차를 받지 않는다 */
  const withScreenings = new Set<string>()
  await Promise.all(
    festivalTheaterIds.flatMap((id) => (['showtimes', 'screening_days'] as const).map(async (table) => {
      const { data, error } = await supabase.from(table).select('theater_id').eq('theater_id', id).limit(1)
      if (error) throw new Error(`getFestivalOnlyVenueIds(${table}): ${error.message}`)
      if (data && data.length > 0) withScreenings.add(id)
    })),
  )

  return [...festivalOnlyVenueIds(festivalTheaterIds, withScreenings)].sort()
}

/* 극장 상세(24시간 ISR)와 같은 주기 — 짧게 잡으면 페이지 전체 재생성 주기가 따라 짧아진다(getTheaterDetail 주석) */
export const getFestivalOnlyVenueIdsCached = unstable_cache(
  () => getFestivalOnlyVenueIds(createSupabaseServerClient()),
  ['seo', 'festival-only-venues'],
  { revalidate: 86400, tags: ['screening-index'] },
)
