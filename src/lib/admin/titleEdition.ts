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
//   2026-12-19 후속: 검색어만으론 부족했다. 그다음 크롤에서 KMDb 대신 KOBIS로 등록돼 kmdb_id가 비었다 —
//   아래 "제목 문장부호로 동명 후보 좁히기" 참고.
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

// ================================
// 제목 문장부호로 동명 후보 좁히기 (순수 함수)
// ================================
//
// 2026-12-13 「베헤모스!」(2026, 토니 길로이, KMDb F/69203)가 KMDb로 들어오지 못하고 KOBIS로만 등록돼
// kmdb_id·포스터·줄거리가 비었다. 대조 정규화(normalizeMatchText)가 느낌표를 지우므로
// KMDb의 2015년 다큐 「베헤모스」(B/07272)와 같은 제목으로 묶여 동명 2편이 되고,
// 회차에 연도가 없으면(release_year null) 둘을 가리지 못해 보류됐다.
//
// 극장이 원제의 느낌표를 빼먹는 일은 흔해도, 느낌표 없는 영화에 느낌표를 붙여 내보내지는 않는다.
// 그래서 한쪽 방향만 쓴다: 회차 제목에 느낌표·물음표가 있고 동명 후보 중 문장부호까지 같은 게
// 딱 한 편이면 그 한 편으로 좁힌다. 회차 제목에 문장부호가 없으면 아무것도 좁히지 않는다
// (그 경우 「베헤모스」 회차가 2015년 다큐인지 2026년 영화인지는 상영 시간·연도 판정 몫이다).

const DISTINGUISHING_PUNCTUATION = /[!?]/

/** 대조 키 — 공백·대소문자·전각만 흡수하고 문장부호는 남긴다 */
function punctuatedTitleKey(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
}

/** 제목에 동명 영화를 가르는 문장부호(! ?)가 있는가 — 전각(！？)도 포함 */
export function hasDistinguishingPunctuation(title: string | undefined): title is string {
  return Boolean(title && DISTINGUISHING_PUNCTUATION.test(title.normalize('NFKC')))
}

/**
 * 문장부호까지 같은 후보가 딱 한 편이면 그 한 편만, 아니면 받은 그대로 돌려준다.
 * punctuatedTitle에 ! ?가 없으면 언제나 그대로다.
 */
export function narrowByPunctuatedTitle<T extends { title: string; originalTitle?: string | null }>(
  punctuatedTitle: string | undefined,
  matches: T[],
): T[] {
  if (matches.length < 2 || !hasDistinguishingPunctuation(punctuatedTitle)) return matches
  const strict = matches.filter((movie) => matchesPunctuatedTitle(punctuatedTitle, movie))
  return strict.length === 1 ? strict : matches
}

/** 문장부호까지 같은 제목인가 — 공백·대소문자·전각만 흡수한다 */
export function matchesPunctuatedTitle(
  punctuatedTitle: string,
  movie: { title: string; originalTitle?: string | null },
): boolean {
  const key = punctuatedTitleKey(punctuatedTitle)
  return punctuatedTitleKey(movie.title) === key ||
    (movie.originalTitle ? punctuatedTitleKey(movie.originalTitle) === key : false)
}

/** 회차 제목 후보 중 문장부호로 동명을 가를 수 있는 첫 제목 — 없으면 undefined */
export function firstPunctuatedTitle(titles: readonly string[]): string | undefined {
  return titles.find((title) => hasDistinguishingPunctuation(title))
}
