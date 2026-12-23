import { useState, type ComponentProps, type ReactNode, type RefObject } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { KeyboardScroll, KeyboardView } from '@/components/keyboard';
import { Card, Muted } from '@/components/ui';
import { Colors, Fonts } from '@/constants/theme';
import { CONTENT_WIDTH, FitButtonsContext, useWide, type ContentWidth } from '@/lib/layout';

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
  width = 'wide',
  actions,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Lets the screen scroll the page itself, for example back to the top after turning a page. */
  scrollRef?: RefObject<ScrollHandle | null>;
  /** On a computer, how wide the content may grow: form (760), list (1000) or wide (1240). Phones use the full width. */
  width?: ContentWidth;
  /** Buttons shown beside the title on a computer, and under it on a phone. */
  actions?: ReactNode;
}) {
  const [footerHeight, setFooterHeight] = useState(0);
  const wide = useWide();
  return (
    <KeyboardView style={styles.page}>
      <FitButtonsContext.Provider value={wide}>
        <KeyboardScroll
          coveredBelow={footer ? footerHeight : 0}
          ref={scrollRef}
          style={styles.page}
          contentContainerStyle={[
            styles.content,
            wide && { width: '100%', maxWidth: CONTENT_WIDTH[width], padding: 24, alignSelf: 'center' },
            footer ? { paddingBottom: footerHeight + 24 } : null,
          ]}>
          <View style={[styles.head, wide && styles.headWide]}>
            <Text accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            {actions ? <View style={wide ? styles.actionsWide : styles.actions}>{actions}</View> : null}
          </View>
          {children}
        </KeyboardScroll>
      </FitButtonsContext.Provider>
      {footer ? (
        // A negative top margin of its own height lays the footer over the scrolling page instead of under it.
        <View
          pointerEvents="box-none"
          onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
          style={[styles.footer, { marginTop: -footerHeight }]}>
          {footer}
        </View>
      ) : null}
    </KeyboardView>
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
  head: { gap: 12 },
  headWide: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  actions: { gap: 8 },
  actionsWide: { flexDirection: 'row', alignItems: 'center', gap: 8 },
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
