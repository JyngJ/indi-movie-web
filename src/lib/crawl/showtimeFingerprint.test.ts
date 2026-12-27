import { describe, expect, it } from 'vitest'
import { fingerprintShowtimes, showtimesChanged, type FingerprintRow } from './showtimeFingerprint'

const rows: FingerprintRow[] = [
  { id: 'a', theater_id: 't1', movie_id: 'm1', show_date: '2026-12-27', show_time: '10:00' },
  { id: 'b', theater_id: 't1', movie_id: null, show_date: '2026-12-28', show_time: '13:00' },
]

describe('fingerprintShowtimes', () => {
  it('행 순서와 상관없이 같다', () => {
    expect(fingerprintShowtimes('2026-12-27', rows)).toBe(fingerprintShowtimes('2026-12-27', [...rows].reverse()))
  })

  it('회차 시각이 바뀌면 달라진다', () => {
    const moved = [{ ...rows[0], show_time: '11:00' }, rows[1]]
    expect(fingerprintShowtimes('2026-12-27', moved)).not.toBe(fingerprintShowtimes('2026-12-27', rows))
  })

  it('회차가 빠지면 달라진다', () => {
    expect(fingerprintShowtimes('2026-12-27', rows.slice(1))).not.toBe(fingerprintShowtimes('2026-12-27', rows))
  })

  it('날짜가 바뀌면 같은 행이어도 달라진다', () => {
    expect(fingerprintShowtimes('2026-12-28', rows)).not.toBe(fingerprintShowtimes('2026-12-27', rows))
  })
})

describe('showtimesChanged', () => {
  it('같으면 안 바뀜', () => expect(showtimesChanged('x', 'x')).toBe(false))
  it('다르면 바뀜', () => expect(showtimesChanged('x', 'y')).toBe(true))
  it('지난 지문이 없거나 지금 지문을 못 구하면 바뀐 것으로 본다', () => {
    expect(showtimesChanged(null, 'x')).toBe(true)
    expect(showtimesChanged('x', null)).toBe(true)
  })
})
