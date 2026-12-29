import { Image } from 'expo-image';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/theme';
import { registerRetry, retryAll } from '@/lib/offline-retry';

/**
 * 사이트를 불러오지 못했을 때 웹뷰 자리에 보여 주는 화면.
 * 버튼을 누르면 이 화면만이 아니라 같은 안내가 떠 있는 다른 탭도 함께 다시 불러온다.
 */
export function OfflineView({ onRetry }: { onRetry: () => void }) {
  useEffect(() => registerRetry(onRetry), [onRetry]);

  return (
    <View style={styles.container}>
      <Image
        source={require('@/assets/images/icon.png')}
        style={styles.icon}
        accessibilityLabel="영화볼지도 로고"
      />
      <Text style={styles.title}>인터넷에 연결되지 않았어요</Text>
      <Text style={styles.body}>연결을 확인하고 다시 시도해 주세요</Text>
      <Pressable
        onPress={retryAll}
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
        accessibilityRole="button">
        <Text style={styles.buttonLabel}>다시 시도하기</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 16,
    backgroundColor: colors.surfaceBg,
  },
  icon: { width: 72, height: 72, borderRadius: 16, marginBottom: 8 },
  title: { fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  body: { fontSize: 14, color: colors.textSub },
  button: {
    marginTop: 12,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: colors.accent,
  },
  buttonPressed: { opacity: 0.8 },
  buttonLabel: { fontSize: 15, fontWeight: '600', color: colors.onAccent },
});
