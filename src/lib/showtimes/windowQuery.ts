import { parseIsoDate, toKstIsoDate } from '@/lib/date'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_SPAN_DAYS = 62
const MAX_PAST_DAYS = 90
const MAX_FUTURE_DAYS = 365

interface WindowQuery {
  from: string
  to: string
  theaterId: string | null
  minSeatTotal: number | null
}

type WindowQueryResult = { query: WindowQuery; error?: never } | { error: string; query?: never }

/** 날짜 범위·필터 규칙은 실행 환경이나 DB와 분리해 검사한다. */
export function parseShowtimesWindowQuery(
  input: { from: string | null; to: string | null; theaterId: string | null; minSeatTotal: string | null },
  now: Date,
): WindowQueryResult {
  const { from, to, theaterId, minSeatTotal } = input
  if (!from || !to) return { error: '조회할 시작일과 종료일을 입력해 주세요' }
  const fromMs = parseIsoDate(from)
  const toMs = parseIsoDate(to)
  if (fromMs === null || toMs === null) return { error: '실제 날짜를 YYYY-MM-DD 형식으로 입력해 주세요' }
  if (toMs < fromMs) return { error: '종료일은 시작일 이후로 선택해 주세요' }
  if (toMs - fromMs > MAX_SPAN_DAYS * DAY_MS) return { error: `조회 기간은 최대 ${MAX_SPAN_DAYS}일로 선택해 주세요` }

  const todayMs = parseIsoDate(toKstIsoDate(now))!
  if (fromMs < todayMs - MAX_PAST_DAYS * DAY_MS || toMs > todayMs + MAX_FUTURE_DAYS * DAY_MS) {
    return { error: '조회 가능한 날짜 범위를 벗어났어요' }
  }
  if (theaterId !== null && !UUID_RE.test(theaterId)) return { error: '극장을 다시 선택해 주세요' }

  const seatValue = minSeatTotal === null ? null : Number(minSeatTotal)
  if (minSeatTotal !== null && (!/^\d+$/.test(minSeatTotal) || !Number.isSafeInteger(seatValue))) {
    return { error: '좌석 수는 0 이상의 정수로 입력해 주세요' }
  }
  return { query: { from, to, theaterId, minSeatTotal: seatValue } }
}
