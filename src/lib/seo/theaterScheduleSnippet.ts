/**
 * 극장 상세 meta description의 "오늘 회차" 구절 (순수 함수).
 *
 * 2026-12 Search Console(90일): 서울 극장 이름 검색이 극장마다 수백~수천 노출인데 순위 6~10위,
 * CTR 0.2%에 멈춰 있었다(씨네큐브 광화문 2,350 · 씨네Q 신도림 1,570). "상영시간표·예매" 검색어가
 * 그 안에 많다. 공식 사이트 스니펫이 주지 못하는 "그날 몇 시에 무엇을 하나"를 스니펫에 싣는다.
 *
 * 날짜를 반드시 함께 쓴다 — 구글이 다시 긁기 전까지 스니펫이 남아 있어서, "오늘"만 쓰면
 * 며칠 지난 회차를 오늘 것처럼 보이게 된다.
 */
export interface ScheduleRow {
  title: string
  /** HH:MM 또는 HH:MM:SS */
  showTime: string
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const

/** "2026-12-14" → "12월 14일 (일)" — 화면 문구 규범의 날짜 꼴(src/design-system/writing.ts) */
export function formatKoreanDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return `${m}월 ${d}일 (${weekday})`
}

export interface ScheduleSnippetOptions {
  maxMovies?: number
  maxTimesPerMovie?: number
}

/**
 * "12월 14일 (일) 상영: 너와 나 14:00·19:30, 서울의 밤 16:10 외 2편"
 * 영화는 그날 첫 회차가 이른 순, 시각은 영화마다 이른 순. 행이 없으면 null.
 */
export function formatTheaterScheduleSnippet(
  dateIso: string,
  rows: ScheduleRow[],
  { maxMovies = 3, maxTimesPerMovie = 3 }: ScheduleSnippetOptions = {},
): string | null {
  const byTitle = new Map<string, string[]>()
  for (const row of rows) {
    const title = row.title.trim()
    const time = row.showTime.slice(0, 5)
    if (!title || !/^\d{2}:\d{2}$/.test(time)) continue
    const times = byTitle.get(title) ?? []
    if (!times.includes(time)) times.push(time)
    byTitle.set(title, times)
  }
  if (byTitle.size === 0) return null

  const movies = Array.from(byTitle, ([title, times]) => ({ title, times: times.sort() }))
    .sort((a, b) => a.times[0].localeCompare(b.times[0]))

  const shown = movies.slice(0, maxMovies).map(({ title, times }) => {
    const head = times.slice(0, maxTimesPerMovie).join('·')
    return times.length > maxTimesPerMovie ? `${title} ${head} 외` : `${title} ${head}`
  })
  const rest = movies.length - shown.length
  return `${formatKoreanDate(dateIso)} 상영: ${shown.join(', ')}${rest > 0 ? ` 외 ${rest}편` : ''}`
}
