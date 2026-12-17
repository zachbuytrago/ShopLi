import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { AccountPanel } from '@/components/account-panel';
import { Screen } from '@/components/screen';
import { Colors, Layout } from '@/constants/theme';

export default function MoreScreen() {
  const router = useRouter();
  return (
    <Screen title="More">
      <Pressable accessibilityRole="button" onPress={() => router.navigate('/receipts')} style={styles.link}>
        <Ionicons name="receipt-outline" size={22} color={Colors.mocha} />
        <Text style={styles.linkText}>Receipts</Text>
        <Ionicons name="chevron-forward" size={20} color={Colors.grey} />
      </Pressable>
      <AccountPanel />
    </Screen>
  );
}

const styles = StyleSheet.create({
  link: {
    minHeight: Layout.minTapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.white,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.gold,
    paddingHorizontal: 14,
  },
  linkText: { flex: 1, fontSize: 16, fontWeight: '600', color: Colors.espresso },
});
