import { describe, expect, it } from 'vitest'
import { parseShowtimesWindowQuery } from './windowQuery'

const now = new Date('2026-12-05T15:00:00Z') // 한국 자정
const input = { from: '2026-12-06', to: '2026-12-06', theaterId: null, minSeatTotal: null }

describe('상영 기간 조회 검증', () => {
  it.each(['2026-02-30', '2026-02-29', '2026-04-31', '2026-13-01', '2026-12-00', '2026-1-01'])('존재하지 않거나 형식이 다른 날짜 %s를 거부한다', (date) => {
    expect(parseShowtimesWindowQuery({ ...input, from: date, to: date }, now)).toHaveProperty('error')
  })
  it('한국 날짜를 기준으로 과거 90일·미래 365일 경계를 검사한다', () => {
    expect(parseShowtimesWindowQuery({ ...input, from: '2026-09-07', to: '2026-09-07' }, now)).toHaveProperty('query')
    expect(parseShowtimesWindowQuery({ ...input, from: '2026-09-06', to: '2026-09-06' }, now)).toHaveProperty('error')
    expect(parseShowtimesWindowQuery({ ...input, from: '2027-12-06', to: '2027-12-06' }, now)).toHaveProperty('query')
    expect(parseShowtimesWindowQuery({ ...input, from: '2027-12-07', to: '2027-12-07' }, now)).toHaveProperty('error')
  })
  it('역전된 기간과 62일 초과 기간을 거부한다', () => {
    expect(parseShowtimesWindowQuery({ ...input, to: '2026-12-05' }, now)).toHaveProperty('error')
    expect(parseShowtimesWindowQuery({ ...input, to: '2027-02-06' }, now)).toHaveProperty('query')
    expect(parseShowtimesWindowQuery({ ...input, to: '2027-02-07' }, now)).toHaveProperty('error')
  })
  it.each(['', ' ', '-1', '1.5', 'Infinity', 'NaN', '9007199254740992', '0x10', '1e2'])('잘못된 좌석 필터 %s를 거부한다', (minSeatTotal) => {
    expect(parseShowtimesWindowQuery({ ...input, minSeatTotal }, now)).toHaveProperty('error')
  })
  it('선택하지 않은 필터와 0을 구별한다', () => {
    expect(parseShowtimesWindowQuery(input, now)).toMatchObject({ query: { minSeatTotal: null } })
    expect(parseShowtimesWindowQuery({ ...input, minSeatTotal: '0' }, now)).toMatchObject({ query: { minSeatTotal: 0 } })
  })
  it('빈 극장 식별자도 거부한다', () => {
    expect(parseShowtimesWindowQuery({ ...input, theaterId: '' }, now)).toHaveProperty('error')
  })
})
