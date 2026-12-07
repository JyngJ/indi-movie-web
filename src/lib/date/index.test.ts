import { describe, expect, it } from 'vitest'
import { inferCalendarDate, parseIsoDate, addDaysIso, formatLocalDate, formatLocalTimeHHMM, toKstIsoDate } from './index'

describe('addDaysIso', () => {
  it('일수를 더한다', () => {
    expect(addDaysIso('2026-07-05', 1)).toBe('2026-07-06')
    expect(addDaysIso('2026-07-05', 13)).toBe('2026-07-18')
  })

  it('음수 일수(과거)도 처리한다', () => {
    expect(addDaysIso('2026-07-05', -7)).toBe('2026-06-28')
  })

  it('월·연 경계를 넘는다', () => {
    expect(addDaysIso('2026-01-31', 1)).toBe('2026-02-01')
    expect(addDaysIso('2025-12-31', 1)).toBe('2026-01-01')
  })

  it('윤년 2월을 처리한다', () => {
    expect(addDaysIso('2024-02-28', 1)).toBe('2024-02-29')
    expect(addDaysIso('2024-02-29', 1)).toBe('2024-03-01')
  })
})

describe('formatLocalDate', () => {
  it('로컬 타임존 기준 YYYY-MM-DD를 만든다', () => {
    // new Date(y, m, d)는 로컬 타임존 생성자이므로 타임존 무관하게 성립
    expect(formatLocalDate(new Date(2026, 6, 5))).toBe('2026-07-05')
  })

  it('한 자리 월·일을 0으로 패딩한다', () => {
    expect(formatLocalDate(new Date(2026, 0, 3))).toBe('2026-01-03')
  })
})

describe('toKstIsoDate', () => {
  it('UTC 자정 직전은 KST로는 다음 날이다', () => {
    // 2026-07-05T20:00:00Z == 2026-07-06T05:00 KST
    expect(toKstIsoDate(new Date('2026-07-05T20:00:00Z'))).toBe('2026-07-06')
  })

  it('UTC 오전은 KST와 같은 날짜다', () => {
    expect(toKstIsoDate(new Date('2026-07-05T03:00:00Z'))).toBe('2026-07-05')
  })
})

describe('formatLocalTimeHHMM', () => {
  it('로컬 시각을 HH:MM으로 만든다', () => {
    expect(formatLocalTimeHHMM(new Date(2026, 6, 5, 14, 30))).toBe('14:30')
  })

  it('한 자리 시·분을 0으로 패딩한다', () => {
    expect(formatLocalTimeHHMM(new Date(2026, 6, 5, 9, 5))).toBe('09:05')
  })
})

describe('parseIsoDate', () => {
  it('윤년과 월말의 실제 날짜만 허용한다', () => {
    expect(parseIsoDate('2024-02-29')).toBe(Date.parse('2024-02-29T00:00:00Z'))
    expect(parseIsoDate('2026-02-29')).toBeNull()
    expect(parseIsoDate('2026-04-31')).toBeNull()
    expect(parseIsoDate('2026-02-30')).toBeNull()
    expect(parseIsoDate('')).toBeNull()
  })
})


describe('연말·연초의 달력 일정', () => {
  it('한국의 새해 자정에는 12월을 작년, 1월을 올해로 해석한다', () => {
    const now = new Date('2026-12-31T15:00:00Z')
    expect(toKstIsoDate(now)).toBe('2027-01-01')
    expect(inferCalendarDate(12, 31, now)).toBe('2026-12-31')
    expect(inferCalendarDate(1, 1, now)).toBe('2027-01-01')
    expect(inferCalendarDate(12, 1, new Date('2027-01-31T00:00:00Z'))).toBe('2026-12-01')
  })
  it('연말에는 1월을 다음 해로 해석한다', () => {
    expect(inferCalendarDate(1, 2, new Date('2026-12-31T14:59:59Z'))).toBe('2027-01-02')
  })
  it('해를 넘기는 날짜 계산과 윤년을 검증한다', () => {
    expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDaysIso('2027-01-01', -1)).toBe('2026-12-31')
    expect(inferCalendarDate(2, 29, new Date('2027-01-01T00:00:00Z'))).toBeNull()
    expect(inferCalendarDate(2, 29, new Date('2028-01-01T00:00:00Z'))).toBe('2028-02-29')
  })
})
