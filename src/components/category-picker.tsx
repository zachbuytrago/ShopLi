import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/bottom-sheet';
import { CategoryIcon } from '@/components/category-icon';
import { Colors, Fonts, Layout } from '@/constants/theme';
import { guessCategory } from '@/lib/auto-category';
import { categoryLook } from '@/lib/category-look';

export type PickerCategory = { key: string; name: string; count: number };

const SEARCH_FROM = 9; // fewer categories than this are quicker to look through than to search
const MOST_PILLS = 10; // more than this would fill the top of Sell with pills

/** Categories whose name has the typed words, then the one a typed product belongs in ("kopiko" finds Coffee). */
function findCategories(categories: PickerCategory[], typed: string) {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  const named = categories.filter((c) => words.every((word) => c.name.toLowerCase().includes(word)));
  const guess = typed.trim().length < 3 ? null : guessCategory(typed, categories.map((c) => c.name));
  return [...named, ...categories.filter((c) => c.name === guess && !named.includes(c))];
}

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
    <View style={[styles.selector, picked && { backgroundColor: look.tint, borderColor: look.ink }, style]}>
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
        <Pressable accessibilityRole="button" accessibilityLabel="Show all categories" onPress={onClear} style={styles.clear}>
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
  withAll = true,
}: {
  visible: boolean;
  onClose: () => void;
  categories: PickerCategory[];
  totalCount: number;
  /** The chosen category's key, or null for All categories. */
  selected: string | null;
  onSelect: (key: string | null) => void;
  /** false when the sheet picks a category for one product: no "All categories" and no item counts */
  withAll?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';
  const searchable = categories.length >= SEARCH_FROM;
  const items: { key: string | null; name: string | null; count: number }[] = [
    ...(withAll && !searching ? [{ key: null, name: null, count: totalCount }] : []),
    ...(searching ? findCategories(categories, query) : categories),
  ];

  function close() {
    setQuery('');
    onClose();
  }

  function choose(key: string | null) {
    onSelect(key);
    close();
  }

  return (
    <BottomSheet visible={visible} onClose={close} closeLabel="Close categories" style={[styles.sheet, searchable && styles.sheetTall, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>
          Categories
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close categories" onPress={close} style={styles.close}>
          <Ionicons name="close" size={24} color={Colors.espresso} />
        </Pressable>
      </View>
      {searchable ? (
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={20} color={Colors.grey} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => {
              if (searching && items.length === 1) choose(items[0].key);
            }}
            placeholder="Search categories"
            placeholderTextColor={Colors.placeholder}
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search categories"
            style={styles.searchInput}
          />
          {query ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear category search" onPress={() => setQuery('')} style={styles.searchClear}>
              <Ionicons name="close-circle" size={20} color={Colors.placeholder} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <ScrollView style={styles.list} contentContainerStyle={styles.grid} keyboardShouldPersistTaps="handled">
        {items.length === 0 ? <Text style={styles.none}>No category matches “{query.trim()}”.</Text> : null}
        {items.map((item) => {
          const on = selected === item.key;
          return (
            <Pressable
              key={item.key ?? '__all'}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => choose(item.key)}
              style={[styles.cell, on && styles.cellOn]}>
              {item.name === null ? (
                <View style={styles.allIcon}>
                  <Ionicons name="grid-outline" size={20} color={Colors.mocha} />
                </View>
              ) : (
                <CategoryIcon name={item.name} size={40} />
              )}
              <View style={styles.cellText}>
                <Text style={styles.cellName} numberOfLines={2}>
                  {item.name ?? 'All categories'}
                </Text>
                {withAll ? (
                  <Text style={styles.cellCount}>
                    {item.count} item{item.count === 1 ? '' : 's'}
                  </Text>
                ) : null}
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
  /** 900 px and up on the web: wrapped pills instead of the sheet, as long as they are few. */
  wide: boolean;
};

/**
 * Sell's category filter. On a phone it is one row that never scrolls: a Best sellers pill and a category
 * button that opens a sheet with every category. On a wide browser window it is a set of wrapped pills, until there are too many.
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

  if (wide && categories.length <= MOST_PILLS) {
    return (
      <View style={styles.wrap}>
        {bestPill}
        {[{ key: null as string | null, name: 'All categories' }, ...categories].map((item) => {
          const on = selected === item.key;
          return (
            <Pressable
              key={item.key ?? '__all'}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => onSelect(item.key)}
              style={[styles.pill, on && styles.pillOn]}>
              <Text style={[styles.pillText, on && styles.pillTextOn]}>{item.name}</Text>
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
      <CategoryButton selectedName={selectedName} onPress={() => setOpen(true)} onClear={() => onSelect(null)} style={wide ? styles.growWide : styles.grow} />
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
  growWide: { width: 320 },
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
  pillOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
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
  clear: { width: Layout.minTapTarget, height: Layout.minTapTarget, alignItems: 'center', justifyContent: 'center' },
  sheet: { width: '100%', maxWidth: 720, alignSelf: 'center', maxHeight: '80%', backgroundColor: Colors.white, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  sheetTall: { height: '80%' }, // stays the same size while the search makes the list shorter
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    backgroundColor: Colors.cream,
  },
  searchInput: { flex: 1, minWidth: 0, minHeight: Layout.minTapTarget, fontSize: 16, color: Colors.espresso },
  searchClear: { width: Layout.minTapTarget, height: Layout.minTapTarget, marginRight: -12, alignItems: 'center', justifyContent: 'center' },
  list: { flexShrink: 1 },
  none: { fontSize: 15, color: Colors.grey, paddingVertical: 12 },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8, paddingTop: 12 },
  title: { flex: 1, fontSize: 26, lineHeight: 32, fontFamily: Fonts.heading, color: Colors.mocha },
  close: { width: Layout.minTapTarget, height: Layout.minTapTarget, alignItems: 'center', justifyContent: 'center' },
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
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
  },
  cellOn: { borderColor: Colors.terracotta, borderWidth: 2 },
  cellText: { flex: 1 },
  cellName: { fontSize: 15, fontWeight: '600', color: Colors.espresso },
  cellCount: { fontSize: 13, color: Colors.grey },
  allIcon: { width: 40, height: 40, borderRadius: 10, backgroundColor: Colors.cream, alignItems: 'center', justifyContent: 'center' },
});
