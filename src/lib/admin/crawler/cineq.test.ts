import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import type { AdminTheaterSource } from '@/types/admin'
import { parseCineQMovieTable, toCineQPlayDate } from './cineq'
import { buildCandidate } from './utils'

const html = fs.readFileSync(path.join(__dirname, '__fixtures__/cineq-movietable2-20261106.html'), 'utf8')

describe('parseCineQMovieTable (2026-11 개편 화면)', () => {
  const rows = parseCineQMovieTable(html)

  it('하루치 회차를 모두 읽는다', () => {
    expect(rows).toHaveLength(55)
    expect(new Set(rows.map((r) => r.showDate))).toEqual(new Set(['2026-11-06']))
  })
  it('관람등급 배지를 제목에 섞지 않는다', () => {
    expect(rows[0].movieTitle).toBe('트레인스포팅')
    expect(rows.every((r) => !/^\d/.test(r.movieTitle))).toBe(true)
  })
  it('상영관·종료 시각·잔여석을 읽는다', () => {
    expect(rows[0]).toMatchObject({ screenName: '4관', showTime: '19:40', endTime: '21:19', seatAvailable: 137, seatTotal: 140 })
    expect(rows.some((r) => r.screenName === '(씨네필)9관')).toBe(true)
  })
  it('조조·기획전 표시를 따로 남긴다', () => {
    expect(rows.some((r) => r.attributes.includes('기획전'))).toBe(true)
  })
  it('예전 마크업(each-movie-title)에는 아무것도 만들지 않는다', () => {
    expect(parseCineQMovieTable('<div class="each-movie-title"><h3>x</h3></div>')).toEqual([])
  })
})

describe('씨네Q 심야 회차 24시 넘김 표기 (2026-12-10 신도림 `24:28` 수집 실패)', () => {
  // 실제 화면처럼 12-09 표에 자정 넘은 회차를 `24:28 ~ 26:07`로 싣는다
  const overnightHtml = `
    <div class="each-movie-time">
      <div class="title"><span class="rate-15">15</span>심야 영화</div>
      <div class="screen">
        <div class="screen-name"><br />4 관</div>
        <div class="time-block">
          <div class="time" data-playdate="20261209" data-moviecode="M1" data-screenplanid="P1">
            <a href="#">24:28<span class="to"> ~ 26:07</span><span class="seats-status">30 / 140</span></a>
          </div>
        </div>
      </div>
    </div>`
  const source: AdminTheaterSource = {
    id: 'src-cineq', theaterId: 'theater-cineq', theaterName: '씨네Q 신도림',
    homepageUrl: 'https://www.cineq.co.kr', listingUrl: 'https://www.cineq.co.kr/Theater/Movie?TheaterCode=1001',
    parser: 'cineQApi', enabled: true, cadence: 'daily', health: 'healthy',
  }
  const toCandidate = (row: ReturnType<typeof parseCineQMovieTable>[number]) => buildCandidate({
    context: { source, inputKind: 'url' },
    movieTitle: row.movieTitle, showDate: row.showDate, showTime: row.showTime, endTime: row.endTime,
    screenName: row.screenName, formatText: '', seatAvailable: 0, seatTotal: 0, price: 0, rawText: '', confidence: 1, warnings: [],
  })

  it('파서는 극장 표기를 그대로 읽는다 — 날짜 넘김은 공통 단계가 맡는다', () => {
    expect(parseCineQMovieTable(overnightHtml)).toMatchObject([{ showDate: '2026-12-09', showTime: '24:28', endTime: '26:07' }])
  })
  it('저장 직전 후보는 다음 날 00:28 · 종료 02:07 — Postgres TIME 범위 안', () => {
    const [candidate] = parseCineQMovieTable(overnightHtml).map(toCandidate)
    expect(candidate).toMatchObject({ showDate: '2026-12-10', showTime: '00:28', endTime: '02:07' })
  })
  it('다음 날 표에서 00:28로 읽은 같은 회차와 지문이 같다 — 좌석 갱신·중복 제거가 한 회차로 맞춘다', () => {
    const [fromPrevDay] = parseCineQMovieTable(overnightHtml).map(toCandidate)
    const fromNextDay = toCandidate({ ...parseCineQMovieTable(overnightHtml)[0], showDate: '2026-12-10', showTime: '00:28' })
    expect(fromPrevDay.fingerprint).toBe(fromNextDay.fingerprint)
    expect(fromPrevDay.id).toBe(fromNextDay.id)
  })
})

describe('toCineQPlayDate', () => {
  it('씨네Q는 하이픈 없는 날짜만 받는다', () => {
    expect(toCineQPlayDate('2026-11-06')).toBe('20261106')
  })
})
