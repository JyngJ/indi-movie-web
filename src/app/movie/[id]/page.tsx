import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getMovieDetail } from '@/lib/catalog/getMovieDetail'
import { toMovieTitle } from '@/lib/seo/toMovieTitle'
import { toMovieDescription } from '@/lib/seo/toMovieDescription'
import { getMovieShowtimesForSsr } from '@/lib/catalog/getMovieShowtimesCached'
import { getRegionFromAddress } from '@/lib/regions'
import { MovieBody } from './MovieBody'
import { ogImageUrl } from '@/lib/og/cards'
import { robotsForMovie } from '@/lib/seo/indexPolicy'
import { getSimilarityPool } from '@/lib/catalog/getSimilarityPool'
import { pickSimilarNowShowing } from '@/lib/catalog/similarNowShowing'
import { getPastScreenings } from '@/lib/catalog/getPastScreenings'
import { getLaterScreening } from '@/lib/catalog/getLaterScreening'
import { laterScreeningTheaterText } from '@/lib/catalog/laterScreening'

/* 매 요청 SSR이던 화면이다(force-dynamic). 검색 유입 1위 경로라 요청 수 × 렌더가
   그대로 Vercel Fluid Active CPU로 나갔다 — 2026-09 무료 한도(4h)를 넘겼다.
   DB는 이미 캐시 뒤에 있어서(getMovieDetail·getMovieShowtimesForSsr) 요청마다 드는 건
   렌더 비용뿐이었다. 그래서 ISR로 돌린다.
   주기는 next.config의 CDN 캐시(s-maxage)와 맞춘다 — 두 값이 어긋나면 어느 쪽이 신선도를 정하는지 알기 어려워진다.
   회차별 OG 카드가 필요한 공유 링크는 /movie/[id]/s/[showtimeId]가 맡는다(쿼리를 읽지
   않아야 이 페이지가 정적으로 남는다).

   ISR로 바꾼 뒤에도 CPU가 줄지 않았다(2026-09 하루 9~10분 그대로). 5분 주기는 트래픽이
   적은 사이트에선 거의 모든 방문이 "5분 넘게 묵은 캐시"를 만나 다시 그리게 만든다.
   상영 시간표는 하루 3번 바뀌므로 주기를 1시간으로 늘리고, 크롤이 끝나면
   /api/revalidate가 상영 데이터 태그를 무효화해 바로 반영되게 했다(scripts/crawl-showtimes.ts).
   이 값을 바꾸면 회차 공유·극장 상세 페이지와 next.config의 detail 헤더도 같이 바꾼다.

   2026-10-18 1시간 → 6시간. #386로 ISR이 실제로 걸린 뒤 Vercel ISR Writes가 하루 약 1만으로 뛰어
   Hobby 한도(월 20만)를 넘길 참이었다. 원인은 이 값보다 상영 캐시 TTL(600초)이었다 — Next는 페이지
   주기를 그 안에서 쓴 캐시의 최솟값으로 낮춰, 실제로는 10분마다 다시 그렸다. 페이지와 쓰는 캐시를
   모두 6시간으로 맞춘다. 상영이 바뀌면 크롤 후 태그 무효화가 즉시 반영하므로 신선도는 그대로다.
   2026-12 6시간 → 24시간. Hobby 한도(CPU·ISR 쓰기)에 맞추려고 늘렸다. 자정 뒤 어제 구간 HTML이 남지 않는 건
   크롤 지문에 오늘 날짜가 들어 있어, 날이 바뀐 뒤 첫 크롤(01시)은 언제나 캐시를 비우기 때문이다(lib/crawl/showtimeFingerprint). */
export const revalidate = 86400

/* 동적 경로는 generateStaticParams가 없으면 revalidate를 걸어도 요청마다 렌더된다(Next 16).
   2026-10 운영 응답이 `private, no-store` + MISS였다 — ISR이 한 번도 안 걸려 있었다.
   빈 배열은 "빌드 때는 안 그리고 첫 방문에 그려 캐시"라는 뜻이다(1h 주기·크롤 후 태그 무효화).
   한글이 들어가는 경로(감독·지역)에는 쓰지 말 것 — 캐시 태그 헤더에 raw 한글이 실려 500이 난다
   (films/area/[region]/page.tsx 주석). */
export function generateStaticParams() {
  return []
}

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.영화볼지도.com'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const movie = await getMovieDetail(id)

  if (!movie) notFound()

  /* 검색 유입의 대다수가 "영화제목 정보 / 상영시간표 / 예매" 질의인데(Search Console),
     제목이 "제목 | 영화볼지도"뿐이라 노출 대비 CTR이 바닥이었다(고노출 제목 페이지 0.4%대).
     제목·설명에 검색 의도 단어(상영시간표·예매·상영관 수)를 실어 스니펫을 질의에 맞춘다.
     상영 정보는 캐시된 래퍼라 본문 렌더와 쿼리를 공유한다(중복 조회 없음). */
  const showtimes = await getMovieShowtimesForSsr(id)
  const theaterNames = [...new Set(showtimes.map((t) => t.theaterName))]
  /* 영화 + 지역 검색("서울의 밤 상영관 서울")에 걸리게 극장마다의 지역을 함께 넘긴다 */
  const theaterRegions = [...new Map(showtimes.map((t) => [t.theaterName, getRegionFromAddress(t.theaterAddress)])).values()]

  /* 2주 구간에 상영이 없으면 그 뒤 첫 상영을 본다 — 홈 "현재 상영·예정" 목록에서 들어온 영화가
     "상영 없음"으로 보이지 않게(laterScreening.ts) */
  const later = showtimes.length > 0 ? null : await getLaterScreening(id)

  const title = toMovieTitle(movie.title, theaterNames.length)
  /* 설명은 감독·연도·국가·장르로 먼저 편을 특정한다 — 시놉시스가 없는 11%가
     예전엔 서로 똑같은 문장이 돼 네이버 "동일 설명문" 진단에 걸렸다. */
  const description = toMovieDescription({
    title: movie.title,
    year: movie.year,
    director: movie.director,
    nation: movie.nation,
    genre: movie.genre,
    runtimeMinutes: movie.runtimeMinutes,
    synopsis: movie.synopsis,
    theaterNames,
    theaterRegions,
    laterScreening: later ? { date: later.date, theaterText: laterScreeningTheaterText(later) } : null,
  })
  const url = `/movie/${id}`

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url,
      type: 'website',
      images: [ogImageUrl({ type: 'movie', id })],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImageUrl({ type: 'movie', id })],
    },
    alternates: {
      canonical: url,
    },
    /* 상영이 없으면 색인에서 빼되, 2주 뒤 상영이 잡혀 있거나 지난 상영이 3일 이상이거나 시놉시스가 있고 같은 감독 영화가
       상영 중이면 연다 — 사이트맵(movie/sitemap.ts · getReopenedMovies)과 같은 기준(indexPolicy) */
    robots: robotsForMovie({
      hasUpcoming: showtimes.length > 0,
      hasLaterScreening: later !== null,
      synopsisLength: movie.synopsis?.trim().length ?? 0,
      sameDirectorNowShowing: showtimes.length > 0
        ? 0
        : pickSimilarNowShowing(movie, await getSimilarityPool()).filter((m) => m.reason.kind === 'director').length,
      pastScreeningDays: showtimes.length > 0 ? 0 : (await getPastScreenings(id))?.days ?? 0,
    }),
  }
}

export default async function MovieDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const movie = await getMovieDetail(id)
  /* 삭제된 영화 id로 들어오면 지금까지 빈 상세 페이지를 200으로 돌려줬다
     (Search Console soft 404). 존재하지 않으면 명시적으로 없는 페이지로 처리한다.
     loading.tsx를 두면 스트리밍이 200으로 먼저 시작돼 이 notFound()가 상태코드를
     못 바꾸므로, 존재 확인을 본문 렌더보다 먼저 끝낸다. */
  if (!movie) notFound()

  /* Suspense로 감싸면 시간표를 기다리는 동안 본문 전체가 숨은 스트리밍 영역(<div hidden>)에 담겨
     JS를 돌리지 않는 크롤러(네이버 Yeti 등)는 "불러오는 중…"만 봤다(2026-12 SEO 점검).
     ISR이라 첫 방문에 한 번 그려 24시간 캐시하므로, 기다렸다가 본문을 한 번에 보내도 체감 차이가 작다.
     ?theater= 유입 경로 기록과 뒤로가기 목적지는 클라이언트가 주소에서 직접 읽는다 —
     서버가 쿼리를 읽는 순간 이 페이지가 다시 동적으로 굳는다 */
  return <MovieBody id={id} movie={movie} />
}
