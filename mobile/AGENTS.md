이 폴더(`mobile/`)는 Expo(React Native) 모바일 앱이다. 루트(웹)의 Next.js·UI 감사·화면 문구 규칙은 `src/` 웹 코드용이라 여기에는 적용하지 않는다. 브랜치·PR 규칙은 루트 `AGENTS.md`를 따른다. 모바일 우선 패턴·성능·크로스 플랫폼 호환성을 우선적으로 생각한다.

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
