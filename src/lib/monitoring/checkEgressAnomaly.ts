const SUPABASE_PROJECT_REF = 'pkmgloiixwvhitqpcfyc'
const MANAGEMENT_API_BASE = 'https://api.supabase.com/v1'

/**
 * 경로별 24시간 요청 수 상한. 2026-08-09 스파이크(movies 5만건/일)를 훨씬 밑돌게 잡는다.
 * 2026-12-26 실측 정상치가 showtimes GET 7,460회라 5,000에서 10,000으로 올렸다.
 */
const PATH_REQUEST_THRESHOLD = 10000

interface PathCount {
  path: string
  method: string
  cnt: number
}

/** Management API logs 엔드포인트가 받는 최대 구간(24시간). 분 단위 반올림으로 넘치지 않게 1분 여유를 둔다. */
const MAX_WINDOW_MS = 24 * 60 * 60 * 1000 - 60 * 1000

/** 최근 `windowHours` 시간 동안 REST 경로별 요청 수를 집계한다. */
async function fetchPathCounts(accessToken: string, windowHours: number): Promise<PathCount[]> {
  const end = new Date()
  const start = new Date(end.getTime() - Math.min(windowHours * 60 * 60 * 1000, MAX_WINDOW_MS))

  // logs.all(BigQuery 문법, 소스별 테이블)은 2026-09-23에 없어졌다(410).
  // 새 logs 엔드포인트는 ClickHouse 문법이고, 모든 소스가 logs 테이블 하나에 있다.
  // 기간은 iso_timestamp_start/end로만 거른다.
  const sql = `select log_attributes['request.path'] as path, log_attributes['request.method'] as method, count() as cnt
from logs
where source = 'edge_logs'
and path like '/rest/v1/%'
group by path, method
order by cnt desc
limit 20`

  const url = `${MANAGEMENT_API_BASE}/projects/${SUPABASE_PROJECT_REF}/analytics/endpoints/logs`
    + `?sql=${encodeURIComponent(sql)}`
    + `&iso_timestamp_start=${encodeURIComponent(start.toISOString())}`
    + `&iso_timestamp_end=${encodeURIComponent(end.toISOString())}`

  const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } })
  if (!res.ok) throw new Error(`Supabase Management API 요청 실패: ${res.status} ${await res.text().catch(() => '')}`)

  const body = await res.json() as {
    result: Array<{ path: string; method: string; cnt: number | string }> | null
    error: string | { message?: string } | null
  }
  if (body.error) {
    const message = typeof body.error === 'string' ? body.error : (body.error.message ?? JSON.stringify(body.error))
    throw new Error(`Supabase 로그 쿼리 실패: ${message}`)
  }
  return (body.result ?? []).map((row) => ({ path: row.path, method: row.method, cnt: Number(row.cnt) }))
}

export interface EgressAnomalyResult {
  windowHours: number
  checkedAt: string
  anomalies: PathCount[]
  topPaths: PathCount[]
}

/**
 * 최근 windowHours 동안 REST 경로별 요청 수를 훑어 비정상 스파이크를 찾는다.
 * 2026-08-09 movies 5만건/일 스파이크(원인 미확정) 재발 감지용 — /docs/RUNBOOK-crawler.md 참고.
 */
export async function checkEgressAnomaly(windowHours = 3): Promise<EgressAnomalyResult> {
  const accessToken = process.env.SUPABASE_ACCESS_TOKEN
  if (!accessToken) throw new Error('SUPABASE_ACCESS_TOKEN 환경 변수가 설정되지 않았습니다.')

  const topPaths = await fetchPathCounts(accessToken, windowHours)
  const anomalies = topPaths.filter((p) => p.cnt >= PATH_REQUEST_THRESHOLD)

  return {
    windowHours,
    checkedAt: new Date().toISOString(),
    anomalies,
    topPaths: topPaths.slice(0, 5),
  }
}
