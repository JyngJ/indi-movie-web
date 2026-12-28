import Link from 'next/link'
import type { ReactNode } from 'react'
import type { ScreeningIndex } from '@/lib/seo/getScreeningIndex'
import { REGIONS } from '@/lib/regions'
import { srOnly } from './srOnly'
import styles from './SeoSummary.module.css'

/**
 * 검색엔진/스크린리더용 SSR 본문 블록.
 *
 * 지도·리치 UI는 클라이언트에서 렌더되어 서버 HTML을 비워두므로, 크롤러가 읽을
 * 실제 텍스트와 내부 링크(상영작 -> /movie/[id], 극장 -> /films/theater/[id])를
 * 서버에서 직접 렌더한다.
 *
 * `visible`이면 화면에 보이는 요약 섹션으로 그린다(홈, 2026-12) — 숨김을 걷은 이유는
 * SeoSummary.module.css 머리 주석. 긴 목록은 <details>로 접는다.
 * 지도(/map)는 화면 전체를 지도가 덮어 보일 자리가 없어 아직 sr-only로 둔다.
 */

export interface ScreeningIndexSeoContentProps {
  heading: string
  intro: string
  data: ScreeningIndex
  /** true면 극장 링크를 지역 상세가 아닌 극장 상세로 (기본 true) */
  theaterLinks?: boolean
  /** true면 보이는 요약 섹션, false면 sr-only (기본 false) */
  visible?: boolean
}

export function ScreeningIndexSeoContent({
  heading,
  intro,
  data,
  theaterLinks = true,
  visible = false,
}: ScreeningIndexSeoContentProps) {
  /* 보이는 섹션에서만 긴 목록을 접는다 — sr-only에선 접을 이유가 없다 */
  const collapse = (summary: string, list: ReactNode) =>
    visible ? (
      <details>
        <summary>{summary}</summary>
        {list}
      </details>
    ) : list

  // 상영 데이터에 실제로 극장이 있는 지역만 링크 (REGIONS 순서 유지)
  const presentRegions = new Set(data.theaters.map((t) => t.region))
  const regions = REGIONS.map((r) => r.id).filter((id) => presentRegions.has(id))

  return (
    <section
      style={visible ? undefined : srOnly}
      className={visible ? styles.section : undefined}
      data-seo-content
    >
      <h1>{heading}</h1>
      <p>{intro}</p>

      {data.movies.length > 0 && (
        <>
          {/* data.movies는 오늘 이후 예정 전체라 "오늘"로 쓰면 과장된다 */}
          <h2>현재 상영·예정 독립·예술영화 ({data.movies.length}편)</h2>
          {collapse(`상영작 ${data.movies.length}편 모두 보기`, <ul>
            {data.movies.map((m) => (
              <li key={m.id}>
                <Link href={`/movie/${m.id}`}>
                  {m.title}
                  {m.year ? ` (${m.year})` : ''}
                  {m.director.length > 0 ? ` — ${m.director.join(', ')} 감독` : ''}
                </Link>
              </li>
            ))}
          </ul>)}
        </>
      )}

      {data.theaters.length > 0 && (
        <>
          <h2>독립·예술영화관 ({data.theaters.length}곳)</h2>
          {collapse(`극장 ${data.theaters.length}곳 모두 보기`, <ul>
            {data.theaters.map((t) => (
              <li key={t.id}>
                {theaterLinks ? (
                  <Link href={`/films/theater/${t.id}`}>
                    {t.name}
                    {t.address ? ` — ${t.address}` : ''}
                  </Link>
                ) : (
                  <span>
                    {t.name}
                    {t.address ? ` — ${t.address}` : ''}
                  </span>
                )}
              </li>
            ))}
          </ul>)}
        </>
      )}

      {regions.length > 0 && (
        <nav aria-label="지역별 독립영화관">
          <h2>지역별 독립영화관 상영시간표</h2>
          {/* 링크 글자는 "{지역} 독립영화관 상영시간표" 그대로 둔다(SEO 앵커). 보이는 섹션에서는
              지역명을 위, 나머지를 아래 줄로 나눠 칸으로 늘어놓는다 — 사이 공백 덕에 앵커 글자는 같다 */}
          <ul className={visible ? styles.regionGrid : undefined}>
            {regions.map((region) => (
              <li key={region}>
                <Link
                  href={`/films/area/${encodeURIComponent(region)}`}
                  className={visible ? styles.regionLink : undefined}
                >
                  <span className={visible ? styles.regionName : undefined}>{region}</span>{' '}
                  <span className={visible ? styles.regionSuffix : undefined}>독립영화관 상영시간표</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </section>
  )
}
