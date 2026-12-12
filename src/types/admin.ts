import type { ShowtimeFormat, ShowtimeLanguage } from './api'

export type AdminShowtimeStatus = 'draft' | 'needs_review' | 'approved' | 'rejected'
export type CrawlRunStatus = 'idle' | 'running' | 'completed' | 'failed'
export type CrawlInputKind = 'fixture' | 'url' | 'html' | 'csv'

export type EventType = 'gv' | 'talk' | 'overnight' | 'special' | 'masterclass'
export type EventSourceHealth = 'healthy' | 'degraded' | 'broken'
export type EventSourceCadence = 'manual' | 'daily' | 'twice_daily'

export interface AdminEventSource {
  id: string
  theaterId: string
  theaterName: string
  matchedTheaterId?: string
  homepageUrl?: string
  listingUrl: string
  parser: 'kofaCinemathequeEvents' | 'deosupEvents' | 'cinecubeEvents' | 'indispaceEvents' | 'laikaCinemaEvents' | 'emuBoard' | 'artnineEvents' | 'dtryxGvEvents' | 'seoulArtEvents'
  enabled: boolean
  cadence: EventSourceCadence
  health: EventSourceHealth
  notes?: string
  lastCrawledAt?: string
}

export interface CrawledEventCandidate {
  id: string
  sourceId: string
  theaterId: string
  theaterName: string
  eventType: EventType
  title: string
  movieTitle?: string
  eventDate: string
  eventTime?: string
  endTime?: string
  guests: string[]
  description?: string
  bookingUrl?: string
  sourceUrl?: string
  rawText: string
  confidence: number
  warnings: string[]
  status: AdminShowtimeStatus
  fingerprint: string
  matchedTheaterId?: string
  matchedMovieId?: string
  approvedAt?: string
  approvedBy?: string
}

export interface TheaterEvent {
  id: string
  theaterId: string
  theaterName: string
  movieId?: string
  movieTitle?: string
  eventType: EventType
  title: string
  eventDate: string
  eventTime?: string
  endTime?: string
  guests: string[]
  description?: string
  bookingUrl?: string
  sourceUrl: string
  isActive: boolean
}

export interface AdminTheaterSource {
  id: string
  theaterId: string
  theaterName: string
  matchedTheaterId?: string
  homepageUrl: string
  listingUrl: string
  parser: 'jsonLdEvent' | 'tableText' | 'timelineCard' | 'dtryxReservationApi' | 'movieeTicketApi' | 'movielandProductOptions' | 'seoulArtTimetable' | 'csv' | 'selfHosted' | 'ocr' | 'tinyticketEventManager' | 'petitecine' | 'drfa' | 'screenshotOcr' | 'boardImageOcr' | 'kofaCinematheque' | 'cineQApi' | 'hdArtsCenter' | 'donggumcBoard'
  enabled: boolean
  cadence: 'manual' | 'daily' | 'twice_daily' | 'four_daily'
  lastCrawledAt?: string
  health: 'healthy' | 'degraded' | 'broken'
  notes?: string
}

export interface CrawledShowtimeCandidate {
  id: string
  sourceId: string
  theaterId: string
  theaterName: string
  movieTitle: string
  /** 상영관 카탈로그에 표시된 영화 개봉연도 (있는 경우) — 동명이인 영화 매칭 시 참고용 */
  releaseYear?: number
  screenName: string
  showDate: string
  showTime: string
  endTime?: string
  formatType: ShowtimeFormat
  language: ShowtimeLanguage
  seatTotal: number
  seatAvailable: number
  price: number
  bookingUrl?: string
  sourceUrl?: string
  rawText: string
  confidence: number
  warnings: string[]
  status: AdminShowtimeStatus
  fingerprint: string
  matchedTheaterId?: string
  matchedMovieId?: string
  approvedAt?: string
  approvedBy?: string
}

export interface CrawlRun {
  id: string
  sourceId: string
  sourceName: string
  status: CrawlRunStatus
  inputKind: CrawlInputKind
  startedAt: string
  finishedAt?: string
  candidates: CrawledShowtimeCandidate[]
  createdCount: number
  updatedCount: number
  warningCount: number
  error?: string
  /** 파싱 성공했지만 후보 0건 — 사이트 구조 변경으로 파서가 깨졌을 가능성 경고 */
  structureWarning?: string
  /** 파서 고장이 아닌 0건·실패의 이유(src/lib/crawl/crawlNotice.ts). 문구는 error에 함께 남는다 */
  noticeKind?: CrawlNoticeKind
}

/** 예매처에 극장은 있지만 열린 회차가 없음 / 출처 사이트 자체 장애 */
export type CrawlNoticeKind = 'no-open-sessions' | 'source-site-error'

export interface ShowtimeApprovalPayload {
  ids: string[]
  status: AdminShowtimeStatus
}

export interface ShowtimeSeatUpdateInput {
  id: string
  seatAvailable: number
  seatTotal: number
}

export interface ShowtimeApprovalResult {
  approved: Array<{
    candidateId: string
    showtimeId?: string
  }>
  failed: Array<{
    candidateId: string
    reason: string
  }>
}

export interface AdminMatchOption {
  id: string
  label: string
  description?: string
}

export interface AdminMatchOptions {
  theaters: AdminMatchOption[]
  movies: AdminMatchOption[]
}

export interface CandidateMatchPayload {
  candidateId: string
  matchedTheaterId?: string
  matchedMovieId?: string
}

export interface AdminMovieInput {
  id?: string
  title: string
  year: number
  originalTitle?: string
  genre?: string[]
  director?: string[]
  nation?: string
  kmdbId?: string
  kmdbMovieSeq?: string
  posterUrl?: string
  synopsis?: string
  runtimeMinutes?: number
  certification?: string
}

export interface AdminMovie {
  id: string
  title: string
  year: number
  originalTitle?: string
  genre: string[]
  director: string[]
  nation?: string
  kmdbId?: string
  kmdbMovieSeq?: string
  posterUrl?: string
  synopsis?: string
  runtimeMinutes?: number
  certification?: string
}

export interface AdminExternalMovie {
  provider: 'kmdb' | 'local' | 'cine21' | 'kobis'
  externalId: string
  movieId: string
  movieSeq: string
  /** 로컬 DB에 이미 존재하는 경우 DB ID */
  localId?: string
  title: string
  originalTitle?: string
  year: number
  openDate?: string
  genre: string[]
  director: string[]
  nation?: string
  posterUrl?: string
  stillUrl?: string
  synopsis?: string
  runtimeMinutes?: number
  certification?: string
}

export interface AdminTheater {
  id: string
  name: string
  lat: number
  lng: number
  address: string
  city: string
  phone?: string
  website?: string
  instagramUrl?: string
  screenCount: number
  seatCount?: number
}

export interface AdminTheaterInput {
  id?: string
  name: string
  lat: number
  lng: number
  address: string
  city: string
  phone?: string
  website?: string
  instagramUrl?: string
  screenCount?: number
  seatCount?: number
}

export interface AdminServiceShowtime {
  id: string
  theaterId: string
  theaterName: string
  movieId: string
  movieTitle: string
  screenName: string
  showDate: string
  showTime: string
  endTime?: string
  formatType: ShowtimeFormat
  language: ShowtimeLanguage
  seatAvailable: number
  seatTotal: number
  price: number
  bookingUrl?: string
  isActive: boolean
}

export interface AdminShowtimeInput {
  id: string
  theaterId: string
  movieId: string
  screenName: string
  showDate: string
  showTime: string
  endTime?: string
  formatType: ShowtimeFormat
  language: ShowtimeLanguage
  seatAvailable: number
  seatTotal: number
  price: number
  bookingUrl?: string
  isActive: boolean
}

export interface AutoMatchCategorySummary {
  screenings: number
  uniqueTitles: number
}

/** 미매칭 제목 하나 — 무엇을 못 찾았는지와 걸린 극장 */
export interface UnmatchedTitleSummary {
  title: string
  screenings: number
  theaterNames: string[]
  missing: 'movie' | 'theater' | 'both'
}

export interface AutoMatchSummary {
  autoApproved: AutoMatchCategorySummary
  matchedNeedsReview: AutoMatchCategorySummary
  unmatched: AutoMatchCategorySummary
  writeFailed: AutoMatchCategorySummary
  uniqueMovieTitles: number
  /** 미매칭 회차가 많은 제목 순(최대 5편) — Discord 보고에서 원인을 바로 보이게 */
  topUnmatched: UnmatchedTitleSummary[]
}

export interface CandidateAutoMatchResult extends AutoMatchSummary {
  updated: CrawledShowtimeCandidate[]
}

export interface CrawlRequestPayload {
  sourceId: string
  inputKind: CrawlInputKind
  url?: string
  content?: string
}

export interface AdminTheaterSourceInput {
  theaterName: string
  matchedTheaterId?: string
  homepageUrl: string
  listingUrl: string
  parser: AdminTheaterSource['parser']
  cadence: AdminTheaterSource['cadence']
  notes?: string
}
