import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Slot, usePathname, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isActive, PHONE_TABS, visibleFor, WEB_NAV } from '@/components/nav';
import { MORE_LINKS } from '@/components/nav-links';
import { Colors, Layout } from '@/constants/theme';
import { useAuth } from '@/lib/auth';

const logo = require('@/assets/images/logo.png');

/** Phone layout: mocha header, the screen, and a mocha bottom tab bar (Scan, Sell, Products, More). */
export function PhoneShell() {
  const { active } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.flex}>
      <View style={[styles.phoneHeader, { paddingTop: insets.top + 8 }]}>
        <Image source={logo} style={styles.smallLogo} contentFit="contain" />
        <Text style={styles.headerTitle} numberOfLines={1}>
          {active?.store.name}
        </Text>
      </View>

      <View style={styles.flex}>
        <Slot />
      </View>

      <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        {PHONE_TABS.map((tab) => {
          const on = isActive(pathname, tab.href);
          return (
            <Pressable
              key={tab.href}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => router.navigate(tab.href)}
              style={styles.tab}>
              <Ionicons name={tab.icon} size={24} color={on ? Colors.gold : Colors.cream} />
              <Text style={[styles.tabLabel, on && styles.tabLabelOn]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Computer layout: dark espresso sidebar, mocha header with the account menu, and the screen. */
export function WebShell() {
  const { active, displayName, signOut } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  if (!active) return null;

  return (
    <View style={styles.webRoot}>
      <View style={styles.sidebar}>
        <View style={styles.sidebarBrand}>
          <Image source={logo} style={styles.smallLogo} contentFit="contain" />
          <Text style={styles.brandText}>ShopLi</Text>
        </View>
        {visibleFor(WEB_NAV, active.role).map((item) => {
          const on = isActive(pathname, item.href);
          return (
            <Pressable
              key={item.href}
              accessibilityRole="link"
              onPress={() => router.navigate(item.href)}
              style={[styles.navItem, on && styles.navItemOn]}>
              <Ionicons name={item.icon} size={20} color={on ? Colors.espresso : Colors.cream} />
              <Text style={[styles.navLabel, on && styles.navLabelOn]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.flex}>
        <View style={styles.webHeader}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {active.store.name}
          </Text>
          <View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Account menu"
              onPress={() => setMenuOpen((open) => !open)}
              style={styles.account}>
              <Ionicons name="person-circle-outline" size={24} color={Colors.cream} />
              <Text style={styles.accountText}>{displayName ?? 'Account'}</Text>
              <Ionicons name="chevron-down" size={16} color={Colors.cream} />
            </Pressable>
            {menuOpen ? (
              <View style={styles.menu}>
                {MORE_LINKS.filter((link) => link.account).map((link) => (
                  <Pressable
                    key={link.href}
                    accessibilityRole="button"
                    onPress={() => {
                      setMenuOpen(false);
                      router.navigate(link.href);
                    }}
                    style={styles.menuItem}>
                    <Text style={styles.menuText}>{link.label}</Text>
                  </Pressable>
                ))}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setMenuOpen(false);
                    signOut();
                  }}
                  style={styles.menuItem}>
                  <Text style={styles.menuText}>Log out</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        </View>
        <View style={styles.flex}>
          <Slot />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Colors.cream },
  smallLogo: { width: 28, height: 33 },
  headerTitle: { flex: 1, color: Colors.cream, fontSize: 18, fontWeight: '700' },

  phoneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.mocha,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  tabBar: { flexDirection: 'row', backgroundColor: Colors.mocha, paddingTop: 6 },
  tab: { flex: 1, minHeight: Layout.minTapTarget, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabLabel: { fontSize: 12, color: Colors.cream },
  tabLabelOn: { color: Colors.gold, fontWeight: '700' },

  webRoot: { flex: 1, flexDirection: 'row', backgroundColor: Colors.cream },
  sidebar: { width: Layout.webSidebarWidth, backgroundColor: Colors.espresso, paddingVertical: 12, gap: 4 },
  sidebarBrand: {
    height: Layout.webHeaderHeight - 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
  },
  brandText: { color: Colors.cream, fontSize: 20, fontWeight: '700' },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 8,
    paddingHorizontal: 12,
    minHeight: 44,
    borderRadius: 8,
  },
  navItemOn: { backgroundColor: Colors.gold },
  navLabel: { color: Colors.cream, fontSize: 15 },
  navLabelOn: { color: Colors.espresso, fontWeight: '700' },
  webHeader: {
    height: Layout.webHeaderHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.mocha,
    paddingHorizontal: 24,
    zIndex: 10,
  },
  account: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  accountText: { color: Colors.cream, fontSize: 15 },
  menu: {
    position: 'absolute',
    top: 48,
    right: 0,
    minWidth: 200,
    backgroundColor: Colors.white,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.gold,
    overflow: 'hidden',
  },
  menuItem: { padding: 12, minHeight: 44, justifyContent: 'center' },
  menuText: { color: Colors.espresso, fontSize: 15 },
});
