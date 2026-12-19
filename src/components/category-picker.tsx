import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/bottom-sheet';
import { CategoryIcon } from '@/components/category-icon';
import { Colors, Layout } from '@/constants/theme';
import { categoryLook } from '@/lib/category-look';

export type PickerCategory = { key: string; name: string; count: number };

/** The category button: icon, name and chevron, tinted with the category's colour once one is chosen, with a ✕ to clear it. */
export function CategoryButton({
  selectedName,
  onPress,
  onClear,
  style,
}: {
  selectedName: string | null;
  onPress: () => void;
  onClear: () => void;
  style?: object;
}) {
  const look = categoryLook(selectedName);
  const picked = selectedName !== null;
  return (
    <View style={[styles.selector, picked && { backgroundColor: look.strong, borderColor: look.ink }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Category: ${selectedName ?? 'All categories'}. Tap to choose`}
        onPress={onPress}
        style={styles.selectorMain}>
        {picked ? <CategoryIcon name={selectedName} size={28} /> : <Ionicons name="grid-outline" size={20} color={Colors.mocha} />}
        <Text style={[styles.selectorText, picked && { color: look.ink }]} numberOfLines={1}>
          {selectedName ?? 'All categories'}
        </Text>
        {picked ? null : <Ionicons name="chevron-down" size={18} color={Colors.grey} />}
      </Pressable>
      {picked ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Show all categories" onPress={onClear} hitSlop={8} style={styles.clear}>
          <Ionicons name="close" size={18} color={look.ink} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** A bottom sheet with a 2-column grid of every category (All first), each with its icon, tint, name and item count. */
export function CategorySheet({
  visible,
  onClose,
  categories,
  totalCount,
  selected,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  categories: PickerCategory[];
  totalCount: number;
  /** The chosen category's key, or null for All categories. */
  selected: string | null;
  onSelect: (key: string | null) => void;
}) {
  const insets = useSafeAreaInsets();
  const items: { key: string | null; name: string | null; count: number }[] = [
    { key: null, name: null, count: totalCount },
    ...categories,
  ];
  return (
    <BottomSheet visible={visible} onClose={onClose} closeLabel="Close categories" style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>
          Categories
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close categories" onPress={onClose} style={styles.close}>
          <Ionicons name="close" size={24} color={Colors.espresso} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.grid}>
        {items.map((item) => {
          const on = selected === item.key;
          const look = item.name === null ? null : categoryLook(item.name);
          return (
            <Pressable
              key={item.key ?? '__all'}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => {
                onSelect(item.key);
                onClose();
              }}
              style={[
                styles.cell,
                look ? { backgroundColor: look.tint, borderColor: look.tint } : null,
                on && (look ? { backgroundColor: look.strong, borderColor: look.ink } : styles.cellOn),
              ]}>
              {item.name === null ? (
                <View style={styles.allIcon}>
                  <Ionicons name="grid-outline" size={20} color={Colors.mocha} />
                </View>
              ) : (
                <CategoryIcon name={item.name} size={40} />
              )}
              <View style={styles.cellText}>
                <Text style={[styles.cellName, look && { color: look.ink }]} numberOfLines={2}>
                  {item.name ?? 'All categories'}
                </Text>
                <Text style={styles.cellCount}>
                  {item.count} item{item.count === 1 ? '' : 's'}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </BottomSheet>
  );
}

type BarProps = {
  categories: PickerCategory[];
  /** How many products there are in all categories together. */
  totalCount: number;
  /** The chosen category's key, or null for All categories. */
  selected: string | null;
  onSelect: (key: string | null) => void;
  /** Best sellers toggle. Hidden when nothing has sold yet. */
  showBest: boolean;
  bestOn: boolean;
  onToggleBest: () => void;
  /** 900 px and up on the web: wrapped pills instead of the sheet. */
  wide: boolean;
};

/**
 * Sell's category filter. On a phone it is one row that never scrolls: a Best sellers pill and a category
 * button that opens a sheet with every category. On a wide browser window it is a set of wrapped pills.
 */
export function CategoryBar({ categories, totalCount, selected, onSelect, showBest, bestOn, onToggleBest, wide }: BarProps) {
  const [open, setOpen] = useState(false);
  const bestPill = showBest ? (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: bestOn }}
      onPress={onToggleBest}
      style={[styles.pill, bestOn && styles.pillOn]}>
      <Ionicons name="trending-up" size={16} color={bestOn ? Colors.white : Colors.mocha} />
      <Text style={[styles.pillText, bestOn && styles.pillTextOn]}>Best sellers</Text>
    </Pressable>
  ) : null;

  if (wide) {
    return (
      <View style={styles.wrap}>
        {bestPill}
        {[{ key: null as string | null, name: 'All categories' }, ...categories].map((item) => {
          const on = selected === item.key;
          const look = item.key === null ? null : categoryLook(item.name);
          return (
            <Pressable
              key={item.key ?? '__all'}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => onSelect(item.key)}
              style={[
                styles.pill,
                look ? { backgroundColor: look.tint, borderColor: look.tint } : null,
                on && (look ? { backgroundColor: look.strong, borderColor: look.ink } : styles.pillOn),
              ]}>
              <Text style={[styles.pillText, look && { color: look.ink }, on && !look && styles.pillTextOn]}>{item.name}</Text>
            </Pressable>
          );
        })}
      </View>
    );
  }

  const selectedName = categories.find((c) => c.key === selected)?.name ?? null;
  return (
    <View style={styles.row}>
      {bestPill}
      <CategoryButton selectedName={selectedName} onPress={() => setOpen(true)} onClear={() => onSelect(null)} style={styles.grow} />
      <CategorySheet
        visible={open}
        onClose={() => setOpen(false)}
        categories={categories}
        totalCount={totalCount}
        selected={selected}
        onSelect={onSelect}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  grow: { flex: 1 },
  pill: {
    minHeight: Layout.minTapTarget,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  pillOn: { backgroundColor: Colors.terracotta, borderColor: Colors.terracotta },
  pillText: { fontSize: 15, fontWeight: '600', color: Colors.mocha },
  pillTextOn: { color: Colors.white },
  selector: {
    minHeight: Layout.minTapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
    overflow: 'hidden',
  },
  selectorMain: { flex: 1, minHeight: Layout.minTapTarget, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 8, paddingRight: 10 },
  selectorText: { flex: 1, fontSize: 15, fontWeight: '600', color: Colors.mocha },
  clear: { width: 40, height: Layout.minTapTarget, alignItems: 'center', justifyContent: 'center' },
  sheet: { maxHeight: '80%', backgroundColor: Colors.white, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8, paddingTop: 12 },
  title: { flex: 1, fontSize: 22, fontWeight: '800', color: Colors.espresso },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 16 },
  cell: {
    flexBasis: '48%',
    flexGrow: 1,
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
  },
  cellOn: { backgroundColor: Colors.accentSoft, borderColor: Colors.terracotta },
  cellText: { flex: 1 },
  cellName: { fontSize: 15, fontWeight: '600', color: Colors.espresso },
  cellCount: { fontSize: 13, color: Colors.grey },
  allIcon: { width: 40, height: 40, borderRadius: 10, backgroundColor: Colors.cream, alignItems: 'center', justifyContent: 'center' },
});
