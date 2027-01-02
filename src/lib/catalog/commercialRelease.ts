// ================================
// 상업 개봉작 가리기 (순수 함수)
// ================================
//
// 영화볼지도가 모으는 극장은 두 부류다. 독립·예술영화관과, 멀티플렉스 개봉작을 같이 거는
// 지역 작은영화관(영월시네마·제천시네마·철원 작은영화관 등). 작은영화관 상영표는 거의
// 전부가 전국 개봉 상업영화라, "어떤 극장들이 거는가"로 상업영화를 가를 수 있다.
//
// 1) 극장마다 거는 영화 중 넓게 걸린 영화(WIDE_RELEASE_THEATERS곳 이상) 비율을 본다 —
//    COMMERCIAL_THEATER_SHARE 이상이면 "상업 상영관".
// 2) 영화마다 거는 극장 중 상업 상영관 비율이 COMMERCIAL_MOVIE_SHARE 이상이고
//    MIN_THEATERS곳 이상에서 걸리면 상업 개봉작.
//
// 2027-01-02 상영작 204편 · 극장 80곳 실측: 상업 상영관 비율이 0.78~1.0인 영화 8편
// (어벤져스·듄·뽀로로·앵그리버드·짱구·와일드우드·신병·실연당한 사람들…)과 0.29 이하인 나머지가
// 뚜렷하게 갈렸다. 극장 수만 보면 파더랜드(31곳)·랜드 앤 프리덤(22곳) 같은 예술영화가 같이 걸린다.

/** 넓게 걸린 영화 — 극장 수 기준 */
const WIDE_RELEASE_THEATERS = 15
/** 거는 영화 중 넓게 걸린 영화가 이 비율 이상이면 상업 상영관 */
const COMMERCIAL_THEATER_SHARE = 0.6
/** 거는 극장 중 상업 상영관이 이 비율 이상이면 상업 개봉작 */
const COMMERCIAL_MOVIE_SHARE = 0.5
/** 한두 곳에서만 거는 영화는 판단하지 않는다 — 작은영화관 두 곳에만 걸린 독립영화가 있다 */
const MIN_THEATERS = 5

/** 영화 id → 지금 거는 극장 id 목록을 받아 상업 개봉작 id를 돌려준다 */
export function commercialMovieIds(theaterIdsByMovie: ReadonlyMap<string, readonly string[]>): Set<string> {
  const moviesByTheater = new Map<string, string[]>()
  for (const [movieId, theaterIds] of theaterIdsByMovie) {
    for (const t of new Set(theaterIds)) (moviesByTheater.get(t) ?? moviesByTheater.set(t, []).get(t)!).push(movieId)
  }
  const reach = (movieId: string) => new Set(theaterIdsByMovie.get(movieId) ?? []).size

  const commercialTheaters = new Set<string>()
  for (const [theaterId, movieIds] of moviesByTheater) {
    const wide = movieIds.filter((id) => reach(id) >= WIDE_RELEASE_THEATERS).length
    if (wide / movieIds.length >= COMMERCIAL_THEATER_SHARE) commercialTheaters.add(theaterId)
  }

  const out = new Set<string>()
  for (const [movieId, theaterIds] of theaterIdsByMovie) {
    const unique = [...new Set(theaterIds)]
    if (unique.length < MIN_THEATERS) continue
    const share = unique.filter((t) => commercialTheaters.has(t)).length / unique.length
    if (share >= COMMERCIAL_MOVIE_SHARE) out.add(movieId)
  }
  return out
}
