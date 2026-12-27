import { createHash } from 'node:crypto'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { toKstIsoDate } from '@/lib/date'

/**
 * 크롤 전후로 "사이트에 보이는 상영표"가 바뀌었는지 판정하는 지문.
 *
 * 크롤이 끝날 때마다 /api/revalidate로 상영 캐시 태그를 전부 비우면, 바뀐 게 없어도 방문마다
 * 페이지를 다시 그린다. 그래서 캐시 수명을 길게(24시간) 두고, 지난번에 캐시를 비웠을 때의 지문과
 * 지금 지문이 다를 때만 비운다(지난 지문은 크롤러 기기의 로컬 파일, scripts/crawl-showtimes.ts).
 *
 * 지문에 넣는 것: 오늘(KST)부터의 활성 회차의 id·극장·영화·날짜·시각.
 * 잔여석은 넣지 않는다 — 화면이 /api/public/*(30분 캐시)로 따로 받고, crawl:seats가 3시간마다
 * 바꿔서 넣으면 매번 달라진다. 날짜가 바뀌면 어제 회차가 구간에서 빠지므로 지문도 달라진다
 * — 오늘 날짜도 지문에 넣는다. 그래서 자정 뒤 첫 크롤은 늘 캐시를 비운다(날짜 없는 캐시의 어제 구간을 지운다).
 */
export interface FingerprintRow {
  id: string
  theater_id: string
  movie_id: string | null
  show_date: string
  show_time: string
}

export function fingerprintShowtimes(today: string, rows: FingerprintRow[]): string {
  const lines = rows
    .map((r) => `${r.id}|${r.theater_id}|${r.movie_id ?? ''}|${r.show_date}|${r.show_time}`)
    .sort()
  return createHash('sha256').update(`${today}\n${lines.join('\n')}`).digest('hex')
}

const PAGE = 1000

/** 오늘(KST)부터의 활성 회차를 읽어 지문을 만든다. 실패하면 null — 호출부는 "바뀜"으로 보고 캐시를 비운다. */
export async function loadShowtimeFingerprint(now = new Date()): Promise<string | null> {
  const today = toKstIsoDate(now)
  const supabase = createSupabaseAdminClient()
  const rows: FingerprintRow[] = []
  try {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from('showtimes')
        .select('id, theater_id, movie_id, show_date, show_time')
        .eq('is_active', true)
        .gte('show_date', today)
        .order('id', { ascending: true })
        .range(from, from + PAGE - 1)
      if (error) throw error
      rows.push(...((data ?? []) as FingerprintRow[]))
      if (!data || data.length < PAGE) break
    }
  } catch (e) {
    console.warn(`상영표 지문 계산 실패: ${e instanceof Error ? e.message : String(e)}`)
    return null
  }
  return fingerprintShowtimes(today, rows)
}

/** 지난 지문이 없거나 지금 지문을 못 구했으면 바뀐 것으로 본다 — 캐시를 비우지 못해 옛 시간표가 남는 쪽이 더 나쁘다. */
export function showtimesChanged(previous: string | null, current: string | null): boolean {
  return previous === null || current === null || previous !== current
}
