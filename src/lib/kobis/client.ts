// KOBIS(영화진흥위원회 영화관입장권통합전산망) OpenAPI 공통 — 주소·기본 fetch·오류 응답 판별
// 박스오피스 추이(getBoxOfficeTrend)와 영화 검색 fallback(searchMovie)이 같이 쓴다.

export const KOBIS_BASE = 'https://www.kobis.or.kr/kobisopenapi/webservice/rest'

/** 요청 하나를 이 시간 안에서 자른다 — 크롤·자동 매칭이 KOBIS 지연에 묶이지 않게 */
export const KOBIS_TIMEOUT_MS = 8000

export async function defaultKobisFetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(KOBIS_TIMEOUT_MS) })
  if (!res.ok) throw new Error(`KOBIS API ${res.status}`)
  return res.json()
}

export interface KobisFault {
  errorCode?: string
  message?: string
}

/**
 * KOBIS는 키 오류(320010 등)도 HTTP 200에 `{ faultInfo: { errorCode, message } }`로 돌려준다.
 * 상태 코드만 보면 성공으로 잡히니 본문에서 따로 읽는다.
 */
export function readKobisFault(json: unknown): KobisFault | undefined {
  if (!json || typeof json !== 'object') return undefined
  const record = json as Record<string, unknown>
  const fault = record.faultInfo ?? record.faultResult
  if (!fault || typeof fault !== 'object') return undefined
  const { errorCode, message } = fault as Record<string, unknown>
  return {
    errorCode: errorCode == null ? undefined : String(errorCode),
    message: message == null ? undefined : String(message),
  }
}
