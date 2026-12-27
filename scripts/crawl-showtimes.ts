/**
 * 상영시간표 전체 수집 스크립트
 * 실행: npx tsx --env-file=.env.local scripts/crawl-showtimes.ts
 */
import type { CrawlRun } from '../src/types/admin'
import { autoMatchShowtimeCandidates } from '../src/lib/admin/store'
import { runAllSources } from '../src/lib/crawl/run-all-sources'
import { notifyDiscord, notifyDiscordError, notifyDiscordMatch, notifyDiscordStaleSources, notifyDiscordStart } from '../src/lib/crawl/notify-discord'
import { findStaleSources } from '../src/lib/crawl/sourceHealth'
import { loadSourceHealthInputs } from '../src/lib/crawl/sourceHealthStore'
import { buildChangedUrls, siteOrigin, submitToIndexNow } from '../src/lib/seo/indexNow'
import { loadShowtimeFingerprint, showtimesChanged } from '../src/lib/crawl/showtimeFingerprint'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

/* 지난번 캐시를 비웠을 때의 상영표 지문 — 크롤러 기기(RPi)에만 둔다. .gitignore에 있다. */
const FINGERPRINT_FILE = join(process.cwd(), '.crawl-state', 'showtime-fingerprint.txt')

async function readLastFingerprint(): Promise<string | null> {
  try {
    return (await readFile(FINGERPRINT_FILE, 'utf8')).trim() || null
  } catch {
    return null
  }
}

async function saveFingerprint(fingerprint: string) {
  await mkdir(dirname(FINGERPRINT_FILE), { recursive: true })
  await writeFile(FINGERPRINT_FILE, fingerprint)
}

function formatRun(current: number, total: number, run: CrawlRun) {
  const progress = `[${String(current).padStart(String(total).length, ' ')}/${total}]`
  if (run.status === 'completed') {
    const warn = run.warningCount > 0 ? ` (경고 ${run.warningCount}건)` : ''
    console.log(`✅ ${progress} ${run.sourceName}: ${run.createdCount}개 수집${warn}`)
  } else {
    console.log(`⚠️  ${progress} ${run.sourceName}: ${run.error}`)
  }
}

async function main() {
  console.log(`[${new Date().toISOString()}] 상영시간표 수집 시작`)
  await notifyDiscordStart('📽 상영시간표 수집')

  // 2단계: 크롤
  const crawlResult = await runAllSources((current, total, run) => {
    formatRun(current, total, run)
  })

  const ok = crawlResult.runs.filter((r) => r.status === 'completed')
  const failed = crawlResult.runs.filter((r) => r.status === 'failed')
  const totalNew = ok.reduce((s, r) => s + r.createdCount, 0)
  console.log(`\n총 ${totalNew}개 후보 수집 (${(crawlResult.durationMs / 1000).toFixed(1)}s)`)
  if (failed.length) console.log(`수집 불가 ${failed.length}건: ${failed.map((r) => r.sourceName).join(', ')}`)

  await notifyDiscord({ title: '📽 수집 완료', runs: crawlResult.runs, durationMs: crawlResult.durationMs })

  // 3단계: 자동매칭 — 대량 upsert 직후라 일시적 statement timeout이 날 수 있어 1회 재시도.
  // 두 번 다 실패해도 크롤·upsert는 이미 끝났고 다음 실행에 재매칭되므로 파이프라인을 중단하지 않는다
  // (후속 curate:resolve-pending 단계까지 죽던 문제 방지).
  console.log('\n자동매칭 시작...')
  const matchStart = Date.now()
  try {
    let matchResult
    try {
      matchResult = await autoMatchShowtimeCandidates()
    } catch (e) {
      console.warn(`자동매칭 1차 실패, 10초 후 재시도: ${e instanceof Error ? e.message : String(e)}`)
      await new Promise((r) => setTimeout(r, 10000))
      matchResult = await autoMatchShowtimeCandidates()
    }
    const matchDuration = Date.now() - matchStart
    console.log(`자동매칭 완료: 자동승인 ${matchResult.autoApproved.screenings}회차·${matchResult.autoApproved.uniqueTitles}편, 매칭 후 검수 ${matchResult.matchedNeedsReview.screenings}회차·${matchResult.matchedNeedsReview.uniqueTitles}편, 미매칭 ${matchResult.unmatched.screenings}회차·${matchResult.unmatched.uniqueTitles}편, 저장 실패 ${matchResult.writeFailed.screenings}회차·${matchResult.writeFailed.uniqueTitles}편 (고유 영화 ${matchResult.uniqueMovieTitles}편, ${(matchDuration / 1000).toFixed(1)}s)`)
    await notifyDiscordMatch(matchResult, matchDuration)
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    console.error(`자동매칭 실패(스킵, 다음 실행에 재시도): ${msg}`)
    await notifyDiscordError('📽 자동매칭', msg)
  }

  // 4단계: 사이트 캐시 갱신 — 상세 페이지는 24시간 ISR이라, 알리지 않으면 방금 수집한
  // 시간표가 최대 24시간 늦게 보인다. 다만 상영표가 지난번에 비운 뒤로 그대로면 비우지 않는다 —
  // 비우면 바뀐 게 없어도 방문마다 페이지를 다시 그려 Vercel CPU를 쓴다(2026-12, Hobby 전환 준비).
  // 검색엔진을 부르기(IndexNow) 전에 먼저 무효화해야 크롤러가 새 시간표를 가져간다.
  // 실패해도 24시간 뒤엔 저절로 갱신되므로 파이프라인은 계속한다.
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret) {
    console.warn('\n캐시 갱신 스킵 — CRON_SECRET 없음(.env.local에 Vercel과 같은 값을 넣을 것)')
  } else {
    const [lastFingerprint, fingerprint] = await Promise.all([readLastFingerprint(), loadShowtimeFingerprint()])
    if (!showtimesChanged(lastFingerprint, fingerprint)) {
      console.log('\n사이트 캐시 갱신 스킵 — 상영표가 지난번 갱신 뒤로 그대로')
    } else {
      try {
        const res = await fetch(`${siteOrigin()}/api/revalidate`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${cronSecret}` },
        })
        console.log(res.ok ? '\n사이트 캐시 갱신 요청 완료' : `\n사이트 캐시 갱신 거부됨 (HTTP ${res.status})`)
        if (res.ok && fingerprint) await saveFingerprint(fingerprint)
      } catch (e) {
        console.warn(`사이트 캐시 갱신 실패(스킵): ${e instanceof Error ? e.message : String(e)}`)
      }
    }
  }

  // 4-1단계: 조용히 멈춘 수집처 — "완료인데 0건"이 이어지는데 극장 페이지가 비어 있는 곳을 알린다.
  // 자동매칭·캐시 갱신 뒤에 봐야 방금 들어온 회차가 반영된다. 부가 작업이라 실패해도 계속한다.
  try {
    const { sources, upcomingByTheater } = await loadSourceHealthInputs()
    const stale = findStaleSources(sources, upcomingByTheater, new Date())
    console.log(`\n시간표 빈 극장 점검: ${stale.length}곳`)
    await notifyDiscordStaleSources(stale)
  } catch (e) {
    console.warn(`수집처 점검 실패(스킵): ${e instanceof Error ? e.message : String(e)}`)
  }

  // 5단계: IndexNow 통보 — 상영 시간표는 하루 3번 바뀌는데 사이트맵만으로는 재크롤링이
  // 수 주 늦는다. 바뀐 URL을 Bing 쪽에 직접 밀어넣는다(ChatGPT 검색이 Bing 인덱스를 쓴다).
  // 색인 통보는 부가 작업이라 실패해도 파이프라인을 중단하지 않는다.
  try {
    const urls = await buildChangedUrls()
    const result = await submitToIndexNow(urls)
    console.log(
      result.ok
        ? `\nIndexNow 통보: ${result.submitted}개 URL (HTTP ${result.status})`
        : `\nIndexNow 통보 거부됨 (HTTP ${result.status}) — 키 파일 공개 여부 확인 필요`,
    )
  } catch (e) {
    console.warn(`IndexNow 통보 실패(스킵): ${e instanceof Error ? e.message : String(e)}`)
  }

  if (ok.length === 0) {
    console.error('모든 소스 수집 실패')
    process.exit(1)
  }
}

main().catch(async (err: unknown) => {
  console.error('수집 중 치명적 오류:', err)
  const msg = err instanceof Error ? err.message : String(err)
  await notifyDiscordError('📽 상영시간표 수집', msg)
  process.exit(1)
})
