'use client'

import Link from 'next/link'
import { useState, useEffect, useMemo, useRef } from 'react'
import { DetailBottomAd } from '@/components/ads/DetailBottomAd'
import { createPortal } from 'react-dom'
import { useProgressRouter } from '@/hooks/useProgressRouter'
import { Chip, Avatar, IconButton, Button, Icon, Divider, EmptyState, Skeleton, ShowtimeCellSkeleton } from '@/components/primitives'
import { DetailDateTabs } from '@/components/domain/DetailDateTabs'
import { addDaysIso, toKstIsoDate } from '@/lib/date'
import { DetailTopBar } from '@/components/navigation/DetailTopBar'
import { DetailKeyPanel } from '@/components/navigation/DetailKeyPanel'
import { FavoriteActionRow } from '@/components/domain/favorites/FavoriteActionRow'
import { FavoriteDirectorMark } from '@/components/domain/favorites/FavoriteDirectorMark'
import { ExpandableSynopsis } from '@/components/domain/movieDetail/ExpandableSynopsis'
import { ShowtimeCell } from '@/components/domain/ShowtimeCell'
import { getPrevPathname, getLastFilmsListPathname, GLOBAL_NAV_DESKTOP_WIDTH } from '@/components/navigation/GlobalNav'
import { isFilmsPath } from '@/lib/navigation/filmsPath'
import Image from 'next/image'
import { posterImageSource } from '@/lib/media/imageUrl'
import { useMovieTheaterShowtimes, useDirectorProfile } from '@/lib/supabase/queries'
import { useFavorites } from '@/hooks/useFavorites'
import type { MovieDetail, MovieTheaterEntry } from '@/lib/supabase/queries'
import { withFlagsRaw } from '@/lib/nations'
import type { Showtime } from '@/types/api'
import { RegionFilterWidget } from '@/components/domain/filterBar/RegionFilterWidget'
import { getStoredRegion, subscribeStoredRegion } from '@/lib/regionStorage'
import { getRegionFromAddress } from '@/lib/regions'
import { classifySessionIntent, trackEvent } from '@/lib/analytics/client'
import { recordRecentlyViewed } from '@/lib/curation/recentlyViewed'
import { cookieStorageAdapter } from '@/lib/adapters/cookieStorage'
import { shareAndTrack } from '@/lib/analytics/shareTracking'
import { BookingCtaButton, ShareScheduleButton, CloseRoundButton } from '@/components/domain/booking/BookingActions'
import { formatBookingDate } from '@/lib/booking/confirmation'
import { MapCtaButton } from '@/components/domain/movieDetail/MapCtaButton'
import { NoScreeningPanel } from '@/components/domain/movieDetail/NoScreeningPanel'
import type { SimilarPick } from '@/lib/catalog/similarNowShowing'
import type { PastScreeningView } from '@/lib/catalog/pastScreenings'
import type { LaterScreening } from '@/lib/catalog/laterScreening'
import { initialScreeningDate } from '@/lib/catalog/initialScreeningDate'
import { isSoldOut } from '@/lib/catalog/seatAvailability'

function useIsDesktop() {
  const [v, setV] = useState(false)
  useEffect(() => {
    const m = window.matchMedia('(min-width: 1024px)')   // DetailShell(1024)과 기준 통일
    const fn = () => setV(m.matches); fn()
    m.addEventListener('change', fn); return () => m.removeEventListener('change', fn)
  }, [])
  return v
}

/* ── 날짜 유틸 ─────────────────────────────────────────────────── */
function getDateRange(days = 7): string[] {
  // KST 고정: 서버는 UTC로 돌아 로컬 날짜를 쓰면 자정~오전 9시(KST) 사이 SSR HTML과
  // 클라이언트 날짜가 하루 어긋나 hydration mismatch가 난다
  const todayKst = toKstIsoDate(new Date())
  return Array.from({ length: days }, (_, i) => addDaysIso(todayKst, i))
}
function formatDateTab(dateStr: string) {
  const DOW = ['일', '월', '화', '수', '목', '금', '토']
  const d = new Date(dateStr + 'T00:00:00'); const dow = d.getDay()
  return { day: DOW[dow], date: d.getDate(), isHoliday: dow === 0 }
}

/* ── 아이콘 ─────────────────────────────────────────────────────── */
/* ── ShowtimeChip ──────────────────────────────────────────────── */
function ShowtimeChip({ st, selected, onClick }: { st: Showtime; selected?: boolean; onClick?: () => void }) {
  const soldout = isSoldOut(st.seatAvailable, st.seatTotal)
  const low = !soldout && st.seatTotal > 0 && st.seatAvailable <= 20
  const seatColor = soldout ? 'var(--color-error)' : low ? 'var(--color-warning)' : 'var(--color-primary-base)'
  return (
    <div
      onClick={!soldout && onClick ? onClick : undefined}
      style={{
        padding: '12px 16px', borderRadius: 12, minWidth: 100,
        border: selected ? '2px solid var(--color-primary-base)' : '1px solid var(--color-border)',
        backgroundColor: selected ? 'var(--color-primary-subtle-l)' : 'var(--color-surface-raised)',
        opacity: soldout ? 0.5 : 1,
        cursor: !soldout && onClick ? 'pointer' : 'default',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
        <span style={{ fontSize: 16, fontWeight: 700, fontFeatureSettings: '"tnum"', color: 'var(--color-text-primary)' }}>{st.showTime.slice(0, 5)}</span>
        {st.endTime && <span style={{ fontSize: 10, color: 'var(--color-text-caption)', fontFeatureSettings: '"tnum"' }}>-{st.endTime.slice(0, 5)}</span>}
      </div>
      {st.seatTotal > 0 && (
        <div style={{ marginTop: 4, fontSize: 'var(--text-badge)', fontFeatureSettings: '"tnum"' }}>
          <span style={{ fontWeight: 600, color: seatColor }}>{st.seatAvailable}</span>
          <span style={{ color: 'var(--color-text-sub)' }}>/{st.seatTotal}석</span>
          {soldout && <span style={{ marginLeft: 4, fontSize: 10, color: 'var(--color-error)', fontWeight: 700 }}>매진</span>}
        </div>
      )}
    </div>
  )
}

/* ── DirectorChip (inline in hero) ────────────────────────────── */
/* 버튼이 아니라 링크다(2026-12) — 버튼이면 검색엔진이 영화 상세에서 감독 페이지로 가는 길을
   못 찾는다. 영화 상세 697곳에서 밖으로 나가는 링크가 /privacy 하나뿐이었다.
   진행 표시는 RouteProgressBar가 링크 클릭을 잡아 띄운다. */
function DirectorChip({ name, photoUrl, href }: { name: string; photoUrl?: string; href: string }) {
  return (
    <Link
      href={href}
      prefetch={false}
      className="chip-lift"
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 12px 8px 8px',
        borderRadius: 9999, border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface-card)',
        cursor: 'pointer', minHeight: 'auto', textDecoration: 'none',
      }}
    >
      <Avatar name={name} photoUrl={photoUrl} size={28} />
      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-primary)' }}>{name}</span>
      <FavoriteDirectorMark name={name} size={13} />
      <span style={{ fontSize: 'var(--text-badge)', color: 'var(--color-primary-base)', fontWeight: 500 }}>감독 →</span>
    </Link>
  )
}

function DirectorChipLoader({ name, href }: { name: string; href: string }) {
  const { data: profile } = useDirectorProfile(name)
  return <DirectorChip name={name} photoUrl={profile?.photoUrl} href={href} />
}

/* ── 메인 ────────────────────────────────────────────────────────── */
export function MovieDetailClient({ movie, initialShowtimes, initialSelection, screeningSummary, similarNowShowing = [], pastScreenings = null, laterScreening = null }: {
  movie: MovieDetail
  /** SSR에서 미리 읽은 시간표 — 첫 페인트에 회차가 바로 보이게 시드로 넣는다 */
  initialShowtimes?: MovieTheaterEntry[]
  /** 회차 공유 링크(/movie/[id]/s/[showtimeId])로 들어온 경우의 초기 선택 */
  initialSelection?: { date: string; theaterId: string; showtimeId: string }
  /** 서버가 만든 상영 요약 한 줄(buildMovieScreeningSummary) — 크롤러가 읽는 본문 문장 */
  screeningSummary?: string | null
  /** 예정된 상영이 없을 때 서버가 고른 "지금 상영 중인 비슷한 영화" */
  similarNowShowing?: SimilarPick[]
  /** 예정된 상영이 없을 때 서버가 만든 지난 상영 요약(screening_days) */
  pastScreenings?: PastScreeningView | null
  /** 2주 구간에 상영이 없을 때 서버가 찾은 그 뒤 첫 상영(날짜·극장) */
  laterScreening?: LaterScreening | null
}) {
  const router = useProgressRouter()
  const isDesktop = useIsDesktop()
  /* 극장 시트 경유(?theater=) — 서버가 이 쿼리를 읽으면 페이지가 매 요청 동적으로 굳는다.
     유입 기록과 뒤로가기 목적지에만 쓰이니 클라이언트에서 주소를 직접 읽는다.
     effect에서 담는다 — 첫 렌더에 읽으면 SSR 결과와 달라져 hydration이 어긋난다. */
  const [theaterId, setTheaterId] = useState<string | undefined>(undefined)
  useEffect(() => {
    setTheaterId(new URLSearchParams(window.location.search).get('theater') ?? undefined)
  }, [])
  /* 뒤로가기는 "이 흐름의 이전"으로 간다 — 브라우저 히스토리의 직전이 아니다.
     지도 탭을 거쳐 상영작 탭으로 들어온 경우 history.back()이 지도로 튀었다(2026-09-18).
     상영작에서 들어왔으면 상영작의 마지막 위치(피드 스크롤)로 돌아간다. */
  const handleBack = () => {
    const query = new URLSearchParams(window.location.search)
    /* 지도에서 온 진입은 지도로 — 큐레이션 시트·극장 시트 경유 */
    if (query.get('from') === 'curation') { router.push('/map'); return }
    if (theaterId) { router.push(`/map?theater=${encodeURIComponent(theaterId)}`); return }

    const prev = getPrevPathname()
    /* 직전이 상영작 흐름이면 history.back()이 그 위치(스크롤 포함)를 복원한다 */
    if (prev && isFilmsPath(prev) && window.history.length > 1) { router.back(); return }
    /* 아니면 상영작 목록의 마지막 위치로 — 없으면 목록 최상단.
       지도 탭을 들렀다 상영작 탭으로 돌아오면 탭이 이 상세를 복원하는데, 그때
       '마지막 상영작 위치'는 이 상세 자신이라 제자리걸음이었다(2026-09-18). */
    router.push(getLastFilmsListPathname() ?? '/')
  }

  const dates = useMemo(() => getDateRange(7), [])
  const [selectedDate, setSelectedDate] = useState(initialSelection?.date ?? dates[0])
  const initialDateResolvedRef = useRef(Boolean(initialSelection))
  // localStorage 초기화 금지 — hydration mismatch 방지 (effect에서 로드)
  const [regionId, setRegionId] = useState<string | null>(null)
  useEffect(() => { setRegionId(getStoredRegion()) }, [])
  // 다른 화면(지도 탭 등)의 지역 변경 동기
  useEffect(() => subscribeStoredRegion((id) => setRegionId(id)), [])
  const [selectedShowtimeId, setSelectedShowtimeId] = useState<string | null>(initialSelection?.showtimeId ?? null)
  const [selectedTheaterId, setSelectedTheaterId] = useState<string | null>(initialSelection?.theaterId ?? null)
  const [bookableOnly, setBookableOnly] = useState(false)
  // 공유 링크(?date=&theater=&showtime=)로 들어왔을 때, 날짜 변경 시 선택 초기화하는
  // 아래 effect가 복원 직후 곧바로 리셋해버리지 않도록 1회 억제한다.
  const suppressResetOnDateChangeRef = useRef(Boolean(initialSelection))

  const { data: theaterEntries = [], isLoading } = useMovieTheaterShowtimes(movie.id, initialShowtimes)
  /* 관심 극장 — 이름 옆 하트(표시 전용, 해제는 극장 상세에서) + 목록 앞 정렬 (2026-08-24) */
  const { isFavorite } = useFavorites()

  /* ── analytics ── 극장 시트 경유(?theater=)와 그 외 직접 진입을 나눠 기록한다 */
  useEffect(() => {
    const source = theaterId ? 'theater_sheet' : 'direct'
    trackEvent('movie detail viewed', {
      movie_id: movie.id,
      movie_title: movie.title,
      source,
      theater_id: theaterId,
    })
    classifySessionIntent('type_a', {
      source,
      movie_id: movie.id,
    })
    recordRecentlyViewed(cookieStorageAdapter, 'movie', {
      id: movie.id,
      title: movie.title,
      thumbnailKey: movie.posterUrl,
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movie.id])

  // 공유 링크로 진입 시 선택된 회차 복원
  const restoredShareRef = useRef(false)
  useEffect(() => {
    if (restoredShareRef.current) return
    // useSearchParams는 정적(ISR) 렌더에서 suspend해 CSR 바운더리를 만든다 — window에서 직접 읽는다
    const searchParams = new URLSearchParams(window.location.search)
    const dateParam = searchParams.get('date')
    const theaterParam = searchParams.get('theater')
    const showtimeParam = searchParams.get('showtime')
    if (!dateParam || !theaterParam || !showtimeParam) return
    if (theaterEntries.length === 0) return

    const entry = theaterEntries.find((e) => e.theaterId === theaterParam)
    const group = entry?.dateGroups.find((g) => g.date === dateParam)
    const st = group?.showtimes.find((s) => s.id === showtimeParam)
    if (!entry || !st) return

    restoredShareRef.current = true
    suppressResetOnDateChangeRef.current = dateParam !== selectedDate
    setSelectedDate(dateParam)
    setSelectedTheaterId(theaterParam)
    setSelectedShowtimeId(showtimeParam)

    const url = new URL(window.location.href)
    url.searchParams.delete('date')
    url.searchParams.delete('theater')
    url.searchParams.delete('showtime')
    window.history.replaceState({}, '', url.toString())
  }, [theaterEntries, selectedDate])

  /* 구 링크(?tab=theaters) — 지도에서 돌아올 때 상영 일정까지 스크롤해 준다 */
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') !== 'theaters') return
    const t = setTimeout(() => {
      document.getElementById('theaters-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 150)
    return () => clearTimeout(t)
  }, [])

  // 날짜별 showtimes 유무
  const activeDates = useMemo(() => {
    const set = new Set<string>()
    for (const entry of theaterEntries) {
      for (const g of entry.dateGroups) set.add(g.date)
    }
    return set
  }, [theaterEntries, selectedDate])

  // 첫 진입에 오늘 회차가 모두 끝났으면 다음 상영일로 이동한다.
  useEffect(() => {
    if (initialDateResolvedRef.current || isLoading || theaterEntries.length === 0) return
    if (restoredShareRef.current || new URLSearchParams(window.location.search).has('date')) return
    initialDateResolvedRef.current = true
    const now = new Date()
    const today = toKstIsoDate(now)
    const showtimes = theaterEntries.flatMap((entry) =>
      entry.dateGroups.filter((group) => group.date === today).flatMap((group) => group.showtimes))
    const next = initialScreeningDate(activeDates, showtimes, now)
    if (next) setSelectedDate(next)
  }, [activeDates, isLoading, theaterEntries])

  // 최초 마운트는 날짜 변경이 아니다. SSR 시드로 즉시 복원한 회차를 지우지 않는다.
  const previousDateRef = useRef(selectedDate)
  // 날짜 변경 시 선택 회차 초기화 (공유 링크 복원 직후 1회는 건너뜀)
  useEffect(() => {
    if (previousDateRef.current === selectedDate) return
    previousDateRef.current = selectedDate
    if (suppressResetOnDateChangeRef.current) {
      suppressResetOnDateChangeRef.current = false
      return
    }
    setSelectedShowtimeId(null)
    setSelectedTheaterId(null)
  }, [selectedDate])

  // 선택 날짜에 상영하는 극장+시간표만
  const dayTheaters = useMemo(() => {
    return theaterEntries
      .map((entry) => ({
        ...entry,
        showtimes: (entry.dateGroups.find((g) => g.date === selectedDate)?.showtimes ?? [])
          /* 예매 가능 = 좌석이 남았고 아직 안 끝난 회차 — 상영 완료를 남기면 필터 이름이 거짓말이 된다 (2026-08-24) */
          .filter((st) => {
            if (!bookableOnly) return true
            if (isSoldOut(st.seatAvailable, st.seatTotal)) return false
            if (selectedDate !== dates[0]) return true
            const now = new Date()
            const nowMinutes = now.getHours() * 60 + now.getMinutes()
            const [sh, sm] = st.showTime.split(':').map(Number)
            const endMin = st.endTime
              ? (() => { const [eh, em] = st.endTime!.split(':').map(Number); return eh * 60 + em })()
              : sh * 60 + sm + 120
            return endMin > nowMinutes
          }),
      }))
      .filter((entry) => entry.showtimes.length > 0)
      /* 오늘 회차가 전부 끝난 극장은 뒤로 — 지금 갈 수 있는 극장이 먼저.
         종료 판정은 ShowtimeCell kind('ended')와 같은 기준. 나머지 순서는 유지(stable sort). */
      .sort((a, b) => {
        const favDiff = (isFavorite('theater', a.theaterId) ? 0 : 1) - (isFavorite('theater', b.theaterId) ? 0 : 1)
        if (selectedDate !== dates[0]) return favDiff
        const now = new Date()
        const nowMinutes = now.getHours() * 60 + now.getMinutes()
        const ended = (sts: typeof a.showtimes) => sts.every((st) => {
          const [sh, sm] = st.showTime.split(':').map(Number)
          const endMin = st.endTime
            ? (() => { const [eh, em] = st.endTime!.split(':').map(Number); return eh * 60 + em })()
            : sh * 60 + sm + 120
          return endMin <= nowMinutes
        })
        const d = (ended(a.showtimes) ? 1 : 0) - (ended(b.showtimes) ? 1 : 0)
        if (d !== 0) return d
        /* 같은 등급 안에서는 관심 극장 먼저 (2026-08-24) */
        return (isFavorite('theater', a.theaterId) ? 0 : 1) - (isFavorite('theater', b.theaterId) ? 0 : 1)
      })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theaterEntries, selectedDate, bookableOnly, dates, isFavorite])

  const totalTheaterCount = theaterEntries.length
  const noScreenings = !isLoading && totalTheaterCount === 0
  const { inRegion: inRegionEntries, otherRegion: otherRegionEntries } = useMemo(() => {
    if (!regionId) return { inRegion: [] as typeof dayTheaters, otherRegion: [] as typeof dayTheaters }
    return {
      inRegion: dayTheaters.filter((e) => getRegionFromAddress(e.theaterAddress) === regionId),
      otherRegion: dayTheaters.filter((e) => getRegionFromAddress(e.theaterAddress) !== regionId),
    }
  }, [dayTheaters, regionId])

  // 선택 지역의 회차를 다 본 뒤 다른 지역으로 넘어갈 때 기존 광고 한 칸을 보여 준다.
  // 한쪽 목록이 비면 경계가 없으므로 하단 배치를 유지한다.
  const showRegionBoundaryAd = !isLoading && inRegionEntries.length > 0 && otherRegionEntries.length > 0

  const selectedShowtimeData = useMemo(() => {
    if (!selectedShowtimeId || !selectedTheaterId) return null
    const entry = dayTheaters.find((e) => e.theaterId === selectedTheaterId)
    if (!entry) return null
    const st = entry.showtimes.find((s) => s.id === selectedShowtimeId)
    if (!st) return null
    return { st, theaterName: entry.theaterName, theaterAddress: entry.theaterAddress }
  }, [selectedShowtimeId, selectedTheaterId, dayTheaters])

  const shareSelectedShowtime = () => {
    if (!selectedShowtimeData || !selectedTheaterId) return
    /* 회차는 경로로 싣는다 — 쿼리로 실으면 OG 카드를 굽기 위해 상세가 매 요청
       동적으로 굳는다(2026-09-17). 구 쿼리 링크도 아래 복원 effect가 계속 받아준다. */
    const url = new URL(`/movie/${movie.id}/s/${selectedShowtimeData.st.id}`, window.location.origin)
    void shareAndTrack({
      payload: {
        title: `${movie.title} - ${selectedShowtimeData.theaterName} ${selectedShowtimeData.st.showTime.slice(0, 5)}`,
        url: url.toString(),
      },
      source: 'movie_detail',
      scope: 'showtime',
      properties: {
        movie_id: movie.id,
        movie_title: movie.title,
        theater_id: selectedTheaterId,
        theater_name: selectedShowtimeData.theaterName,
        showtime_id: selectedShowtimeData.st.id,
      },
    })
  }

  // 회차가 선택돼있으면 그 회차까지 실어서 지도로 — 선택 안 돼있으면 영화 필터만
  function mapUrlWithSelection() {
    // '/map' — 지도 파라미터는 '/map'에서만 마운트되는 MapView가 읽는다 (#262 이후)
    const url = new URL('/map', window.location.origin)
    url.searchParams.set('movie', movie.id)
    if (selectedShowtimeData && selectedTheaterId) {
      url.searchParams.set('theater', selectedTheaterId)
      url.searchParams.set('date', selectedDate)
      url.searchParams.set('showtime', selectedShowtimeData.st.id)
    }
    return url.pathname + url.search
  }

  const meta = [
    movie.nation ? withFlagsRaw(movie.nation) : undefined,
    movie.year,
    movie.runtimeMinutes ? `${movie.runtimeMinutes}분` : undefined,
  ].filter(Boolean).join(' · ')

  /* ── 공통 섹션들 ──────────────────────────────────────────────── */
  const handleShare = () => {
    void shareAndTrack({
      payload: { title: movie.title, url: window.location.href },
      source: 'movie_detail',
      scope: 'page',
      properties: { movie_id: movie.id, movie_title: movie.title },
    })
  }

  /* 액션 행 — 피그마 G 확정: [♡ 관심 등록 (늘어남)] [공유] 히어로 아래 */
  const actionRow = (
    <FavoriteActionRow
      type="movie"
      id={movie.id}
      label={movie.title}
      style={{ paddingLeft: isDesktop ? 0 : 16, paddingRight: isDesktop ? 0 : 16, marginBottom: isDesktop ? 0 : 20, maxWidth: isDesktop ? 480 : undefined }}
      trailing={
        <Button variant="tertiary" size="md" onClick={handleShare} aria-label="공유" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Icon name="share-2" size={16} />
          공유
        </Button>
      }
    />
  )

  /* PC에서는 액션 행이 히어로 텍스트 컬럼 안(감독 칩 아래)에 붙는다 (2026-08-24 확정) */
  const heroSection = (
    <div style={{
      background: 'transparent',
      padding: isDesktop ? '32px 0 28px' : '24px 16px 20px',
      display: 'flex', gap: isDesktop ? 32 : 16, alignItems: 'flex-start',
    }}>
      {/* 포스터 */}
      <div style={{ flexShrink: 0, position: 'relative', width: isDesktop ? 200 : 100, height: isDesktop ? 300 : 150 }}>
        {movie.posterUrl ? (
          <Image {...posterImageSource(movie.posterUrl)} alt={`${movie.title} 포스터`} fill priority sizes={isDesktop ? '200px' : '100px'} style={{ borderRadius: 'var(--radius-poster)', objectFit: 'cover', boxShadow: 'inset 0 0 0 1px var(--comp-poster-border)' }} />
        ) : (
          <div style={{ width: '100%', height: '100%', borderRadius: 'var(--radius-poster)', background: 'var(--color-neutral-800)' }} />
        )}
      </div>

      {/* 텍스트 — PC에서는 컬럼을 포스터 높이에 맞추고 액션 행을 바닥에 붙인다 (2026-08-24) */}
      <div style={{ flex: 1, minWidth: 0, paddingTop: 4, ...(isDesktop ? { display: 'flex', flexDirection: 'column', minHeight: 300 } : {}) }}>
        <h1 className="display-h1" style={{ margin: 0, color: 'var(--color-text-primary)', wordBreak: 'keep-all' }}>
          {movie.title}
        </h1>
        {movie.originalTitle && (
          <div style={{ marginTop: 4, fontSize: isDesktop ? 14 : 12, color: 'var(--color-text-caption)' }}>
            {movie.originalTitle}
          </div>
        )}
        {movie.genre.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {movie.genre.map((g) => (
              <span key={g} style={{ height: 24, padding: '0 12px', display: 'inline-flex', alignItems: 'center', borderRadius: 9999, fontSize: 12, fontWeight: 500, backgroundColor: 'var(--color-primary-subtle-l)', border: '1px solid color-mix(in srgb, var(--color-primary-base) 40%, transparent)', color: 'var(--color-primary-base)' }}>
                {g}
              </span>
            ))}
          </div>
        )}
        {meta && (
          <div style={{ marginTop: 12, fontSize: 13, color: 'var(--color-text-sub)' }}>{meta}</div>
        )}
        <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ minWidth: 0, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {movie.director.map((name) => (
              <DirectorChipLoader key={name} name={name} href={`/films/director/${encodeURIComponent(name)}`} />
            ))}
          </div>
        </div>
        {/* PC — 액션 행은 히어로 텍스트 컬럼의 바닥(포스터 하단 라인)에 붙이고,
            오른쪽 끝은 본문 컬럼의 우측 세로선(사이드바 320 + gap 32 앞)에 정렬한다 (2026-08-24) */}
        {isDesktop && (
          <div style={{ marginTop: 'auto', paddingTop: 20, marginRight: 352 }}>
            {actionRow}
          </div>
        )}
      </div>
    </div>
  )

  const synopsisSection = movie.synopsis ? (
    /* PC는 패널과 한 칸 띄운다 — 패널 바로 아래가 32px이라 붙어 보였다.
       컬럼 갭 8 + --spacing-8(32) = 40. 모바일은 8px 밴드가 경계를 이미 그어서 24 그대로. */
    <div style={{ padding: isDesktop ? 'var(--spacing-8) 0 20px' : '24px 16px 20px', borderBottom: '1px solid var(--color-border)' }}>
      <p style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 500, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--color-text-caption)' }}>시놉시스</p>
      <ExpandableSynopsis text={movie.synopsis} />
    </div>
  ) : null

  /* PC 2칼럼 masonry — 카드 높이(회차 줄 수) 추정치로 짧은 칼럼에 순서대로 얹는다.
     CSS columns는 세로 우선으로 순서가 깨져서(관심·미종료 정렬 무력화) 직접 나눈다 (2026-08-24) */
  function splitTwoColumns(entries: typeof dayTheaters) {
    const cols: [typeof dayTheaters, typeof dayTheaters] = [[], []]
    const heights = [0, 0]
    for (const e of entries) {
      const rows = Math.max(1, Math.ceil(e.showtimes.length / 3))
      const h = 96 + rows * 118
      const i = heights[0] <= heights[1] ? 0 : 1
      cols[i].push(e)
      heights[i] += h + 16
    }
    return cols
  }

  /* 로딩 자리에 들어올 카드와 같은 문법 — 극장 헤더 + 눌린 트레이 위 3열 회차.
     예전에는 "불러오는 중…" 한 줄이라 카드가 들어오는 순간 화면이 튀었다. */
  function TheaterShowtimeCardSkeleton() {
    return (
      <div style={{ borderRadius: 'var(--radius-popover)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface-card)', overflow: 'hidden', marginBottom: isDesktop ? 16 : 12 }}>
        <div style={{ padding: '16px', borderBottom: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Skeleton width="55%" height={18} />
          <Skeleton width="70%" height={14} />
        </div>
        <div style={{ padding: '16px', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, backgroundColor: 'var(--color-neutral-100)' }}>
          <ShowtimeCellSkeleton />
          <ShowtimeCellSkeleton />
          <ShowtimeCellSkeleton />
        </div>
      </div>
    )
  }

  function renderColumns(entries: typeof dayTheaters) {
    if (!isDesktop) return entries.map(renderTheaterCard)
    const [a, b] = splitTwoColumns(entries)
    return (
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 0 }}>{a.map(renderTheaterCard)}</div>
        <div style={{ flex: 1, minWidth: 0 }}>{b.map(renderTheaterCard)}</div>
      </div>
    )
  }

  function renderTheaterCard(entry: (typeof dayTheaters)[number]) {
    return (
      <div key={entry.theaterId} style={{ borderRadius: 'var(--radius-popover)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface-card)', overflow: 'hidden', marginBottom: isDesktop ? 16 : 12 }}>
        {/* 극장 상세로 가는 진짜 링크 — 감독 칩과 같은 이유(DirectorChip 주석) */}
        <Link
          href={`/films/theater/${entry.theaterId}`}
          prefetch={false}
          style={{ width: '100%', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, padding: '16px 16px 12px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', minHeight: 'auto', borderBottom: '1px solid var(--color-border)', textDecoration: 'none', color: 'inherit' }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <span style={{ fontSize: 'var(--text-subtitle)', fontWeight: 700, color: 'var(--color-text-primary)', display: 'flex', alignItems: 'center', gap: 8, lineHeight: 1.3 }}>
              {entry.theaterName}
              {isFavorite('theater', entry.theaterId) && (
                <Icon name="heart" size={14} fill="var(--color-error-mid)" color="var(--color-error-mid)" label="관심 극장" style={{ flexShrink: 0 }} />
              )}
            </span>
            <div style={{ marginTop: 4, display: 'flex', alignItems: 'flex-start', gap: 4, color: 'var(--color-text-sub)', fontSize: 12 }}>
              <Icon name="map-pin" size={12} /><span style={{ wordBreak: 'keep-all', lineHeight: 1.45 }}>{entry.theaterAddress}</span>
            </div>
          </div>
          <Icon name="chevron-right" size={15} />
        </Link>
        <div style={{ padding: '12px 16px 16px', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, backgroundColor: 'var(--color-neutral-100)' }}>
          {entry.showtimes.map((st) => {
            /* TheaterSheet과 동일한 kind 분류 */
            const [sh, sm] = st.showTime.split(':').map(Number)
            const startMin = sh * 60 + sm
            const endMin = st.endTime ? (() => { const [eh, em] = st.endTime!.split(':').map(Number); return eh * 60 + em })() : startMin + 120
            const now = new Date()
            const nowMinutes = now.getHours() * 60 + now.getMinutes()
            const isToday = selectedDate === dates[0]
            const kind: import('@/components/domain/ShowtimeCell').ShowtimeKind = (() => {
              if (isToday && endMin <= nowMinutes) return 'ended'
              if (isToday && startMin < nowMinutes && endMin > nowMinutes) return 'nowplaying'
              if (isSoldOut(st.seatAvailable, st.seatTotal)) return 'soldout'
              if (st.seatTotal > 0 && st.seatAvailable <= st.seatTotal * 0.1) return 'low'
              if (sh >= 21) return 'late'
              return 'normal'
            })()
            return (
              <ShowtimeCell
                key={st.id}
                startTime={st.showTime.slice(0, 5)}
                endTime={st.endTime ? st.endTime.slice(0, 5) : ''}
                seatAvailable={st.seatAvailable}
                seatTotal={st.seatTotal}
                kind={kind}
                selected={selectedShowtimeId === st.id}
                onClick={() => {
                  trackEvent('showtime selected', {
                    theater_id: entry.theaterId,
                    theater_name: entry.theaterName,
                    movie_id: movie.id,
                    movie_title: movie.title,
                    showtime_id: st.id,
                    show_date: st.showDate,
                    show_time: st.showTime,
                    seat_available: st.seatAvailable,
                    seat_total: st.seatTotal,
                    has_booking_url: Boolean(st.bookingUrl),
                    source: 'movie_detail',
                  })
                  setSelectedShowtimeId(st.id); setSelectedTheaterId(entry.theaterId)
                }}
              />
            )
          })}
        </div>
      </div>
    )
  }

  const showtimesSection = (
    <div id="theaters-section" style={{ paddingTop: 8 }}>
      <div style={{ padding: isDesktop ? '16px 0 0' : '16px 16px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
          상영 영화관 및 일정
        </span>
        {/* 섹션 헤더 보조 CTA는 sm — 감독 상세와 동일 문법 (2026-08-24) */}
        {/* 상영이 없으면 지도에 보여 줄 극장도 없다 */}
        {!noScreenings && (
          <MapCtaButton fullWidth={false} size="sm" onClick={() => router.push(mapUrlWithSelection())}>
            지도에서 필터로 보기
          </MapCtaButton>
        )}
      </div>
      {!isLoading && totalTheaterCount > 0 && (
        <p style={{ margin: 0, padding: isDesktop ? '6px 0 0' : '6px 16px 0', fontSize: 12, color: 'var(--color-text-caption)', lineHeight: 1.5 }}>
          {regionId && (
            <><b style={{ color: 'var(--color-primary-base)' }}>{regionId}</b>{' 지역 '}
            <b style={{ color: 'var(--color-primary-base)' }}>{theaterEntries.filter((e) => getRegionFromAddress(e.theaterAddress) === regionId).length}</b>{'개 영화관 상영중, '}</>
          )}
          {'전국 '}<b style={{ color: 'var(--color-primary-base)' }}>{totalTheaterCount}</b>{'개 영화관 상영중'}
        </p>
      )}
      {screeningSummary && totalTheaterCount > 0 && (
        <p style={{ margin: 0, padding: isDesktop ? 'var(--spacing-1) 0 0' : 'var(--spacing-1) var(--gutter) 0', fontSize: 'var(--text-meta)', color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
          {screeningSummary}
        </p>
      )}

      {/* 예정된 상영이 아예 없으면 빈 날짜 탭 대신 알림 안내 + 비슷한 상영작 (2026-10) */}
      {noScreenings ? (
        <div style={{ paddingBottom: 'var(--spacing-12)' }}>
          <NoScreeningPanel movie={movie} similar={similarNowShowing} past={pastScreenings} later={laterScreening} isDesktop={isDesktop} />
        </div>
      ) : (<>
      {/* 날짜 탭 — 극장 상세와 동일 (공용 DetailDateTabs) */}
      <div style={{ borderBottom: '1px solid var(--color-border)', marginTop: 12 }}>
        <DetailDateTabs dates={dates.includes(selectedDate) ? dates : [...dates, selectedDate].sort()} selectedDate={selectedDate} activeDates={activeDates} onSelect={(date) => { initialDateResolvedRef.current = true; setSelectedDate(date) }} />
      </div>

      {/* 예매 가능만 보기 — 날짜 바 바로 아래 오른쪽 */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', padding: isDesktop ? 'var(--spacing-3) 0 0' : 'var(--spacing-3) var(--gutter) 0' }}>
        <Chip selected={bookableOnly} onClick={() => setBookableOnly((v) => !v)} style={{ minHeight: 'auto', whiteSpace: 'nowrap' }}>
          예매 가능만 보기
        </Chip>
      </div>

      {/* 극장별 목록 */}
      {/* PC는 극장 카드 2칼럼 masonry(columns) — 그리드로 하면 카드 높이 차만큼 빈 공간이 남는다 (2026-08-24) */}
      <div style={{ padding: isDesktop ? '16px 0 64px' : `12px 16px ${selectedShowtimeData ? 148 : 52}px` }}>
        {isLoading ? (
          <div role="status" aria-label="상영 극장 불러오는 중">
            {[0, 1].map((i) => <TheaterShowtimeCardSkeleton key={i} />)}
          </div>
        ) : dayTheaters.length === 0 ? (
          <EmptyState message="이 날 상영 정보가 없어요" paddingY={40} />
        ) : regionId ? (
          <>
            {inRegionEntries.length === 0 ? (
              <EmptyState message={`${regionId} 지역 상영 정보가 없어요`} paddingY={16} />
            ) : (
              renderColumns(inRegionEntries)
            )}
            {otherRegionEntries.length > 0 && (
              <>
                {showRegionBoundaryAd && (
                  // 모바일 목록 거터를 되돌려 광고 자체의 거터와 이중으로 좁아지지 않게 한다.
                  <div style={{ marginInline: isDesktop ? 0 : 'calc(-1 * var(--gutter))', marginTop: 'var(--spacing-6)' }}>
                    <DetailBottomAd />
                  </div>
                )}
                {/* 지역 구분선 — 안 보인다는 피드백으로 여백·글자 키움 (2026-08-24). 그리드 전체 폭 차지 */}
                <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 12, margin: isDesktop ? '40px 0 16px' : '24px 0 8px' }}>
                  <Divider flex />
                  <span style={{ fontSize: 14, color: 'var(--color-text-sub)', fontWeight: 700, whiteSpace: 'nowrap' }}>{regionId} 외 지역 영화관</span>
                  <Divider flex />
                </div>
                {renderColumns(otherRegionEntries)}
              </>
            )}
          </>
        ) : (
          <>{renderColumns(dayTheaters)}</>
        )}
      </div>
      </>)}
    </div>
  )

  const desktopBookingCard = selectedShowtimeData ? (
    <div style={{ borderRadius: 16, border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface-card)', boxShadow: '0 6px 24px color-mix(in srgb, var(--color-primary-base) 55%, transparent)', overflow: 'hidden' }}>
      <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 'var(--text-badge)', fontWeight: 700, letterSpacing: '0.5px', color: 'var(--color-text-caption)' }}>회차 선택됨</span>
          <CloseRoundButton variant="card" onClick={() => { setSelectedShowtimeId(null); setSelectedTheaterId(null) }} />
        </div>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text-primary)', lineHeight: 1.3 }}>{movie.title}</div>
          <div style={{ marginTop: 4, fontSize: 12, fontWeight: 700, color: 'var(--color-primary-base)' }}>{selectedShowtimeData.theaterName}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span style={{ fontSize: 24, fontWeight: 700, fontFeatureSettings: '"tnum"', color: 'var(--color-text-primary)' }}>{selectedShowtimeData.st.showTime.slice(0, 5)}</span>
          {selectedShowtimeData.st.endTime && <span style={{ fontSize: 12, color: 'var(--color-text-caption)', fontFeatureSettings: '"tnum"' }}>→ {selectedShowtimeData.st.endTime.slice(0, 5)}</span>}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {([
            { key: '날짜', value: selectedDate.slice(5).replace('-', '/') },
            { key: '상영관', value: selectedShowtimeData.st.screenName || undefined },
            { key: '포맷', value: selectedShowtimeData.st.formatType !== 'standard' ? selectedShowtimeData.st.formatType.toUpperCase() : undefined },
            { key: '잔여석', value: selectedShowtimeData.st.seatTotal > 0 ? `${selectedShowtimeData.st.seatAvailable}/${selectedShowtimeData.st.seatTotal}석` : undefined },
          ] as { key: string; value?: string }[]).filter((r) => r.value).map((row) => (
            <div key={row.key} style={{ display: 'flex', gap: 8, fontSize: 12 }}>
              <span style={{ color: 'var(--color-text-caption)', width: 44, flexShrink: 0 }}>{row.key}</span>
              <span style={{ fontWeight: 600, color: row.key === '잔여석' && selectedShowtimeData.st.seatAvailable <= 20 ? 'var(--color-warning)' : 'var(--color-text-body)' }}>{row.value}</span>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 12, marginTop: 4 }}>
          <ShareScheduleButton variant="card" onClick={shareSelectedShowtime} />
          <BookingCtaButton
            variant="card"
            bookingUrl={selectedShowtimeData.st.bookingUrl}
            showtime={{ id: selectedShowtimeData.st.id, movieId: selectedShowtimeData.st.movieId, movieTitle: movie.title, theaterName: selectedShowtimeData.theaterName, dateLabel: formatBookingDate(selectedShowtimeData.st.showDate, selectedShowtimeData.st.showTime) }}
            onClick={() => trackEvent('booking clicked', {
              theater_id: selectedTheaterId ?? undefined,
              theater_name: selectedShowtimeData.theaterName,
              movie_id: movie.id,
              movie_title: movie.title,
              showtime_id: selectedShowtimeData.st.id,
              show_date: selectedShowtimeData.st.showDate,
              show_time: selectedShowtimeData.st.showTime,
              source: 'movie_detail',
            })}
          />
        </div>
      </div>
    </div>
  ) : null

  if (isDesktop) {
    return (
      <div style={{ minHeight: '100svh', backgroundColor: 'var(--color-surface-bg)' }}>
        <DetailTopBar crumbLabel="영화" crumbHref="/films" title={movie.title} onBack={handleBack} isDesktop trailing={<RegionFilterWidget onRegionChange={setRegionId} />} />
        <div style={{ maxWidth: 1000, margin: '0 auto', padding: '24px var(--gutter)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {/* 핵심 정보 — 히어로 + 액션 행(히어로 텍스트 컬럼 안) */}
          <DetailKeyPanel isDesktop>{heroSection}</DetailKeyPanel>

          {/* 사이드바 폐지 (2026-08-24) — 감독 카드·상세 정보는 히어로(감독 칩·메타·장르)와
              전부 중복이었다. 회차 선택 카드만 우하단 플로팅으로 남긴다. */}
          {synopsisSection}
          {showtimesSection}
          {!showRegionBoundaryAd && <DetailBottomAd />}
        </div>
        {selectedShowtimeData && typeof document !== 'undefined' && createPortal(
          <div style={{ position: 'fixed', right: 40, bottom: 40, width: 320, zIndex: 100 }}>
            {desktopBookingCard}
          </div>,
          document.body
        )}
      </div>
    )
  }

  return (
    <div className="page-slide-in" style={{ minHeight: '100svh', backgroundColor: 'var(--color-surface-bg)' }}>
      <DetailTopBar crumbLabel="영화" crumbHref="/films" title={movie.title} onBack={handleBack} isDesktop={false} trailing={<RegionFilterWidget onRegionChange={setRegionId} />} />
      <DetailKeyPanel isDesktop={false}>
        {heroSection}
        {actionRow}
      </DetailKeyPanel>
      {/* 섹션 디바이더 — 8px raised 밴드 (피그마 상세 통일 시안, 2026-08-24) */}
      <div aria-hidden style={{ height: 8, backgroundColor: 'var(--color-surface-raised)' }} />
      {/* 시놉시스가 없으면 밴드가 두 겹(16px)으로 붙는다 — 시놉시스가 있을 때만 그 아래 밴드를 둔다 */}
      {synopsisSection && (
        <>
          {synopsisSection}
          <div aria-hidden style={{ height: 8, backgroundColor: 'var(--color-surface-raised)' }} />
        </>
      )}
      {showtimesSection}
      {!showRegionBoundaryAd && <DetailBottomAd />}
      <div style={{ height: 'env(safe-area-inset-bottom)' }} />
      {selectedShowtimeData && typeof document !== 'undefined' && createPortal(
        // .page-slide-in의 transform이 컨테이닝 블록을 만들어 fixed가 페이지 하단(전체 콘텐츠 끝)에
        // 붙어버리는 문제 — 뷰포트 기준으로 뜨도록 body에 직접 포탈로 렌더한다.
        <div style={{ position: 'fixed', bottom: isDesktop ? 0 : 'var(--nav-mobile-offset)', left: isDesktop ? GLOBAL_NAV_DESKTOP_WIDTH : 0, right: 0, zIndex: 100, backgroundColor: 'var(--color-surface-card)', borderTop: '1px solid var(--color-border)', padding: '12px 16px', paddingBottom: isDesktop ? 'max(16px, env(safe-area-inset-bottom))' : '16px', boxShadow: '0 -4px 20px rgba(0,0,0,0.12)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 16, fontWeight: 700, fontFeatureSettings: '"tnum"', color: 'var(--color-text-primary)' }}>
                {selectedShowtimeData.st.showTime.slice(0, 5)}
                {selectedShowtimeData.st.endTime && <span style={{ fontSize: 12, color: 'var(--color-text-caption)', marginLeft: 8, fontWeight: 400 }}>→ {selectedShowtimeData.st.endTime.slice(0, 5)}</span>}
              </div>
              <div style={{ marginTop: 4, fontSize: 12, color: 'var(--color-text-sub)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {selectedShowtimeData.theaterName}
                {selectedShowtimeData.st.screenName ? ` · ${selectedShowtimeData.st.screenName}` : ''}
                {selectedShowtimeData.st.seatTotal > 0 ? ` · 잔여 ${selectedShowtimeData.st.seatAvailable}석` : ''}
              </div>
            </div>
            <div style={{ marginLeft: 12 }}>
              <CloseRoundButton variant="bar" onClick={() => { setSelectedShowtimeId(null); setSelectedTheaterId(null) }} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <ShareScheduleButton variant="bar" onClick={shareSelectedShowtime} />
            <BookingCtaButton
              variant="bar"
              bookingUrl={selectedShowtimeData.st.bookingUrl}
              showtime={{ id: selectedShowtimeData.st.id, movieId: selectedShowtimeData.st.movieId, movieTitle: movie.title, theaterName: selectedShowtimeData.theaterName, dateLabel: formatBookingDate(selectedShowtimeData.st.showDate, selectedShowtimeData.st.showTime) }}
              onClick={() => trackEvent('booking clicked', {
                theater_id: selectedTheaterId ?? undefined,
                theater_name: selectedShowtimeData.theaterName,
                movie_id: movie.id,
                movie_title: movie.title,
                showtime_id: selectedShowtimeData.st.id,
                show_date: selectedShowtimeData.st.showDate,
                show_time: selectedShowtimeData.st.showTime,
                source: 'movie_detail',
              })}
            />
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}

/* ── 감독 사이드카드 ──────────────────────────────────────────────── */