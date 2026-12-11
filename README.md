# 영화볼지도 — 독립·예술영화관 상영 통합 조회

전국 각지에 흩어진 독립·예술영화관의 상영 정보를 한 곳에서 찾을 수 없다는 불편함에서 시작한 프로젝트입니다. 디자이너 1인이 기획·디자인을 담당하고, 개발자 1인이 합류해 프론트엔드·백엔드·데이터 파이프라인을 함께 구현했습니다. AI 코딩 도구(Claude Code)를 설계 단계부터 구현까지 실무 흐름에 통합해 소규모 팀의 개발 속도와 코드 품질을 함께 높이는 방식을 실험했습니다.

---

## 핵심 기능

**상영작 탭 (기본 진입 `/`)**
- 전국 독립·예술영화관 상영작을 리스트로 탐색 — 큐레이션 섹션·랭킹·지역(`/films/area/[지역]`)·극장·감독 상세 페이지
- 검색엔진 대응: 지역·극장·감독·영화 상세가 서버 렌더링 + JSON-LD + sitemap·IndexNow 자동 통보

**지도 기반 탐색 (`/map`)**
- 전국 독립·예술영화관 핀 표시, 클러스터링, 극장 선택 시 바텀시트 슬라이드 인
- 핀에 상영 중인 영화 포스터를 직접 렌더링 (줌 레벨 연동)
- 스프링 물리 기반 지도 이동 애니메이션 — Leaflet flyTo를 RAF 루프로 대체, 줌+팬 동시 보간
- 지하철 노선·역 오버레이 (줌 15 이상, 뷰포트 컬링으로 성능 최적화)
- 지역 필터 — 서울/경기/인천/부산 등 권역별 필터, 현재 위치 기반 자동 감지
- 장르·국가·예매 가능 여부 필터 — 필터 적용 시 해당 안 되는 영화는 반투명 오버레이로 구분
- 내 위치까지의 거리 표시 (극장 바텀시트·검색 결과)

**통합 검색**
- 영화 제목·감독명·지하철역·지역명·극장명을 단일 검색창에서 처리
- 타입별 스코어링 알고리즘 (초성 매칭, 어두 우선, 한영 오타 보정)
- 감독 검색 시 해당 감독 작품 상영 극장만 지도에 하이라이트
- 영화 검색 → 상영 극장 핀 필터링, 극장 검색 → 즉시 이동·바텀시트 오픈

**극장 바텀시트**
- 영화 포스터 스트립, 날짜별 상영시간표, 길찾기·공유·인스타그램 딥링크
- 지도 필터 상태를 바텀시트 필터로 자동 인계, 독립적으로 재조정 가능
- 필터 팝업: 장르(12개 표준 분류) / 국가 / 예매 가능 여부
- PC 레이아웃: 오른쪽 슬라이드인 패널로 영화·감독 상세 정보 표시

**데이터 파이프라인**
- 극장별 웹사이트 크롤러(어댑터 패턴) + KMDB API 매칭으로 자동 수집
- 어드민 콘솔에서 후보 검수·승인 후 DB 반영
- KMDB raw 장르값 → 12개 표준 카테고리 정규화 (멜로/로맨스 → 로맨스 등)
- 크롤러는 스케줄드 서버(Raspberry Pi) crontab으로 주기 실행 — 좌석/상영시간표/큐레이션. 운영·장애 대응(예매 API IP 밴 복구 포함)은 [`docs/RUNBOOK-crawler.md`](docs/RUNBOOK-crawler.md) 참조

**큐레이션**
- 지도 진입 시 바텀시트(모바일)·좌측 도크(PC)에 우선순위 기반 큐레이션 섹션 노출 (이번 주가 마지막 / 지역에서 단 한 곳 / 지금 출발하면 볼 수 있는 / 이번 주 새롭게 상영 / 오랜만에 상영 — 데이터 있는 섹션만 최대 3개)
- "지금 출발하면 볼 수 있는": 선택 지역 + 지금부터 4시간 이내 시작하는 회차만, 영화별 가장 빠른 1건
- 섹션당 6개 초과 시 더보기/접기로 접힘, 현재 위치 있으면 극장까지 거리 칩 표시
- 큐레이션 항목 클릭 시 해당 극장으로 flyTo + 회차 선택, 최근 찾아본 영화·극장·감독도 같은 흐름으로 이동
- 매일 새벽 크롤링 데이터 기반으로 서버에서 큐레이션 후보 계산 → Discord로 미리보기 전송 → 운영자가 전체 반영/일부 제외 버튼으로 컨펌해야 노출

**제보하기**
- 영화관 추가 요청·버그 제보·데이터 수정 등 카테고리별 인앱 제보 폼
- 제보 접수 시 Discord 채널에 자동 전송 + 봇 버튼으로 저장/삭제 처리

---

## 기술 스택

| 영역 | 선택 | 이유 |
|------|------|------|
| 프레임워크 | Next.js 16 App Router | SSR + React Query 조합, 향후 서버 액션 확장 |
| 언어 | TypeScript (strict) | 타입이 문서 역할, 소규모 팀에서 인터페이스 계약 역할 |
| 서버 상태 | TanStack React Query v5 | 캐시·재검증 전략을 선언적으로 관리 |
| 스타일 | Tailwind CSS v4 + CSS Variables | 디자인 토큰 기반, 라이트 단일 테마 (다크 2026-08-04 폐지) |
| 지도 | Leaflet + react-leaflet v5 | 커스텀 DivIcon으로 포스터 핀 렌더링 |
| 베이스맵 | CARTO 래스터 타일 (voyager) | 국내 지도 3사는 자체 SDK만 허용해 Leaflet에 못 얹는다 |
| DB | Supabase PostgreSQL | RLS, 실시간, 인증을 한 곳에서 |
| 클라이언트 상태 | Zustand v5 | 테마, 지도 UI 상태 |

---

## 개발 방식

### 디자인 → 개발 워크플로

1. **와이어프레임 정의**: 기획·UX 흐름을 와이어프레임으로 직접 설계
2. **디자인 시스템 수립**: Claude 디자인 도구로 컴포넌트 시트 및 토큰 체계를 `docs/DESIGN.md`로 정리 — 색상·타이포그래피·간격 토큰, 라이트/다크 모드, 컴포넌트 계층 정의
3. **컴포넌트 구현**: `DESIGN.md` + `CLAUDE.md`(아키텍처 규칙)를 기반으로 Claude Code와 페어 프로그래밍해 컴포넌트·화면 구성

디자인 시스템은 **`/design-system`에서 실제 화면으로 볼 수 있습니다.** 파운데이션(색·타이포그래피·간격·radius·엘리베이션·아이콘·문구 규범), 프리미티브 컴포넌트 카탈로그, 그리고 코드 토큰과 피그마 변수를 이름으로 짝지어 값을 대조하는 **코드 ↔ 피그마 차이** 페이지로 구성됩니다. 값의 원본은 `src/styles/tokens.css`, 역할·규칙 설명은 `docs/DESIGN.md`이고, 이 사이트는 그 둘을 브라우저에서 확인하는 자리입니다. `npm run ds:build`가 만든 결과를 그대로 렌더합니다.

AI 에이전트용으로는 같은 내용을 텍스트로 내려주는 `/design-system/llms.txt`(전체는 `llms-full.txt`, 부분은 `llms-tokens.txt`·`llms-components.txt`·`llms-writing.txt`)가 있습니다.

> `/design-system`은 내부 문서라 `robots.txt` 차단 + 페이지별 `noindex` 처리되어 검색에는 노출되지 않습니다.

### AI 도구 실무 통합

Claude Code, OpenAI Codex, Cursor 세 가지 AI 코딩 도구를 용도에 따라 병행해 활용했습니다. Claude Code는 설계 파트너 역할로 — 복잡한 상태 설계(필터 흐름, 바텀시트 애니메이션), 크롤러 어댑터 아키텍처, 지도 핀 렌더링 최적화(icon 캐싱·뷰포트 컬링·줌 배칭), 스프링 애니메이션 물리 구현 등 트레이드오프가 있는 지점을 함께 검토하며 구현했고, Codex는 어드민 크롤링 파이프라인 초기 구현에, Cursor는 인라인 편집·빠른 수정에 활용했습니다. 전체 커밋의 약 2/3에 AI가 공동 기여자로 기록되어 있습니다.

---

## 구현 하이라이트

### 스프링 물리 애니메이션 (`mapSpring.ts`)
Leaflet의 내장 `flyTo`·`flyToBounds`를 RAF 루프 기반 스프링 물리로 전면 대체했습니다. `v += (-k*(t-1) - d*v) * dt` 공식으로 스칼라 t를 0→1로 구동하고, 위도·경도를 선형 보간합니다. 줌 변화가 있을 때는 `zoomSnap`을 일시 0으로 해제해 fractional zoom을 함께 보간함으로써, 기존 '줌 스냅 선행 → 팬' 방식의 순간 점프를 없앴습니다. `springActive` 플래그로 60fps `setView` 호출이 유발하는 React 상태 갱신 폭주를 차단하고, `settledCallback`으로 정착 즉시 클러스터 재계산을 트리거합니다.

### 포스터 핀 렌더링
지도 핀 내부에 영화 포스터를 직접 그리기 위해 Leaflet `DivIcon` + `renderToStaticMarkup`을 조합했습니다. 줌 레벨에 따라 포스터 수·크기가 동적으로 결정되고, 필터가 활성화된 경우 매칭되지 않는 영화는 반투명 처리 + "조건 외" 오버레이로 표시합니다. 같은 건물에 위치한 극장은 원형 배치로 핀이 겹치지 않도록 오프셋을 계산합니다.

### 통합 검색 스코어링
영화·감독·극장·지하철역·지역명을 단일 쿼리로 처리하는 스코어링 엔진을 `searchScoring.ts`에 순수 함수로 구현했습니다. 초성 분리 매칭, 어두(語頭) 가중치, 한영 오타 보정, 타입 우선순위를 조합해 사용자 의도에 맞는 결과를 상위에 노출합니다. 감독 검색과 영화 검색이 교차 연결되어 — 감독을 검색하면 그 감독 작품 상영 극장이 함께 표시됩니다.

### 지역 필터 + 위치 자동 감지
`regions.ts`에서 권역(서울·경기·인천 등)을 정의하고, GPS 좌표 또는 극장 주소로 매핑합니다. 사용자가 위치 권한을 허용하면 현재 좌표에서 가장 가까운 권역을 자동으로 선택하고, 해당 권역 경계(`REGION_BOUNDS`)를 기준으로 지도 뷰를 fit합니다.

### 지도 성능 최적화
줌·패닝 시 발생하는 렌더 횟수를 줄이기 위해 `zoomRef` + `recomputeRef` 패턴으로 줌 상태와 클러스터 계산을 한 React 렌더 사이클에 배칭합니다. 지하철 역 마커는 뷰포트 bounds 컬링으로 화면 밖 수백 개의 DOM 노드 생성을 방지하고, 역·핀 아이콘을 모듈 레벨 `Map`으로 캐싱해 줌 변경 시 재계산을 막습니다.

### 바텀시트 필터 상태 설계
지도 필터(장르·국가)를 바텀시트가 열릴 때만 단방향으로 인계하고, 바텀시트에서 변경해도 지도에는 영향이 없습니다. "지도에서 필터 설정 → 바텀시트로 상세 확인 → 필터 조정" 흐름이 자연스럽게 이어지도록 설계했습니다.

### 크롤러 어댑터 패턴
극장마다 다른 웹사이트 구조를 `CrawlerAdapter` 인터페이스로 추상화했습니다. 새 극장을 추가할 때 어댑터 하나만 작성하면 파이프라인 전체에 연결됩니다. HTML 파서, Dtryx 예매 API, Moviee API 등 여러 방식을 동일한 인터페이스로 정규화합니다.

---

## 프로젝트 구조

웹(Next.js)은 루트, iOS 앱(Expo React Native 셸)은 [`mobile/`](mobile/)에 있습니다. 앱은 `package.json`을 따로 쓰는 독립 프로젝트라 웹 빌드·타입 검사·Vercel 배포 대상에서 빠져 있습니다 — 자세한 내용은 [`mobile/README.md`](mobile/README.md).

```
src/
├── app/                    # Next.js App Router 페이지
│   ├── page.tsx            # 홈 (지도 뷰)
│   ├── movie/[id]/         # 영화 상세
│   ├── director/[name]/    # 감독 필모그래피
│   ├── search/             # 영화·감독 검색 결과
│   ├── admin/              # 크롤링 후보 검수·어드민 콘솔
│   └── api/
│       ├── reports/        # 제보 접수 API
│       └── discord/        # Discord 봇 인터랙션 처리
│
├── components/
│   ├── primitives/         # 재사용 UI 원자 (Button, BottomSheet, Toast …)
│   ├── domain/             # 서비스 도메인 컴포넌트
│   │   ├── FilterBar       # 날짜·장르·국가·예매 가능 필터 바
│   │   ├── TheaterSheet    # 극장 바텀시트 (포스터·시간표·필터)
│   │   ├── DesktopDetailPanel  # PC 슬라이드인 영화·감독 상세 패널
│   │   ├── MapPin          # 포스터 핀
│   │   └── PosterThumb     # 영화 포스터 썸네일
│   └── map/
│       ├── MapView.tsx     # 전체화면 지도 + 검색 + 지하철 오버레이
│       ├── MapControls.tsx # ZoomSlider, ZoomTracker, ViewportTracker, FAB 등
│       └── PosterGrid.tsx  # 바텀시트 포스터 그리드
│
├── lib/
│   ├── map/                # 지도 순수 함수
│   │   ├── posterLogic     # 줌별 포스터 슬롯·크기 계산
│   │   ├── searchScoring   # 통합 검색 스코어링 (초성·어두·한영 오타)
│   │   ├── searchUtils     # 날짜 유틸·최근 검색
│   │   ├── distanceUtils   # 거리 계산·포맷
│   │   └── subwayUtils     # 지하철 역·노선 필터링
│   ├── mapSpring.ts        # 스프링 물리 지도 이동 (RAF 루프, fractional zoom 보간)
│   ├── regions.ts          # 권역 정의·GPS/주소 매핑
│   ├── genres.ts           # 12개 표준 장르 정규화
│   ├── nations.ts          # 국가 정규화
│   ├── catalog/            # 서버사이드 극장·영화·상영 데이터 집계
│   ├── reports/            # 제보 타입·저장·Discord 전송
│   ├── supabase/           # Supabase client + React Query hooks
│   ├── admin/              # 크롤러·KMDB·어드민 로직
│   ├── analytics/          # 이벤트 트래킹 클라이언트
│   └── adapters/           # 위치·스토리지 어댑터
│
├── hooks/                  # 재사용 React 훅 (useIsDark, useIsDesktopLayout …)
│
└── types/                  # 공유 TypeScript 타입
```

---

## 로드맵

| Phase | 내용 | 상태 |
|-------|------|------|
| 1 | 디자인 시스템, 토큰, 컴포넌트 | ✅ 완료 |
| 2 | 지도, 극장 탐색, 바텀시트, 지하철 오버레이 | ✅ 완료 |
| 3 | 영화·감독 검색, 상영시간표, 필터 시스템 | ✅ 완료 |
| 4 | 제보하기, Discord 운영 봇, 수도권 극장 확대 | ✅ 완료 |
| 5 | 지역 필터, 거리 표시, 감독 필터, 스프링 애니메이션 | ✅ 완료 |
| 6 | 큐레이션 섹션, Discord 컨펌 파이프라인 | ✅ 완료 |
| 7 | 계정 — 카카오·구글 로그인, 4탭 개편, 프로필 | ✅ 완료 |
| 8 | 관심 — 영화·감독·극장 등록, 지도 하이라이트, 관심 목록 | ✅ 완료 |
| 9 | 소식 — 관심 대상 새 상영 알림, 알림 설정 | ✅ 완료 |
| 10 | 네이티브 앱(Expo React Native 셸, [`mobile/`](mobile/)) | 진행 중 |

---

## 로컬 실행

```bash
npm install
npm run dev   # → http://localhost:3000
```

> Node 18+, `.env.local` 환경 변수 필요 (Supabase URL·키, 지도 타일 키 등 — 전체 목록은 [`docs/INFRA.md`](docs/INFRA.md#환경-변수)).  
> 이 프로젝트는 Turbopack을 사용하지 않습니다 (`--webpack` 강제).

지도 타일은 `NEXT_PUBLIC_CARTO_API_KEY`가 없으면 CARTO가 타일 이미지에 "API KEY REQUIRED"
워터마크를 구워서 내보냅니다. HTTP 200으로 응답하므로 요청 실패로는 잡히지 않습니다.
키는 무료이고 [carto.com/basemaps/apikey](https://carto.com/basemaps/apikey/)에서 발급합니다.

분석 도구 설정과 이벤트/대시보드 정의는 [`docs/ANALYTICS.md`](docs/ANALYTICS.md)에 정리되어 있습니다.

---

## 데이터베이스

### 자동 정리

**3일 이상 지난 상영시간표 자동 삭제** (PostgreSQL pg_cron)
- 매일 새벽 3시(UTC) 자동 실행
- 대상: `show_date < CURRENT_DATE - INTERVAL '3 days'`인 `showtimes` 레코드
- Job ID: `cleanup-old-showtimes`
- 수동 실행: `DELETE FROM showtimes WHERE show_date < CURRENT_DATE - INTERVAL '3 days';`

---

## 저작권

지도 타일: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, © [CARTO](https://carto.com/attributions)  
지하철 데이터: Kaggle Seoul Subway Geospatial Data (CC0 Public Domain)

### 이메일 상영 소식

실행 환경은 Node.js 22 이상입니다. 이메일 발송 작업도 같은 버전을 사용합니다.

선택형 이메일 등록 팝업과 월·금 오전 9시 요약 발송을 지원합니다. 기본값은 비활성이며, SQL 적용·Gmail 연결·환경 설정 후 활성화합니다. [이메일 알림 운영 안내](docs/RUNBOOK-email-notifications.md)와 [구현 범위](docs/PLAN-email-newsletter.md)를 참고하세요.
