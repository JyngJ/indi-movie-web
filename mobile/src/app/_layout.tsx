import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';

import { colors } from '@/constants/theme';

// 상영작 탭이나, 딥링크로 먼저 열린 공용 웹뷰가 로드를 마치면 내린다 (lib/splash.ts의 hideSplashOnce)
SplashScreen.preventAutoHideAsync();

/** 딥링크로 위의 화면이 바로 열려도 아래에 탭을 깔아 둔다 — 뒤로 가면 탭으로 돌아온다 */
export const unstable_settings = { anchor: '(tabs)' };

/** 탭 바 위에 화면을 띄우는 루트 Stack */
export default function RootLayout() {
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.accent,
        headerTitleStyle: { color: colors.textPrimary },
        headerStyle: { backgroundColor: colors.surfaceBg },
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.surfaceBg },
      }}>
      <Stack.Screen
        name="(tabs)"
        options={{ headerShown: false }}
        // 딥링크로 공용 웹뷰가 먼저 열리면 아래 깔리는 탭이 정해져 있지 않다. 그대로 두면 첫 탭인 지도가 열려
        // 타일을 받으므로 상영작으로 정한다(NativeTabs는 anchor를 따르지 않는다).
        // initial: false — /my처럼 주소가 탭을 이미 정했으면 그 탭을 그대로 둔다
        initialParams={{ screen: 'index', initial: false }}
      />
      <Stack.Screen name="web" />
    </Stack>
  );
}
