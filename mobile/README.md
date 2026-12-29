# 영화볼지도 iOS 앱

React Native(Expo) 앱이에요. 하단 탭 바는 네이티브, 각 탭 화면은 운영 사이트(이 레포 루트의 웹 앱)를 웹뷰로 띄워요.
화면·데이터·로그인 서버는 웹(루트)이 맡고, 이 폴더는 네이티브 셸과 웹 ↔ 앱 연결을 맡아요.

## 구조

```
┌──────────────────────┐
│  웹뷰 (탭마다 하나)    │  운영 사이트 /map · / · /feed · /my
│  + 주입 스크립트       │  웹 탭 바 숨김 · 위치 연결 · 탭 링크 가로채기
├──────────────────────┤
│ 지도  상영작  소식  MY │  NativeTabs (UITabBarController)
└──────────────────────┘
```

| 경로 | 내용 |
|---|---|
| `src/app/_layout.tsx` | 루트 Stack — 탭 위에 화면을 띄운다 |
| `src/app/(tabs)/_layout.tsx` | 네이티브 탭 바 — 순서·이름은 웹 GlobalNav와 같음 |
| `src/app/(tabs)/{map,index,feed}.tsx` · `my/index.tsx` | 탭 화면 — 각자 `TabWebView` 하나. MY는 안에 Stack을 하나 더 둔다 |
| `src/app/web.tsx` | 공용 웹뷰 — `/web?page=terms`처럼 이름을 받아 탭 위에 연다. 헤더와 뒤로가기는 앱이 그린다 |
| `src/lib/web-screens.ts` | 공용 웹뷰가 열 수 있는 화면 목록(이름·주소·제목) |
| `src/components/site-webview.tsx` | 웹뷰 + 네이티브 연결(위치, 외부 링크, 오프라인). 탭과 공용 웹뷰가 함께 쓴다 |
| `src/lib/offline-retry.ts` | 오프라인 안내에서 다시 시도하면 실패한 탭을 모두 다시 불러온다 |
| `src/components/tab-webview.tsx` | 탭의 웹뷰 — 처음 열 때 만들고 계속 둔다 |
| `src/lib/navigation-policy.ts` | 주소를 어디서 열지 정하는 순수 함수 — 지금 웹뷰 / 다른 탭 / 인앱 브라우저 |
| `src/lib/web-bridge/injected-script.ts` | 웹 문서에 주입하는 스크립트 |
| `src/lib/web-bridge/viewport.ts` | 주입 스크립트 중 화면 확대 막기 |
| `src/lib/web-bridge/geolocation.ts` | 웹의 위치 요청을 `expo-location`으로 처리 |
| `src/lib/tab-navigation.ts` | 탭 사이 이동 요청 전달 |

### 웹과 앱이 만나는 지점

- **UA 표식** `YeonghwaApp/<버전>` — 웹이 앱 여부를 판정할 때 쓴다
- **웹 탭 바 숨김** — `nav[aria-label="주요 메뉴"]`를 숨기고 `--nav-mobile-height`를 네이티브 탭 바 높이(49px)로(iOS 26 탭 바가 콘텐츠 위에 떠 있어 0이면 바텀 시트가 가려진다). 웹 마크업이 바뀌면 깨지므로, 웹이 앱 분기를 갖게 되면 웹 쪽으로 옮긴다
- **웹 헤더 숨김** — 공용 웹뷰에서는 웹의 헤더와 뒤로가기도 숨기고 `--nav-mobile-height`를 0으로 준다. 화면마다 마크업이 달라 선택자를 `injected-script.ts`에 따로 적었다. 웹 마크업이 바뀌면 같이 고친다
- **확대 막기** — viewport에 `maximum-scale=1, user-scalable=no`를 더한다. React가 원래 값의 태그를 다시 넣으므로 `head`를 지켜보며 매번 막는다. 지도 확대는 Leaflet이 직접 처리해 그대로 된다
- **위치** — `navigator.geolocation`·`permissions.query`를 네이티브로 바꿔 끼운다. WKWebView 기본 구현은 사이트 권한을 한 번 더 묻는다
- **탭 전환** — 다른 탭 경로(`/map`, `/`, `/feed*`, `/my*`)로 가는 이동을 네이티브 탭 전환으로 넘긴다. 링크 클릭은 클릭 단계에서 막고, 코드 이동(`router.push`)은 `history.pushState`를 감싸서 잡은 뒤 원래 탭을 한 칸 뒤로 돌린다
- **외부 링크** — 사이트 밖 주소(예매 사이트 등)는 인앱 브라우저. 카카오 로그인 도메인만 웹뷰 안에서 연다

## 개발

- Xcode 27, Node 24, CocoaPods (`pod install`은 UTF-8 로케일 필요: `export LANG=en_US.UTF-8`)
- `npm install`

| 명령 | 하는 일 |
|---|---|
| `npm run ios` | 개발 빌드 + 시뮬레이터 실행 |
| `npm run prebuild` | `ios/` 다시 생성 (`app.json`·플러그인 변경 후) |
| `npm test` | 순수 함수 테스트 |
| `npm run typecheck` · `npm run lint` | 타입·린트 |

`ios/`는 생성물이라 커밋하지 않는다. 네이티브 설정은 `app.json`과 config plugin으로만 바꾼다.

### 테스트 빌드 (프리뷰·로컬 웹)

```bash
EXPO_PUBLIC_SITE_URL=https://<preview>.vercel.app npm run ios
```

### 공용 웹뷰 열어 보기

아직 들어가는 메뉴가 없어서 딥링크로 확인한다. 이름은 `favorites` · `report` · `attribution` · `terms` · `privacy` · `faq`.

```bash
xcrun simctl openurl booted "yeonghwabolzido://web?page=terms"
```

## 알려진 사항

- 카카오 로그인은 웹뷰 안에서 진행돼요. 구글 로그인은 웹뷰에서 막혀요(구글 정책).
- 다른 탭으로 넘어갈 때 대상 탭은 그 주소로 새로 불러와요(지도 위치 등 상태가 초기화돼요). 대상이 탭 루트 그대로면 상태를 유지해요.
- 한 탭에서 로그인하면 다른 탭은 새로고침해야 반영돼요(쿠키는 공유).
