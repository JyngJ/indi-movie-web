import { SHOWTIME_API_CACHE } from '@/lib/http/cachePolicy'
import { loadShowtimesWindow } from '@/lib/showtimes/loadShowtimesWindow'
import { compactShowtimesWindow } from '@/lib/showtimes/windowPayload'

export const dynamic = 'force-dynamic'

/**
 * /api/public/showtimes-window와 같은 조회를 압축 형식으로 돌려준다 — 영화·극장을 id별로 한 번씩만
 * 싣는다(lib/showtimes/windowPayload.ts). 주소를 새로 둔 이유: 같은 주소에서 형식을 바꾸면
 * CDN에 남은 옛 응답(30분 + stale 3시간)을 새 JS가 받아 화면이 빈다.
 */
export async function GET(request: Request) {
  const result = await loadShowtimesWindow(request)
  if (result instanceof Response) return result
  return Response.json(compactShowtimesWindow(result), {
    headers: {
      'Cache-Control': SHOWTIME_API_CACHE,
    },
  })
}
