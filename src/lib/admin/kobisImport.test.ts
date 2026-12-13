import { describe, expect, it } from 'vitest'
import type { AdminExternalMovie } from '@/types/admin'
import { buildKobisDetailsRow, buildKobisMovieRow, importKobisExternalMovie } from './kobisImport'

const kobisMovie = (over: Partial<AdminExternalMovie> = {}): AdminExternalMovie => ({
  provider: 'kobis', externalId: 'kobis:20231234', movieId: '', movieSeq: '',
  title: '작은 영화', originalTitle: 'Small Film', year: 2023, genre: ['드라마'], director: ['홍길동'],
  nation: '한국', runtimeMinutes: 94, certification: '12세이상관람가', ...over,
})

type Call = { table: string; op: string; payload?: unknown; filters: Array<[string, unknown]> }

/** supabase-js 체인 흉내 — 호출을 기록하고 정해 둔 결과를 돌려준다 */
function fakeSupabase(existing: Array<{ id: string; title: string; year: number | null }>, insertError?: { message: string }) {
  const calls: Call[] = []
  const builder = (table: string) => {
    const call: Call = { table, op: 'select', filters: [] }
    calls.push(call)
    const chain = {
      select: () => chain,
      eq: (col: string, value: unknown) => { call.filters.push([col, value]); return chain },
      insert: (payload: unknown) => { call.op = 'insert'; call.payload = payload; return chain },
      upsert: (payload: unknown) => { call.op = 'upsert'; call.payload = payload; return Promise.resolve({ error: null }) },
      single: () => Promise.resolve(insertError
        ? { data: null, error: insertError }
        : { data: { id: 'new-id', ...(call.payload as object) }, error: null }),
      then: (resolve: (v: unknown) => unknown) => resolve({
        data: existing.filter((row) => call.filters.every(([col, v]) => (row as Record<string, unknown>)[col] === v)),
        error: null,
      }),
    }
    return chain
  }
  return { client: { from: builder } as never, calls }
}

describe('buildKobisMovieRow', () => {
  it('kmdb_id·kmdb_movie_seq에 movieCd를 넣지 않고 포스터는 null', () => {
    const row = buildKobisMovieRow(kobisMovie({ movieId: '20231234', movieSeq: '20231234', posterUrl: 'https://www.kobis.or.kr/x.jpg' }))
    expect(row).toMatchObject({ kmdb_id: null, kmdb_movie_seq: null, poster_url: null, year: 2023, nation: '한국' })
    expect(JSON.stringify(row)).not.toContain('20231234')
  })

  it('연도가 없거나 범위 밖이면 저장하지 않는다', () => {
    expect(buildKobisMovieRow(kobisMovie({ year: undefined as unknown as number }))).toBeNull()
    expect(buildKobisMovieRow(kobisMovie({ year: Number.NaN }))).toBeNull()
    expect(buildKobisMovieRow(kobisMovie({ year: 1887 }))).toBeNull()
    expect(buildKobisMovieRow(kobisMovie({ year: 2101 }))).toBeNull()
    expect(buildKobisMovieRow(kobisMovie({ year: 2023.5 }))).toBeNull()
  })

  it('빈 문자열은 null로 넣는다', () => {
    expect(buildKobisMovieRow(kobisMovie({ originalTitle: '', nation: ' ' }))).toMatchObject({ original_title: null, nation: null })
  })

  it('KOBIS가 아닌 provider는 이 경로로 저장하지 않는다', () => {
    expect(buildKobisMovieRow(kobisMovie({ provider: 'kmdb' }))).toBeNull()
  })
})

describe('buildKobisDetailsRow', () => {
  it('시놉시스 없이 러닝타임·관람 등급만 넣는다', () => {
    expect(buildKobisDetailsRow('m', kobisMovie({ synopsis: '줄거리' }))).toEqual({ movie_id: 'm', runtime_minutes: 94, certification: '12세이상관람가' })
    expect(buildKobisDetailsRow('m', kobisMovie({ runtimeMinutes: undefined, certification: undefined }))).toBeNull()
  })
})

describe('importKobisExternalMovie', () => {
  it('없으면 넣고, 넣은 행에 movieCd가 kmdb_id로 들어가지 않는다', async () => {
    const { client, calls } = fakeSupabase([])
    const result = await importKobisExternalMovie(kobisMovie(), client)
    expect(result).toMatchObject({ id: 'new-id', created: true, year: 2023 })
    const insert = calls.find((c) => c.op === 'insert')!
    expect(insert.payload).toMatchObject({ kmdb_id: null, kmdb_movie_seq: null, poster_url: null })
    const upsert = calls.find((c) => c.op === 'upsert')!
    expect(upsert).toMatchObject({ table: 'movie_details', payload: { movie_id: 'new-id', runtime_minutes: 94, certification: '12세이상관람가' } })
    expect(upsert.payload).not.toHaveProperty('synopsis')
  })

  it('같은 제목·연도(±1) 행이 있으면 새로 만들지 않고 재사용한다', async () => {
    const { client, calls } = fakeSupabase([{ id: 'old', title: '작은 영화', year: 2024 }])
    expect(await importKobisExternalMovie(kobisMovie(), client)).toMatchObject({ id: 'old', created: false })
    expect(calls.some((c) => c.op === 'insert' || c.op === 'upsert')).toBe(false)
  })

  it('같은 제목이라도 연도가 멀면 다른 영화로 보고 새로 넣는다', async () => {
    const { client } = fakeSupabase([{ id: 'old', title: '작은 영화', year: 1980 }])
    expect(await importKobisExternalMovie(kobisMovie(), client)).toMatchObject({ id: 'new-id', created: true })
  })

  it('재사용할 행이 여럿이면 고르지 않고 null', async () => {
    const { client, calls } = fakeSupabase([
      { id: 'a', title: '작은 영화', year: 2023 },
      { id: 'b', title: '작은 영화', year: 2022 },
    ])
    expect(await importKobisExternalMovie(kobisMovie(), client)).toBeNull()
    expect(calls.some((c) => c.op === 'insert')).toBe(false)
  })

  it('연도가 없으면 DB를 건드리지 않는다', async () => {
    const { client, calls } = fakeSupabase([])
    expect(await importKobisExternalMovie(kobisMovie({ year: undefined as unknown as number }), client)).toBeNull()
    expect(calls).toHaveLength(0)
  })

  it('삽입 오류는 던지지 않고 null', async () => {
    const { client } = fakeSupabase([], { message: 'duplicate key' })
    await expect(importKobisExternalMovie(kobisMovie(), client)).resolves.toBeNull()
  })
})
