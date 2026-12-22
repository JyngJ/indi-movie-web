import { getScreeningIndex } from '@/lib/seo/getScreeningIndex'
import { AdSenseScript } from '@/components/analytics/AdSenseScript'
import { toOrganizationSchema, toScreeningListSchema, toWebSiteSchema } from '@/lib/seo/toScreeningListSchema'
import { ScreeningIndexSeoContent } from '@/components/seo/ScreeningIndexSeoContent'
import FilmsClient from './FilmsClient'

// 홈(진입점) = 상영작. 랜딩 A/B 실험에서 상영작 랜딩(test arm)이 이겨서 기본 진입점으로 승격했고,
// 클라이언트 리다이렉트(`/` → `/films`)를 없애기 위해 라우트 자체를 뒤집었다: 상영작 '/', 지도 '/map'.
// 구 링크(`/films`)는 next.config.ts에서 '/'로 영구 리다이렉트한다.
//
// SEO 크롤러용 텍스트라 1시간 단위 신선도 불필요 — getScreeningIndex는 Supabase-js 호출이라
// Next Data Cache 대상이 아니고(fetch()만 자동 캐시됨) 페이지 재생성 때마다 DB를 직접 침.
// 재생성 빈도 자체를 낮춰 Supabase 요청량을 줄인다 (2026-08 Cached Egress 스파이크 대응).
export const revalidate = 21600

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.영화볼지도.com'

export default async function Home() {
  const data = await getScreeningIndex()
  const websiteSchema = toWebSiteSchema(BASE_URL)
  const organizationSchema = toOrganizationSchema(BASE_URL)
  const listSchema = toScreeningListSchema(
    data,
    BASE_URL,
    '현재 상영·예정 독립·예술영화',
  )

  return (
    <>
      <AdSenseScript />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(listSchema) }}
      />
      {/* 보이는 요약 본문을 피드 맨 아래에 둔다. 피드는 클라이언트가 목록을 받아 그려서
          서버 HTML 첫 화면엔 아직 없다 — 이 섹션이 서버 HTML에서 보이는 본문을 맡는다. */}
      <FilmsClient
        showFeedAd={process.env.VERCEL_ENV === 'production'}
        initialActiveMovieCount={data.movies.length}
        seoSummary={
          <ScreeningIndexSeoContent
            visible
            heading="독립영화 상영시간표·독립영화관 정보"
            intro="영화볼지도는 전국 독립·예술영화관의 상영 정보를 한눈에 보여 줘요. 멀티플렉스엔 걸리지 않는 독립영화가 오늘 어느 독립영화관에서 몇 시에 상영하는지, 극장별 시간표와 상영작을 확인할 수 있어요."
            data={data}
          />
        }
      />
    </>
  )
}
