import { afterEach, describe, expect, it, vi } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
const mocks = vi.hoisted(() => ({ options: {} as { queryKey: string[]; queryFn: () => Promise<unknown> } }))
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...await importOriginal<typeof import('@tanstack/react-query')>(),
  useQuery: (options: typeof mocks.options) => { mocks.options = options },
}))
import { useDirectorProfile } from './queries'

afterEach(() => { vi.unstubAllGlobals() })
describe('감독 프로필 클라이언트 캐시', () => {
  it('HTTP 실패를 정상 null로 저장하지 않아 다음 요청에서 복구한다', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockResolvedValueOnce(Response.json({ name: '홍길동' }))
    vi.stubGlobal('fetch', fetch)
    useDirectorProfile('홍길동')
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: 0 } } })
    try {
      await expect(client.fetchQuery(mocks.options)).rejects.toThrow('감독 정보를 불러오지 못했어요')
      await expect(client.fetchQuery(mocks.options)).resolves.toEqual({ name: '홍길동' })
      expect(fetch).toHaveBeenCalledTimes(2)
    } finally { client.clear() }
  })
})
