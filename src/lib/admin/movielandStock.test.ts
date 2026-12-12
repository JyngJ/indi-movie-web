import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminTheaterSource } from '@/types/admin'
import { isMovielandOptionAvailable, parseMovielandProduct } from './crawler'

// 2026-12-13 외부 실측: option_stock_data 옵션 2,910개 중 2,529개에 stock_number 키가 없고,
// 381개는 stock_number "0" + is_auto_soldout "T"(진짜 품절)였다.
describe('isMovielandOptionAvailable', () => {
  it('stock_number 키가 없으면 재고로 품절을 단정하지 않는다', () => {
    expect(isMovielandOptionAvailable({ is_display: 'T', is_selling: 'T', use_soldout: 'T', is_auto_soldout: 'F' })).toBe(true)
    expect(isMovielandOptionAvailable({ is_display: 'T', is_selling: 'T' })).toBe(true)
  })
  it('자동 품절 플래그가 서 있으면 품절이다', () => {
    expect(isMovielandOptionAvailable({ stock_number: '0', is_display: 'T', is_selling: 'T', is_auto_soldout: 'T' })).toBe(false)
    expect(isMovielandOptionAvailable({ is_display: 'T', is_selling: 'T', is_auto_soldout: 'T' })).toBe(false)
  })
  it('재고 수가 있으면 예전처럼 1 이상이어야 판다', () => {
    expect(isMovielandOptionAvailable({ stock_number: 1, is_display: 'T', is_selling: 'T' })).toBe(true)
    expect(isMovielandOptionAvailable({ stock_number: '0', is_display: 'T', is_selling: 'T' })).toBe(false)
  })
  it('진열·판매를 끈 옵션은 판매하지 않는다', () => {
    expect(isMovielandOptionAvailable({ is_display: 'F', is_selling: 'T' })).toBe(false)
    expect(isMovielandOptionAvailable({ is_display: 'T', is_selling: 'F' })).toBe(false)
  })
  it('use_soldout(품절 표시 기능 설정)만으로는 품절로 보지 않는다', () => {
    expect(isMovielandOptionAvailable({ is_display: 'T', is_selling: 'T', use_soldout: 'T' })).toBe(true)
  })
})

describe('parseMovielandProduct — 좌석 집계와 매진 경고', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-13T00:00:00+09:00'))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const source = { id: 'movieland', theaterName: '무비랜드', parser: 'movielandProductOptions' } as unknown as AdminTheaterSource
  const context = { source, inputKind: 'url' as const, sourceUrl: 'https://movieland.co/' }

  const page = (options: Record<string, object>) => {
    const json = JSON.stringify(options).replace(/"/g, '\\"').replace(/\//g, '\\/')
    return `<meta property="og:title" content="THE BIG BLUE - MOVIE LAND">
<tr><th><span>영문상품명</span></th><td><span>그랑블루</span></td></tr>
<script>var option_stock_data = '${json}'; var stock_manage = '1';</script>`
  }
  const seat = (label: string, extra: object) => ({ option_value: label, is_display: 'T', is_selling: 'T', use_soldout: 'T', ...extra })

  it('stock_number가 없는 회차는 남은 좌석을 세고 매진 경고를 달지 않는다', () => {
    const html = page({
      a: seat('12.26 (SAT)-16:00-A1', { is_auto_soldout: 'F' }),
      b: seat('12.26 (SAT)-16:00-A2', { is_auto_soldout: 'F' }),
      c: seat('12.26 (SAT)-16:00-A3', { stock_number: '0', is_auto_soldout: 'T' }),
    })
    const [candidate] = parseMovielandProduct(html, 'https://movieland.co/product/the-big-blue/316/category/24/display/1/', context)
    expect(candidate.seatTotal).toBe(3)
    expect(candidate.seatAvailable).toBe(2)
    expect(candidate.warnings).not.toContain('무비랜드 상품 옵션상 매진 또는 판매 중지 회차입니다.')
  })

  it('전 좌석이 자동 품절이면 매진 경고를 그대로 단다', () => {
    const html = page({
      a: seat('12.26 (SAT)-19:00-A1', { stock_number: '0', is_auto_soldout: 'T' }),
      b: seat('12.26 (SAT)-19:00-A2', { stock_number: '0', is_auto_soldout: 'T' }),
    })
    const [candidate] = parseMovielandProduct(html, 'https://movieland.co/product/the-big-blue/316/category/24/display/1/', context)
    expect(candidate.seatAvailable).toBe(0)
    expect(candidate.warnings).toContain('무비랜드 상품 옵션상 매진 또는 판매 중지 회차입니다.')
  })
})
