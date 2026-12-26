import type { Theater } from '@/types/api'
import { toTheaterSchema } from '@/lib/seo/toTheaterSchema'
import { getTheaterScreenings } from '@/lib/seo/getTheaterScreenings'
import { getTheaterFallback } from '@/lib/seo/getTheaterFallback'
import { getTheaterInitialShowtimes } from '@/lib/catalog/getTheaterShowtimesCached'
import { toFaqSchema } from '@/lib/seo/toFaqSchema'
import { toBreadcrumbSchema } from '@/lib/seo/toBreadcrumbSchema'
import { resolveTheaterRegion } from '@/lib/regions'
import { neighborhoodOfTheater, neighborhoodPath } from '@/lib/seo/neighborhoods'
import { TheaterSeoContent } from '@/components/seo/TheaterSeoContent'
import { FilmsTheaterDetailClient } from './FilmsTheaterDetailClient'

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.영화볼지도.com'

/* 본 상세(page.tsx)와 회차 공유 링크(s/[showtimeId])가 같은 본문을 쓴다.
   페이지 파일은 Next가 정한 export만 허용해서 여기로 뺐다. */
export async function TheaterBody({
  id, theater, initialSelection,
}: {
  id: string
  theater: Theater
  /** 회차 공유 링크(/films/theater/[id]/s/[showtimeId])로 들어온 경우의 초기 선택 */
  initialSelection?: { date: string; showtimeId: string; movieTitle: string }
}) {
  const schema = toTheaterSchema(theater, BASE_URL)
  /* 시간표는 클라이언트가 그려 서버 HTML이 비어 있었다 — 크롤러·답변형 AI가 읽을
     같은 내용을 서버에서 렌더한다 (지역 페이지와 같은 방식) */
  const [seoData, initialShowtimes] = await Promise.all([
    getTheaterScreenings(id),
    getTheaterInitialShowtimes(id),
  ])
  /* 2주 안에 예정된 상영이 없을 때만 대체 본문을 조회한다 — 상영 있는 극장은 추가 조회 없음 */
  const fallback = seoData.movieCount === 0 ? await getTheaterFallback(id) : undefined

  /* city가 빈 극장이 9곳 있어 '기타'로 빠졌고, breadcrumb이 REGIONS에 없는
     /films/area/기타(404)를 가리켰다 — 주소 폴백이 있는 리졸버를 쓴다. */
  const region = resolveTheaterRegion(theater.city, theater.address)
  /* 동네 페이지가 있는 극장이면 지역과 극장 사이에 동네를 끼운다(2026-12) —
     동네 페이지로 들어오는 내부 링크가 지역 페이지 하나뿐이라 힘이 약했다 */
  const neighborhood = neighborhoodOfTheater(region, theater.address)
  const breadcrumbSchema = toBreadcrumbSchema([
    { name: '영화볼지도', path: '/' },
    { name: `${region} 독립영화관`, path: `/films/area/${encodeURIComponent(region)}` },
    ...(neighborhood
      ? [{ name: `${neighborhood.name} 독립영화관`, path: neighborhoodPath(neighborhood) }]
      : []),
    { name: theater.name },
  ], BASE_URL)

  const todayMovies = seoData.days.find((d) => d.date === seoData.date)?.movies ?? []
  /* 본문(TheaterSeoContent)에 실제로 있는 문답만 스키마로도 낸다 */
  const faqSchema = toFaqSchema([
    {
      question: `${theater.name}에서 오늘 무슨 영화를 상영하나요?`,
      answer: todayMovies.length > 0
        // writing-audit-ignore — SEO 메타·스키마 문구는 문어체 유지
        ? `${todayMovies.map((m) => `${m.movieTitle} (${m.times.join(', ')})`).join(', ')}을 상영합니다.`
        : `오늘은 등록된 상영이 없어요. 상영 시간표는 매일 갱신돼요.`,
    },
    {
      question: `${theater.name}은 어디에 있나요?`,
      // writing-audit-ignore — SEO 메타·스키마 문구는 문어체 유지
      answer: `${theater.address}에 있습니다.`,
    },
  ])

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      {/* Suspense로 감싸면 상세 UI가 숨은 스트리밍 영역에 담겨 JS 없는 크롤러에 안 보였다(2026-12).
          클라이언트 쪽 주소 읽기는 effect로 옮겨 둬서 여기서 멈출 일이 없다 */}
      <FilmsTheaterDetailClient
        theater={theater}
        initialSelection={initialSelection}
        initialShowtimes={initialShowtimes}
      />
      {/* 보이는 요약 본문 — 상세 UI 아래 둔다(2주 상영 예정·영화 링크·극장 소개) */}
      <TheaterSeoContent
        theater={theater}
        data={seoData}
        neighborhood={neighborhood ? { name: neighborhood.name, href: neighborhoodPath(neighborhood) } : undefined}
        fallback={fallback}
      />
    </>
  )
}
