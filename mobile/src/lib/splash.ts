import * as SplashScreen from 'expo-splash-screen';

let hidden = false;

/**
 * 시작 화면을 한 번만 내린다 (루트 _layout의 preventAutoHideAsync와 짝).
 * 처음 보이는 상영작 탭, 또는 딥링크로 바로 열린 공용 웹뷰가 로드를 마치면 부른다. 로드에 실패해도 불린다.
 */
export function hideSplashOnce() {
  if (hidden) return;
  hidden = true;
  SplashScreen.hideAsync();
}
