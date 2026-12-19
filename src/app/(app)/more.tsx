import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AccountPanel } from '@/components/account-panel';
import { MORE_LINKS, type MoreLink } from '@/components/nav-links';
import { Screen } from '@/components/screen';
import { Colors, Layout } from '@/constants/theme';
import { useAuth } from '@/lib/auth';

// Each section has its own soft icon colour so the groups are easy to tell apart.
const SECTIONS: { group: MoreLink['group']; title: string; tint: string; ink: string }[] = [
  { group: 'selling', title: 'Selling', tint: Colors.accentSoft, ink: Colors.accentDeep },
  { group: 'manage', title: 'Records', tint: '#dbeafe', ink: '#1d4f91' },
  { group: 'help', title: 'Account and help', tint: '#e5e9ec', ink: '#3f4b55' },
];

export default function MoreScreen() {
  const router = useRouter();
  const { active } = useAuth();
  if (!active) return null;
  const links = MORE_LINKS.filter((link) => !link.roles || link.roles.includes(active.role));
  return (
    <Screen title="More">
      {SECTIONS.map(({ group, title, tint, ink }) => {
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
                  <View style={[styles.iconTile, { backgroundColor: tint }]}>
                    <Ionicons name={link.icon} size={20} color={ink} />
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
