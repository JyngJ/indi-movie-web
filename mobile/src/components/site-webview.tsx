import { router, useIsFocused } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as WebBrowser from 'expo-web-browser';
import type { LocationSubscription } from 'expo-location';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { OfflineView } from '@/components/offline-view';
import { APP_USER_AGENT, SITE_URL } from '@/constants/site';
import { colors } from '@/constants/theme';
import { decideNavigation, isSiteUrl, pathForTab, type TabName } from '@/lib/navigation-policy';
import { requestTabUrl, subscribeTabUrl, takePendingTabUrl } from '@/lib/tab-navigation';
import { GeoError, getPermissionState, getPosition, watchPosition } from '@/lib/web-bridge/geolocation';
import { buildInjectedScript } from '@/lib/web-bridge/injected-script';
import { parseBridgeMessage, rejectScript, resolveScript } from '@/lib/web-bridge/messages';

// 시작 화면은 처음 보이는 상영작 탭이 로드를 마치면 내린다 (_layout의 preventAutoHideAsync와 짝).
let splashHidden = false;

function hideSplashOnce() {
  if (splashHidden) return;
  splashHidden = true;
  SplashScreen.hideAsync();
}

/** 탭 전환 — 대상이 탭 루트 그대로면 그 탭의 상태(지도 위치 등)를 유지하고 전환만 한다 */
function switchTab(tab: TabName, url: string) {
  const target = new URL(url);
  if (`${target.pathname}${target.search}` !== pathForTab(tab)) requestTabUrl(tab, url);
  router.navigate(tab === 'index' ? '/' : `/${tab}`);
}

function openInBrowser(url: string) {
  WebBrowser.openBrowserAsync(url, {
    controlsColor: colors.accent,
    presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
  });
}

/**
 * 탭 하나가 가진 웹뷰. 탭을 처음 열 때 만들고, 한 번 연 탭은 계속 둔다.
 * 앱 시작 때 네 탭을 한꺼번에 띄우면 보이지 않는 탭도 페이지를 통째로 받는다 —
 * 특히 지도 탭은 CARTO 타일을 받는데, 타일 요청 수가 곧 비용이다(웹 레포 src/lib/map/basemap.ts).
 * 지도를 열지 않은 사람에게도 앱을 켤 때마다 타일 요청이 나가지 않게 한다.
 */
export function SiteWebView({ tab }: { tab: TabName }) {
  const focused = useIsFocused();
  const [opened, setOpened] = useState(focused);
  // 렌더 중 상태 갱신 — 처음 포커스를 받은 그 렌더에서 바로 웹뷰를 만든다(effect를 기다리면 빈 화면이 한 번 그려진다)
  if (focused && !opened) setOpened(true);
  if (!opened) return <View style={styles.container} />;
  return <TabWebView tab={tab} />;
}

/** 운영 사이트의 탭 경로를 띄우고 네이티브 기능을 연결한다 */
function TabWebView({ tab }: { tab: TabName }) {
  const ref = useRef<WebView>(null);
  // 다른 탭이 맡겨 둔 주소가 있으면 거기서, 없으면 탭 기본 경로에서 시작한다
  const initialUri = useMemo(() => takePendingTabUrl(tab) ?? `${SITE_URL}${pathForTab(tab)}`, [tab]);
  // 웹 탭 바 숨김 · 위치 연결 · 탭 전환 가로채기 (injected-script.ts)
  const injected = useMemo(() => buildInjectedScript(tab, new URL(SITE_URL).host), [tab]);
  // 웹 watchPosition 요청 id → 네이티브 위치 구독. 끌 때 remove()가 필요해서 보관한다
  const watches = useRef(new Map<string, LocationSubscription>());

  // 다른 탭이 이 탭으로 보낸 이동 요청 — 웹뷰 안에서 그 주소로 이동한다
  useEffect(
    () =>
      subscribeTabUrl(tab, (url) => {
        ref.current?.injectJavaScript(`location.assign(${JSON.stringify(url)}); true;`);
      }),
    [tab],
  );

  useEffect(() => {
    const subs = watches.current;
    return () => {
      subs.forEach((s) => s.remove());
      subs.clear();
    };
  }, []);

  const reply = (script: string) => ref.current?.injectJavaScript(script);

  /** 웹 → 앱 메시지 처리 — 탭 전환 요청과 navigator.geolocation 대행 */
  const onMessage = async (event: WebViewMessageEvent) => {
    // postMessage는 웹뷰 안의 모든 페이지가 쓸 수 있다 — 카카오 로그인 같은 외부 페이지의 메시지는 받지 않는다
    if (!isSiteUrl(event.nativeEvent.url, SITE_URL)) return;
    const msg = parseBridgeMessage(event.nativeEvent.data);
    if (!msg) return;

    switch (msg.type) {
      case 'switch-tab': {
        const decision = decideNavigation(msg.url, SITE_URL, tab);
        if (decision.kind !== 'switchTab') return;
        switchTab(decision.tab, decision.url);
        if (msg.back) reply('history.back(); true;');
        return;
      }
      case 'geo:permission':
        reply(resolveScript(msg.id, await getPermissionState()));
        return;
      case 'geo:get':
        try {
          reply(resolveScript(msg.id, await getPosition(msg.highAccuracy, msg.timeout)));
        } catch (e) {
          const err = e instanceof GeoError ? e : new GeoError(2, '현재 위치를 확인하지 못했어요');
          reply(rejectScript(msg.id, err.code, err.message));
        }
        return;
      case 'geo:watch':
        try {
          const sub = await watchPosition(
            msg.highAccuracy,
            (pos) => reply(resolveScript(msg.id, pos)),
            (err) => reply(rejectScript(msg.id, err.code, err.message)),
          );
          watches.current.set(msg.id, sub);
        } catch (e) {
          const err = e instanceof GeoError ? e : new GeoError(2, '현재 위치를 확인하지 못했어요');
          reply(rejectScript(msg.id, err.code, err.message));
        }
        return;
      case 'geo:clear':
        watches.current.get(msg.id)?.remove();
        watches.current.delete(msg.id);
        return;
    }
  };

  // 전체 페이지 이동만 여기로 온다(클라이언트 라우팅은 주입 스크립트가 클릭에서 처리).
  // 탭 전환은 여기서 하지 않는다 — 로그인 콜백처럼 리다이렉트로 다른 탭 경로에 닿는 흐름이 끊긴다.
  const onShouldStartLoadWithRequest = (req: ShouldStartLoadRequest) => {
    if (!req.isTopFrame) return true;
    const decision = decideNavigation(req.url, SITE_URL, tab);
    if (decision.kind === 'browser') {
      openInBrowser(decision.url);
      return false;
    }
    return true;
  };

  return (
    <SafeAreaView edges={['top']} style={styles.container}>
      <WebView
        ref={ref}
        source={{ uri: initialUri }}
        style={styles.webview}
        applicationNameForUserAgent={APP_USER_AGENT}
        injectedJavaScriptBeforeContentLoaded={injected}
        onMessage={onMessage}
        onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
        // 예매 링크 등 target="_blank"·window.open → 인앱 브라우저
        javaScriptCanOpenWindowsAutomatically
        onOpenWindow={(e) => {
          const decision = decideNavigation(e.nativeEvent.targetUrl, SITE_URL, tab);
          if (decision.kind === 'browser') openInBrowser(decision.url);
          else ref.current?.injectJavaScript(`location.assign(${JSON.stringify(e.nativeEvent.targetUrl)}); true;`);
        }}
        allowsBackForwardNavigationGestures
        allowsInlineMediaPlayback
        startInLoadingState
        onLoadEnd={tab === 'index' ? hideSplashOnce : undefined}
        // 오프라인이면 다시 시도 화면, iOS가 웹뷰 프로세스를 죽이면 다시 불러온다
        renderError={() => <OfflineView onRetry={() => ref.current?.reload()} />}
        onContentProcessDidTerminate={() => ref.current?.reload()}
        webviewDebuggingEnabled={__DEV__}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceBg },
  webview: { flex: 1, backgroundColor: colors.surfaceBg },
});
