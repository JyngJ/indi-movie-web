import { Stack } from 'expo-router';

/** MY 탭 안에서 이동하는 화면들. 첫 화면은 웹이 헤더를 그리므로 앱 헤더를 숨긴다 */
export default function MyLayout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ headerShown: false }} />
    </Stack>
  );
}
