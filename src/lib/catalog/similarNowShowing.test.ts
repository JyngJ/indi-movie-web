import { describe, expect, it } from 'vitest'
import { genreWeights, isKidsMovie, normGenre, pickSimilarNowShowing, similarReasonLabel, type SimilarCandidate } from './similarNowShowing'

const m = (id: string, over: Partial<SimilarCandidate> = {}): SimilarCandidate => ({
  id, title: id, year: 2020, director: [], nation: '한국', genre: ['드라마'], posterUrl: null, ...over,
})

/** 상영작 대부분이 드라마인 실제 분포를 흉내 낸 배경 */
const filler = Array.from({ length: 8 }, (_, i) => m(`filler${i}`))

describe('pickSimilarNowShowing', () => {
  const target = { id: 'self', director: ['연상호'], nation: '한국', year: 2026, genre: ['액션', '스릴러'] }

  it('감독 > 장르 두 개 > 드문 장르 하나 순', () => {
    const pool = [
      ...filler,
      m('thriller', { genre: ['스릴러'] }),
      m('both', { genre: ['액션', '스릴러'] }),
      m('dir', { director: ['연 상호'], genre: ['드라마'] }),
    ]
    expect(pickSimilarNowShowing(target, pool).map((p) => p.id)).toEqual(['dir', 'both', 'thriller'])
  })

  it('흔한 장르(드라마) 하나만 겹치면 고르지 않는다 — 한국 영화라는 이유만으로도 안 고른다', () => {
    const drama = { ...target, genre: ['드라마'], director: [] }
    expect(pickSimilarNowShowing(drama, [...filler, m('k', { genre: ['드라마'] })])).toEqual([])
  })

  it('겹친 장르보다 다른 장르가 많은 후보는 뺀다 — 액션 하나 겹친 어린이 애니메이션', () => {
    const pool = [...filler, m('kids', { genre: ['액션', '애니메이션', '가족'] }), m('a', { genre: ['액션'] })]
    expect(pickSimilarNowShowing(target, pool).map((p) => p.id)).toEqual(['a'])
  })

  it('장르 점수가 같으면 같은 나라·가까운 연도가 앞선다', () => {
    const pool = [...filler, m('fr', { genre: ['스릴러'], nation: '프랑스', year: 1990 }), m('kr', { genre: ['스릴러'], nation: '한국', year: 2024 })]
    expect(pickSimilarNowShowing(target, pool).map((p) => p.id)).toEqual(['kr', 'fr'])
  })

  it('자기 자신은 빼고 limit만큼만', () => {
    const pool = [m('self', { director: ['연상호'] }), ...Array.from({ length: 10 }, (_, i) => m(`d${i}`, { director: ['연상호'] }))]
    const picks = pickSimilarNowShowing(target, pool, 4)
    expect(picks).toHaveLength(4)
    expect(picks.some((p) => p.id === 'self')).toBe(false)
  })

  it('이유 문구는 가장 센 근거 하나', () => {
    const pool = [...filler, m('d', { director: ['연상호'], genre: ['스릴러'] }), m('g', { genre: ['스릴러'] })]
    const picks = pickSimilarNowShowing(target, pool)
    expect(similarReasonLabel(picks.find((p) => p.id === 'd')!.reason)).toBe('같은 감독')
    expect(similarReasonLabel(picks.find((p) => p.id === 'g')!.reason)).toBe('스릴러')
    const both = pickSimilarNowShowing(target, [...filler, m('b', { genre: ['액션', '스릴러'] })])
    expect(similarReasonLabel(both[0].reason).split('·').sort()).toEqual(['스릴러', '액션'])
  })

  it('아동용(전체관람가 + 어드벤처 등)은 보는 영화가 아동용이 아니면 고르지 않는다 — 2001 스페이스 오디세이 옆 뽀로로', () => {
    const odyssey = { id: 'self', director: ['스탠리 큐브릭'], nation: '미국,영국', year: 1968, genre: ['SF', '어드벤처', '드라마'] }
    const pool = [
      ...filler,
      m('pororo', { genre: ['어드벤처'], certification: '전체관람가' }),
      m('parcel', { genre: ['어드벤처', '가족'], certification: '전체관람가' }),
      m('sf', { genre: ['드라마', 'SF'], certification: '15세이상관람가' }),
    ]
    expect(pickSimilarNowShowing(odyssey, pool).map((p) => p.id)).toEqual(['sf'])
    const kidsTarget = { ...odyssey, genre: ['애니메이션', '어드벤처'] }
    expect(pickSimilarNowShowing(kidsTarget, pool).map((p) => p.id)).toContain('pororo')
  })

  it('같은 감독이면 아동용이어도 고른다', () => {
    const pool = [...filler, m('kid', { director: ['연상호'], genre: ['애니메이션'], certification: '전체관람가' })]
    expect(pickSimilarNowShowing(target, pool).map((p) => p.id)).toEqual(['kid'])
  })

  it('상업 개봉작은 장르가 같아도 고르지 않는다 — 같은 감독이거나 아동용 페이지면 남긴다', () => {
    const pool = [...filler, m('avengers', { genre: ['액션', '스릴러'], commercial: true }), m('indie', { genre: ['액션', '스릴러'] })]
    expect(pickSimilarNowShowing(target, pool).map((p) => p.id)).toEqual(['indie'])
    const sameDirector = [...filler, m('avengers', { director: ['연상호'], genre: ['드라마'], commercial: true })]
    expect(pickSimilarNowShowing(target, sameDirector).map((p) => p.id)).toEqual(['avengers'])
    const kidsPool = [...filler, m('angry', { genre: ['애니메이션'], commercial: true })]
    expect(pickSimilarNowShowing({ ...target, director: [], genre: ['애니메이션'] }, kidsPool).map((p) => p.id)).toEqual(['angry'])
  })

  it('드문 장르 하나가 점수를 독차지하지 않는다 — 장르 하나 겹친 것보다 둘 겹친 것이 앞선다', () => {
    const many = Array.from({ length: 40 }, (_, i) => m(`f${i}`))
    const pool = [...many, m('one', { genre: ['스릴러'] }), m('two', { genre: ['액션', '스릴러'] }), m('two2', { genre: ['액션', '스릴러'] })]
    const w = genreWeights(pool)
    expect(w.get('스릴러')!).toBeLessThanOrEqual(2.5)
    expect(pickSimilarNowShowing(target, pool).map((p) => p.id).slice(0, 2).sort()).toEqual(['two', 'two2'])
  })

  it('연도가 가까울수록 앞선다 — 같은 장르면 50년 전 고전보다 요즘 영화', () => {
    const pool = [...filler, m('old', { genre: ['스릴러'], year: 1969, nation: '이탈리아' }), m('new', { genre: ['스릴러'], year: 2025, nation: '미국' })]
    expect(pickSimilarNowShowing(target, pool).map((p) => p.id)).toEqual(['new', 'old'])
  })

  it('같은 장르를 다르게 적어도 겹친 것으로 본다 — 코메디/코미디, 멜로·로맨스', () => {
    const comedy = { ...target, genre: ['코미디'], director: [] }
    const pool = [...filler, m('c', { genre: ['코메디'] })]
    expect(pickSimilarNowShowing(comedy, pool).map((p) => p.id)).toEqual(['c'])
    expect(normGenre('멜로·로맨스')).toBe(normGenre('멜로/로맨스'))
  })
})

describe('isKidsMovie', () => {
  it('전체관람가이면서 아동 장르가 있어야 아동용', () => {
    expect(isKidsMovie({ certification: '전체관람가', genre: ['어드벤처'] })).toBe(true)
    expect(isKidsMovie({ certification: '전체관람가', genre: ['드라마'] })).toBe(false)
    expect(isKidsMovie({ certification: '12세관람가', genre: ['애니메이션'] })).toBe(false)
    expect(isKidsMovie({ certification: null, genre: ['가족'] })).toBe(false)
  })
})

describe('genreWeights', () => {
  it('드문 장르일수록 무겁다', () => {
    const w = genreWeights([...filler, m('t', { genre: ['스릴러'] })])
    expect(w.get('스릴러')!).toBeGreaterThan(w.get('드라마')!)
  })
})
