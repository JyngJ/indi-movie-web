/**
 * 검색 색인 기준 — 상영이 있는 페이지만 검색엔진에 내보낸다.
 *
 * 2026-10 애드센스가 "가치가 별로 없는 콘텐츠"로 거절했다. 사이트맵 약 3,360쪽 중
 * 영화 상세 1,897쪽·감독 1,266쪽 대부분이 "이 날 상영 정보가 없어요"뿐인 같은 틀의 페이지였다.
 * 상영이 없는 페이지는 사람이 열 수 있게 두되 색인에서 빼고(noindex, follow) 사이트맵에서도 뺀다.
 * 상영이 다시 잡히면 다음 렌더(1시간 ISR·크롤 후 태그 무효화)에서 자동으로 색인 대상이 된다.
 *
 * 순수 모듈 — Next·Supabase를 모른다.
 */

/** 상영을 보는 구간 — getMovieTheaterShowtimes의 기본 구간(오늘~13일 뒤)과 같다 */
export const INDEX_WINDOW_DAYS = 14

export interface RobotsDirective {
  index: boolean
  follow: boolean
}

/** 상영이 있으면 기본값(색인), 없으면 색인 제외 + 링크는 따라가게 */
export function robotsForScreenings(hasUpcoming: boolean): RobotsDirective | undefined {
  return hasUpcoming ? undefined : { index: false, follow: true }
}

/* 상영이 없어도 다시 여는 영화 (2026-10, 1단계).
   상영 없는 영화 상세에 "비슷한 상영작"과 다시 상영 알림을 넣었다(NoScreeningPanel). 그래도 1,400쪽을
   한꺼번에 열면 같은 판정을 다시 받을 수 있어, 자기 내용(시놉시스)이 있고 **같은 감독의 다른 영화가
   지금 상영 중인** 영화만 먼저 연다 — 상영 없는 1,753편 중 203편(2026-10-16 실측).
   비슷한 영화 2편 이상(장르 포함)으로 잡으면 1,134편이라 사실상 전부 여는 셈이었다.
   2~3주 Search Console·애드센스 반응을 보고 장르 기준(점수 3 이상 3편 → 567편)으로 넓힌다. */
export const REOPEN_MIN_SYNOPSIS_CHARS = 80

/* 2단계 (2026-11): 지난 상영 기록이 있는 영화를 연다.
   2026-10-21→28 한 주에 Search Console NOINDEX가 70쪽에서 921쪽으로 늘었고, 같은 주 네이버 노출이
   하루 4만 → 1만 3천으로 떨어졌다. 상영 없는 영화 상세에 "지난 상영"(극장·기간·회차, screening_days)을
   실으면 이 사이트에만 있는 본문이 생긴다(src/lib/catalog/pastScreenings.ts).
   하루·이틀짜리 기록은 극장 한두 줄뿐이라 빈 틀과 다르지 않아 3일 이상만 연다
   (2026-11-16 실측: 상영 예정 없이 기록만 있는 271편 중 84편). 기록은 2026-10-13부터라 날이 갈수록 늘어난다. */
export const REOPEN_MIN_PAST_SCREENING_DAYS = 3

/* 3단계 (2026-12): 2주 구간 밖에만 상영이 있는 영화를 연다.
   홈·지역 목록("현재 상영·예정")은 오늘 이후 모든 상영을 세는데 영화 상세는 2주 구간만 봐서,
   1월 특별전처럼 미리 열린 영화가 목록에서 눌러 들어가면 "예정된 상영이 없어요" + noindex였다
   (2026-12-26 실측 15편). 상세가 첫 상영 날짜·극장을 싣게 됐으니(laterScreening.ts) 빈 틀이 아니다. */

export interface MovieIndexFacts {
  hasUpcoming: boolean
  /** 2주 구간 밖에 상영이 있는지(getLaterScreening). 모르는 호출부는 빼도 된다 */
  hasLaterScreening?: boolean
  synopsisLength: number
  /** 지금 상영 중인 같은 감독 영화 수 */
  sameDirectorNowShowing: number
  /** 오늘 이전에 상영한 날 수(screening_days) */
  pastScreeningDays: number
}

export function shouldIndexMovie(f: MovieIndexFacts): boolean {
  if (f.hasUpcoming || f.hasLaterScreening) return true
  if (f.pastScreeningDays >= REOPEN_MIN_PAST_SCREENING_DAYS) return true
  return f.synopsisLength >= REOPEN_MIN_SYNOPSIS_CHARS && f.sameDirectorNowShowing > 0
}

/** 영화 상세 robots — 색인 대상이면 기본값, 아니면 색인 제외 + 링크는 따라가게 */
export function robotsForMovie(f: MovieIndexFacts): RobotsDirective | undefined {
  return robotsForScreenings(shouldIndexMovie(f))
}

/**
 * 사이트맵 수정일(lastmod) — 영화 정보 수정일과 마지막 상영일(KST 자정) 중 늦은 쪽, ISO 문자열.
 * 다시 연 영화는 정보 수정일이 몇 달 전이라 검색엔진이 "바뀐 게 없다"고 보고 다시 읽기를 미뤘다.
 * 그동안 예전 noindex가 남는다. 본문(지난 상영)이 바뀐 날을 수정일로 낸다.
 */
export function sitemapLastModified(updatedAt: string, lastScreeningDate: string | null): string {
  const updated = new Date(updatedAt)
  if (!lastScreeningDate) return updated.toISOString()
  const screened = new Date(`${lastScreeningDate}T00:00:00+09:00`)
  return (screened > updated ? screened : updated).toISOString()
}

/* 영화제 행사 장소 (2026-12).
   영화제 장소로만 등록된 곳(부산국제영화제의 CGV·롯데시네마 센텀시티, 신세계백화점, 동서대 강당,
   정동진독립영화제의 초등학교 운동장 등)이 극장 목록에 섞여 있었다. 일반 상영 기록이 한 번도 없어
   극장 상세가 "등록된 상영이 없어요"뿐이고, 지역 페이지의 "독립·예술영화관 N곳"에도 끼어 숫자를 부풀렸다.
   기준은 이름이 아니라 데이터다: 영화제 장소(festival_theaters)로 쓰였고 일반 상영(showtimes·screening_days)이
   한 번도 없으면 행사 장소로 본다. 일반 상영이 한 번이라도 잡히면 다음 렌더에서 자동으로 극장으로 돌아온다. */
export function festivalOnlyVenueIds(
  festivalTheaterIds: Iterable<string>,
  theaterIdsWithScreenings: ReadonlySet<string>,
): Set<string> {
  const venues = new Set<string>()
  for (const id of festivalTheaterIds) {
    if (!theaterIdsWithScreenings.has(id)) venues.add(id)
  }
  return venues
}

/** 극장 상세 robots — 행사 장소면 색인 제외 + 링크는 따라가게, 아니면 기본값 */
export function robotsForTheater(f: { festivalOnlyVenue: boolean }): RobotsDirective | undefined {
  return robotsForScreenings(!f.festivalOnlyVenue)
}
