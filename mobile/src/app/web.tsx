import { router, Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useEffect, useRef, useState } from 'react';
import type WebView from 'react-native-webview';
import type { WebViewNavigation } from 'react-native-webview';

import { SiteWebView } from '@/components/site-webview';
import { SITE_URL } from '@/constants/site';
import { decideNavigation, type TabName } from '@/lib/navigation-policy';
import { hideSplashOnce } from '@/lib/splash';
import { handOffTabUrl, hrefForTab } from '@/lib/tab-navigation';
import { findWebScreen, webScreenTitle, type WebScreen } from '@/lib/web-screens';

/**
 * 공용 웹뷰 — `/web?page=terms`처럼 화면 이름을 받아 탭 위에 띄운다. 이름 목록은 lib/web-screens.ts.
 * 헤더와 뒤로가기는 앱이 그리고, 웹의 것은 주입 스크립트가 숨긴다.
 */
export default function WebRoute() {
  const { page } = useLocalSearchParams();
  const screen = findWebScreen(page);
  // key — 이 화면이 떠 있을 때 딥링크로 다른 화면을 열면 웹뷰와 이동 기록을 새로 시작한다
  return screen ? <CommonWebView key={screen.key} screen={screen} /> : <UnknownPage />;
}

/** 앱 밖에서 목록에 없는 화면을 열려고 한 경우 — 아무것도 열지 않고 아래에 깔린 탭으로 돌아간다 */
function UnknownPage() {
  useEffect(() => {
    // 콜드 스타트에서는 canGoBack()이 아직 false라 back()을 쓸 수 없다. replace('/')는 탭을 한 벌 더 쌓는다
    router.dismiss();
  }, []);
  return null;
}

function CommonWebView({ screen }: { screen: WebScreen }) {
  const ref = useRef<WebView>(null);
  const navigation = useNavigation();
  const [title, setTitle] = useState<string>(screen.title);
  const [canGoBack, setCanGoBack] = useState(false);
  const leaving = useRef(false);

  // 헤더의 뒤로가기 — 웹뷰 안에 이전 화면이 있으면 화면을 닫지 않고 그리로 간다
  usePreventRemove(canGoBack, ({ data }) => {
    if (data.action.type === 'POP' || data.action.type === 'GO_BACK') ref.current?.goBack();
    else navigation.dispatch(data.action);
  });

  /** 탭이 맡는 주소 — 이 화면을 닫고 그 탭에서 연다. 한 번의 이동이 여러 경로로 알려져서 처음 것만 받는다 */
  const leaveToTab = (tab: TabName, url: string) => {
    if (leaving.current) return;
    leaving.current = true;
    handOffTabUrl(tab, url);
    router.dismissTo(hrefForTab(tab));
  };

  // react-native-webview가 pushState·replaceState·popstate도 알려 줘서 Next.js 클라이언트 이동 뒤에도 맞는다
  const onNavigationStateChange = (state: WebViewNavigation) => {
    setCanGoBack(state.canGoBack);
    setTitle(webScreenTitle(state.url));
    // 주입 스크립트가 못 잡는 replaceState — 로그인하지 않은 관심 목록은 웹이 /my로 바꿔치기한다.
    // 이미지를 받는 동안은 loading이 true로 오므로 로드가 끝나기를 기다리지 않는다(웹 MY가 그대로 보인다)
    const decision = decideNavigation(state.url, SITE_URL, 'web');
    if (decision.kind === 'switchTab') leaveToTab(decision.tab, decision.url);
  };

  return (
    <>
      {/* 웹뷰 안에 이전 화면이 있으면 옆으로 밀기도 웹뷰가 받는다 */}
      <Stack.Screen options={{ title, gestureEnabled: !canGoBack }} />
      <SiteWebView
        host="web"
        webViewRef={ref}
        initialUrl={`${SITE_URL}${screen.path}`}
        onSwitchTab={leaveToTab}
        onNavigationStateChange={onNavigationStateChange}
        // 딥링크로 이 화면이 먼저 열리면 상영작 탭은 아직 만들어지지 않는다 — 시작 화면을 여기서 내린다
        onLoadEnd={hideSplashOnce}
      />
    </>
  );
}
