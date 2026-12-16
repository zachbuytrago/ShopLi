import { Image } from 'expo-image';
import { Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Shadow } from '@/constants/theme';

// Placeholder home screen until sign-in and navigation arrive in Phase 2.
export default function Index() {
  return (
    <View style={styles.page}>
      <Stack.Screen options={{ title: 'ShopLi' }} />
      <View style={styles.card}>
        <Image
          source={require('@/assets/images/logo.png')}
          style={styles.logo}
          contentFit="contain"
          accessibilityLabel="ShopLi logo"
        />
        <Text style={styles.title}>ShopLi</Text>
        <Text style={styles.subtitle}>Setup is working. Sign-in comes next.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.cream,
    padding: 24,
  },
  card: {
    alignItems: 'center',
    backgroundColor: Colors.white,
    borderRadius: Radius.card,
    borderLeftWidth: 4,
    borderLeftColor: Colors.gold,
    paddingVertical: 32,
    paddingHorizontal: 40,
    gap: 8,
    ...Shadow.card,
  },
  logo: { width: 96, height: 113 },
  title: { fontSize: 28, fontWeight: '700', color: Colors.mocha },
  subtitle: { fontSize: 16, color: Colors.espresso },
});
