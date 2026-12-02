import { describe, expect, it } from 'vitest'
import { extractKoreanWeekday, inferMonthDayYear, koreanWeekdayOf, normalizeWeekday } from './inferMonthDayYear'

// 2026-11-30 05:00 KST (크롤 시각)
const now = new Date('2026-11-29T20:00:00Z')

describe('inferMonthDayYear', () => {
  it('실제 요일 확인: 2025-12-03은 수, 2026-12-03은 목', () => {
    expect(koreanWeekdayOf(2025, 12, 3)).toBe('수')
    expect(koreanWeekdayOf(2026, 12, 3)).toBe('목')
  })

  it('요일 불일치 — "12/3(수)"는 올해가 아니라 작년(2025) 글이다 (더숲 럭키 데이 인 파리)', () => {
    expect(inferMonthDayYear(12, 3, now, { weekday: '수' })).toBe('2025-12-03')
  })

  it('요일이 맞으면 올해 — "12/3(목)"', () => {
    expect(inferMonthDayYear(12, 3, now, { weekday: '목' })).toBe('2026-12-03')
  })

  it('연말에 다음 해 1월 일정은 요일로 내년을 고른다 — "1/5(화)" → 2027-01-05', () => {
    expect(koreanWeekdayOf(2027, 1, 5)).toBe('화')
    expect(inferMonthDayYear(1, 5, now, { weekday: '화' })).toBe('2027-01-05')
  })

  it('전후 1년 어디에도 요일이 안 맞으면 버린다', () => {
    // 12/3: 2025 수 · 2026 목 · 2027 금
    expect(inferMonthDayYear(12, 3, now, { weekday: '월' })).toBeUndefined()
  })

  it('요일이 없으면 예전 규칙 그대로(올해, 30일 넘게 지났으면 내년)', () => {
    expect(inferMonthDayYear(12, 3, now)).toBe('2026-12-03')
    expect(inferMonthDayYear(10, 1, now)).toBe('2027-10-01')
    expect(inferMonthDayYear(11, 10, now)).toBe('2026-11-10')
  })

  it('없는 날짜는 버린다', () => {
    expect(inferMonthDayYear(2, 30, now)).toBeUndefined()
    expect(inferMonthDayYear(13, 1, now)).toBeUndefined()
  })
})

describe('extractKoreanWeekday', () => {
  it('괄호 요일을 꺼낸다', () => {
    expect(extractKoreanWeekday('12/3(수) 오후 7시')).toBe('수')
    expect(extractKoreanWeekday('12.03 (목요일)')).toBe('목')
    expect(extractKoreanWeekday('12.03')).toBeUndefined()
  })
})

describe('영어 요일 (서울아트시네마 "12.03.Thu")', () => {
  it('영어 약어·전체 이름을 한국어 요일로 바꾼다', () => {
    expect(normalizeWeekday('Thu')).toBe('목')
    expect(normalizeWeekday('SUN')).toBe('일')
    expect(normalizeWeekday('wednesday')).toBe('수')
    expect(normalizeWeekday('수요일')).toBe('수')
    expect(normalizeWeekday('Xyz')).toBeUndefined()
  })

  it('영어 요일로도 연도를 대조한다', () => {
    expect(inferMonthDayYear(12, 3, now, { weekday: 'Thu' })).toBe('2026-12-03')
    expect(inferMonthDayYear(12, 3, now, { weekday: 'Wed' })).toBe('2025-12-03')
    expect(inferMonthDayYear(12, 3, now, { weekday: 'Mon' })).toBeUndefined()
  })
})
