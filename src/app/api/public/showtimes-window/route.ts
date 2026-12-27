import { SHOWTIME_API_CACHE } from '@/lib/http/cachePolicy'
import { loadShowtimesWindow } from '@/lib/showtimes/loadShowtimesWindow'

export const dynamic = 'force-dynamic'

/**
 * 기간 내 활성 상영 시간표 + 영화/극장 조인 결과.
 * 여러 클라이언트 훅(심야/매진임박/지도/큐레이션 오늘회차)이 공유하는 단일 서버 라우트 —
 * 브라우저가 Supabase REST를 직접 조인 호출하던 걸 여기로 모아 CDN 캐시로 egress를 줄인다.
 *
 * 2026-12부터 클라이언트는 압축 형식(./compact)을 쓴다. 이 펼친 형식은 배포 직전에 열린 탭과
 * CDN에 남은 옛 JS가 계속 부를 수 있어 남겨 둔다 — 호출이 0이 되면 지운다.
 */
export async function GET(request: Request) {
  const result = await loadShowtimesWindow(request)
  if (result instanceof Response) return result
  return Response.json(result, {
    headers: {
      'Cache-Control': SHOWTIME_API_CACHE,
    },
  })
}
