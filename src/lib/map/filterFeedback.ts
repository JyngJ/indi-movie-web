import { normalizeGenre } from '@/lib/genres'
import { getRegionFromCity } from '@/lib/regions'
import type { TheaterPosterMovie } from './posterLogic'

export type MapFilterKey = 'movie' | 'director' | 'genre' | 'nation' | 'bookable' | 'favorites' | 'region' | 'date'
export interface MapMovieCriteria {
  movieId: string | null
  directorName: string | null
  genres: readonly string[]
  nations: readonly string[]
  bookable: boolean
  favorites: boolean
}

/** 핀의 일치 판정과 해제하면 결과가 돌아오는 조건을 같은 규칙으로 구한다. */
export function mapMovieFilterFailures(
  movie: TheaterPosterMovie,
  criteria: MapMovieCriteria,
  favorite: boolean,
): MapFilterKey[] {
  const failures: MapFilterKey[] = []
  if (criteria.movieId && movie.id !== criteria.movieId) failures.push('movie')
  if (criteria.directorName && !movie.director?.includes(criteria.directorName)) failures.push('director')
  if (criteria.genres.length && !movie.genre.some((genre) => {
    const normalized = normalizeGenre(genre)
    return normalized !== null && criteria.genres.includes(normalized)
  })) failures.push('genre')
  const nations = movie.nation?.split(/[,，/·]+/).map((nation) => nation.trim()).filter(Boolean) ?? []
  if (criteria.nations.length && !nations.some((nation) => criteria.nations.includes(nation))) failures.push('nation')
  if (criteria.bookable && !movie.hasAvailableSeats) failures.push('bookable')
  if (criteria.favorites && !favorite) failures.push('favorites')
  return failures
}

export function buildMapFilterFeedback({
  theaters, posters, criteria, regionId, isFavorite,
}: {
  theaters: readonly { id: string; city?: string }[]
  posters: ReadonlyMap<string, readonly TheaterPosterMovie[]>
  criteria: MapMovieCriteria
  regionId: string | null
  isFavorite: (type: 'movie' | 'theater', id: string) => boolean
}) {
  let theaterCount = 0
  let showtimeCount = 0
  const recoverable = new Set<MapFilterKey>()
  for (const theater of theaters) {
    let matches = false
    for (const movie of posters.get(theater.id) ?? []) {
      const failures = mapMovieFilterFailures(movie, criteria, isFavorite('theater', theater.id) || isFavorite('movie', movie.id))
      if (regionId && getRegionFromCity(theater.city ?? '') !== regionId) failures.push('region')
      if (failures.length === 1) recoverable.add(failures[0])
      if (failures.length !== 0) continue
      matches = true
      showtimeCount += movie.showtimeCount
    }
    if (matches) theaterCount += 1
  }
  const empty = theaterCount === 0
  return {
    theaterCount, showtimeCount,
    // 하나만 해제했을 때 결과가 돌아오는 조건만 지목한다. 여러 조건이 동시에 막으면 추측하지 않는다.
    emptyFilters: empty ? [...recoverable] : [],
    message: empty
      ? '조건에 맞는 극장·상영 회차가 없어요. 필터를 바꿔 보세요'
      : `필터를 적용해 극장 ${theaterCount}곳·상영 ${showtimeCount}회를 표시했어요`,
  }
}
