// ================================
// 상영 없는 영화 상세 — "지금 볼 수 있는 비슷한 영화" 고르기 (순수 함수)
// ================================

export interface SimilarCandidate {
  id: string
  title: string
  year: number | null
  director: string[]
  nation: string | null
  genre: string[]
  posterUrl: string | null
  /** 관람 등급(movie_details.certification) — 아동용 판별에 쓴다. 모르면 비워 둔다 */
  certification?: string | null
  /** 지금 상영 중인 극장 수 — 넓게 걸린 흥행작을 조금 뒤로 민다. 모르면 비워 둔다 */
  theaterCount?: number
}

export interface SimilarTarget {
  id: string
  director: string[]
  nation?: string | null
  year?: number | null
  genre: string[]
  certification?: string | null
}

/** 카드 아래 한 줄로 보여 줄 이유 — 가장 센 근거 하나 */
export type SimilarReason =
  | { kind: 'director' }
  /** 겹친 장르 — 무거운(드문) 순, 최대 2개 */
  | { kind: 'genre'; names: string[] }

export interface SimilarPick extends Omit<SimilarCandidate, 'genre' | 'certification' | 'theaterCount'> {
  reason: SimilarReason
  score: number
}

/* 점수 — 감독 > 장르. 국가·연도는 장르가 겹칠 때만 순서를 가르는 보조 값이다.
   국가 단독 기준은 뺐다(2026-10): 독립영화 대다수가 한국 영화라 "연도 비슷한 한국 영화"가 돼
   액션 스릴러에 휴먼 드라마가 붙었다.
   출연진은 쓰지 않는다 — movie_details.cast_members가 2026-10 기준 1,799편 모두 비어 있다.
   KMDb 배우 정보를 채우면 감독 다음 기준으로 넣을 만하다.

   2027-01 손본 것 — 「2001 스페이스 오디세이」(SF·어드벤처·드라마) 옆에 뽀로로 극장판(어드벤처 하나)·
   미스터리 택배(어드벤처·가족)가 붙고 어벤져스가 맨 앞에 섰다.
   · 장르 가중치 상한(MAX_GENRE_WEIGHT): 상영작 204편 중 8편뿐인 "어드벤처"가 ln(204/8)=3.2점이라
     드문 장르 하나만 겹쳐도 SF 영화와 맞먹었다. 드문 장르끼리는 같은 값으로 묶는다.
   · 아동용(전체관람가 + 애니메이션·가족·어드벤처·판타지·뮤직)은 보는 영화가 아동용일 때만 고른다.
     KMDb 장르에 "애니메이션"이 빠진 극장판 애니가 있어 장르만으로는 못 거른다.
   · 넓게 걸린 흥행작(WIDE_RELEASE_THEATERS곳 이상)은 점수를 깎는다 — 누구나 아는 영화라 추천 가치가 낮고
     여러 페이지에 같은 영화가 반복된다.
   · 연도는 ±5년 0.3점에서 가까울수록 크게(ERA_SPAN년에 걸쳐 0까지) 바꿨다 — 2026 스릴러 옆에
     1969·1970 고전 스릴러가 먼저 서던 것.
   · 같은 장르를 다르게 적은 표기(코메디/코미디 등)를 하나로 묶는다. */
const W_DIRECTOR = 10
const W_NATION = 0.3
const W_ERA = 1
const ERA_SPAN = 25
/** 장르만으로 뽑히려면 넘어야 하는 점수 — "드라마" 하나(흔한 장르)로는 못 넘고, 드문 장르 하나나 흔한 장르 둘은 넘는다 */
const MIN_GENRE_SCORE = 0.9
/** 후보에만 있는 장르 감점 비율 — "액션" 하나 겹친 어린이 애니메이션(액션·애니메이션·가족)이
    액션 스릴러 옆에 붙던 것을 막는다. 겹친 장르 점수에서 후보 쪽 남는 장르 점수의 이만큼을 뺀다 */
const EXTRA_GENRE_PENALTY = 0.5
/** 겹친 장르 하나의 최대 점수 — 드문 장르 하나가 점수를 독차지하지 않게 한다 */
const MAX_GENRE_WEIGHT = 2.5
/** 감점에 쓰는 남는 장르 하나의 최대 점수 — "실험"처럼 아주 드문 장르 하나 때문에 통째로 빠지지 않게 한다 */
const MAX_EXTRA_WEIGHT = 1.5
const WIDE_RELEASE_THEATERS = 30
const W_WIDE_RELEASE = 2
const KIDS_CERTIFICATION = '전체관람가'
const KIDS_GENRES = new Set(['애니메이션', '가족', '어드벤처', '판타지', '뮤직'])
const TARGET_KIDS_GENRES = new Set(['애니메이션', '가족'])

const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase()
/** KMDb·KOBIS가 같은 장르를 다르게 적는다 — 묶지 않으면 서로 안 겹치고 편수도 갈라져 가중치가 틀어진다 */
const GENRE_ALIASES: Record<string, string> = {
  '코메디': '코미디',
  '멜로·로맨스': '멜로/로맨스',
  '공포(호러)': '공포',
  '서부극(웨스턴)': '서부',
}
export const normGenre = (g: string) => { const k = norm(g); return GENRE_ALIASES[k] ?? k }
/** "한국, 프랑스"처럼 공동 제작이면 나라가 여러 개 — src/lib/nations.ts와 같은 구분자 */
const nations = (s: string | null | undefined) => new Set((s ?? '').split(/[,，/·]+/).map(norm).filter(Boolean))

/**
 * 장르 가중치 = ln(전체 편수 / 그 장르 편수). 상영작 대부분이 "드라마"라 드라마 겹침은 거의 0점,
 * "스릴러"·"애니메이션"처럼 드문 장르 겹침은 높게 친다.
 */
export function genreWeights(pool: readonly { genre: string[] }[]): Map<string, number> {
  const df = new Map<string, number>()
  for (const m of pool) for (const g of new Set(m.genre.map(normGenre))) df.set(g, (df.get(g) ?? 0) + 1)
  const n = Math.max(pool.length, 1)
  return new Map([...df].map(([g, c]) => [g, Math.min(Math.log(n / c), MAX_GENRE_WEIGHT)]))
}

/** 아동용 — 전체관람가이면서 어린이 영화에 흔한 장르가 붙었거나 장르가 비어 있다 */
export function isKidsMovie(m: { certification?: string | null; genre: readonly string[] }): boolean {
  if (norm(m.certification ?? '') !== KIDS_CERTIFICATION) return false
  return m.genre.length === 0 || m.genre.some((g) => KIDS_GENRES.has(normGenre(g)))
}

/**
 * 지금 상영 중인 영화 중 비슷한 것을 점수 순으로 고른다.
 * 감독이 같거나 장르 점수가 MIN_GENRE_SCORE를 넘어야 후보가 된다 — 관계없는 영화로
 * 칸을 채우지 않는다. 모든 페이지에 같은 목록이 붙으면 페이지끼리 내용이 겹쳐 색인 품질 판정
 * (2026-10 애드센스 "가치 없는 콘텐츠" 거절)을 오히려 해친다.
 */
export function pickSimilarNowShowing(
  movie: SimilarTarget,
  pool: readonly SimilarCandidate[],
  limit = 6,
): SimilarPick[] {
  const weights = genreWeights(pool)
  const directors = new Set(movie.director.map(norm).filter(Boolean))
  const genres = new Set(movie.genre.map(normGenre).filter(Boolean))
  const ownNations = nations(movie.nation)
  /* 등급을 모르는 아동용 영화도 있어 애니메이션·가족 장르면 아동용으로 본다 */
  const kidsTarget = isKidsMovie(movie) || movie.genre.some((g) => TARGET_KIDS_GENRES.has(normGenre(g)))
  const weightOf = (g: string) => weights.get(normGenre(g)) ?? 0

  const picks: SimilarPick[] = []
  for (const m of pool) {
    if (m.id === movie.id) continue

    const sameDirector = m.director.some((d) => directors.has(norm(d)))
    if (!sameDirector && !kidsTarget && isKidsMovie(m)) continue

    const sharedGenres = m.genre
      .filter((g) => genres.has(normGenre(g)))
      .sort((a, b) => weightOf(b) - weightOf(a))
    const extraGenres = m.genre.filter((g) => !genres.has(normGenre(g)))
    const sharedScore = sharedGenres.reduce((s, g) => s + weightOf(g), 0)
    const genreScore = sharedScore > 0
      ? sharedScore - EXTRA_GENRE_PENALTY * extraGenres.reduce((s, g) => s + Math.min(weightOf(g), MAX_EXTRA_WEIGHT), 0)
      : 0
    const widePenalty = !sameDirector && (m.theaterCount ?? 0) >= WIDE_RELEASE_THEATERS ? W_WIDE_RELEASE : 0

    if (!sameDirector && genreScore - widePenalty < MIN_GENRE_SCORE) continue

    const sameNation = [...nations(m.nation)].some((n) => ownNations.has(n))
    const era = movie.year != null && m.year != null ? Math.max(0, 1 - Math.abs(movie.year - m.year) / ERA_SPAN) : 0
    const score = (sameDirector ? W_DIRECTOR : 0)
      + genreScore
      - widePenalty
      + (genreScore > 0 && sameNation ? W_NATION : 0)
      + (genreScore > 0 ? W_ERA * era : 0)

    const reason: SimilarReason = sameDirector ? { kind: 'director' } : { kind: 'genre', names: sharedGenres.slice(0, 2) }

    const { genre: _genre, certification: _certification, theaterCount: _theaterCount, ...rest } = m
    picks.push({ ...rest, reason, score })
  }

  return picks
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'ko'))
    .slice(0, limit)
}

/** 카드 아래 한 줄 */
export function similarReasonLabel(reason: SimilarReason): string {
  switch (reason.kind) {
    case 'director': return '같은 감독'
    case 'genre': return reason.names.join('·')
  }
}
