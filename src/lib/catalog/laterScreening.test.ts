import { describe, expect, it } from 'vitest'
import { laterScreeningHeadline, laterScreeningTheaterText, pickLaterScreening } from './laterScreening'

describe('pickLaterScreening', () => {
  it('행이 없으면 null', () => {
    expect(pickLaterScreening([])).toBeNull()
  })

  it('가장 이른 날짜의 극장만, 중복 없이 모은다', () => {
    const s = pickLaterScreening([
      { showDate: '2027-01-16', theaterId: 'b', theaterName: '에무시네마' },
      { showDate: '2027-01-15', theaterId: 'a', theaterName: 'KU시네마테크' },
      { showDate: '2027-01-15', theaterId: 'a', theaterName: 'KU시네마테크' },
      { showDate: '2027-01-15', theaterId: 'c', theaterName: '아트나인' },
    ])
    expect(s).toEqual({
      date: '2027-01-15',
      theaters: [{ id: 'a', name: 'KU시네마테크' }, { id: 'c', name: '아트나인' }],
    })
  })
})

describe('laterScreening 문구', () => {
  const one = { date: '2027-01-15', theaters: [{ id: 'a', name: 'KU시네마테크' }] }
  const three = {
    date: '2027-01-15',
    theaters: [{ id: 'a', name: '아트나인' }, { id: 'b', name: '에무시네마' }, { id: 'c', name: '라이카시네마' }],
  }

  it('극장은 둘까지 이름을 싣고 넘으면 "등 N곳"', () => {
    expect(laterScreeningTheaterText(one)).toBe('KU시네마테크')
    expect(laterScreeningTheaterText(three)).toBe('아트나인·에무시네마 등 3곳')
  })

  it('한 줄 문구는 화면 날짜 꼴을 쓴다', () => {
    expect(laterScreeningHeadline(one)).toBe('다음 상영은 1월 15일 (금)부터예요')
  })
})
