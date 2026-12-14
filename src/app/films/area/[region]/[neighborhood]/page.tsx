import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getScreeningIndex } from '@/lib/seo/getScreeningIndex'
import { getAreaScreenings } from '@/lib/seo/getAreaScreenings'
import { toTheaterProfiles } from '@/lib/seo/theaterDirectory'
import { toFaqSchema } from '@/lib/seo/toFaqSchema'
import { toBreadcrumbSchema } from '@/lib/seo/toBreadcrumbSchema'
import {
  filterAreaScreenings,
  filterTheaters,
  findNeighborhood,
  neighborhoodPath,
  type Neighborhood,
} from '@/lib/seo/neighborhoods'
import { AreaTheaterDirectory } from '@/components/seo/AreaTheaterDirectory'
import { AreaCtas } from '../AreaCtas'

/* 지역 페이지와 같은 이유로 동적 렌더 — 경로에 raw 한글이 들어가 ISR 캐시 태그 헤더가 500을 낸다
   (films/area/[region]/page.tsx 주석). 데이터는 getScreeningIndex·getAreaScreenings 캐시가 받친다. */
export const dynamic = 'force-dynamic'

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.영화볼지도.com'

async function load(rawRegion: string, rawSlug: string) {
  const neighborhood = findNeighborhood(decodeURIComponent(rawRegion), decodeURIComponent(rawSlug))
  if (!neighborhood) return null
  const [index, area] = await Promise.all([
    getScreeningIndex(neighborhood.region),
    getAreaScreenings(neighborhood.region),
  ])
  const theaters = filterTheaters(index.theaters, neighborhood)
  if (theaters.length === 0) return null
  return { neighborhood, theaters, today: filterAreaScreenings(area, neighborhood) }
}

type Params = Promise<{ region: string; neighborhood: string }>

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { region, neighborhood: slug } = await params
  const loaded = await load(region, slug)
  if (!loaded) return {}
  const { neighborhood: n, theaters, today } = loaded

  const scale = today.theaters.length > 0
    ? `${theaters.length}곳 오늘 상영시간표 ${today.movieCount}편`
    : `${theaters.length}곳 상영시간표`
  const title = `${n.name} 독립영화관 ${scale} | 영화볼지도`
  const names = theaters.map((t) => t.name).join(', ')
  const description = today.theaters.length > 0
    // writing-audit-ignore — SEO 메타·스키마 문구는 문어체 유지
    ? `${n.name} 독립·예술영화관 ${theaters.length}곳(${names}) 오늘 상영시간표. 오늘 ${today.theaters.length}곳에서 ${today.movieCount}편이 ${today.showtimeCount}회 상영합니다 — 극장별 회차와 예매 링크를 매일 갱신합니다.`
    // writing-audit-ignore — SEO 메타·스키마 문구는 문어체 유지
    : `${n.name} 독립·예술영화관 ${theaters.length}곳(${names})의 상영시간표와 극장 정보. 회차와 예매 링크를 매일 갱신합니다.`
  const path = neighborhoodPath(n)

  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, type: 'website', url: path, images: ['/og-image.png'] },
    twitter: { card: 'summary_large_image', title, description, images: ['/og-image.png'] },
  }
}

function faq(n: Neighborhood, theaterNames: string[], today: Awaited<ReturnType<typeof load>> & object) {
  return toFaqSchema([
    {
      question: `${n.name}에서 독립영화는 어디서 볼 수 있나요?`,
      // writing-audit-ignore — SEO 메타·스키마 문구는 문어체 유지
      answer: `${n.name} 독립·예술영화관 ${theaterNames.length}곳에서 볼 수 있습니다: ${theaterNames.join(', ')}.`,
    },
    {
      question: `${n.name}에서 오늘 상영하는 독립영화는 무엇인가요?`,
      answer: today.today.theaters.length > 0
        // writing-audit-ignore — SEO 메타·스키마 문구는 문어체 유지
        ? `오늘 ${today.today.movieCount}편이 상영합니다: ${today.today.theaters
            .map((t) => `${t.name} — ${t.movies.map((m) => `${m.title} (${m.times.join(', ')})`).join(', ')}`)
            .join(' / ')}.`
        : `오늘 ${n.name}에 등록된 독립·예술영화 상영이 없어요`,
    },
  ])
}

export default async function NeighborhoodPage({ params }: { params: Params }) {
  const { region, neighborhood: slug } = await params
  const loaded = await load(region, slug)
  if (!loaded) notFound()
  const { neighborhood: n, theaters, today } = loaded

  const profiles = toTheaterProfiles(
    theaters,
    new Map(today.theaters.map((t) => [t.theaterId, t.movies.length])),
  )
  const faqSchema = faq(n, theaters.map((t) => t.name), loaded)
  const breadcrumbSchema = toBreadcrumbSchema([
    { name: '영화볼지도', path: '/' },
    { name: `${n.region} 독립영화관`, path: `/films/area/${encodeURIComponent(n.region)}` },
    { name: `${n.name} 독립영화관` },
  ], BASE_URL)

  return (
    <main style={{ minHeight: '100svh', backgroundColor: 'var(--color-surface-bg)' }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />

      <div style={{ maxWidth: 880, margin: '0 auto', padding: 'var(--spacing-12) var(--gutter)' }}>
        <nav aria-label="경로" style={{ fontSize: 'var(--text-meta)', color: 'var(--color-text-caption)' }}>
          <Link href={`/films/area/${encodeURIComponent(n.region)}`} style={{ color: 'var(--color-text-sub)', textDecoration: 'none' }}>
            {n.region} 독립영화관
          </Link>
          {' › '}
          {n.name}
        </nav>

        <h1 className="display-h1" style={{ margin: 'var(--spacing-4) 0 0', color: 'var(--color-text-primary)' }}>
          {n.name} 독립영화관<br />상영시간표
        </h1>
        <p style={{ margin: 'var(--spacing-3) 0 0', fontSize: 'var(--text-body)', lineHeight: 1.6, color: 'var(--color-text-sub)' }}>
          {n.name}에 있는 독립·예술영화관 {theaters.length}곳의 오늘 상영작과 회차를 모았어요. 상영 정보는 매일 갱신돼요
        </p>
        <p style={{ margin: 'var(--spacing-4) 0 var(--spacing-6)', fontSize: 'var(--text-meta)', fontWeight: 600, color: 'var(--color-text-caption)' }}>
          영화관 {theaters.length}곳 · 오늘 상영작 {today.movieCount}편 · {today.showtimeCount}회
        </p>
        <AreaCtas region={n.region} />

        <section style={{ marginTop: 'var(--spacing-12)' }}>
          <h2 style={{ margin: '0 0 var(--spacing-4)', fontSize: 'var(--text-subtitle)', fontWeight: 700, color: 'var(--color-text-primary)' }}>
            {n.name} 오늘 상영시간표
          </h2>
          {today.theaters.length === 0 ? (
            <p style={{ margin: 0, fontSize: 'var(--text-body)', color: 'var(--color-text-sub)' }}>
              오늘 {n.name}에 등록된 상영이 없어요. 아래 극장 페이지에서 다른 날 회차를 볼 수 있어요
            </p>
          ) : (
            <div style={{ display: 'grid', gap: 'var(--spacing-6)' }}>
              {today.theaters.map((t) => (
                <div key={t.theaterId}>
                  <h3 style={{ margin: '0 0 var(--spacing-2)', fontSize: 'var(--text-body)', fontWeight: 700 }}>
                    <Link href={`/films/theater/${t.theaterId}`} style={{ color: 'var(--color-text-primary)', textDecoration: 'none' }}>
                      {t.name}
                    </Link>
                  </h3>
                  <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 'var(--spacing-2)' }}>
                    {t.movies.map((m) => (
                      <li key={`${t.theaterId}-${m.movieId}`} style={{ fontSize: 'var(--text-meta)', lineHeight: 1.5, color: 'var(--color-text-sub)' }}>
                        <Link href={`/movie/${m.movieId}`} style={{ color: 'var(--color-text-body)', textDecoration: 'none', fontWeight: 600 }}>
                          {m.title}
                        </Link>
                        {` · ${m.times.join(' · ')}`}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>

        <AreaTheaterDirectory region={n.name} theaters={profiles} />
      </div>
    </main>
  )
}
