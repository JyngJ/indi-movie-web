/* 극장 시간표의 24시 넘김 표기를 DB에 넣을 수 있는 꼴로 바꾸는 순수 함수.
 *
 * 극장은 자정 넘은 심야 회차를 "그날 영업일"에 묶어 `24:28` · `25:10`처럼 적는다.
 * DB의 show_time은 Postgres TIME이라 `24:00:00`까지만 받고 그 위는
 * `date/time field value out of range`로 upsert 전체를 떨어뜨린다
 * (2026-12-10 씨네Q 신도림 — 한 회차 때문에 극장 하루치 수집이 통째로 실패).
 *
 * 시각만 `% 24`로 접으면 오류는 사라지지만 상영일이 하루 앞당겨진다 —
 * 12월 9일 24:28 회차가 12월 9일 00:28(전날 새벽)로 저장된다. 그래서 날짜를 같이 넘긴다.
 * 모든 크롤 파서가 지나는 buildCandidate가 이 함수를 부르므로 파서마다 따로 고치지 않는다. */

const TIME_PATTERN = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function addDays(isoDate: string, days: number) {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function formatTime(hour: number, minute: string, second: string | undefined) {
  return `${String(hour).padStart(2, '0')}:${minute}${second === undefined ? '' : `:${second}`}`
}

/**
 * 상영일·시각을 함께 정규화한다. `24:00` 이상이면 날짜를 넘기고 시각을 0~23시로 접는다.
 *   ('2026-12-09', '24:28') → ('2026-12-10', '00:28')
 *   ('2026-12-31', '25:10') → ('2027-01-01', '01:10')
 * 23시 이하이거나 시각 꼴이 아니면 손대지 않는다 — 판단은 호출부의 검증에 맡긴다.
 */
export function normalizeShowDateTime(showDate: string, showTime: string): { showDate: string; showTime: string } {
  const match = showTime.trim().match(TIME_PATTERN)
  if (!match) return { showDate, showTime }

  // 23시 이하는 입력 그대로 둔다 — 자릿수만 맞춰도 지문(fingerprint)이 바뀌어 기존 회차와 어긋난다
  const hour = Number(match[1])
  if (hour < 24) return { showDate, showTime }

  const time = formatTime(hour % 24, match[2], match[3])
  if (!ISO_DATE_PATTERN.test(showDate)) return { showDate, showTime: time }
  return { showDate: addDays(showDate, Math.floor(hour / 24)), showTime: time }
}

/** 이 시각 전 회차는 전날 시간표에 `24:xx`로 실려 있을 수 있다 */
const OVERNIGHT_LISTING_BEFORE = '06:00'

/**
 * 저장된 회차의 좌석을 다시 읽을 때 조회할 시간표 날짜들.
 * 다음 날로 넘긴 심야 회차(12-10 00:28)는 극장 화면에선 전날(12-09) 표에 `24:28`로 있으므로
 * 새벽 회차가 있는 날은 전날 표도 함께 읽는다. 지문이 같아 어느 표에서 읽어도 한 회차로 맞는다.
 */
export function listingDatesForShowtimes(rows: ReadonlyArray<{ show_date?: string | null; show_time?: string | null }>): string[] {
  const dates = new Set<string>()
  for (const row of rows) {
    if (!row.show_date) continue
    dates.add(row.show_date)
    if (ISO_DATE_PATTERN.test(row.show_date) && row.show_time && row.show_time < OVERNIGHT_LISTING_BEFORE) {
      dates.add(addDays(row.show_date, -1))
    }
  }
  return [...dates].sort()
}

/**
 * 날짜 없이 저장하는 시각(end_time)을 0~23시로 접는다. `25:10` → `01:10`.
 * 종료 시각은 시작 시각 뒤라는 걸 읽는 쪽이 알고 있어 날짜를 따로 두지 않는다.
 */
export function normalizeClockTime(time: string): string
export function normalizeClockTime(time: string | undefined): string | undefined
export function normalizeClockTime(time: string | undefined) {
  if (time === undefined) return undefined
  const match = time.trim().match(TIME_PATTERN)
  if (!match || Number(match[1]) < 24) return time
  return formatTime(Number(match[1]) % 24, match[2], match[3])
}
