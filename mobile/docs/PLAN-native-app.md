# 영화볼지도 네이티브 앱 전환 계획

> 작성 2026-09-16 · 개정 2026-10-05, 2026-12-11, 2026-12-28 · 위치 `mobile/` (2026-12 `kkyom/indi-movie-app`에서 웹 레포로 통합)
> 출시 순서 확정: **iOS 먼저, Android 나중**
> 2026-10-01 셸을 Capacitor에서 **Expo(React Native)** 로 바꿨다. 로그인은 **구글·카카오·Apple 3종**이다(2026-12-28 변경). 화면별 계획과 최신 결정은 [`PLAN-app-screens.md`](./PLAN-app-screens.md).

---

## 0. 전제와 제약

| 항목 | 내용 |
|---|---|
| 저장소 | `JyngJ/indi-movie-web` 한 곳 — 웹은 루트(`src/`), 앱(Expo 셸·빌드 설정·스토어 자산)은 `mobile/`. 모든 변경은 브랜치 + **PR**로 하고, 머지는 웹 소유자 승인 후 |
| Supabase | 웹 소유자의 프로젝트. 테이블 추가·RLS 변경은 **권한 요청 필요** |
| 크롤러 RPi | 웹 소유자 운영. 알림 발송 배치가 여기서 돈다 |
| 웹 스택 | Next.js 16 App Router, 서버 렌더링 의존(`force-dynamic`·ISR·`proxy.ts` 세션 갱신) → **정적 번들 추출 불가** |
| 기존 자산 | `src/lib/adapters/`(storage·location·share), 알림 파이프라인(발송만 꺼짐), 계정 삭제 RPC, safe-area 대응 |

§2는 앱에 필요한 웹(`src/`) 쪽 작업 4건이다. 화면을 RN으로 옮기는 방향은 §6.

---

## 1. 방식

**Expo(React Native) 셸 + 네이티브 탭 바 + 탭별 웹뷰**. 탭 바와 탭 전환은 네이티브(`expo-router`의 `NativeTabs`)가 맡고, 각 탭(지도·상영작·소식·MY)은 운영 도메인(`www.xn--hq1bv8o5phw2d7wt.com`)의 해당 경로를 `react-native-webview`로 띄운다. 로그인·푸시·공유·위치는 네이티브 모듈이 맡는다.

선택 이유
- 웹이 서버 렌더링에 깊게 의존해서 정적 번들을 뽑을 수 없다. 화면은 웹을 그대로 띄운다.
- 상영 데이터가 매일 바뀌므로 오프라인 번들의 이득이 거의 없다.
- 앱이 웹 UI를 통째로 복제하면 같은 화면을 두 벌로 관리하게 된다. 화면은 웹을 띄우고, RN 요소가 필요한 화면만 골라 옮긴다(§6).
- Capacitor 대신 RN을 고른 이유: 탭 바·탭 전환·스플래시가 진짜 네이티브라 "웹사이트를 감싼 앱"으로 덜 보인다(4.2 대응). 이후 화면 일부를 네이티브로 옮길 길도 열려 있다. Capacitor `server.url`이 공식 지원 경로 밖이라는 문제도 없어진다.

받아들이는 위험
- 웹이 마크업을 바꾸면 앱의 주입 스크립트(`mobile/src/lib/web-bridge/injected-script.ts`)가 깨질 수 있다. 지금은 웹 탭 바 숨김(`nav[aria-label="주요 메뉴"]`)과 탭 경로 링크 가로채기가 웹 마크업에 의존한다. §2 PR-W1(앱 모드 인식)이 들어가면 이 부분을 웹 쪽 분기로 옮긴다.
- 탭마다 웹뷰가 따로라 탭끼리 화면 상태(스크롤·필터)를 공유하지 않는다. 로그인 쿠키는 같은 WKWebView 저장소를 쓰므로 공유된다.
- Apple 심사 4.2 / 4.2.2 — §5에서 대응한다.

---

## 2. 웹(`src/`) 쪽 작업 (임계 경로)

앱에 필요한 웹 변경을 웹 소유자의 부담이 적은 순서로 정리했다. 누가 구현할지(앱 쪽이 PR을 올릴지, 웹 소유자가 구현할지)는 웹 소유자와 협의해 정한다(§7).

### PR-W1 · 앱 모드 인식 (필수, 작음)
- User-Agent에 앱 표식(`YeonghwaApp/1.0`)이 있으면 `isNativeApp()`이 참이 되는 모듈 추가
- 앱에서 숨길 것: 웹 하단 탭 바(지금은 주입 CSS로 숨김), 가로 회전 차단 오버레이, 웹 전용 안내, FAQ의 "앱 없음" 문구
- 기존 감사 게이트(`audit:ui:check`·`audit:writing:check`) 통과 상태로 제출

### PR-W2 · 네이티브 로그인 브리지 (필수, iOS 심사 직결)
문제: Apple 로그인은 시스템 화면(`expo-apple-authentication`)에서 끝나고, 그 결과가 WebView 안 Supabase 세션으로 자동으로 넘어오지 않는다.

해결(2026-12-28 변경): 네이티브가 받은 구글·Apple `id_token`을 웹 서버 경로에 넘기고, 서버가 카카오 콜백처럼 웹 세션을 만든다. RN은 웹뷰에서 액세스 토큰만 받는다. 근거와 시험 결과는 [`PLAN-app-screens.md`](./PLAN-app-screens.md) §4
- Supabase 대시보드에 **Apple 프로바이더 활성화** 필요(권한 요청 항목)
- 카카오: 지금은 카카오 인증 주소(`kauth.kakao.com` 등)를 웹뷰 안에 남겨 둬서(`navigation-policy.ts`의 `IN_WEBVIEW_HOSTS`) 웹 OAuth가 웹뷰 안에서 끝나고, 별도 브리지 없이 동작한다. 카카오톡 앱 간편로그인이 필요해지면 네이티브 SDK + 같은 브리지로 옮긴다 — 웹 카카오 로그인이 이미 `signInWithIdToken` 방식이라 nonce 처리를 재사용할 수 있다.

### PR-W3 · 딥링크 검증 파일 (필수, 작음)
- `public/.well-known/apple-app-site-association` (Content-Type `application/json`, 확장자 없음)
- `public/.well-known/assetlinks.json`
- 퓨니코드 도메인에서의 동작은 실기기로 검증한다

### PR-W4 · 푸시 발송 (알림을 켤 경우)
- `device_tokens` 테이블 + RLS (Supabase 권한 요청)
- 푸시 전용 설정 추가(`push_new_screening`, `push_last_week`) — 이유는 `PLAN-app-screens.md` §5
- `src/lib/notifications/dispatch.ts`의 sender 자리에 푸시 sender 연결(Expo Push 또는 FCM/APNs 직접, §7) — 중복 방지는 기존 로직 재사용. 방해 금지 시간에 걸린 발송은 지금 버려지므로 9시 이후에 보내도록 고친다
- RPi crontab에서 `notify:favorites` 실행 시 발송이 켜지도록 협의

> 토큰 **등록**은 WebView 안에서 Supabase 클라이언트로 직접 할 수 있어 웹 코드 변경이 적다. **발송**은 웹 소유자 영역이라 협의가 필수다.

---

## 3. 앱(`mobile/`)에서 하는 일

```
mobile/
├── src/
│   ├── app/              # expo-router 라우트 — _layout(NativeTabs) + 탭 4개(map·index·feed·my)
│   ├── components/       # site-webview(탭별 웹뷰), offline-view(로드 실패 화면)
│   ├── lib/
│   │   ├── navigation-policy.ts   # 주소를 어디서 열지 정하는 순수 함수(stay·switchTab·browser)
│   │   ├── tab-navigation.ts
│   │   └── web-bridge/            # 주입 스크립트, 웹↔앱 메시지, 네이티브 위치 연결
│   └── constants/        # 사이트 주소, 테마
├── assets/               # 아이콘·스플래시
├── plugins/              # config plugin (iOS 27 씬 생명주기)
├── docs/
└── app.json              # 네이티브 설정 — ios/·android/는 생성물(CNG)이라 직접 고치지 않는다
```

- 스플래시·아이콘, 세로 고정, 상태바, 네이티브 탭 바 (완료)
- 웹 탭 바 숨김, 다른 탭 경로 링크를 네이티브 탭 전환으로 넘기기 (완료, 주입 스크립트)
- 위치를 네이티브 권한으로 연결 — `navigator.geolocation` 폴리필 (완료)
- 외부 예매 링크를 인앱 브라우저(`expo-web-browser`)로 여는 네비게이션 정책 (완료)
- 오프라인·로드 실패 화면 (완료)
- 로그인 3종(구글·카카오·Apple) 연동과 세션 연결 — `PLAN-app-screens.md` §4
- 푸시 수신·권한·토큰 획득(`expo-notifications`)
- 카카오톡 앱 전환(`kakaotalk://`)·`intent://` 스킴 처리
- Android 뒤로가기, iOS 스와이프 뒤로가기(웹뷰 히스토리)
- 스토어 자산, 심사 노트, EAS 릴리스 빌드

브랜치 규칙은 루트 `AGENTS.md`를 따른다(`feature/`·`fix/`·`docs/`, main 직접 작업 금지, PR 없는 머지 금지). Expo 작업 규칙은 `mobile/AGENTS.md`.

---

## 4. 단계별 진행 (iOS 우선)

### Phase 0 — 계정·합의
1. **웹 소유자와 §2 협의** — 가장 먼저. 여기서 막히면 나머지가 무의미하다
2. Apple Developer — 앱 쪽 계정을 쓴다(팀 ID가 `app.json`에 반영됨)
3. Google Play Console — 앱 쪽 개인 계정을 쓴다. **비공개 테스트 트랙을 일찍 열어 14일 시계를 시작한다**
4. 번들 ID 확정(`com.yeonghwabolzido.app`, `app.json`에 반영됨), 푸시 경로 결정(§7)
5. 개인정보처리방침에 푸시 토큰·기기 정보 추가(웹 PR 또는 앱 내 별도 고지)
6. 위치기반서비스사업 신고 해당 여부 확인(방통위)

### Phase 1 — 셸 (완료, `feature/expo-shell`)
Expo 스캐폴딩, 네이티브 탭 바 + 탭별 웹뷰, 스플래시·아이콘, 세로 고정, 오프라인 화면, 인앱 브라우저 정책, 네이티브 위치 연결. 2026-10-05 데모.
→ 남은 일: 실기기에서 전 화면을 돌려 보고 WebView 전용 버그(바텀시트 드래그·키보드·safe-area) 목록을 만든다. 웹뷰 위치 추적 정리도 여기에 포함한다.

### Phase 2 — 인증 (가장 어려움)
카카오 → 구글 → Apple 순으로 붙인다(2026-12-28 변경). 카카오는 웹 작업 없이 바로 붙일 수 있고, 구글과 Apple은 PR-W2를 기다린다.
- Supabase Apple 프로바이더 설정, Sign in with Apple capability(`app.json`의 `ios.usesAppleSignIn`)
- 카카오는 지금 방식(웹뷰 안 OAuth)으로 실기기에서 동작하는 것을 확인했다(2026-12-28). 간편로그인이 필요하면 네이티브 SDK로 전환
- 로그아웃·계정 삭제가 앱에서도 동작하는지 확인
- 카카오 "나에게 보내기"는 쓰지 않는다. 앱 로그인에서는 카카오 토큰을 서버에 저장하지 않는다(`PLAN-app-screens.md` §5)

### Phase 3 — 푸시·네이티브 기능
푸시 연동, 토큰 등록, 권한 요청 시점(첫 실행이 아니라 **관심 하트를 처음 누를 때**), 네이티브 공유 시트, 햅틱.

### Phase 4 — 딥링크
PR-W3 배포 후 Universal Links 검증(`app.json`의 `ios.associatedDomains`). 공유 링크(`/movie/[id]`, `?showtime=`)를 알맞은 탭의 웹뷰로 여는 처리와 푸시 탭 처리.

### Phase 5 — iOS 제출
- Privacy Manifest, 개인정보 라벨(PostHog 수집 항목 반영)
- iPhone 전용(`supportsTablet: false`, 반영됨)
- EAS 빌드 → TestFlight 내부 테스트
- 심사 노트에 네이티브 기능 위치와 푸시 확인 방법을 구체적으로 기재
- 비행기 모드·로그인 없는 상태·계정 삭제 경로를 제출 전 직접 점검

### Phase 6 — Android 출시 (iOS 승인 후)
iOS에서 나온 버그를 반영한 뒤 Play 비공개 테스트 → 프로덕션. 트랙은 Phase 0에서 이미 열려 있다. 탭 아이콘(지금은 SF Symbol만 있어 Android에서 비어 있음)과 뒤로가기는 Android에서 따로 손본다.

---

## 5. Apple 심사 4.2 대응 체크리스트

기능
- [ ] 푸시 알림 (관심 대상 새 상영·막바지) — 가장 설득력 있는 항목
- [ ] 로그인 3종 (구글·카카오·Apple — 소셜 로그인을 제공하므로 Apple 로그인이 4.8 필수)
- [ ] 네이티브 공유 시트
- [ ] 딥링크로 앱 화면 직접 열기
- [x] 위치 권한을 네이티브로 요청
- [x] 네이티브 탭 바

웹사이트처럼 보이지 않게
- [x] 외부 링크는 인앱 브라우저 — 앱을 빠져나가 돌아오지 못하는 경로가 없을 것
- [ ] 브라우저식 푸터·앱 설치 유도·웹 전용 문구 숨김 (웹 탭 바는 숨김 완료)
- [x] 네트워크 없을 때 흰 화면 대신 안내 화면
- [x] 스플래시 이후 첫 화면이 지체 없이 뜰 것 (상영작 탭 로드가 끝난 뒤 스플래시를 내림)

요건
- [ ] 로그인 없이 핵심 기능 사용 가능 (현재 충족)
- [ ] 앱 내 계정 삭제 (`delete_own_account` 존재)
- [ ] 개인정보 라벨·Privacy Manifest

---

## 6. 화면을 RN으로 옮기는 방향

기본은 웹뷰로 화면을 띄우고, RN 요소가 추가로 필요한 화면은 탭 단위로 계속 RN으로 전환한다(B). 웹 쪽 분기(§2 PR-W1)가 들어가기 전까지는 주입 방식(A')으로 웹을 앱에 맞춘다.

| 방식 | 내용 | 비용 |
|---|---|---|
| B. 화면 RN 전환 | `/api/public/*`를 네이티브 HTTP로 호출(CORS 우회)하고 화면을 RN으로 다시 만든다. 셸이 이미 RN이라 탭 단위로 하나씩 옮길 수 있다 | 화면 단위로 따로 산정. API와 같은 레포라 API가 바뀌면 같은 PR에서 앱도 고친다 |
| A'. 주입 방식 (지금) | `injectedJavaScriptBeforeContentLoaded`로 CSS·JS를 주입해 앱 전용 분기를 흉내 낸다 | 웹 마크업 변경에 취약 — §2 PR-W1이 들어가면 웹 분기로 옮긴다 |

---

## 7. 결정 항목

결정됨
- **셸**: Expo(React Native) + 네이티브 탭 바 + 탭별 웹뷰 (2026-10-01)
- **로그인**: 구글·카카오·Apple 3종 (2026-12-28). 웹에서 구글로 가입한 사람이 앱에서도 자기 계정에 들어갈 수 있어야 한다
- **알림 채널**: 앱은 푸시만 쓴다. 카카오톡 알림은 쓰지 않고, 이메일 소식은 웹에서 그대로 쓴다 (2026-12-28)
- **저장소**: 앱을 웹 레포 `mobile/`로 통합 (2026-12)
- **스토어 계정**: Apple Developer·Google Play Console은 앱 쪽 계정을 쓴다. Play Console은 개인 계정이라 프로덕션 출시 전에 비공개 테스트 14일이 필요하다

미결정
1. **푸시 경로** — Expo Push Service를 쓸지, FCM/APNs를 직접 쓸지
2. **Supabase·푸시 설정 소유권** — 웹 소유자 계정에 둘지, 앱용 푸시 설정만 앱 쪽에서 소유할지
3. **§2 작업 분담** — 앱 쪽에서 PR을 작성하고 웹 소유자는 리뷰만 할지, 요구사항만 전달하고 웹 소유자가 구현할지. 웹 소유자와 협의해 정한다
