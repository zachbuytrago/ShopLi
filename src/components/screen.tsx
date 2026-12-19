import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card, Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';

/**
 * A scrolling cream page with a title. A footer, if given, floats over the bottom of the page (above the keyboard)
 * with no background, like the + Add product button. The page scrolls far enough that nothing hides behind it.
 */
export function Screen({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  const [footerHeight, setFooterHeight] = useState(0);
  return (
    <KeyboardAvoidingView style={styles.page} behavior="padding">
      <ScrollView
        style={styles.page}
        contentContainerStyle={[styles.content, footer ? { paddingBottom: footerHeight + 24 } : null]}
        keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {children}
      </ScrollView>
      {footer ? (
        // A negative top margin of its own height lays the footer over the scrolling page instead of under it.
        <View
          pointerEvents="box-none"
          onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
          style={[styles.footer, { marginTop: -footerHeight }]}>
          {footer}
        </View>
      ) : null}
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
    zIndex: 10,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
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
