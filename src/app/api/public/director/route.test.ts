import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ maybeSingle: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdminClient: () => ({ from: () => ({ select: () => ({ eq: () => db }) }) }),
}))
import { GET } from './route'
const request = () => new Request('https://example.test/api/public/director?name=홍길동')

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.restoreAllMocks() })

describe('감독 조회 실패와 부재의 구분', () => {
  it('일시적 DB 오류를 빈 결과로 캐시하지 않는다', async () => {
    db.maybeSingle.mockResolvedValue({ data: null, error: { message: 'connection failed' } })
    const response = await GET(request())
    expect(response.status).toBe(503)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.text()).not.toContain('connection failed')
  })
  it('실제로 없는 감독은 기존의 null 응답을 유지한다', async () => {
    db.maybeSingle.mockResolvedValue({ data: null, error: null })
    const response = await GET(request())
    expect(response.status).toBe(200)
    expect(await response.json()).toBeNull()
    expect(response.headers.get('cache-control')).toContain('s-maxage=1800')
  })
  it('정상 감독 정보를 반환한다', async () => {
    db.maybeSingle.mockResolvedValue({ data: { name: '홍길동', bio: '소개' }, error: null })
    const response = await GET(request())
    expect(await response.json()).toMatchObject({ name: '홍길동', bio: '소개' })
  })
})
