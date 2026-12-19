import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors } from '@/constants/theme';

export type TableColumn = { label: string; flex: number; align?: 'left' | 'right' };

/** A simple table for the computer layout: a dark brown header row and white rows. */
export function Table({ columns, children }: { columns: readonly TableColumn[]; children: ReactNode }) {
  return (
    <View style={styles.table}>
      <View style={styles.head}>
        {columns.map((c) => (
          <Text key={c.label} style={[styles.headText, { flex: c.flex }, c.align === 'right' && styles.right]} numberOfLines={1}>
            {c.label}
          </Text>
        ))}
      </View>
      {children}
    </View>
  );
}

/** One row. With onPress the whole row is a button; `selected` keeps it highlighted (for a row shown in a side panel). */
export function TableRow({
  children,
  onPress,
  label,
  selected,
}: {
  children: ReactNode;
  onPress?: () => void;
  label?: string;
  selected?: boolean;
}) {
  if (!onPress) return <View style={styles.row}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected ? { selected: true } : undefined}
      onPress={onPress}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.row, (pressed || hovered) && styles.rowHover, selected && styles.rowSelected]}>
      {children}
    </Pressable>
  );
}

/** One cell. Plain text gets the table's text style; anything else is shown as given. */
export function Cell({
  flex,
  align,
  children,
  strong,
  muted,
}: {
  flex: number;
  align?: 'left' | 'right';
  children: ReactNode;
  strong?: boolean;
  muted?: boolean;
}) {
  const text = typeof children === 'string' || typeof children === 'number';
  return (
    <View style={[{ flex }, styles.cell, align === 'right' && styles.cellRight]}>
      {text ? (
        <Text style={[styles.text, strong && styles.strong, muted && styles.muted, align === 'right' && styles.right]} numberOfLines={1}>
          {children}
        </Text>
      ) : (
        children
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  table: { backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.gold, overflow: 'hidden' },
  head: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, minHeight: 44, alignItems: 'center', backgroundColor: Colors.mocha },
  headText: { color: Colors.white, fontSize: 13, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    minHeight: 48,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.gold,
  },
  rowHover: { backgroundColor: Colors.cream },
  rowSelected: { backgroundColor: Colors.cream, borderLeftWidth: 4, borderLeftColor: Colors.terracotta, paddingLeft: 12 },
  cell: { minWidth: 0, justifyContent: 'center' },
  cellRight: { alignItems: 'flex-end' },
  text: { fontSize: 14, color: Colors.espresso },
  strong: { fontWeight: '700', color: Colors.ink },
  muted: { color: Colors.grey },
  right: { textAlign: 'right' },
});
