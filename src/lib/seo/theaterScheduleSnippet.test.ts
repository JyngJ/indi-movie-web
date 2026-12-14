import { describe, expect, it } from 'vitest'
import { formatKoreanDate, formatTheaterScheduleSnippet } from './theaterScheduleSnippet'

describe('formatKoreanDate', () => {
  it('문구 규범의 날짜 꼴로 쓴다(요일 앞 띄어쓰기)', () => {
    expect(formatKoreanDate('2026-12-14')).toBe('12월 14일 (월)')
    expect(formatKoreanDate('2026-08-23')).toBe('8월 23일 (일)')
  })
})

describe('formatTheaterScheduleSnippet', () => {
  const rows = [
    { title: '서울의 밤', showTime: '16:10:00' },
    { title: '너와 나', showTime: '19:30:00' },
    { title: '너와 나', showTime: '14:00:00' },
    { title: '너와 나', showTime: '14:00:00' },
  ]

  it('영화는 첫 회차 순, 시각은 이른 순, 같은 시각은 한 번만', () => {
    expect(formatTheaterScheduleSnippet('2026-12-14', rows))
      .toBe('12월 14일 (월) 상영: 너와 나 14:00·19:30, 서울의 밤 16:10')
  })

  it('영화가 많으면 남은 편수를, 회차가 많으면 "외"를 붙인다', () => {
    const many = [
      ...['10:00', '12:00', '14:00', '16:00'].map((t) => ({ title: 'A', showTime: t })),
      { title: 'B', showTime: '11:00' },
      { title: 'C', showTime: '13:00' },
      { title: 'D', showTime: '15:00' },
      { title: 'E', showTime: '17:00' },
    ]
    expect(formatTheaterScheduleSnippet('2026-12-14', many))
      .toBe('12월 14일 (월) 상영: A 10:00·12:00·14:00 외, B 11:00, C 13:00 외 2편')
  })

  it('회차가 없거나 시각을 못 읽으면 null', () => {
    expect(formatTheaterScheduleSnippet('2026-12-14', [])).toBeNull()
    expect(formatTheaterScheduleSnippet('2026-12-14', [{ title: 'A', showTime: '' }])).toBeNull()
  })
})
