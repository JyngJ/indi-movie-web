import Link from 'next/link'
import type { TheaterScreenings } from '@/lib/seo/getTheaterScreenings'
import type { Theater } from '@/types/api'
import type { TheaterFallback } from '@/lib/seo/getTheaterFallback'
import styles from './SeoSummary.module.css'

/** 'YYYY-MM-DD' → '8월 12일 (수)' */
function formatDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00+09:00`)
  const dow = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()]
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${dow})`
}

/**
 * 극장 상세의 SSR 본문 — 검색엔진과 답변형 AI가 읽을 텍스트.
 * "OO극장 오늘 뭐 해요?"에 그 자리에서 답이 끝나도록 첫 문단에 오늘 상영작을 담는다.
 *
 * 화면에 보이게 그린다(2026-12) — 상세 UI 아래 요약 섹션. 숨김(srOnly)을 걷은 이유는
 * SeoSummary.module.css 머리 주석. 보이는 문구라 해요체를 따른다.
 */
export function TheaterSeoContent({
  theater,
  data,
  neighborhood,
  fallback,
}: {
  theater: Theater
  data: TheaterScreenings
  /** 이 극장이 속한 동네 페이지 — 있으면 같은 동네 극장 모음으로 링크한다 */
  neighborhood?: { name: string; href: string }
  /** 예정된 상영이 없을 때만 — 지난 상영작·근처 오늘 상영 극장 (getTheaterFallback) */
  fallback?: TheaterFallback
}) {
  const today = data.days.find((d) => d.date === data.date)
  const todayTitles = today?.movies.map((m) => m.movieTitle) ?? []

  const intro = todayTitles.length > 0
    ? `${theater.name}에서 오늘 상영하는 영화는 ${todayTitles.join(', ')} ${todayTitles.length}편이에요. 앞으로 2주간 ${data.movieCount}편이 예정돼 있어요. 주소는 ${theater.address}예요.`
    : `${theater.name}은 ${theater.address}에 있는 독립·예술영화관이에요. 오늘은 등록된 상영이 없어요.${data.movieCount > 0 ? ` 앞으로 2주간 ${data.movieCount}편이 예정돼 있어요.` : ''}`

  return (
    <section className={styles.section} data-seo-content>
      <h1>{theater.name} 상영시간표</h1>
      <p>{intro}</p>

      {today && today.movies.length > 0 && (
        <>
          <h2>{theater.name} 오늘 상영시간표</h2>
          <ul>
            {today.movies.map((m) => (
              <li key={m.movieId}>
                <Link href={`/movie/${m.movieId}`}>
                  {m.movieTitle}
                  {m.year ? ` (${m.year})` : ''}
                </Link>
                {m.director.length > 0 ? ` — ${m.director.join(', ')} 감독` : ''}
                {` · ${m.times.join(', ')}`}
              </li>
            ))}
          </ul>
        </>
      )}

      {data.days.length > 0 && (
        <>
          <h2>{theater.name} 상영 예정 (2주)</h2>
          <details>
            <summary>날짜별 상영 예정 보기</summary>
            {data.days.map((day) => (
              <div key={day.date}>
                <h3>{formatDay(day.date)}</h3>
                <ul>
                  {day.movies.map((m) => (
                    <li key={`${day.date}-${m.movieId}`}>
                      <Link href={`/movie/${m.movieId}`}>{m.movieTitle}</Link>
                      {` · ${m.times.join(', ')}`}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </details>
        </>
      )}

      {/* 예정된 상영이 없을 때의 대체 본문(2026-12) — 같은 틀의 빈 페이지가 되지 않게
          이 극장만의 기록·근처에서 지금 볼 수 있는 곳·새 일정이 먼저 올라오는 곳을 싣는다 */}
      {fallback && fallback.pastMovies.length > 0 && (
        <>
          <h2>{theater.name}에서 지난번에 상영한 영화</h2>
          <ul>
            {fallback.pastMovies.map((m) => (
              <li key={m.movieId}>
                <Link href={`/movie/${m.movieId}`}>
                  {m.movieTitle}
                  {m.year ? ` (${m.year})` : ''}
                </Link>
                {` · ${m.period}`}
              </li>
            ))}
          </ul>
        </>
      )}

      {fallback && fallback.nearby.length > 0 && (
        <>
          <h2>근처에서 오늘 상영하는 극장</h2>
          <ul>
            {fallback.nearby.map((t) => (
              <li key={t.id}>
                <Link href={`/films/theater/${t.id}`}>{t.name}</Link>
                {` · ${t.distance} · 오늘 ${t.todayMovieCount}편`}
              </li>
            ))}
          </ul>
        </>
      )}

      {fallback && (theater.website || theater.instagramUrl) && (
        <>
          <h2>{theater.name} 새 상영 일정 확인하기</h2>
          <p>
            새 상영 일정은 극장 사이트와 인스타그램에 먼저 올라와요.
            {theater.website && (
              <>
                {' '}
                <a href={theater.website} target="_blank" rel="noopener noreferrer">{theater.name} 사이트</a>
              </>
            )}
            {theater.website && theater.instagramUrl ? ' ·' : ''}
            {theater.instagramUrl && (
              <>
                {' '}
                <a href={theater.instagramUrl} target="_blank" rel="noopener noreferrer">{theater.name} 인스타그램</a>
              </>
            )}
          </p>
        </>
      )}

      <h2>{theater.name}은 어떤 극장인가요?</h2>
      <p>
        {theater.name}은 {theater.address}에 있는 독립·예술영화관이에요.
        멀티플렉스에서 보기 어려운 독립·예술영화를 상영하고,
        {theater.screenCount ? ` 상영관 ${theater.screenCount}개를 운영해요.` : ' 상영 시간표는 매일 갱신돼요.'}
        {' '}상영 시간과 예매는 영화볼지도에서 확인할 수 있어요.
      </p>

      {neighborhood && (
        <>
          <h2>{neighborhood.name} 근처 독립영화관</h2>
          <p>
            <Link href={neighborhood.href}>{neighborhood.name} 독립영화관 상영시간표</Link>
            에서 같은 동네 극장의 오늘 회차를 한 번에 볼 수 있어요.
          </p>
        </>
      )}
    </section>
  )
}
