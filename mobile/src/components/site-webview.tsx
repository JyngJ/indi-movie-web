import * as WebBrowser from 'expo-web-browser';
import type { LocationSubscription } from 'expo-location';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { StyleSheet } from 'react-native';
import WebView, { type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { OfflineView } from '@/components/offline-view';
import { APP_USER_AGENT, SITE_URL } from '@/constants/site';
import { colors } from '@/constants/theme';
import { decideNavigation, isSiteUrl, type TabName, type WebViewHost } from '@/lib/navigation-policy';
import { GeoError, getPermissionState, getPosition, watchPosition } from '@/lib/web-bridge/geolocation';
import { buildInjectedScript } from '@/lib/web-bridge/injected-script';
import { parseBridgeMessage, rejectScript, resolveScript } from '@/lib/web-bridge/messages';

function openInBrowser(url: string) {
  WebBrowser.openBrowserAsync(url, {
    controlsColor: colors.accent,
    presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
  });
}

type SiteWebViewProps = {
  /** 웹뷰가 놓인 자리 — 어떤 주소를 여기서 열고 어떤 주소를 탭으로 보낼지 정한다 */
  host: WebViewHost;
  webViewRef: RefObject<WebView | null>;
  initialUrl: string;
  /** 다른 탭이 맡는 주소로 가려 할 때. 그 탭으로 전환하는 일은 부르는 쪽이 한다 */
  onSwitchTab: (tab: TabName, url: string) => void;
  onNavigationStateChange?: (state: WebViewNavigation) => void;
  onLoadEnd?: () => void;
};

/**
 * 운영 사이트를 띄우고 네이티브 기능(위치, 외부 링크, 오프라인 안내)을 연결한 웹뷰.
 * 탭(tab-webview.tsx)과 공용 웹뷰(app/web.tsx)가 함께 쓴다.
 */
export function SiteWebView({
  host,
  webViewRef: ref,
  initialUrl,
  onSwitchTab,
  onNavigationStateChange,
  onLoadEnd,
}: SiteWebViewProps) {
  // 웹 탭 바 숨김 · 위치 연결 · 탭 전환 가로채기 · 확대 막기 (injected-script.ts)
  const injected = useMemo(() => buildInjectedScript(host, new URL(SITE_URL).host), [host]);
  // 웹 watchPosition 요청 id → 네이티브 위치 구독. 끌 때 remove()가 필요해서 보관한다
  const watches = useRef(new Map<string, LocationSubscription>());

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
        const decision = decideNavigation(msg.url, SITE_URL, host);
        if (decision.kind !== 'switchTab') return;
        onSwitchTab(decision.tab, decision.url);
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
  // 탭에서는 탭 전환을 여기서 하지 않는다 — 로그인 콜백처럼 리다이렉트로 다른 탭 경로에 닿는 흐름이 끊긴다.
  // 공용 웹뷰는 탭 경로를 열지 않으므로 불러오기 전에 넘긴다.
  const onShouldStartLoadWithRequest = (req: ShouldStartLoadRequest) => {
    if (!req.isTopFrame) return true;
    const decision = decideNavigation(req.url, SITE_URL, host);
    if (decision.kind === 'browser') {
      openInBrowser(decision.url);
      return false;
    }
    if (decision.kind === 'switchTab' && host === 'web') {
      onSwitchTab(decision.tab, decision.url);
      return false;
    }
    return true;
  };

  return (
    <WebView
      ref={ref}
      source={{ uri: initialUrl }}
      style={styles.webview}
      applicationNameForUserAgent={APP_USER_AGENT}
      injectedJavaScriptBeforeContentLoaded={injected}
      onMessage={onMessage}
      onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
      // 예매 링크 등 target="_blank"·window.open → 인앱 브라우저
      javaScriptCanOpenWindowsAutomatically
      onOpenWindow={(e) => {
        const decision = decideNavigation(e.nativeEvent.targetUrl, SITE_URL, host);
        if (decision.kind === 'browser') openInBrowser(decision.url);
        else ref.current?.injectJavaScript(`location.assign(${JSON.stringify(e.nativeEvent.targetUrl)}); true;`);
      }}
      allowsBackForwardNavigationGestures
      allowsInlineMediaPlayback
      startInLoadingState
      onLoadEnd={onLoadEnd}
      onNavigationStateChange={onNavigationStateChange}
      // 오프라인이면 다시 시도 화면, iOS가 웹뷰 프로세스를 죽이면 다시 불러온다
      renderError={() => <OfflineView onRetry={() => ref.current?.reload()} />}
      onContentProcessDidTerminate={() => ref.current?.reload()}
      webviewDebuggingEnabled={__DEV__}
    />
  );
}

const styles = StyleSheet.create({
  webview: { flex: 1, backgroundColor: colors.surfaceBg },
});
