import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors } from '@/constants/theme';

/**
 * The current page of a list, starting at 0. It goes back to the first page by itself whenever
 * `resetKey` changes (a new search or filter), so nobody lands on an empty page 5.
 */
export function usePage(resetKey: string): [number, (page: number) => void] {
  const [at, setAt] = useState({ key: resetKey, page: 0 });
  const page = at.key === resetKey ? at.page : 0;
  return [page, (next: number) => setAt({ key: resetKey, page: next })];
}

/** ‹ Page 2 of 5 › with "21–40 of 94" under it. Hidden when everything fits on one page. */
export function Pager({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const current = Math.min(page, pages - 1);
  const first = current * pageSize + 1;
  const last = Math.min(total, first + pageSize - 1);
  return (
    <View style={styles.pager}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Previous page"
        accessibilityState={{ disabled: current === 0 }}
        disabled={current === 0}
        onPress={() => onChange(current - 1)}
        style={[styles.arrow, current === 0 && styles.off]}>
        <Ionicons name="chevron-back" size={22} color={Colors.mocha} />
      </Pressable>
      <View style={styles.middle} accessibilityLiveRegion="polite">
        <Text style={styles.page}>
          Page {current + 1} of {pages}
        </Text>
        <Text style={styles.range}>
          {first}–{last} of {total}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Next page"
        accessibilityState={{ disabled: current >= pages - 1 }}
        disabled={current >= pages - 1}
        onPress={() => onChange(current + 1)}
        style={[styles.arrow, current >= pages - 1 && styles.off]}>
        <Ionicons name="chevron-forward" size={22} color={Colors.mocha} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, paddingVertical: 12 },
  arrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  off: { opacity: 0.35 },
  middle: { alignItems: 'center', minWidth: 120 },
  page: { fontSize: 15, fontWeight: '700', color: Colors.espresso },
  range: { fontSize: 13, color: Colors.grey },
});
