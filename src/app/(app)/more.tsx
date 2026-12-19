import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AccountPanel } from '@/components/account-panel';
import { MORE_LINKS, type MoreLink } from '@/components/nav-links';
import { Screen } from '@/components/screen';
import { Colors, Layout } from '@/constants/theme';
import { useAuth } from '@/lib/auth';

const SECTIONS: { group: MoreLink['group']; title: string }[] = [
  { group: 'selling', title: 'Selling' },
  { group: 'manage', title: 'Records' },
  { group: 'help', title: 'Account and help' },
];

export default function MoreScreen() {
  const router = useRouter();
  const { active } = useAuth();
  if (!active) return null;
  const links = MORE_LINKS.filter((link) => !link.roles || link.roles.includes(active.role));
  return (
    <Screen title="More">
      {SECTIONS.map(({ group, title }) => {
        const items = links.filter((link) => link.group === group);
        if (items.length === 0) return null;
        return (
          <View key={group} style={styles.section}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              {title}
            </Text>
            <View style={styles.list}>
              {items.map((link, i) => (
                <Pressable
                  key={link.href}
                  accessibilityRole="button"
                  onPress={() => router.navigate(link.href)}
                  style={({ pressed }) => [styles.link, i > 0 && styles.divider, pressed && styles.pressed]}>
                  <View style={styles.iconTile}>
                    <Ionicons name={link.icon} size={20} color={Colors.espresso} />
                  </View>
                  <Text style={styles.linkText}>{link.label}</Text>
                  <Ionicons name="chevron-forward" size={18} color={Colors.placeholder} />
                </Pressable>
              ))}
            </View>
          </View>
        );
      })}
      <AccountPanel />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: Colors.grey, textTransform: 'uppercase', letterSpacing: 0.6 },
  list: { backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.gold, overflow: 'hidden' },
  link: { minHeight: Layout.minTapTarget + 8, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 8 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.gold },
  pressed: { backgroundColor: Colors.cream },
  iconTile: { width: 36, height: 36, borderRadius: 10, backgroundColor: Colors.cream, alignItems: 'center', justifyContent: 'center' },
  linkText: { flex: 1, fontSize: 16, fontWeight: '500', color: Colors.espresso },
});
