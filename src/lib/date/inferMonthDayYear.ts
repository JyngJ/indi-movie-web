// ================================
// 연도 없는 "M/D(요일)"의 연도 정하기 (순수 함수)
// ================================

/**
 * 2026-12 더숲 아트시네마: 2025년 글 "숲톡: <럭키 데이 인 파리> 12/3(수) 오후 7시"가 게시판 목록에 남아 있어
 * 2026-12-03(목)으로 수집됐다. 연도 추론이 "올해, 30일 넘게 지났으면 내년"뿐이었고, 원문에 적힌 요일은
 * 정규식이 매치만 하고 버렸다. 2025-12-03은 수요일, 2026-12-03은 목요일이라 요일만 봤어도 걸러졌다.
 *
 * 규칙
 * - 요일이 없으면 예전 규칙 그대로: 올해, 단 오늘(KST)보다 staleDays 넘게 지났으면 내년.
 * - 요일(한국어·영어 약어)이 있으면 올해 전후 1년(작년·올해·내년) 중 그 요일과 맞는 해만 후보다.
 *   예전 규칙이 고른 해가 맞으면 그 해. 아니면 맞는 해 중 오늘에 가장 가까운 해.
 *   작년이 맞으면 작년 날짜를 돌려준다 — 호출부가 "오늘 이전"으로 걸러 버린다.
 *   맞는 해가 없으면(오타·요일 오기) undefined — 추측해서 넣지 않는다.
 */

export const KOREAN_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const
export type KoreanWeekday = (typeof KOREAN_WEEKDAYS)[number]

const DAY_MS = 86_400_000

function pad(n: number) {
  return String(n).padStart(2, '0')
}

/** 실재하는 날짜인지 (2/30·4/31 거르기) */
function isRealDate(year: number, month: number, day: number) {
  const d = new Date(Date.UTC(year, month - 1, day))
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day
}

export function koreanWeekdayOf(year: number, month: number, day: number): KoreanWeekday {
  return KOREAN_WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]
}

const ENGLISH_WEEKDAYS: Record<string, KoreanWeekday> = {
  sun: '일', mon: '월', tue: '화', wed: '수', thu: '목', fri: '금', sat: '토',
}

/** "수"·"수요일"·"Wed"·"WEDNESDAY" → "수". 모르는 값은 undefined */
export function normalizeWeekday(value: string | null | undefined): KoreanWeekday | undefined {
  const v = String(value ?? '').trim()
  if (!v) return undefined
  if ((KOREAN_WEEKDAYS as readonly string[]).includes(v[0]) && /^[일월화수목금토](요일)?$/.test(v)) return v[0] as KoreanWeekday
  return ENGLISH_WEEKDAYS[v.slice(0, 3).toLowerCase()]
}

/** 문자열에서 "(수)"·"(수요일)" 같은 괄호 요일을 꺼낸다 */
export function extractKoreanWeekday(text: string | undefined | null): KoreanWeekday | undefined {
  const m = String(text ?? '').match(/\(\s*([일월화수목금토])(?:요일)?\s*\)/)
  return m ? (m[1] as KoreanWeekday) : undefined
}

export function inferMonthDayYear(
  month: number,
  day: number,
  now: Date,
  options: { weekday?: string | null; staleDays?: number } = {},
): string | undefined {
  if (!Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12 || day < 1 || day > 31) return undefined
  const staleDays = options.staleDays ?? 30
  const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(now)
  const [ty, tm, td] = todayIso.split('-').map(Number)
  const today = Date.UTC(ty, tm - 1, td)

  const legacyYear = Date.UTC(ty, month - 1, day) < today - staleDays * DAY_MS ? ty + 1 : ty
  if (!options.weekday) {
    return isRealDate(legacyYear, month, day) ? `${legacyYear}-${pad(month)}-${pad(day)}` : undefined
  }
  // 한국어(수·수요일)와 영어 약어(Wed·Thu — 서울아트시네마 "12.03.Thu")를 받는다. 못 읽는 요일이면 버린다
  const weekday = normalizeWeekday(options.weekday)
  if (!weekday) return undefined

  const matching = [ty - 1, ty, ty + 1].filter((y) => isRealDate(y, month, day) && koreanWeekdayOf(y, month, day) === weekday)
  if (matching.length === 0) return undefined
  const year = matching.includes(legacyYear)
    ? legacyYear
    : matching.sort((a, b) => Math.abs(Date.UTC(a, month - 1, day) - today) - Math.abs(Date.UTC(b, month - 1, day) - today))[0]
  return `${year}-${pad(month)}-${pad(day)}`
}
