import fs from 'node:fs'
import path from 'node:path'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { REGIONS } from '@/lib/regions'
import { getScreeningIndex } from '@/lib/seo/getScreeningIndex'
import { getAreaScreenings } from '@/lib/seo/getAreaScreenings'
import { AreaSeoContent } from '@/components/seo/AreaSeoContent'
import { AreaTheaterDirectory } from '@/components/seo/AreaTheaterDirectory'
import { districtLinksOf } from '@/lib/seo/neighborhoods'
import { toTheaterProfiles, parseDistrict } from '@/lib/seo/theaterDirectory'
import { toScreeningListSchema } from '@/lib/seo/toScreeningListSchema'
import { toFaqSchema } from '@/lib/seo/toFaqSchema'
import { toBreadcrumbSchema } from '@/lib/seo/toBreadcrumbSchema'
import { AreaCtas } from './AreaCtas'
import { IlloCollected } from '@/components/domain/onboarding/illustrations'
import ob from '@/components/domain/onboarding/onboarding.module.css'

// 동적 렌더 강제. ISR이면 Next가 x-next-cache-tags 헤더에 경로 태그를 싣는데,
// generateStaticParams가 준 raw 한글('서울')이 그대로 들어가 λ 렌더가
// `TypeError: Invalid character in header content`로 500이 났다 — 2026-07-25부터
// Search Console이 이 페이지들을 5xx로 색인 거부한 실제 원인 (Vercel 로그로 확인.
// 캐시 서빙은 멀쩡해서 curl로는 재현이 안 됐고, 캐시를 우회하는 Googlebot 라이브
// 테스트만 걸렸다). 동적 라우트는 이 헤더를 보내지 않는다. 데이터는
// getScreeningIndex의 unstable_cache(6시간)가 받치므로 요청마다 DB를 치지 않는다.
export const dynamic = 'force-dynamic'

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.영화볼지도.com'

const REGION_IDS = new Set(REGIONS.map((r) => r.id))

/**
 * 극장 목록(AreaTheaterDirectory)을 펼쳐 보이는 지역.
 *
 * 서울에만 먼저 넣는다 — 나머지 16개 지역이 대조군이 되어, 이 변경의 효과를
 * 앞선 회차 추가(#334)와 분리해서 읽을 수 있다. 같은 기간·같은 템플릿이라
 * 서울만 오르면 목록 작업 효과고, 전 지역이 같이 오르면 다른 요인이다.
 * 효과가 확인되면 지역을 늘린다.
 */
const DIRECTORY_REGIONS = new Set(['서울'])

function isValidRegion(id: string): boolean {
  return REGION_IDS.has(id)
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ region: string }>
}): Promise<Metadata> {
  const { region: raw } = await params
  const region = decodeURIComponent(raw)
  if (!isValidRegion(region)) return {}

  /* 극장 수·상영 편수를 타이틀에 넣는다 — 극장 하나짜리 공식 홈페이지가 낼 수 없는
     숫자라 "N곳을 모아 보여준다"는 이 페이지의 값어치가 SERP에서 바로 드러난다.
     매일 바뀌므로 신선도 신호도 된다. */
  const [index, today] = await Promise.all([
    getScreeningIndex(region),
    getAreaScreenings(region),
  ])
  /* 극장 수는 이 지역에서 우리가 다루는 전체(23곳), 편수는 오늘치.
     "서울 독립영화관" 쿼리가 묻는 건 오늘 문 연 곳이 아니라 이 지역 극장 전체다. */
  const scale = today.theaters.length > 0
    ? `${index.theaters.length}곳 오늘 상영시간표 ${today.movieCount}편`
    : '상영시간표'
  const title = `${region} 독립영화관 ${scale} | 영화볼지도`

  /* 목록 지역은 설명에 자치구를 넣는다 — 이 쿼리의 SERP는 "독립영화관 9선" 같은
     목록 글이 채우고 있어, 스니펫이 목록처럼 읽혀야 클릭 경쟁이 된다.
     하위 쿼리("종로 독립영화관")에도 같이 걸린다. */
  const districts = DIRECTORY_REGIONS.has(region)
    ? [...new Set(index.theaters.map((t) => parseDistrict(t.address)).filter((d): d is string => !!d))]
    : []

  const description = districts.length > 0
    // writing-audit-ignore — SEO 메타·스키마 문구는 문어체 유지
    ? `${region} 독립·예술영화관 ${index.theaters.length}곳을 ${districts.slice(0, 5).join('·')} 등 지역별로 정리했습니다. 오늘 ${today.theaters.length}곳에서 ${today.movieCount}편 상영 — 극장별 회차와 예매 링크까지 매일 갱신합니다.`
    : today.theaters.length > 0
    // writing-audit-ignore — SEO 메타·스키마 문구는 문어체 유지
    ? `오늘 ${region} 독립·예술영화관 ${today.theaters.length}곳에서 ${today.movieCount}편이 ${today.showtimeCount}회 상영합니다. 극장별 회차 시간과 예매 링크를 한눈에 확인하세요.`
    : `${region} 지역 독립·예술영화관에서 오늘 상영하는 독립영화 시간표와 극장 정보. ${region}에서 독립영화 볼 곳을 한눈에.`

  return {
    title,
    description,
    alternates: { canonical: `/films/area/${encodeURIComponent(region)}` },
    openGraph: {
      title,
      description,
      type: 'website',
      url: `/films/area/${encodeURIComponent(region)}`,
      images: ['/og-image.png'],
    },
    twitter: { card: 'summary_large_image', title, description, images: ['/og-image.png'] },
  }
}

export default async function FilmsAreaPage({
  params,
}: {
  params: Promise<{ region: string }>
}) {
  const { region: raw } = await params
  const region = decodeURIComponent(raw)
  if (!isValidRegion(region)) notFound()

  const data = await getScreeningIndex(region)
  /* 회차 시각은 여기서만 온다 — getScreeningIndex는 movie_id·theater_id만 뽑아
     "어디서 무엇을"까지만 답할 수 있다. 타이틀이 약속한 "시간표"를 본문이 지키게 한다. */
  const todayScreenings = await getAreaScreenings(region)

  const showDirectory = DIRECTORY_REGIONS.has(region)
  /* 오늘 상영이 없는 극장도 목록엔 남는다 — 목록의 값어치는 완결성이라
     "이 지역에 어떤 극장이 있나"에 빠짐없이 답해야 한다. */
  const theaterProfiles = showDirectory
    ? toTheaterProfiles(
        data.theaters,
        new Map(todayScreenings.theaters.map((t) => [t.theaterId, t.movies.length])),
      )
    : []
  // 극장 자체가 없는 지역은 존재하지 않는 것으로 취급 (Search Console 404 누적 방지 —
  // 죽은 극장 sitemap 이슈와 같은 재발 패턴)
  if (data.theaters.length === 0) notFound()

  const listSchema = toScreeningListSchema(
    data,
    BASE_URL,
    `${region} 독립·예술영화관 현재 상영·예정작`,
  )
  /* 아래 본문에 실제로 있는 문답만 스키마로도 낸다 — 답변형 AI가 그대로 인용할 수 있게 */
  const faqSchema = toFaqSchema([
    {
      question: `${region}에서 독립영화는 어디서 볼 수 있나요?`,
      // writing-audit-ignore — SEO 메타·스키마 문구는 문어체 유지
      answer: `${region} 지역 독립·예술영화관 ${data.theaters.length}곳에서 볼 수 있습니다: ${data.theaters.map((t) => t.name).join(', ')}.`,
    },
    {
      question: `${region}에서 오늘 상영하는 독립영화는 무엇인가요?`,
      /* data.movies는 오늘 이후 상영 예정 전체라 "오늘"의 답이 아니다 —
         오늘치만 담은 todayScreenings로 답하고 회차 시각까지 함께 준다. */
      /* 답변이 길면 리치 결과에서 통째로 버려진다 — 극장 8곳까지만 담고 나머지는
         본문(AreaSeoContent)이 받는다. */
      answer: todayScreenings.theaters.length > 0
        // writing-audit-ignore — SEO 메타·스키마 문구는 문어체 유지
        ? `오늘 ${todayScreenings.movieCount}편이 상영합니다: ${todayScreenings.theaters
            .slice(0, 8)
            .map((t) => `${t.name} — ${t.movies.map((m) => `${m.title} (${m.times.join(', ')})`).join(', ')}`)
            .join(' / ')}${todayScreenings.theaters.length > 8 ? ' 등' : ''}.`
        : `오늘 ${region}에 등록된 독립·예술영화 상영이 없어요`,
    },
  ])

  const breadcrumbSchema = toBreadcrumbSchema([
    { name: '영화볼지도', path: '/' },
    { name: `${region} 독립영화관` },
  ], BASE_URL)

  const backdropPosters = data.movies.map((m) => m.posterUrl).filter((u): u is string => !!u).slice(0, 5)
  const mapBackdrop = fs.existsSync(path.join(process.cwd(), 'public', 'area-backdrops', `${region}.jpg`))
    ? `/area-backdrops/${encodeURIComponent(region)}.jpg`
    : null

  return (
    <main style={{ position: 'relative', minHeight: '100svh', overflow: 'hidden', backgroundColor: 'var(--color-surface-bg)' }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(listSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />

      <AreaSeoContent region={region} data={todayScreenings} />

      {/* 백드롭 — 이 지역 지도 캡처 블러 (scripts 캡처 산출물), 없으면 상영작 포스터 폴백 */}
      <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', display: 'flex' }}>
        {mapBackdrop ? (
          <div style={{ flex: 1, minWidth: 0, backgroundImage: `url(${mapBackdrop})`, backgroundSize: 'cover', backgroundPosition: 'center', filter: 'blur(24px) saturate(0.92)', transform: 'scale(1.12)' }} />
        ) : (
          backdropPosters.map((u, i) => (
            <div key={i} style={{ flex: 1, minWidth: 0, backgroundImage: `url(${u})`, backgroundSize: 'cover', backgroundPosition: 'center', filter: 'blur(28px) saturate(0.9)', transform: 'scale(1.15)', opacity: 0.45 }} />
          ))
        )}
        <div style={{ position: 'absolute', inset: 0, backgroundColor: 'color-mix(in srgb, var(--color-surface-bg) 55%, transparent)' }} />
      </div>

      {/* 반응형 배치 — 데스크톱: 온보딩 모달(좌 일러 420/우 텍스트), 모바일: 온보딩 모바일(일러 상단 축소 + 한 화면) */}
      <style>{`
        .areaWrap { position: relative; min-height: 100svh; display: flex; flex-direction: column; justify-content: center; max-width: 880px; margin: 0 auto; padding: var(--spacing-24) var(--gutter); }
        .areaCard { min-height: 520px; display: flex; flex-wrap: wrap; }
        .areaIllo { flex: 1 1 420px; max-width: 420px; min-height: 320px; }
        .areaText { flex: 1 1 320px; min-width: 0; padding: 56px var(--spacing-12) 40px; display: flex; flex-direction: column; }
        @media (max-width: 680px) {
          .areaWrap { padding: var(--spacing-4) var(--gutter); }
          .areaCard { min-height: 0; flex-wrap: nowrap; flex-direction: column; }
          .areaIllo { flex: 0 0 auto; max-width: none; width: 100%; min-height: 30svh; }
          .areaText { flex: 1 1 auto; padding: var(--spacing-6) var(--gutter-sheet) var(--gutter-sheet); }
        }
      `}</style>
      <div className="areaWrap">
        <div className="areaCard" style={{
          backgroundColor: 'var(--color-surface-card)',
          borderRadius: 'var(--radius-sheet)',
          border: '1px solid var(--color-border)',
          boxShadow: '0 20px 60px rgba(20, 15, 10, 0.18)',
          overflow: 'hidden',
        }}>
          {/* 좌: 온보딩 1페이지 지도 일러스트 — 데스크톱 420 고정폭, 모바일 상단 30svh */}
          <div className={`${ob.illoVars} areaIllo`}>
            <IlloCollected />
          </div>

          {/* 우: 콘텐츠 — 온보딩 mText 문법, 스페이서가 CTA를 하단 고정 */}
          <div className="areaText">
            <h1 className="display-h1" style={{ margin: 0, color: 'var(--color-text-primary)' }}>
              {region} 독립영화관<br />상영시간표
            </h1>
            <p style={{ margin: 'var(--spacing-3) 0 0', fontSize: 'var(--text-body)', lineHeight: 1.6, color: 'var(--color-text-sub)' }}>
              {region} 지역 독립·예술영화관에서 오늘 상영 중인 독립영화와 극장 정보입니다.
              멀티플렉스엔 걸리지 않는 독립·예술영화를 {region}에서 어디서 볼 수 있는지 확인하세요.
            </p>
            <p style={{ margin: 'var(--spacing-6) 0 var(--spacing-6)', fontSize: 'var(--text-meta)', fontWeight: 600, color: 'var(--color-text-caption)' }}>
              {/* data.movies는 오늘 이후 예정 전체라 "오늘"로 쓰면 과장된다 */}
              영화관 {data.theaters.length}곳 · 오늘 상영작 {todayScreenings.movieCount}편
            </p>
            <div style={{ flex: 1, minHeight: 'var(--spacing-4)' }} />
            <AreaCtas region={region} />
          </div>
        </div>

        {showDirectory ? (
          /* 목록 의도 쿼리("서울 독립영화관")를 받는 본론 — 접지 않고 펼쳐 둔다 */
          <AreaTheaterDirectory region={region} theaters={theaterProfiles} districtLinks={districtLinksOf(region)} />
        ) : (
        /* 목록 — 검색엔진 콘텐츠. 시각적으론 접어두고(details) DOM엔 항상 존재 */
        <details style={{
          marginTop: 'var(--spacing-24)',
          backgroundColor: 'color-mix(in srgb, var(--color-surface-bg) 42%, transparent)',
          borderRadius: 'var(--radius-popover)',
          border: '1px solid color-mix(in srgb, var(--color-border) 55%, transparent)',
          padding: 'var(--spacing-4) var(--gutter-sheet)',
        }}>
          <summary style={{ cursor: 'pointer', fontSize: 'var(--text-body)', fontWeight: 600, color: 'var(--color-text-sub)' }}>
            {region} 독립·예술영화관 {data.theaters.length}곳
          </summary>
          <section style={{ marginTop: 'var(--spacing-4)' }}>
            <h2 style={{ margin: '0 0 var(--spacing-2)', fontSize: 'var(--text-subtitle)', fontWeight: 700, color: 'var(--color-text-primary)' }}>
              {region} 독립·예술영화관
            </h2>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 'var(--spacing-2)' }}>
              {data.theaters.map((t) => (
                <li key={t.id} style={{ fontSize: 'var(--text-meta)', lineHeight: 1.5 }}>
                  <Link href={`/films/theater/${t.id}`} style={{ color: 'var(--color-text-body)', textDecoration: 'none' }}>
                    <strong style={{ color: 'var(--color-text-primary)' }}>{t.name}</strong>
                    {t.address ? <span style={{ color: 'var(--color-text-caption)' }}> — {t.address}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          {data.movies.length > 0 && (
            <section style={{ marginTop: 'var(--spacing-6)' }}>
              <h2 style={{ margin: '0 0 var(--spacing-2)', fontSize: 'var(--text-subtitle)', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                현재 상영·예정 독립영화
              </h2>
              <p style={{ margin: 0, fontSize: 'var(--text-meta)', lineHeight: 1.7, color: 'var(--color-text-sub)' }}>
                {data.movies.map((m, i) => (
                  <span key={m.id}>
                    {i > 0 && ' · '}
                    <Link href={`/movie/${m.id}`} style={{ color: 'var(--color-text-body)', textDecoration: 'none' }}>
                      {m.title}{m.year ? ` (${m.year})` : ''}
                    </Link>
                  </span>
                ))}
              </p>
            </section>
          )}
        </details>
        )}
      </div>
    </main>
  )
}
