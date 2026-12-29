import { WEB_SCREENS } from './web-screens.ts';

/** 네이티브 탭 이름 — src/app/(tabs)의 라우트 이름과 같다 */
export type TabName = 'map' | 'index' | 'feed' | 'my';

/** 웹뷰가 놓인 자리 — 탭이거나, 탭 위에 뜨는 공용 웹뷰(src/app/web.tsx) */
export type WebViewHost = TabName | 'web';

/**
 * 사이트 밖이지만 웹뷰 안에서 열어야 하는 호스트 — 카카오 로그인은 웹뷰 안에서 끝나야 세션 쿠키가 남는다.
 * 이 목록과 사이트 밖의 나머지 주소는 인앱 브라우저로 연다.
 */
export const IN_WEBVIEW_HOSTS = ['kauth.kakao.com', 'accounts.kakao.com', 'logins.daum.net'];

/**
 * 웹뷰가 이동하려는 주소를 어디서 열지 정한다. React Native에 의존하지 않는 순수 함수.
 *
 * - stay:      지금 웹뷰 안에서 이동 (상세 화면 등)
 * - switchTab: 다른 탭이 맡는 경로 — 그 탭으로 전환해서 연다 (공용 웹뷰는 닫고 간다)
 * - browser:   사이트 밖 주소 — 인앱 브라우저로 연다 (예매 사이트 등)
 */
export type NavigationDecision =
  | { kind: 'stay' }
  | { kind: 'switchTab'; tab: TabName; url: string }
  | { kind: 'browser'; url: string };

/**
 * 각 탭이 맡는 경로. 상영작 탭('/')은 루트만 맡고, 상세 경로는 어느 탭에서든 그 자리에서 연다.
 * 주입 스크립트도 이 표를 그대로 받아 쓴다.
 */
export const TAB_ROUTES: readonly { tab: TabName; path: string; prefix: boolean }[] = [
  { tab: 'map', path: '/map', prefix: false },
  { tab: 'index', path: '/', prefix: false },
  { tab: 'feed', path: '/feed', prefix: true },
  { tab: 'my', path: '/my', prefix: true },
];

export function tabForPath(pathname: string): TabName | null {
  const route = TAB_ROUTES.find(
    (r) => pathname === r.path || (r.prefix && pathname.startsWith(`${r.path}/`)),
  );
  return route?.tab ?? null;
}

/**
 * 탭이 맡는 경로지만 이 자리에서 그대로 여는 것.
 * 관심 목록(/my/favorites)은 MY 탭 소유지만 공용 웹뷰가 여는 화면이기도 하다.
 */
export function stayPathsFor(host: WebViewHost): string[] {
  return host === 'web' ? WEB_SCREENS.map((screen) => screen.path) : [];
}

/** 이 자리를 떠나 다른 탭에서 열어야 하는 경로면 그 탭, 아니면 null */
export function tabToSwitch(host: WebViewHost, pathname: string): TabName | null {
  if (stayPathsFor(host).includes(pathname)) return null;
  const owner = tabForPath(pathname);
  return owner === host ? null : owner;
}

/** 웹뷰에 주입하는 tabToSwitch — 함수는 웹뷰로 못 넘겨서 따로 적는다. 둘이 같은지는 테스트가 검사한다 */
export const TAB_TO_SWITCH_JS = `function tabToSwitch(routes, stayPaths, host, path) {
    if (stayPaths.indexOf(path) >= 0) return null;
    for (var i = 0; i < routes.length; i++) {
      var r = routes[i];
      if (path === r.path || (r.prefix && path.indexOf(r.path + '/') === 0)) return r.tab === host ? null : r.tab;
    }
    return null;
  }`;

export function pathForTab(tab: TabName): string {
  return TAB_ROUTES.find((r) => r.tab === tab)!.path;
}

/** 우리 사이트 주소인가 — 웹뷰에서 열지, 브리지 메시지를 받을지 정하는 기준 */
export function isSiteUrl(rawUrl: string, siteUrl: string): boolean {
  try {
    return new URL(rawUrl).host === new URL(siteUrl).host;
  } catch {
    return false;
  }
}

export function decideNavigation(rawUrl: string, siteUrl: string, host: WebViewHost): NavigationDecision {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { kind: 'stay' };
  }
  // about:blank·data:·blob:은 웹뷰가 처리하고, tel:·mailto: 등은 WebView의 originWhitelist가 시스템 앱으로 넘긴다
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { kind: 'stay' };

  if (!isSiteUrl(rawUrl, siteUrl)) {
    return IN_WEBVIEW_HOSTS.includes(url.hostname) ? { kind: 'stay' } : { kind: 'browser', url: rawUrl };
  }

  const tab = tabToSwitch(host, url.pathname);
  if (tab) return { kind: 'switchTab', tab, url: url.toString() };
  return { kind: 'stay' };
}
