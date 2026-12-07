import { afterEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ tables: {} as Record<string, unknown[]>, gte: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdminClient: () => ({
    from: (table: string) => {
      const query = {
        select: () => query, order: () => query, eq: () => query,
        gte: (...args: unknown[]) => { mocks.gte(...args); return query },
        range: (from: number, to: number) => Promise.resolve({ data: (mocks.tables[table] ?? []).slice(from, to + 1), error: null }),
      }
      return query
    },
  }),
}))
import { getCatalog } from './store'

afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })
describe('카탈로그 조회 경계', () => {
  it('한국 자정부터 오늘 상영만 조회한다', async () => {
    mocks.tables = {}
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-05T15:00:00Z'))
    await getCatalog()
    expect(mocks.gte).toHaveBeenCalledWith('show_date', '2026-12-06')
  })
  it('좌표 누락·공백·범위 초과 극장을 제외하고 유효한 0은 보존한다', async () => {
    mocks.tables = { theaters: [
      { id: 'valid', lat: '37.5', lng: '127' },
      { id: 'zero', lat: 0, lng: 0 },
      { id: 'null', lat: null, lng: null },
      { id: 'missing', lng: 127 },
      { id: 'blank', lat: ' ', lng: '' },
      { id: 'nan', lat: 'oops', lng: 127 },
      { id: 'latitude', lat: 91, lng: 127 },
      { id: 'longitude', lat: 37, lng: -181 },
    ] }
    const catalog = await getCatalog()
    expect(catalog.theaters.map((theater) => theater.id)).toEqual(['valid', 'zero'])
  })
  it('안전 상한에 닿으면 불완전한 결과를 정상 응답으로 내보내지 않는다', async () => {
    mocks.tables = { movies: Array.from({ length: 20001 }, (_, i) => ({ id: String(i), title: '영화' })) }
    await expect(getCatalog()).rejects.toThrow('CATALOG_TRUNCATION')
  })

  it('정확히 안전 상한만큼 있는 완전한 결과는 허용한다', async () => {
    mocks.tables = { movies: Array.from({ length: 20000 }, (_, i) => ({ id: String(i), title: '영화' })) }
    const catalog = await getCatalog()
    expect(catalog.movies).toHaveLength(20000)
  })

})
