import { describe, expect, it } from 'vitest'
import type { AdminTheaterSource } from '@/types/admin'
import { listingDatesForShowtimes, normalizeClockTime, normalizeShowDateTime } from './showDateTime'
import { buildCandidate, normalizeCompactTime, normalizeDtryxTime } from './utils'

describe('normalizeShowDateTime — 24시 넘김 표기 (2026-12-10 씨네Q 신도림 `24:28` 사고)', () => {
  it('24:28 → 다음 날 00:28', () => {
    expect(normalizeShowDateTime('2026-12-09', '24:28')).toEqual({ showDate: '2026-12-10', showTime: '00:28' })
  })
  it('24:00 → 다음 날 00:00', () => {
    expect(normalizeShowDateTime('2026-12-09', '24:00')).toEqual({ showDate: '2026-12-10', showTime: '00:00' })
  })
  it('25:10 → 다음 날 01:10', () => {
    expect(normalizeShowDateTime('2026-12-09', '25:10')).toEqual({ showDate: '2026-12-10', showTime: '01:10' })
  })
  it('23:59는 그대로 둔다', () => {
    expect(normalizeShowDateTime('2026-12-09', '23:59')).toEqual({ showDate: '2026-12-09', showTime: '23:59' })
  })
  it('00:28은 그대로 둔다 — 이미 다음 날로 적힌 회차를 또 넘기지 않는다', () => {
    expect(normalizeShowDateTime('2026-12-10', '00:28')).toEqual({ showDate: '2026-12-10', showTime: '00:28' })
  })

  describe('날짜 경계', () => {
    it('30일인 달의 말일 → 다음 달 1일', () => {
      expect(normalizeShowDateTime('2026-11-30', '24:28')).toEqual({ showDate: '2026-12-01', showTime: '00:28' })
    })
    it('31일인 달의 말일 → 다음 달 1일', () => {
      expect(normalizeShowDateTime('2027-01-31', '24:00')).toEqual({ showDate: '2027-02-01', showTime: '00:00' })
    })
    it('연말 → 다음 해 1월 1일', () => {
      expect(normalizeShowDateTime('2026-12-31', '24:28')).toEqual({ showDate: '2027-01-01', showTime: '00:28' })
      expect(normalizeShowDateTime('2026-12-31', '25:10')).toEqual({ showDate: '2027-01-01', showTime: '01:10' })
    })
    it('평년 2월 28일 → 3월 1일', () => {
      expect(normalizeShowDateTime('2027-02-28', '24:10')).toEqual({ showDate: '2027-03-01', showTime: '00:10' })
    })
    it('윤년 2월 28일 → 2월 29일, 29일 → 3월 1일', () => {
      expect(normalizeShowDateTime('2028-02-28', '24:10')).toEqual({ showDate: '2028-02-29', showTime: '00:10' })
      expect(normalizeShowDateTime('2028-02-29', '24:10')).toEqual({ showDate: '2028-03-01', showTime: '00:10' })
    })
  })

  it('초 단위 표기(HH:MM:SS)도 초를 살려 접는다', () => {
    expect(normalizeShowDateTime('2026-12-09', '24:28:00')).toEqual({ showDate: '2026-12-10', showTime: '00:28:00' })
  })
  it('23시 이하 값은 자릿수도 바꾸지 않는다 — 지문이 기존 회차와 어긋나지 않게', () => {
    expect(normalizeShowDateTime('2026-12-09', '9:05')).toEqual({ showDate: '2026-12-09', showTime: '9:05' })
  })
  it('시각 꼴이 아니면 손대지 않는다', () => {
    expect(normalizeShowDateTime('2026-12-09', '시간 미정')).toEqual({ showDate: '2026-12-09', showTime: '시간 미정' })
  })
})

describe('normalizeClockTime — 날짜 없는 종료 시각', () => {
  it('24시 넘김을 0~23시로 접는다', () => {
    expect(normalizeClockTime('26:07')).toBe('02:07')
    expect(normalizeClockTime('24:00')).toBe('00:00')
  })
  it('23시 이하·빈 값은 그대로', () => {
    expect(normalizeClockTime('23:59')).toBe('23:59')
    expect(normalizeClockTime(undefined)).toBeUndefined()
  })
})

describe('다른 극장 파서의 시각 정규화도 24시 넘김을 날짜와 함께 넘긴다', () => {
  const source: AdminTheaterSource = {
    id: 'src', theaterId: 'theater', theaterName: '극장', homepageUrl: '', listingUrl: 'https://example.com',
    parser: 'dtryxReservationApi', enabled: true, cadence: 'daily', health: 'healthy',
  }
  const build = (showDate: string, showTime: string) => buildCandidate({
    context: { source, inputKind: 'url' }, movieTitle: '영화', showDate, showTime, screenName: '1관',
    formatText: '', seatAvailable: 0, seatTotal: 0, price: 0, rawText: '', confidence: 1, warnings: [],
  })

  it('normalizeDtryxTime · normalizeCompactTime은 24시를 접지 않는다 — 여기서 접으면 날짜 단서가 사라진다', () => {
    expect(normalizeDtryxTime('24:28')).toBe('24:28')
    expect(normalizeDtryxTime('2510')).toBe('25:10')
    expect(normalizeCompactTime('2428')).toBe('24:28')
    expect(normalizeDtryxTime('930')).toBe('09:30')
  })
  it('dtryx `2428` → 다음 날 00:28 (예전엔 같은 날 00:28 — 전날 새벽 회차로 잘못 저장)', () => {
    expect(build('2026-12-31', normalizeCompactTime('2428')!)).toMatchObject({ showDate: '2027-01-01', showTime: '00:28' })
  })
})

describe('listingDatesForShowtimes — 좌석 갱신 때 읽을 시간표 날짜', () => {
  it('새벽 회차가 있는 날은 전날 표도 읽는다 (DB TIME은 HH:MM:SS로 온다)', () => {
    expect(listingDatesForShowtimes([
      { show_date: '2026-12-10', show_time: '00:28:00' },
      { show_date: '2026-12-10', show_time: '19:40:00' },
      { show_date: '2026-12-11', show_time: '14:00:00' },
    ])).toEqual(['2026-12-09', '2026-12-10', '2026-12-11'])
  })
  it('새해 첫날 새벽 회차는 전해 12월 31일 표에서 찾는다', () => {
    expect(listingDatesForShowtimes([{ show_date: '2027-01-01', show_time: '00:28:00' }])).toEqual(['2026-12-31', '2027-01-01'])
  })
  it('시각을 모르면 그날 표만 읽는다', () => {
    expect(listingDatesForShowtimes([{ show_date: '2026-12-10' }, { show_date: null }])).toEqual(['2026-12-10'])
  })
})
