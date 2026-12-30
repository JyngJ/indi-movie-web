import { toKstIsoDate } from '@/lib/date'
import { crawlerHeaders, decodeHtmlEntity, normalizeWhitespace } from './utils'

/* 한국영상자료원 시네마테크 KOFA 상영일정.
 * 2026-12-28~29 사이 사이트가 전면 개편되면서 예전 표(dl.list-kofa-calendar-1 …)가 사라지고 기본 화면도
 * 주간 보기로 바뀌어, 이틀 연속 0건이 "완료"로 끝났다. 새 화면이 스스로 부르는 월간 JSON을 읽는다.
 * www는 이 주소로 301 이동한다. */
export const KOFA_SCHEDULE_API = 'https://koreafilm.or.kr/api/cinematheque/schedule'

/** 편성은 보통 다음 달 말까지 올라온다. 다음 달이 닫혀 있으면(nextEnabled=false) 그 전에 멈춘다 */
const MAX_MONTHS = 3

export interface KofaScreening {
  /** YYYY-MM-DD */
  showDate: string
  /** HH:MM */
  showTime: string
  movieTitle: string
  screenName: string
  runningMin: number
  isGv: boolean
  englishSubtitles: boolean
  rawText: string
}

export interface KofaScheduleMonth {
  screenings: KofaScreening[]
  /** 다음 달 조회용 날짜 — 열려 있지 않으면 null */
  nextDate: string | null
}

/** 개편 전 GV 아이콘이 붙던 회차가 새 화면에서는 "시네토크"다(2026-12 회차로 대조). 강연·이벤트는 예전에도 GV가 아니었다 */
const GV_LABELS = new Set(['GV', '시네토크'])

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function text(value: unknown) {
  return typeof value === 'string' ? normalizeWhitespace(decodeHtmlEntity(value)) : ''
}

/** 응답 틀이 다르면 오류로 올린다 — 구조가 또 바뀌었을 때 "0건 완료"로 숨지 않게 */
export function parseKofaScheduleMonth(payload: unknown): KofaScheduleMonth {
  const schedule = isRecord(payload) ? payload.schedule : undefined
  if (!isRecord(schedule) || !Array.isArray(schedule.days)) {
    throw new Error('KOFA 상영일정 응답 구조가 달라졌어요 (schedule.days 없음)')
  }

  const screenings: KofaScreening[] = []
  let listed = 0
  for (const day of schedule.days) {
    if (!isRecord(day) || !Array.isArray(day.screenings)) continue
    for (const item of day.screenings) {
      listed++
      if (!isRecord(item) || typeof day.date !== 'string' || !ISO_DATE.test(day.date)) continue
      const time = text(item.time).match(/^(\d{1,2}):(\d{2})$/)
      const movieTitle = text(item.title)
      if (!time || !movieTitle) continue

      const events = Array.isArray(item.events) ? item.events.map(text) : []
      screenings.push({
        showDate: day.date,
        showTime: `${time[1].padStart(2, '0')}:${time[2]}`,
        movieTitle,
        // "시네마테크KOFA 1관" → "1관" (기존 회차와 같은 이름이어야 중복 저장되지 않는다)
        screenName: text(item.venue).replace(/^시네마테크\s*KOFA\s*/i, '') || '상영관',
        runningMin: Number.parseInt(String(item.runtime ?? ''), 10) || 0,
        isGv: events.some((label) => GV_LABELS.has(label)),
        englishSubtitles: item.englishSubtitles === true,
        rawText: JSON.stringify({ date: day.date, time: item.time, title: item.title, venue: item.venue, runtime: item.runtime, events: item.events }),
      })
    }
  }
  if (listed > 0 && screenings.length === 0) {
    throw new Error(`KOFA 회차 ${listed}건을 하나도 읽지 못했어요 — 회차 필드가 달라졌는지 확인해 주세요`)
  }

  const nextDate = schedule.nextEnabled === true && typeof schedule.nextDate === 'string' && ISO_DATE.test(schedule.nextDate)
    ? schedule.nextDate
    : null
  return { screenings, nextDate }
}

/** 오늘(KST) 이후 회차. 월간 달력은 앞뒤 달 날짜를 겹쳐 보여 주므로 같은 회차는 한 번만 남긴다 */
export async function fetchKofaScreenings(now: Date): Promise<KofaScreening[]> {
  const today = toKstIsoDate(now)
  const byKey = new Map<string, KofaScreening>()
  let date: string | null = today

  for (let i = 0; i < MAX_MONTHS && date; i++) {
    const res: Response = await fetch(`${KOFA_SCHEDULE_API}?view=month&date=${date}`, {
      headers: crawlerHeaders({ accept: 'application/json' }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) throw new Error(`KOFA fetch failed: HTTP ${res.status}`)
    const month = parseKofaScheduleMonth(await res.json())
    for (const s of month.screenings) {
      if (s.showDate >= today) byKey.set([s.showDate, s.showTime, s.screenName, s.movieTitle].join('|'), s)
    }
    date = month.nextDate
  }

  return Array.from(byKey.values())
}
