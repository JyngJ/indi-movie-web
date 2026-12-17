import { describe, expect, it } from 'vitest'
import { decideLoginPrompt } from './gate'

describe('decideLoginPrompt', () => {
  it('첫 방문에는 묻지 않는다', () => {
    expect(decideLoginPrompt({ visits: 1, alreadyShown: false, surveyDue: false })).toBe(false)
  })

  it('2회차에 묻는다', () => {
    expect(decideLoginPrompt({ visits: 2, alreadyShown: false, surveyDue: false })).toBe(true)
  })

  it('이미 2회차를 지난 기존 방문자도 아직 안 봤으면 묻는다', () => {
    expect(decideLoginPrompt({ visits: 12, alreadyShown: false, surveyDue: false })).toBe(true)
  })

  it('한 번 띄웠으면 다시 묻지 않는다', () => {
    expect(decideLoginPrompt({ visits: 3, alreadyShown: true, surveyDue: false })).toBe(false)
  })

  it('설문 차례인 방문은 건너뛴다', () => {
    expect(decideLoginPrompt({ visits: 4, alreadyShown: false, surveyDue: true })).toBe(false)
  })
})
