import { useState, type ComponentProps, type ReactNode, type RefObject } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card, Muted } from '@/components/ui';
import { Colors, Fonts } from '@/constants/theme';

/** What a ScrollView ref points at (for scrollTo). Taken from ScrollView's own `ref` prop so it always matches. */
export type ScrollHandle = NonNullable<Extract<ComponentProps<typeof ScrollView>['ref'], RefObject<unknown>>['current']>;

/**
 * A scrolling light-grey page with a title. A footer, if given, floats over the bottom of the page (above the keyboard)
 * with no background, like the + Add product button. The page scrolls far enough that nothing hides behind it.
 */
export function Screen({
  title,
  children,
  footer,
  scrollRef,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Lets the screen scroll the page itself, for example back to the top after turning a page. */
  scrollRef?: RefObject<ScrollHandle | null>;
}) {
  const [footerHeight, setFooterHeight] = useState(0);
  return (
    <KeyboardAvoidingView style={styles.page} behavior="padding">
      <ScrollView
        ref={scrollRef}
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
    fontSize: 32,
    lineHeight: 38,
    fontFamily: Fonts.heading,
    color: Colors.mocha,
  },
});
