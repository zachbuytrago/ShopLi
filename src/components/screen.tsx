import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';

import { Card, Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';

/** A scrolling cream page with a title. */
export function Screen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {children}
    </ScrollView>
  );
}

/** Stand-in for a screen that a later phase builds. */
export function ComingSoon({ title, text }: { title: string; text: string }) {
  return (
    <Screen title={title}>
      <Card>
        <Muted>{text}</Muted>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.cream },
  content: { padding: 20, gap: 16, alignItems: 'stretch' },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: Colors.mocha,
    borderBottomWidth: 3,
    borderBottomColor: Colors.gold,
    alignSelf: 'flex-start',
    paddingBottom: 4,
  },
});
