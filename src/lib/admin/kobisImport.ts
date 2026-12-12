// ================================
// KOBIS fallback으로 고른 영화를 movies에 넣는다
// ================================
//
// importAdminExternalMovie는 provider가 cine21이 아니면 movieId를 kmdb_id로 쓴다. KOBIS movieCd가
// 그 길로 들어가면 KMDb 식별자 컬럼이 오염되므로 KOBIS는 이 전용 경로로만 저장한다.
// - kmdb_id·kmdb_movie_seq는 언제나 null
// - 제목(+연도 ±1)으로 기존 행을 먼저 찾아 재사용한다 — 같은 행이 여럿이면 고르지 않고 보류
// - 연도가 1888~2100 정수가 아니면 저장하지 않는다
// - 포스터는 KOBIS 상세에 없어 null (이용허락 근거 없는 이미지 호스트도 들이지 않는다)
// - movie_details에는 runtime_minutes·certification만 넣는다(시놉시스 없음)
// 어떤 실패도 던지지 않고 null을 돌려준다 — 자동 매칭 파이프라인이 계속 돌아야 한다.

import type { AdminExternalMovie } from '@/types/admin'
import type { createSupabaseAdminClient } from '@/lib/supabase/admin'

type SupabaseAdmin = ReturnType<typeof createSupabaseAdminClient>

export interface KobisMovieRow {
  title: string
  original_title: string | null
  year: number
  kmdb_id: null
  kmdb_movie_seq: null
  poster_url: null
  genre: string[]
  director: string[]
  nation: string | null
}

export interface KobisImportResult {
  id: string
  title: string
  year: number
  /** 새로 넣었으면 true, 기존 행을 재사용했으면 false */
  created: boolean
}

export function isStorableYear(year: unknown): year is number {
  return typeof year === 'number' && Number.isInteger(year) && year >= 1888 && year <= 2100
}

function nonEmpty(value: string | undefined | null) {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

/** 저장할 movies 행. KOBIS가 아니거나 연도를 저장할 수 없으면 null */
export function buildKobisMovieRow(movie: AdminExternalMovie): KobisMovieRow | null {
  if (movie.provider !== 'kobis') return null
  const title = movie.title?.trim()
  if (!title || !isStorableYear(movie.year)) return null
  return {
    title,
    original_title: nonEmpty(movie.originalTitle),
    year: movie.year,
    kmdb_id: null,
    kmdb_movie_seq: null,
    poster_url: null,
    genre: (movie.genre ?? []).map((v) => v.trim()).filter(Boolean),
    director: (movie.director ?? []).map((v) => v.trim()).filter(Boolean),
    nation: nonEmpty(movie.nation),
  }
}

export function buildKobisDetailsRow(movieId: string, movie: AdminExternalMovie) {
  const runtime = movie.runtimeMinutes
  const row: { movie_id: string; runtime_minutes?: number; certification?: string } = { movie_id: movieId }
  if (typeof runtime === 'number' && Number.isInteger(runtime) && runtime > 0) row.runtime_minutes = runtime
  const certification = nonEmpty(movie.certification)
  if (certification) row.certification = certification
  return row.runtime_minutes != null || row.certification != null ? row : null
}

export async function importKobisExternalMovie(
  movie: AdminExternalMovie,
  supabase: SupabaseAdmin,
): Promise<KobisImportResult | null> {
  const row = buildKobisMovieRow(movie)
  if (!row) return null

  try {
    const { data: existingRows, error: existingError } = await supabase
      .from('movies')
      .select('id, title, year')
      .eq('title', row.title)
    if (existingError) return null

    const sameMovie = ((existingRows ?? []) as Array<{ id: string; title: string; year: number | null }>)
      .filter((existing) => existing.year != null && Math.abs(existing.year - row.year) <= 1)
    if (sameMovie.length > 1) return null
    if (sameMovie.length === 1) {
      return { id: sameMovie[0].id, title: sameMovie[0].title, year: sameMovie[0].year ?? row.year, created: false }
    }

    const { data, error } = await supabase
      .from('movies')
      .insert(row)
      .select('id, title, year')
      .single()
    if (error || !data) return null
    const inserted = data as { id: string; title: string; year: number }

    const details = buildKobisDetailsRow(inserted.id, movie)
    if (details) {
      // 상세 저장 실패는 영화 행을 되돌릴 만한 일이 아니다
      await supabase.from('movie_details').upsert(details, { onConflict: 'movie_id' })
    }

    return { id: inserted.id, title: inserted.title, year: inserted.year, created: true }
  } catch {
    return null
  }
}
