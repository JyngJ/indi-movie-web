import { afterEach, describe, expect, it, vi } from 'vitest'
import january from './__fixtures__/kofa-schedule-2027-01.json'
import { crawlShowtimeCandidates } from '../crawler'
import { fetchKofaScreenings, parseKofaScheduleMonth } from './kofa'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const screening = (over: Record<string, unknown> = {}) => ({ time: '9:30', title: '영화 &amp; 밤', venue: '시네마테크KOFA 2관', runtime: '118', events: [], englishSubtitles: false, ...over })
const month = (days: unknown[], next?: string) => ({ schedule: { days, nextEnabled: !!next, nextDate: next } })
const json = (body: unknown) => new Response(JSON.stringify(body))

describe('KOFA 월간 상영일정', () => {
  it('개편 후 실제 응답(2027년 1월)에서 52회차를 모두 읽는다', () => {
    const { screenings, nextDate } = parseKofaScheduleMonth(january)
    expect(screenings).toHaveLength(52)
    expect(nextDate).toBeNull()
    expect(screenings[0]).toMatchObject({ showDate: '2026-12-29', showTime: '16:00', movieTitle: '나홀로 집에 2 (4K)', screenName: '1관', runningMin: 118 })
    expect(screenings.at(-1)?.showDate).toBe('2027-01-28')
    expect(screenings.filter((s) => s.movieTitle.startsWith('나의 불온한 친구들'))).toHaveLength(8)
  })

  it('시네토크·GV만 GV로 보고 강연·이벤트는 아니다', () => {
    const { screenings } = parseKofaScheduleMonth(month([{ date: '2027-01-02', screenings: [
      screening({ events: ['시네토크', '이벤트'] }), screening({ events: ['GV'] }), screening({ events: ['강연'] }), screening({ events: ['이벤트'] }),
    ] }]))
    expect(screenings.map((s) => s.isGv)).toEqual([true, true, false, false])
    expect(screenings[0]).toMatchObject({ showTime: '09:30', movieTitle: '영화 & 밤', screenName: '2관' })
  })

  it('응답 구조가 바뀌면 0건으로 끝내지 않고 오류를 낸다', () => {
    expect(() => parseKofaScheduleMonth({ html: '' })).toThrow(/구조/)
    expect(() => parseKofaScheduleMonth(month([{ date: '2027-01-02', screenings: [{ startsAt: '10:00', name: '영화' }] }]))).toThrow(/읽지 못했어요/)
  })

  it('편성이 비어 있는 달은 정상 0건이다', () => {
    expect(parseKofaScheduleMonth(month([{ date: '2027-02-01', screenings: [] }])).screenings).toEqual([])
  })

  it('열린 다음 달까지 읽고, 지난 회차와 겹친 회차는 뺀다', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(month([{ date: '2026-12-29', screenings: [screening()] }, { date: '2026-12-31', screenings: [screening()] }], '2027-01-01')))
      .mockResolvedValueOnce(json(month([{ date: '2026-12-31', screenings: [screening()] }, { date: '2027-01-05', screenings: [screening()] }])))
    vi.stubGlobal('fetch', fetchMock)
    const rows = await fetchKofaScreenings(new Date('2026-12-30T01:00:00Z'))
    expect(rows.map((r) => r.showDate)).toEqual(['2026-12-31', '2027-01-05'])
    expect(fetchMock.mock.calls.map(([url]) => new URL(url).searchParams.get('date'))).toEqual(['2026-12-30', '2027-01-01'])
  })

  it('시간표 후보는 개편 전과 같은 꼴로 만든다', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-30T01:00:00Z'))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(january)))
    const listingUrl = 'https://www.koreafilm.or.kr/cinematheque/schedule'
    const rows = await crawlShowtimeCandidates({ source: { id: 'src-kofa-cinematheque', theaterId: 't', theaterName: '시네마테크KOFA', listingUrl, parser: 'kofaCinematheque' }, inputKind: 'url' } as never)
    expect(rows).toHaveLength(50)
    expect(rows[0]).toMatchObject({ movieTitle: '해리가 샐리를 만났을 때 (4K)', showDate: '2026-12-30', showTime: '16:00', endTime: '17:36', screenName: '1관', bookingUrl: listingUrl, warnings: [] })
  })
})
