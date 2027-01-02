import { unstable_cache } from 'next/cache'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { toKstIsoDate } from '@/lib/date'
import { getSimilarityPool } from '@/lib/catalog/getSimilarityPool'
import { pickSimilarNowShowing } from '@/lib/catalog/similarNowShowing'
import { getPastScreeningStats } from '@/lib/catalog/getPastScreenings'
import { getLaterScreeningMovieIds } from '@/lib/catalog/getLaterScreening'
import { shouldIndexMovie, sitemapLastModified } from './indexPolicy'
import type { IndexableMovie } from './getIndexableMovies'

const PAGE = 1000

/**
 * 상영은 없지만 다시 색인하는 영화(indexPolicy.shouldIndexMovie — 2주 뒤 상영 · 지난 상영 3일 이상 · 같은 감독 상영작) — 영화 사이트맵과 robots.txt의
 * 사이트맵 페이지 수가 같은 목록을 쓴다. 감독 사이트맵에는 넣지 않는다(감독 페이지는 그대로 닫아 둔다).
 * 영화 전체(약 1,900편)의 시놉시스를 읽으므로 24시간 캐시. 날짜를 키에 넣어 자정을 넘기면 새로 계산한다.
 * 조회 실패는 throw — 빈 목록이면 사이트맵에서 통째로 빠진다.
 */
const compute = unstable_cache(
  async (today: string, upcomingIds: string[]): Promise<IndexableMovie[]> => {
    const upcoming = new Set(upcomingIds)
    const pool = await getSimilarityPool()
    const past = await getPastScreeningStats()
    const supabase = createSupabaseServerClient()
    const later = await getLaterScreeningMovieIds(supabase, today)
    const out: IndexableMovie[] = []
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await supabase
        .from('movies')
        .select('id, updated_at, year, director, nation, genre, movie_details(synopsis, certification)')
        .order('id')
        .range(offset, offset + PAGE - 1)
      if (error) throw new Error(`getReopenedMovies: ${error.message}`)
      for (const row of data ?? []) {
        const id = String(row.id)
        if (upcoming.has(id)) continue
        const details = (Array.isArray(row.movie_details) ? row.movie_details[0] : row.movie_details) as { synopsis?: string | null; certification?: string | null } | null
        const director = (row.director as string[] | null) ?? []
        const similar = pickSimilarNowShowing({
          id,
          director,
          genre: (row.genre as string[] | null) ?? [],
          nation: (row.nation as string | null) ?? null,
          year: row.year != null ? Number(row.year) : null,
          certification: details?.certification ?? null,
        }, pool)
        if (shouldIndexMovie({
          hasUpcoming: false,
          hasLaterScreening: later.has(id),
          synopsisLength: details?.synopsis?.trim().length ?? 0,
          sameDirectorNowShowing: similar.filter((m) => m.reason.kind === 'director').length,
          pastScreeningDays: past.get(id)?.days ?? 0,
        })) {
          /* 수정일은 마지막 상영일까지 당긴다 — 정보 수정일만 내면 다시 연 페이지를 검색엔진이 늦게 읽는다 */
          out.push({ id, updatedAt: sitemapLastModified(String(row.updated_at), past.get(id)?.lastDate ?? null), director })
        }
      }
      if (!data || data.length < PAGE) break
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  },
  ['seo', 'reopened-movies', 'same-director', 'past-screenings', 'lastmod', 'later-screenings'],
  { revalidate: 86400, tags: ['screening-index'] },
)

export function getReopenedMovies(upcoming: readonly IndexableMovie[]): Promise<IndexableMovie[]> {
  return compute(toKstIsoDate(new Date()), upcoming.map((m) => m.id).sort())
}
