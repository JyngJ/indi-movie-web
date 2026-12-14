import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { CrawlNotice } from '@/lib/crawl/crawlNotice'
import {
  hasMoonhwainTimeTableDateSelect,
  MOONHWAIN_TIMETABLE_NO_OPEN_DATES_NOTICE,
  parseMoonhwainTimeTableDates,
  parseMoonhwainTimeTableDay,
  resolveMoonhwainTimeTableDates,
} from './moonhwainTimeTable'

const html = fs.readFileSync(path.join(__dirname, '__fixtures__/moonhwain-timetable-goheung-20261105.html'), 'utf8')

describe('문화인 homePy 시간표', () => {
  it('상영일 선택 상자에서 날짜를 읽는다', () => {
    const dates = parseMoonhwainTimeTableDates(html)
    expect(dates[0]).toBe('2026-11-05')
    expect(dates).not.toContain('2026-11-09') // 월요일 휴관
  })

  const rows = parseMoonhwainTimeTableDay(html)
  it('예매 가능한 회차는 예매 번호·종료 시각·잔여석을 갖는다', () => {
    expect(rows).toContainEqual({
      movieTitle: '최종면접', screenName: '1관', showTime: '19:35', ssIdx: '176836', endTime: '21:22', seatAvailable: 87,
    })
  })
  it('지난 회차도 시각은 남기되 예매 번호가 없다', () => {
    expect(rows).toContainEqual(expect.objectContaining({ movieTitle: '최종면접', showTime: '09:40', ssIdx: undefined }))
  })
  it('자막 표기는 제목에 그대로 둔다(매칭 단계가 정리한다)', () => {
    expect(rows.some((r) => r.movieTitle === '(자막)하트 오브 비스트')).toBe(true)
  })
})

describe('문화인 homePy 시간표 — 열린 날짜 0개', () => {
  it('고흥 픽스처(날짜 있음)는 그대로 날짜를 돌려준다', () => {
    expect(hasMoonhwainTimeTableDateSelect(html)).toBe(true)
    expect(resolveMoonhwainTimeTableDates(html)).toEqual(parseMoonhwainTimeTableDates(html))
  })

  it('선택 상자는 있는데 날짜 옵션이 0개면 no-open-sessions 안내다', () => {
    const empty = html.replace(/(<select[^>]*id="selDate"[^>]*>)[\s\S]*?(<\/select>)/, '$1$2')
    expect(hasMoonhwainTimeTableDateSelect(empty)).toBe(true)
    expect(parseMoonhwainTimeTableDates(empty)).toEqual([])
    expect(() => resolveMoonhwainTimeTableDates(empty)).toThrow(CrawlNotice)
    try {
      resolveMoonhwainTimeTableDates(empty)
    } catch (error) {
      expect((error as CrawlNotice).kind).toBe('no-open-sessions')
      expect((error as CrawlNotice).message).toBe(MOONHWAIN_TIMETABLE_NO_OPEN_DATES_NOTICE)
    }
  })

  it('선택 상자가 없으면 지금처럼 빈 배열(0건 완료)이다 — 동작을 넓히지 않았다', () => {
    expect(resolveMoonhwainTimeTableDates('<html><body>점검 중</body></html>')).toEqual([])
  })
})
