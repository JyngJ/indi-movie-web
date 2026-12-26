/**
 * 2주 뒤에야 시작하는 상영 — 영화 상세의 상영 구간(오늘~13일 뒤) 밖에 있는 첫 상영.
 *
 * 2026-12 점검: 홈·지역 목록("현재 상영·예정")은 오늘 이후 모든 상영을 세는데, 영화 상세는
 * 2주 구간만 봐서 1월 특별전처럼 미리 열린 상영이 "지금은 예정된 상영이 없어요" + noindex로 나왔다.
 * 홈에서 누른 영화가 "상영 없음"이라고 말하던 15편이 이 경우였다. 상세는 2주 구간을 그대로 두고,
 * 그 밖의 첫 상영 날짜·극장만 따로 알려 준다.
 *
 * 순수 모듈 — Next·Supabase를 모른다.
 */
import { formatKoreanDate } from '@/lib/seo/theaterScheduleSnippet'

export interface LaterScreeningRow {
  /** YYYY-MM-DD */
  showDate: string
  theaterId: string
  theaterName: string
}

export interface LaterScreening {
  /** 첫 상영일 YYYY-MM-DD */
  date: string
  /** 첫 상영일에 상영하는 극장 (이름순 아님 — 행 순서대로, 중복 제거) */
  theaters: { id: string; name: string }[]
}

/** 극장 이름을 이만큼만 문장에 싣는다 — 넘으면 "등 N곳" */
const MAX_NAMED_THEATERS = 2

/** 가장 이른 날짜의 극장만 모은다. 행이 없으면 null */
export function pickLaterScreening(rows: readonly LaterScreeningRow[]): LaterScreening | null {
  if (rows.length === 0) return null
  const date = rows.reduce((min, r) => (r.showDate < min ? r.showDate : min), rows[0].showDate)
  const theaters: LaterScreening['theaters'] = []
  for (const r of rows) {
    if (r.showDate !== date) continue
    if (theaters.some((t) => t.id === r.theaterId)) continue
    theaters.push({ id: r.theaterId, name: r.theaterName })
  }
  return { date, theaters }
}

/** "KU시네마테크" · "아트나인·에무시네마" · "아트나인·에무시네마 등 3곳" */
export function laterScreeningTheaterText(s: LaterScreening): string {
  const names = s.theaters.slice(0, MAX_NAMED_THEATERS).map((t) => t.name)
  const more = s.theaters.length > MAX_NAMED_THEATERS ? ` 등 ${s.theaters.length}곳` : ''
  return `${names.join('·')}${more}`
}

/** 화면 한 줄 — "다음 상영은 1월 15일 (금)부터예요" */
export function laterScreeningHeadline(s: LaterScreening): string {
  return `다음 상영은 ${formatKoreanDate(s.date)}부터예요`
}
