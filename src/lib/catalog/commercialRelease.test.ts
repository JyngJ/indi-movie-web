import { describe, expect, it } from 'vitest'
import { commercialMovieIds } from './commercialRelease'

/** 작은영화관 12곳은 상업 개봉작만, 예술영화관 15곳은 저마다 작은 예술영화를 여럿 건다 */
function lineup() {
  const map = new Map<string, string[]>()
  const add = (movie: string, theaters: string[]) => map.set(movie, [...(map.get(movie) ?? []), ...theaters])
  const small = Array.from({ length: 12 }, (_, i) => `small${i}`)
  const art = Array.from({ length: 15 }, (_, i) => `art${i}`)
  add('blockbuster', [...small, ...art.slice(0, 3)])
  add('kids', [...small, ...art.slice(3, 6)])
  add('artWide', [...art, ...small.slice(0, 2)])
  art.forEach((t, i) => { for (let k = 0; k < 4; k++) add(`art${i}-film${k}`, [t]) })
  add('indieAtSmall', small.slice(0, 2))
  return map
}

describe('commercialMovieIds', () => {
  it('작은영화관에 주로 걸린 영화만 상업 개봉작으로 본다 — 극장 수가 많아도 예술영화관 위주면 아니다', () => {
    expect([...commercialMovieIds(lineup())].sort()).toEqual(['blockbuster', 'kids'])
  })

  it('몇 곳에만 걸린 영화는 작은영화관에만 걸려도 판단하지 않는다', () => {
    expect(commercialMovieIds(lineup()).has('indieAtSmall')).toBe(false)
  })

  it('상영이 없으면 빈 집합', () => {
    expect(commercialMovieIds(new Map()).size).toBe(0)
  })
})
