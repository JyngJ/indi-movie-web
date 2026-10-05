import { NativeTabs } from 'expo-router/unstable-native-tabs';
import * as SplashScreen from 'expo-splash-screen';

import { colors } from '@/constants/theme';

// 첫 웹뷰가 그려질 때 내린다 (SiteWebView의 onLoadEnd)
SplashScreen.preventAutoHideAsync();

/**
 * 네이티브 탭 바 + 탭마다 웹뷰 하나.
 * 탭 순서·이름은 웹 GlobalNav와 맞춘다. 첫 화면은 웹과 같이 상영작(index).
 * 아이콘은 웹 MOBILE_TABS의 lucide 아이콘(map·clapperboard·bell·user-round)에 가장 가까운 SF Symbol.
 * sf는 iOS 전용 — 안드로이드는 md(Material 아이콘 이름)를 넣기 전까지 아이콘이 비어 있다.
 */
export default function TabLayout() {
  return (
    <NativeTabs tintColor={colors.accent} backgroundColor={colors.surfaceBg}>
      <NativeTabs.Trigger name="map">
        <NativeTabs.Trigger.Label>지도</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'map', selected: 'map.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>상영작</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'movieclapper', selected: 'movieclapper.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="feed">
        <NativeTabs.Trigger.Label>소식</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'bell', selected: 'bell.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="my">
        <NativeTabs.Trigger.Label>MY</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person', selected: 'person.fill' }} />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
