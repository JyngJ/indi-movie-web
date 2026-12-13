// ================================
// 상영 판본 꼬리표 · 검색어 문장부호 (순수 함수)
// ================================
//
// 2026-12-13 리포트 미매칭 상위가 이 둘이었다.
// - 「행잉록에서의 소풍: 디렉터스 컷」(23회차) · 「거짓말: 4K 무삭제 완전판」 · 「워킹 걸 (1988) (4K)」
//   — 극장이 판본·화질을 제목에 붙여 내보내 원제와 문자열이 달라진다.
// - 「베헤모스!」(28회차) — KMDb에 2026년 작으로 있는데도 못 잡았다. 대조 정규화(normalizeMatchText)는
//   느낌표를 이미 지우므로 남는 차이는 KMDb 검색어뿐이다. 검색 엔진이 `!`를 연산자로 읽는 것으로 보인다
//   (이 세션에서 KMDb에 접근하지 못해 직접 확인하지는 못했다 — 가설).
//
// 왜 안전한가: 여기서 만드는 건 "추가 후보 제목"뿐이다. 원래 제목이 언제나 먼저 시도되고,
// 떼어 낸 제목으로 찾은 영화도 기존과 같은 연도·상영 시간·동명 판정(pickMovieMatch,
// pickExternalMovieMatch)을 그대로 통과해야 붙는다. 판본이 달라 러닝타임이 바뀐 경우
// (예: 거짓말 무삭제판 112분 대 원본 95분)는 그 판정에서 걸러져 지금처럼 미매칭으로 남는다.

const EDITION_TOKEN = [
  '디렉터스\\s*컷',
  '디렉터즈\\s*컷',
  "director'?s\\s*cut",
  '감독판',
  '확장판',
  '무삭제\\s*완전판',
  '무삭제판?',
  '완전판',
  '리마스터(?:링)?(?:\\s*(?:판|버전))?',
  'remaster(?:ed)?',
  '4K',
  '재개봉',
  '재상영',
].join('|')

/** 판본 꼬리표 하나 이상이 공백으로 이어진 묶음 — "4K 무삭제 완전판", "4K 리마스터링" */
const EDITION_GROUP = `(?:${EDITION_TOKEN})(?:\\s+(?:${EDITION_TOKEN}))*`

const EDITION_SUFFIX_PATTERNS = [
  // "제목: 디렉터스 컷", "제목 - 4K 리마스터"
  new RegExp(`\\s*[:：\\-–—]\\s*${EDITION_GROUP}\\s*$`, 'i'),
  // "제목 (4K)", "제목 [디렉터스 컷]"
  new RegExp(`\\s*[(\\[]\\s*${EDITION_GROUP}\\s*[)\\]]\\s*$`, 'i'),
  // "제목 디렉터스 컷" — 구분자 없이 붙은 경우
  new RegExp(`\\s+${EDITION_GROUP}\\s*$`, 'i'),
]

/**
 * 제목 끝의 판본·화질 꼬리표를 뗀다. 꼬리표만 남는 제목(예: "4K")은 그대로 둔다.
 * "워킹 걸 (1988) (4K)" → "워킹 걸 (1988)", "행잉록에서의 소풍: 디렉터스 컷" → "행잉록에서의 소풍"
 */
export function stripEditionSuffix(title: string): string {
  let next = title.trim()
  for (let i = 0; i < 3; i++) {
    const stripped = EDITION_SUFFIX_PATTERNS.reduce((value, pattern) => value.replace(pattern, ''), next).trim()
    if (!stripped || stripped === next) break
    next = stripped
  }
  return next
}

/**
 * 외부 검색(KMDb)에 넣을 검색어 — 제목 끝의 느낌표·물음표·물결만 뗀다.
 * 제목 대조는 원래 정규화로 하므로 결과를 고르는 기준은 바뀌지 않는다.
 * "베헤모스!" → "베헤모스". 문장부호만 있는 제목은 그대로 둔다.
 */
export function stripTrailingPunctuation(title: string): string {
  const stripped = title.trim().replace(/[\s!?！？~〜]+$/u, '').trim()
  return stripped || title.trim()
}
