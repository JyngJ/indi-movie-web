import type { AreaScreenings } from './getAreaScreenings'
import type { ScreeningTheater } from './getScreeningIndex'
import { parseDistrict } from './theaterDirectory'

/**
 * 동네 단위 독립영화관 페이지(/films/area/서울/광화문-종로) — 순수 모듈.
 *
 * 2026-12 Search Console(90일): "서울 독립영화관" 같은 넓은 검색어는 양이 적고 목록형 글이 채우는데,
 * 동네 이름으로 찾는 검색은 우리가 7~9위로 이미 노출된다 — 광화문 극장·영화·근처 영화관 약 150,
 * 종로 독립영화관 50. 극장 하나짜리 공식 사이트는 "이 동네에 어디어디 있나"에 답하지 못하는 자리다.
 *
 * 시범으로 광화문·종로(종로구, 극장 4곳) 하나만 연다. 4~6주 뒤 노출이 붙으면 충무로·신촌 등으로 늘린다.
 * 구 이름("종로구")보다 동네 이름("광화문")으로 많이 찾아서 이름에 동네를 앞세운다.
 */
export interface Neighborhood {
  /** URL 조각 — 한글 그대로 둔다(지역 페이지 '서울'과 같은 이유: 검색 결과 URL에 검색어가 보인다) */
  slug: string
  region: string
  /** 화면·제목에 쓰는 이름 */
  name: string
  /** 이 동네로 묶는 자치구 — 주소의 구로 가른다(parseDistrict) */
  districts: string[]
}

export const NEIGHBORHOODS: Neighborhood[] = [
  { slug: '광화문-종로', region: '서울', name: '광화문·종로', districts: ['종로구'] },
]

export function findNeighborhood(region: string, slug: string): Neighborhood | undefined {
  return NEIGHBORHOODS.find((n) => n.region === region && n.slug === slug)
}

export function neighborhoodsOf(region: string): Neighborhood[] {
  return NEIGHBORHOODS.filter((n) => n.region === region)
}

export function neighborhoodPath(n: Neighborhood): string {
  return `/films/area/${encodeURIComponent(n.region)}/${encodeURIComponent(n.slug)}`
}

export function isInNeighborhood(address: string, n: Neighborhood): boolean {
  const district = parseDistrict(address)
  return district !== null && n.districts.includes(district)
}

export interface DistrictLink {
  href: string
  name: string
}

/** 자치구 → 그 구를 담은 동네 페이지. 지역 페이지의 구 소제목을 동네 페이지로 잇는 데 쓴다 */
export function districtLinksOf(region: string): Record<string, DistrictLink> {
  const links: Record<string, DistrictLink> = {}
  for (const n of neighborhoodsOf(region)) {
    for (const d of n.districts) links[d] = { href: neighborhoodPath(n), name: n.name }
  }
  return links
}

export function filterTheaters(theaters: ScreeningTheater[], n: Neighborhood): ScreeningTheater[] {
  return theaters.filter((t) => isInNeighborhood(t.address, n))
}

/** 지역 오늘 회차에서 이 동네 극장만 남기고 합계를 다시 센다 */
export function filterAreaScreenings(data: AreaScreenings, n: Neighborhood): AreaScreenings {
  const theaters = data.theaters.filter((t) => isInNeighborhood(t.address, n))
  const movieIds = new Set(theaters.flatMap((t) => t.movies.map((m) => m.movieId)))
  const showtimeCount = theaters.reduce((sum, t) => sum + t.movies.reduce((k, m) => k + m.times.length, 0), 0)
  return { date: data.date, theaters, showtimeCount, movieCount: movieIds.size }
}

/**
 * 극장이 하나라도 있는 동네만 — 극장이 없는 동네 페이지는 notFound()라 sitemap·IndexNow에 실으면 404가 쌓인다.
 * region은 호출부가 도시명에서 이미 가른 값(getRegionFromCity)을 넘긴다.
 */
export function neighborhoodsWithTheaters(
  theaters: { region: string; address: string | null }[],
): Neighborhood[] {
  return NEIGHBORHOODS.filter((n) =>
    theaters.some((t) => t.region === n.region && isInNeighborhood(t.address ?? '', n)),
  )
}

/** 극장 하나가 속한 동네 — 극장 상세에서 동네 페이지로 링크·상위 경로를 잇는 데 쓴다 */
export function neighborhoodOfTheater(region: string, address: string | null): Neighborhood | undefined {
  return NEIGHBORHOODS.find((n) => n.region === region && isInNeighborhood(address ?? '', n))
}
