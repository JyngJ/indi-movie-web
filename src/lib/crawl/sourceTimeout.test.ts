import { describe, expect, it } from 'vitest'
import { sourceTimeoutMs } from './sourceTimeout'

describe('sourceTimeoutMs', () => {
  it('OCR 계열은 120초 — 고양 screenshotOcr 성공 실행도 최대 29.7초로 30초 한도에 붙어 있었다', () => {
    expect(sourceTimeoutMs('screenshotOcr')).toBe(120_000)
    expect(sourceTimeoutMs('boardImageOcr')).toBe(120_000)
  })

  it('dtryx는 300초, 나머지는 30초 그대로', () => {
    expect(sourceTimeoutMs('dtryxReservationApi')).toBe(300_000)
    expect(sourceTimeoutMs('tableText')).toBe(30_000)
    expect(sourceTimeoutMs('donggumcBoard')).toBe(30_000)
  })
})
