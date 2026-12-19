import { Children, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useWide } from '@/lib/layout';

/**
 * Side-by-side columns on a computer, stacked on a phone. Each child is one column.
 * `weights` sets how wide each column is relative to the others (default: equal).
 */
export function Columns({ children, weights }: { children: ReactNode; weights?: number[] }) {
  const wide = useWide();
  const columns = Children.toArray(children).filter(Boolean);
  if (!wide) return <View style={styles.stack}>{columns}</View>;
  return (
    <View style={styles.row}>
      {columns.map((column, i) => (
        <View key={i} style={[styles.column, { flex: weights?.[i] ?? 1 }]}>
          {column}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 16 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  column: { minWidth: 0, gap: 16 },
});
