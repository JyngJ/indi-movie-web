Expo/React Native 모바일 앱이다. 모바일 우선 패턴, 성능, 크로스 플랫폼 호환성을 우선한다.

## Expo는 바뀌었다 — 학습 데이터를 믿지 말 것

Expo는 SDK 릴리스마다 호환이 깨지는 변경을 낸다. 기억하는 API는 이름이 바뀌었거나, 옮겨졌거나, 없어졌을 가능성이 높다. Expo·EAS·React Native API를 건드리는 코드를 쓰기 전에:

1. `package.json`에서 `expo` 패키지의 메이저 버전을 확인한다.
2. 그 버전의 문서를 가져온다: `https://docs.expo.dev/versions/v<major>.0.0/`
3. 그 밖의 내용은 https://docs.expo.dev/llms.txt 를 가져온다 — Expo 전체 문서 목록과, LLM이 흔히 잘못 아는 내용의 정정이 들어 있다. 거기 링크를 따라 필요한 페이지를 읽고, 기억으로 답하지 말 것.

## 명령

프로젝트가 bun을 쓰면(`bun.lock`이 있으면) `npx` 대신 `bunx`를 쓴다.

```bash
npx expo install <package>  # npm/yarn/pnpm/bun add 대신 항상 이것 — SDK와 호환되는 버전을 골라 준다
npx expo start              # 개발 서버 실행
npx expo lint               # 린트
npx tsc --noEmit            # 타입 검사
npx expo-doctor             # 의존성·설정 문제 진단
npx expo install --fix      # 호환되지 않는 패키지 버전 수정
```

작업을 끝냈다고 하기 전에 린트와 타입 검사를 돌린다.

## 내비게이션·라우팅

- 모든 내비게이션은 **Expo Router**로 한다. 라우트는 `src/app/`에 있다 — 그 안의 파일은 전부 화면이고, `_layout.tsx`가 내비게이터를 정의한다. 라우트가 아닌 코드(컴포넌트·훅·유틸)는 `src/app/` 밖에 둔다.
- `Link`, `router`, `useLocalSearchParams`는 `expo-router`에서 가져온다.
- 문서: https://docs.expo.dev/router/introduction.md

## EAS로 빌드하기

EAS로 클라우드에서 앱을 빌드·서명·제출하고(`eas build`, `eas submit`), 무선 업데이트를 배포한다(`eas update`) — 로컬 Xcode나 Android Studio가 없어도 된다. EAS CLI는 Bun 프로젝트면 `bunx eas-cli <command>`, 아니면 `npx eas-cli@latest <command>`로 실행한다. 문서 예시의 `eas`는 이것으로 바꿔 읽는다.
문서: https://docs.expo.dev/eas/index.md

## 규칙

- `ios/`·`android/` 폴더가 없으면 생성되는 폴더다(Continuous Native Generation). 손으로 만들거나 고치지 말 것 — 네이티브 동작은 `app.json`과 config plugin으로 설정한다.
- Expo Go에는 기본 포함된 네이티브 모듈만 들어 있다. 네이티브 코드가 있는 라이브러리를 추가하면 개발 빌드가 필요하다: 로컬은 `npx expo run:ios|android`, 클라우드는 `eas build --profile development`.
- 서드파티 라이브러리보다 Expo 권장 모듈을 우선하고, 의존성을 추가하기 전에 쓸 수 있는 스킬이 있는지 확인한다. 문서: https://docs.expo.dev/versions/latest/index.md
