import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card, Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';

/** A scrolling cream page with a title. A footer, if given, stays pinned at the bottom (above the keyboard). */
export function Screen({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <KeyboardAvoidingView style={styles.page} behavior="padding">
      <ScrollView
        style={styles.page}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {children}
      </ScrollView>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </KeyboardAvoidingView>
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
  footer: {
    backgroundColor: Colors.white,
    borderTopWidth: 1,
    borderTopColor: Colors.gold,
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 8,
  },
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
