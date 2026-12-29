import { router, useIsFocused } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type WebView from 'react-native-webview';

import { SiteWebView } from '@/components/site-webview';
import { SITE_URL } from '@/constants/site';
import { colors } from '@/constants/theme';
import { pathForTab, type TabName } from '@/lib/navigation-policy';
import { handOffTabUrl, hrefForTab, subscribeTabUrl, takePendingTabUrl } from '@/lib/tab-navigation';
import { hideSplashOnce } from '@/lib/splash';

/**
 * 탭 하나가 가진 웹뷰. 탭을 처음 열 때 만들고, 한 번 연 탭은 계속 둔다.
 * 앱 시작 때 네 탭을 한꺼번에 띄우면 보이지 않는 탭도 페이지를 통째로 받는다 —
 * 특히 지도 탭은 CARTO 타일을 받는데, 타일 요청 수가 곧 비용이다(루트 src/lib/map/basemap.ts).
 * 지도를 열지 않은 사람에게도 앱을 켤 때마다 타일 요청이 나가지 않게 한다.
 */
export function TabWebView({ tab }: { tab: TabName }) {
  const focused = useIsFocused();
  const [opened, setOpened] = useState(focused);
  // 렌더 중 상태 갱신 — 처음 포커스를 받은 그 렌더에서 바로 웹뷰를 만든다(effect를 기다리면 빈 화면이 한 번 그려진다)
  if (focused && !opened) setOpened(true);
  if (!opened) return <View style={styles.container} />;
  return <OpenedTabWebView tab={tab} />;
}

function OpenedTabWebView({ tab }: { tab: TabName }) {
  const ref = useRef<WebView>(null);
  // 다른 탭이 맡겨 둔 주소가 있으면 거기서, 없으면 탭 기본 경로에서 시작한다
  const initialUrl = useMemo(() => takePendingTabUrl(tab) ?? `${SITE_URL}${pathForTab(tab)}`, [tab]);

  // 다른 탭이 이 탭으로 보낸 이동 요청 — 웹뷰 안에서 그 주소로 이동한다
  useEffect(
    () =>
      subscribeTabUrl(tab, (url) => {
        ref.current?.injectJavaScript(`location.assign(${JSON.stringify(url)}); true;`);
      }),
    [tab],
  );

  return (
    <SafeAreaView edges={['top']} style={styles.container}>
      <SiteWebView
        host={tab}
        webViewRef={ref}
        initialUrl={initialUrl}
        onSwitchTab={(target, url) => {
          handOffTabUrl(target, url);
          router.navigate(hrefForTab(target));
        }}
        // 시작 화면은 처음 보이는 상영작 탭이 로드를 마치면 내린다
        onLoadEnd={tab === 'index' ? hideSplashOnce : undefined}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceBg },
});
