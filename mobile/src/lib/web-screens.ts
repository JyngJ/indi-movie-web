/**
 * 공용 웹뷰(src/app/web.tsx)가 열 수 있는 화면.
 * 앱 스킴으로 앱 밖에서도 열리는 라우트라서 주소가 아니라 이 표의 key만 받는다.
 * React Native에 의존하지 않는다.
 */
export const WEB_SCREENS = [
  { key: 'favorites', path: '/my/favorites', title: '관심 목록' },
  { key: 'report', path: '/more?page=report', title: '버그 리포트' },
  { key: 'attribution', path: '/more?page=attribution', title: '출처 표기' },
  { key: 'terms', path: '/terms', title: '이용약관' },
  { key: 'privacy', path: '/privacy', title: '개인정보 처리방침' },
  { key: 'faq', path: '/faq', title: '자주 묻는 질문' },
] as const;

export type WebScreen = (typeof WEB_SCREENS)[number];

/** 라우트 파라미터 → 화면. 표에 없는 값(주소, 중복 파라미터 등)은 null */
export function findWebScreen(page: unknown): WebScreen | null {
  return WEB_SCREENS.find((screen) => screen.key === page) ?? null;
}

/** 지금 주소에 맞는 앱 헤더 제목. 상세처럼 표에 없는 화면은 본문에 제목이 있어서 비워 둔다 */
export function webScreenTitle(rawUrl: string): string {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return '';
  }
  const screen = WEB_SCREENS.find((s) => {
    const target = new URL(s.path, 'https://site.invalid');
    // FAQ의 제보 버튼은 /more?page=report&category=…로 간다 — 표에 있는 쿼리만 맞으면 같은 화면이다
    return (
      target.pathname === url.pathname &&
      [...target.searchParams].every(([name, value]) => url.searchParams.get(name) === value)
    );
  });
  return screen?.title ?? '';
}
