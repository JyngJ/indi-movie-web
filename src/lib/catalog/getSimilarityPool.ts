import { unstable_cache } from 'next/cache'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { toKstIsoDate } from '@/lib/date'
import { toSecureImageUrl } from '@/lib/media/imageUrl'
import { getScreeningIndex } from '@/lib/seo/getScreeningIndex'
import type { SimilarCandidate } from './similarNowShowing'
import { commercialMovieIds } from './commercialRelease'

/**
 * 지금 상영 중인 영화의 비교용 정보(장르 포함). 상영 없는 영화 상세가 "비슷한 영화"를 고를 때 쓴다.
 * 상영 목록은 getScreeningIndex(24시간 캐시)를 그대로 쓰고, 장르·관람 등급만 한 번 더 읽어 같은 주기로 캐시한다.
 * 상업 개봉작 여부는 상영 목록의 극장 정보로 캐시 밖에서 붙인다(commercialRelease).
 * 날짜를 캐시 키에 넣어 자정을 넘기면 새로 읽는다.
 */
const getPool = unstable_cache(
  async (_today: string, ids: string[]): Promise<SimilarCandidate[]> => {
    if (ids.length === 0) return []
    const supabase = createSupabaseServerClient()
    const { data, error } = await supabase
      .from('movies')
      .select('id,title,year,director,nation,genre,poster_url,movie_details(certification)')
      .in('id', ids)
    if (error) throw new Error(`비슷한 영화 후보 조회 실패: ${error.message}`)
    return (data ?? []).map((row) => {
      const details = (Array.isArray(row.movie_details) ? row.movie_details[0] : row.movie_details) as { certification?: string | null } | null
      return {
        id: String(row.id),
        title: String(row.title),
        year: row.year != null ? Number(row.year) : null,
        director: (row.director as string[] | null) ?? [],
        nation: row.nation != null ? String(row.nation) : null,
        genre: (row.genre as string[] | null) ?? [],
        posterUrl: row.poster_url ? toSecureImageUrl(String(row.poster_url)) : null,
        certification: details?.certification ?? null,
      }
    })
  },
  ['catalog', 'similarity-pool-v2'],
  { revalidate: 86400, tags: ['screening-index'] },
)

export async function getSimilarityPool(): Promise<SimilarCandidate[]> {
  const index = await getScreeningIndex()
  const commercial = commercialMovieIds(new Map(index.movies.map((m) => [m.id, m.theaterIds ?? []])))
  const pool = await getPool(toKstIsoDate(new Date()), index.movies.map((m) => m.id).sort())
  return pool.map((m) => ({ ...m, commercial: commercial.has(m.id) }))
}
