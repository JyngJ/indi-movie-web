# Analytics

This project uses three analytics layers:

- PostHog: product analytics, funnels, retention, session replay, and event dashboards.
- Google Analytics 4: marketing acquisition, UTM/referrer reporting, and campaign conversion checks.
- Vercel Web Analytics: removed in 2026-12 to save CDN requests before moving to Hobby. PostHog covers visit analytics.

## Environment

Set these variables in local and production environments:

```bash
NEXT_PUBLIC_POSTHOG_TOKEN=
NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com
NEXT_PUBLIC_GA_MEASUREMENT_ID=G-XXXXXXXXXX
```

`NEXT_PUBLIC_POSTHOG_TOKEN` and `NEXT_PUBLIC_GA_MEASUREMENT_ID` are optional. When they are absent, custom events still log to the browser console in development and are skipped in production.

## Event Taxonomy

Core events are typed in `src/lib/analytics/types.ts` and emitted through `trackEvent` in `src/lib/analytics/client.ts`.

| Event | Purpose |
| --- | --- |
| `map viewed` | Home map session starts. |
| `search opened` | Search overlay opens. |
| `search performed` | Debounced search query with result counts. |
| `search no results` | Search query has zero results. |
| `search result selected` | User selects a movie, theater, director, station, or area result. |
| `map filter changed` | Date, genre, nation, bookable, or movie filter changes. |
| `map pin clicked` | Theater pin opens from the map. |
| `theater sheet opened` | Theater bottom sheet or desktop theater panel opens. |
| `theater date changed` | Theater sheet date changes. |
| `theater movie selected` | User selects a movie inside a theater sheet. |
| `showtime selected` | User selects a showtime, including whether it has a booking URL. |
| `booking clicked` | User clicks the booking CTA. |
| `directions clicked` | User clicks directions. |
| `movie detail viewed` | Movie detail page or desktop panel is viewed. |
| `movie theaters map opened` | Movie detail sends user back to the map with a movie filter. |
| `movie theater selected` | User chooses a theater/showtime from the movie detail theater list. |
| `session intent classified` | Session is classified as type A, B, C, or mixed. |

All events include session context:

- `analytics_session_id`
- `session_started_at`
- `time_since_session_start_ms`
- `landing_path`
- `referrer`
- UTM parameters
- `device_type`
- viewport width/height
- `session_intent`
- `entry_surface`, `current_surface`, `surfaces_visited`, `surface_switch_count`, `is_cross_surface`

### Surface vs `source`

`source` records **where the click happened** (`movie_sheet`, `theater_sheet`, `films_movie_detail`, …).
It says nothing about where the session started, so a films-tab visitor who books from the map is
attributed 100% to the map. The surface properties add the missing axis:

- `entry_surface` — tab the session landed on (`map` / `films` / `more` / `other`).
- `current_surface` — tab the event fired on. `/movie/[id]` and `/theater/[id]` count as `map`.
- `surfaces_visited` — distinct tabs seen this session, in first-visit order.
- `is_cross_surface` — `entry_surface !== current_surface`; the cross-tab journey flag.

`entry_surface` is not always derivable from `landing_path`. The landing A/B test arm arrives at
`/` and is immediately `router.replace`d to `/films`, so the path says `map` while the first screen
the user actually saw was `films`. `(tabs)/layout.tsx` calls `setEntrySurface('films')` before the
redirect to correct this; `landing_path` deliberately keeps the raw arrival path for acquisition
analysis. Any future landing redirect must do the same.

Breaking `booking clicked` down by `entry_surface` × `current_surface` gives the cross-tab matrix.

Milestone properties are added automatically:

- `map pin clicked`: `is_first_pin_click`, `first_pin_click_elapsed_ms`
- `booking clicked` and `directions clicked`: `is_first_final_action`, `first_final_action_elapsed_ms`

## Dashboard Plan

### Marketing Dashboard

Use this for campaign review:

- Acquisition: sessions by `utm_source`, `utm_medium`, `utm_campaign`, `referrer`, and `landing_path`.
- Activation: `search opened`, `search performed`, `map pin clicked`, and `theater sheet opened` rates.
- Conversion: `booking clicked` and `directions clicked` by campaign, source, device, movie, and theater.
- Demand: top `movie_id`, `theater_id`, `search_term`, search no-result rate, and filter zero-result rate.
- Retention: returning anonymous users, repeated `theater_id`, and `session_intent=type_c`.

### Product Funnel Dashboard

Type A, known movie:

1. `search performed`
2. `search result selected` where `result_type=movie`
3. `map filter changed` with `movie_filter_id`
4. `theater sheet opened`
5. `showtime selected`
6. `booking clicked` or `directions clicked`

Type B, discovery:

1. `map viewed`
2. `map filter changed` or `map pin clicked`
3. `theater sheet opened`
4. `theater movie selected`
5. `showtime selected`
6. `booking clicked` or `directions clicked`

Type C, theater fan:

1. `map viewed` with `source=direct_link` or `theater sheet opened` with `source=direct_link`
2. `theater date changed`
3. `showtime selected`
4. `booking clicked` or `directions clicked`

## Metric Mapping

| Metric | How to calculate |
| --- | --- |
| Time to first pin click | `first_pin_click_elapsed_ms` on first `map pin clicked`. |
| Time to first final action | `first_final_action_elapsed_ms` on first `booking clicked` or `directions clicked`. |
| Theaters viewed per session | Unique `theater_id` on `theater sheet opened` by `analytics_session_id`. |
| Movies viewed per session | Unique `movie_id` across `movie detail viewed`, `theater movie selected`, and movie search selections. |
| Repeated same theater | Same anonymous user with repeated `theater_id` across sessions. |
| Search no-result rate | `search no results` / `search performed`. |
| Search to result click rate | `search result selected` / `search performed`. |
| Filter zero-result rate | `map filter changed` where `is_zero_result=true`. |
| Showtime without booking URL | `showtime selected` where `has_booking_url=false`. |
| Directions vs booking | Compare `directions clicked` and `booking clicked`. |
| Acquisition | UTM/referrer properties on all events. |
| Device split | `device_type`, `viewport_width`, and `viewport_height`. |

## 프로덕션 가동 확인 (2026-07-05)

- **크롤 헬스체크 자동화**: `scripts/check-crawl-health.ts`가 `crawl_runs`의 `status='completed'` 기준 마지막 성공 크롤 시각을 확인해 15시간 초과 시 Discord로 알림을 보내도록 확장됨 (PR #132). RPi(`pi@100.76.84.97`)에서 `main` pull 완료, 수동 1회 실행으로 Supabase 조회·Discord 웹훅 전송 정상 동작 확인, crontab에 4시간 간격(`0 */4 * * *`)으로 등록 완료.
- **분석 이벤트 프로덕션 유입 확인**: 완료. `www.영화볼지도.com`(프로덕션 커스텀 도메인)에서 실사용 시나리오(지도 → 극장 시트 → 영화 상세 → 예매 클릭)를 수행해 확인.
  - PostHog Live Events: `theater sheet opened`, `movie detail viewed`, `booking clicked` 포함 `map pin clicked`, `search result selected`, `session intent classified`, `map filter changed`, `curation movie selected`, Autocapture, Pageview 등 실시간 수신 확인. `posthog.init()`은 `instrumentation-client.ts`(Next.js 16 전용 파일, 클라이언트 시작 시 자동 실행)에 있음 — `src/` grep만으로는 안 보임.
  - GA4 Realtime: `map_pin_clicked`, `theater_sheet_opened`, `session_intent_classified`, `first_visit`, `map_filter_changed`, `map_viewed` 등 이벤트명·화면 조회수 수신 확인 (이벤트명은 `gaEventName()`이 공백을 `_`로 치환).
  - 퍼널 핵심 3종(`theater sheet opened` → `movie detail viewed` → `booking clicked`) 전부 PostHog·GA4 양쪽에서 확인됨.

## 포폴 유입 (/p) · 내부 트래픽 제외 (2026-08-22)

- `/p`는 쿠키 두 개를 심고 홈으로 보낸다: `vref=pf.<발급시각ms>`(30분, 태깅 창)와 `vref_entry=1`(5분, 진입 이벤트 1회 신호).
- **값에 발급 시각을 싣고 클라이언트가 다시 검사한다**(`src/lib/analytics/visitRef.ts`). Max-Age만 믿으면 안 된다 — 90일에서 30분으로 줄여도 그 전에 심긴 90일 쿠키는 브라우저에 그대로 남아, 8/22 수정 뒤에도 9/2까지 본인 방문이 pf로 집계됐다. 시각이 없는 옛 값(`vref=pf`)은 만료로 보고 쿠키까지 걷어내므로, `/p` 재방문 없이도 스스로 풀린다.
- 유입 **수**는 `portfolio entry` 이벤트로 센다. `visit_ref`는 "그 방문에 뭘 봤나"를 보는 태그일 뿐 카운트용이 아니다.
- `visit_ref`는 `register_for_session`으로 **세션 한정** 등록한다. 예전에는 `register()`(localStorage 영구)를 써서, `/p`를 한 번 누른 브라우저의 이후 모든 방문이 pf로 태깅됐다 — 90일치 pf 이벤트 386건이 전부 개발자 본인이었다. 부팅 때 `unregister('visit_ref')`로 이미 박힌 영구 등록분을 걷어낸다.
- **내 트래픽 빼는 법: 브라우저마다 `?internal=1`로 한 번 접속.** person 속성 `$internal_or_test_user=true`가 영구 저장되고, PostHog 프로젝트의 `Internal / Test users` 코호트가 이걸 보고 거른다. 인사이트에서 "내부/테스트 사용자 제외"만 켜면 빠진다. 해제는 `?internal=0`.
- IP 기반 제외는 쓰지 말 것 — 3주에 IP가 7개(집 2 + 모바일 IPv6 4+) 나와서 계속 샌다.
- person 속성은 이벤트 적재 시점 값으로 굳는다(person-on-events). 그래서 `?internal=1`은 **앞으로의** 이벤트에만 적용되고 과거는 안 바뀐다.
