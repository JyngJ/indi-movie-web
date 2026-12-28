이 폴더(`mobile/`)는 Expo(React Native) 모바일 앱이다. 루트(웹)의 Next.js·UI 감사 규칙은 `src/` 웹 코드용이라 여기에는 적용하지 않는다. 디자인과 화면 문구는 웹을 원본으로 따른다(아래 「디자인·문구」). 브랜치·PR 규칙은 루트 `AGENTS.md`를 따른다. 모바일 우선 패턴·성능·크로스 플랫폼 호환성을 우선적으로 생각한다.

## 디자인·문구

RN 화면도 웹 디자인 시스템이 원본이다. 앱은 받아 쓰기만 한다.

- 색·글자 크기·간격·반경은 `src/styles/tokens.css`에 있는 값만 쓴다. 제목의 굵기·행간·자간은 `src/app/globals.css`의 글자 스타일을 따른다. 컴포넌트의 쓰임은 `src/design-system/guides.ts`를 본다.
- 화면 문구는 `src/design-system/writing.ts`를 따른다.
- 원본에 없는 값이 필요하면 앱에서 만들지 않고 웹 디자인 시스템 담당자(JyngJ)에게 묻는다.
- 탭 바·뒤로 가기 제스처·safe-area·시스템 권한 창·터치 영역(44pt)은 iOS 기본 동작과 Apple 가이드를 따른다.
- 웹 구현에 묶인 동작 규칙(`navStart`, `PanelScrollBody` 등)은 의도만 가져온다. 누르면 바로 반응을 보이고, 불러오는 동안 빈 결과로 단정하지 않는다.

## Expo는 계속 바뀌는 것을 고려한다

Expo는 SDK를 낼 때마다 호환이 깨지는 변경을 넣는다. 알고 있는 API도 이름이 바뀌었거나, 자리를 옮겼거나, 사라졌을 수 있다. Expo·EAS·React Native API를 쓰는 코드를 작성하기 전에 다음을 확인한다.

1. `package.json`에서 `expo`의 메이저 버전을 본다.
2. 그 버전의 문서를 읽는다: `https://docs.expo.dev/versions/v<major>.0.0/`
3. 그 밖의 내용은 https://docs.expo.dev/llms.txt 에서 시작한다. Expo 문서 전체 목록과 LLM이 자주 틀리는 내용의 정정이 들어 있다. 여기서 필요한 페이지를 찾아 읽고, 기억만으로 답하지 않는다.

## 명령

`bun.lock`이 있으면 `npx` 대신 `bunx`를 쓴다.

```bash
npx expo install <package>  # 패키지 추가는 항상 이걸로 — SDK에 맞는 버전을 골라 준다 (npm/yarn/pnpm/bun add 금지)
npx expo start              # 개발 서버
npx expo lint               # 린트
npx tsc --noEmit            # 타입 검사
npx expo-doctor             # 의존성·설정 진단
npx expo install --fix      # 버전이 안 맞는 패키지 고치기
```

작업을 마쳤다고 하기 전에 린트와 타입 검사를 통과시킨다.

## 내비게이션·라우팅

- 내비게이션은 모두 **Expo Router**로 한다. `src/app/`의 파일 하나가 화면 하나이고, `_layout.tsx`가 내비게이터를 정한다. 화면이 아닌 코드(컴포넌트·훅·유틸)는 `src/app/` 밖에 둔다.
- `Link`·`router`·`useLocalSearchParams`는 `expo-router`에서 가져온다.
- 문서: https://docs.expo.dev/router/introduction.md

## EAS 빌드

빌드·서명·스토어 제출(`eas build`, `eas submit`)과 무선 업데이트(`eas update`)는 EAS 클라우드에서 할 수 있다. 로컬에 Xcode나 Android Studio가 없어도 된다. CLI는 `npx eas-cli@latest <command>`로 실행하고(bun 프로젝트는 `bunx eas-cli <command>`), 문서 예시의 `eas`도 이렇게 바꿔 읽는다.
문서: https://docs.expo.dev/eas/index.md

## 규칙

- `ios/`·`android/`는 자동으로 생성되는 폴더다(Continuous Native Generation). 직접 만들거나 고치지 않는다. 네이티브 설정은 `app.json`과 config plugin으로만 바꾼다.
- Expo Go에는 기본 내장된 네이티브 모듈만 있다. 네이티브 코드가 든 라이브러리를 추가했다면 개발 빌드가 필요하다 — 로컬은 `npx expo run:ios|android`, 클라우드는 `eas build --profile development`.
- 서드파티 라이브러리보다 Expo 권장 모듈을 먼저 쓴다. 의존성을 추가하기 전에 쓸 수 있는 스킬이 있는지도 확인한다. 문서: https://docs.expo.dev/versions/latest/index.md
