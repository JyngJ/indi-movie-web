이 폴더(`mobile/`)는 Expo(React Native) 모바일 앱이다. 루트(웹)의 Next.js·UI 감사 규칙은 `src/` 웹 코드용이라 여기에는 적용하지 않는다. 디자인과 화면 문구는 웹을 원본으로 따른다(아래 「디자인·문구」). 브랜치·PR은 루트 `AGENTS.md`의 규칙에 아래 「브랜치·PR」을 더해 따른다. 모바일 우선 패턴·성능·크로스 플랫폼 호환성을 우선적으로 생각한다.

## 브랜치·PR

GitHub의 `main`에는 보호 설정이 없어 잘못 push하면 그대로 들어간다(2026-12-29 확인). 올리기 전에 아래를 지킨다.

### 만들 때

```bash
git fetch origin
git switch --no-track -c feature/app-<설명> origin/main
```

- 이름은 `<종류>/app-<설명>`, 영문 소문자와 하이픈만 쓴다. 종류는 루트 규칙과 같다(`feature` · `fix` · `docs` · `refactor` · `chore` · `experiment`). 예: `fix/app-geo-watch-cleanup`
- `--no-track`을 빼지 않는다. 빼면 upstream이 `origin/main`으로 잡히고, `git push`가 실패하면서 `git push origin HEAD:main`을 하라고 안내한다. 이 명령은 `main`에 바로 올리므로 실행하지 않는다.
- worktree에서는 `main`으로 옮겨 갈 수 없을 때가 있다(다른 worktree가 쓰는 중). 위 명령은 옮겨 가지 않고도 최신 `main`에서 딴다.
- Orca가 worktree를 만들며 붙인 브랜치(`kkyom/…`)에서는 작업하지 않는다. 위 명령으로 새로 딴다.
- 이미 머지된 브랜치에 이어서 작업하지 않는다. `main`에서 새로 딴다.

### 담는 것

- 앱 브랜치는 `mobile/`만 바꾼다. 앱에 필요한 웹 변경(계획 문서의 PR-W1 등)은 `app-` 없는 웹 브랜치와 PR로 나눈다. 웹 파일이 섞이면 머지할 때 웹도 배포된다.
- 웹과 앱을 같이 고쳐야 깨지지 않을 때만 한 PR에 담고, 바꾼 웹 파일과 이유를 PR 본문에 적는다.
- `git add -A`·`git add .`을 쓰지 않고 파일을 지정해 담는다. 루트의 `pnpm-lock.yaml`·`pnpm-workspace.yaml`은 커밋하지 않는다(이 레포는 npm을 쓴다).

### 올리기 전

push와 PR 생성은 사용자가 말할 때만 한다. 먼저 확인한다.

```bash
git fetch origin
git branch --show-current                  # <종류>/app-<설명> 인가 (main이면 멈춘다)
git log --oneline origin/main..HEAD        # 이번 작업의 커밋만 있는가
git diff --name-only origin/main...HEAD    # mobile/ 밖의 파일이 없는가
```

하나라도 다르면 올리지 않고 사용자에게 알린다. 모두 맞으면 올린다.

```bash
git push -u origin HEAD
gh pr create --base main
```

`git push -u origin HEAD`는 지금 브랜치와 같은 이름으로 올린다. `main`에서 실행하면 `main`에 올라가므로 이름부터 확인한다. `experiment/` 브랜치로는 PR을 열지 않는다.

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
