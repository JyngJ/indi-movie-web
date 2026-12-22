/**
 * 상영작 홈 제목 아래 한 줄 — "지금 만날 수 있는 영화 N편".
 *
 * count가 undefined면 "아직 모름"(조회 전·실패)이다. 이때 0편으로 쓰면 서버 HTML에 그대로 남아
 * JS를 실행하지 않는 크롤러가 상영작이 없는 사이트로 읽으므로, 편수를 뺀 문구를 쓴다.
 * 조회가 끝난 실제 0은 0편으로 보여 준다.
 */
export function activeMovieSubtitle(region: string | null, count: number | undefined): string {
  const base = region ? `${region}에서 지금 만날 수 있는 영화` : '지금 만날 수 있는 영화'
  return count === undefined ? base : `${base} ${count}편`
}
