import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AccountPanel } from '@/components/account-panel';
import { MORE_LINKS } from '@/components/nav-links';
import { Screen } from '@/components/screen';
import { Colors, Layout } from '@/constants/theme';
import { useAuth } from '@/lib/auth';

export default function MoreScreen() {
  const router = useRouter();
  const { active } = useAuth();
  if (!active) return null;
  const links = MORE_LINKS.filter((link) => !link.roles || link.roles.includes(active.role));
  return (
    <Screen title="More">
      <View style={styles.list}>
        {links.map((link, i) => (
          <Pressable
            key={link.href}
            accessibilityRole="button"
            onPress={() => router.navigate(link.href)}
            style={[styles.link, i > 0 && styles.divider]}>
            <Ionicons name={link.icon} size={22} color={Colors.mocha} />
            <Text style={styles.linkText}>{link.label}</Text>
            <Ionicons name="chevron-forward" size={20} color={Colors.grey} />
          </Pressable>
        ))}
      </View>
      <AccountPanel />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.gold, overflow: 'hidden' },
  link: { minHeight: Layout.minTapTarget + 4, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.gold },
  linkText: { flex: 1, fontSize: 16, fontWeight: '600', color: Colors.espresso },
});
