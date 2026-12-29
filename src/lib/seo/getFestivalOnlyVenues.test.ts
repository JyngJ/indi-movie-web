import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getFestivalOnlyVenueIds, ROWS_PER_LOOKUP, theaterIdsWithRows } from './getFestivalOnlyVenues'

type Rows = Record<string, string[]>

/** from(table).select().in().limit() / .not() 만 흉내 내는 가짜 클라이언트 — 요청 수를 센다 */
function fakeClient(tables: Rows) {
  const calls: { table: string; ids?: string[] }[] = []
  const client = {
    from(table: string) {
      const all = tables[table] ?? []
      return {
        select() {
          return {
            not() {
              calls.push({ table })
              return Promise.resolve({ data: all.map((theater_id) => ({ theater_id })), error: null })
            },
            in(_col: string, ids: string[]) {
              return {
                limit(n: number) {
                  calls.push({ table, ids: [...ids] })
                  const rows = all.filter((id) => ids.includes(id)).slice(0, n)
                  return Promise.resolve({ data: rows.map((theater_id) => ({ theater_id })), error: null })
                },
              }
            },
          }
        },
      }
    },
  }
  return { client: client as unknown as SupabaseClient, calls }
}

describe('theaterIdsWithRows', () => {
  it('평소엔 테이블당 한 번만 묻는다', async () => {
    const { client, calls } = fakeClient({ showtimes: ['a', 'a', 'c'] })
    const found = await theaterIdsWithRows(client, 'showtimes', ['a', 'b', 'c'])
    expect([...found].sort()).toEqual(['a', 'c'])
    expect(calls).toHaveLength(1)
  })

  it('상한에 닿으면 찾은 극장을 빼고 남은 극장만 다시 물어 잘린 극장을 놓치지 않는다', async () => {
    const many = Array.from({ length: ROWS_PER_LOOKUP }, () => 'big')
    const { client, calls } = fakeClient({ showtimes: [...many, 'small'] })
    const found = await theaterIdsWithRows(client, 'showtimes', ['big', 'small', 'none'])
    expect([...found].sort()).toEqual(['big', 'small'])
    expect(calls).toHaveLength(2)
    expect(calls[1].ids).toEqual(['small', 'none'])
  })
})

describe('getFestivalOnlyVenueIds', () => {
  it('상영도 상영일도 없는 영화제 극장만 고르고, 요청은 3번이다', async () => {
    const { client, calls } = fakeClient({
      festival_theaters: ['venue', 'cinema', 'archive', 'venue'],
      showtimes: ['cinema'],
      screening_days: ['archive'],
    })
    await expect(getFestivalOnlyVenueIds(client)).resolves.toEqual(['venue'])
    expect(calls).toHaveLength(3)
    /* showtimes에서 찾은 극장은 screening_days에서 다시 묻지 않는다 */
    expect(calls[2]).toEqual({ table: 'screening_days', ids: ['venue', 'archive'] })
  })

  it('영화제 극장이 모두 showtimes에 있으면 screening_days는 묻지 않는다', async () => {
    const { client, calls } = fakeClient({ festival_theaters: ['a', 'b'], showtimes: ['a', 'b'] })
    await expect(getFestivalOnlyVenueIds(client)).resolves.toEqual([])
    expect(calls.map((c) => c.table)).toEqual(['festival_theaters', 'showtimes'])
  })
})
