import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { CategoryButton, CategorySheet } from '@/components/category-picker';
import { KeyboardView } from '@/components/keyboard';
import { Pager, usePage } from '@/components/pager';
import { ProductCard } from '@/components/product-card';
import { PhotosAhead, ProductThumb } from '@/components/product-photo';
import { Muted } from '@/components/ui';
import { Colors, Fonts, Layout } from '@/constants/theme';
import { useAuth, useCountStock } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { moneyShort, unitSuffix } from '@/lib/format';
import { stockState } from '@/lib/product';
import type { ProductRow } from '@/lib/types';

type Status = 'all' | 'low' | 'out' | 'archived';

const STATUS_LABEL = { low: 'Low stock', out: 'Out of stock', archived: 'Archived' } as const;
const PAGE_SIZE = 20;

export default function ProductsScreen() {
  const router = useRouter();
  const { active, userId } = useAuth();
  const catalog = useCatalog();
  const [query, setQuery] = useState('');
  const counting = useCountStock();
  const [chosenStatus, setStatus] = useState<Status>('all');
  // Nothing can be out of stock while stock is not counted
  const status = !counting && chosenStatus === 'out' ? 'all' : chosenStatus;
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const listRef = useRef<FlatList<ProductRow>>(null);
  const [page, setPage] = usePage(`${query}|${status}|${categoryId ?? ''}`);
  const [openId, setOpenId] = useState<string | null>(null); // the row whose full card is showing
  const { width } = useWindowDimensions();
  // On a wide web window the list becomes a grid of cards (the dashboard's product grid)
  const wide = Platform.OS === 'web' && width >= 900;
  const columns = wide ? Math.max(2, Math.floor((width - 220 - 32) / 340)) : 1;

  const canManage = active?.role !== 'cashier';

  const { lowCount, outCount } = useMemo(() => {
    let low = 0;
    let out = 0;
    for (const product of catalog.products) {
      const state = stockState(product, counting);
      if (state === 'low') low += 1;
      else if (state === 'out') out += 1;
    }
    return { lowCount: low, outCount: out };
  }, [catalog.products, counting]);

  const categoryList = useMemo(() => {
    const counts = new Map<string, number>();
    for (const product of catalog.products) {
      if (product.category_id) counts.set(product.category_id, (counts.get(product.category_id) ?? 0) + 1);
    }
    return catalog.categories.map((c) => ({ key: c.id, name: c.name, count: counts.get(c.id) ?? 0 }));
  }, [catalog.products, catalog.categories]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    // Archived products are not in catalog.products (that list is only what you can sell), so they come from `all`.
    const source = status === 'archived' ? catalog.all.filter((p) => p.is_archived) : catalog.products;
    return source.filter((product) => {
      if ((status === 'low' || status === 'out') && stockState(product, counting) !== status) return false;
      if (categoryId && product.category_id !== categoryId) return false;
      if (!needle) return true;
      return (
        product.name.toLowerCase().includes(needle) ||
        (product.barcode ?? '').includes(needle) ||
        (catalog.categoryName(product.category_id) ?? '').toLowerCase().includes(needle)
      );
    });
  }, [catalog, query, status, categoryId, counting]);

  if (!active || !userId) return null;

  const statuses: Status[] = ['all', 'low'];
  if (counting) statuses.push('out');
  if (canManage) statuses.push('archived');
  const statusLabel = (value: Status) => (value === 'all' ? 'All' : value === 'low' && !counting ? 'Flagged' : STATUS_LABEL[value]);
  const currency = active.store.currency;

  return (
    <KeyboardView style={styles.page}>
      <View style={styles.toolbar}>
        <View style={styles.titleBlock}>
          <Text accessibilityRole="header" style={styles.title}>
            Products
          </Text>
          <Text style={styles.subtitle}>
            {catalog.products.length} item{catalog.products.length === 1 ? '' : 's'}
            {lowCount > 0 ? <Text style={styles.subLow}>{`  ·  ${lowCount} ${counting ? 'low on stock' : 'flagged'}`}</Text> : null}
            {outCount > 0 ? <Text style={styles.subOut}>{`  ·  ${outCount} out of stock`}</Text> : null}
            {catalog.syncing ? '  ·  Updating…' : ''}
          </Text>
          {catalog.error ? <Text style={styles.error}>{catalog.error} Showing saved prices.</Text> : null}
        </View>

        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={20} color={Colors.grey} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search name or barcode"
              placeholderTextColor={Colors.placeholder}
              autoCorrect={false}
              accessibilityLabel="Search products"
              style={styles.searchInput}
            />
            {query ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} style={styles.clearBtn}>
                <Ionicons name="close-circle" size={20} color={Colors.placeholder} />
              </Pressable>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Scan a barcode to check a price"
            onPress={() => router.navigate('/scan')}
            style={styles.scanButton}>
            <Ionicons name="barcode-outline" size={24} color={Colors.bar} />
          </Pressable>
        </View>

        {/* Stock filter: one even row, All first. Nothing scrolls sideways. On a computer it sits beside the category button. */}
        <View style={wide ? styles.filterBar : styles.filterStack}>
        <View style={[styles.segments, wide && styles.segmentsWide]}>
          {statuses.map((value) => {
            const count = value === 'all' ? catalog.products.length : value === 'low' ? lowCount : value === 'out' ? outCount : undefined;
            const on = status === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => setStatus(value === 'all' || status !== value ? value : 'all')}
                style={[styles.segment, wide ? styles.segmentWide : [styles.segmentFill, styles.segmentTall], on && styles.segmentOn]}>
                <Text style={[styles.segmentText, on && styles.segmentTextOn]} numberOfLines={2}>
                  {statusLabel(value)}
                </Text>
                {count ? (
                  <Text style={[styles.segmentCount, value === 'low' && styles.countLow, value === 'out' && styles.countOut, on && styles.segmentTextOn]}>
                    {count}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {catalog.categories.length > 0 ? (
          <CategoryButton
            selectedName={categoryId ? (catalog.categoryName(categoryId) ?? null) : null}
            onPress={() => setPickerOpen(true)}
            onClear={() => setCategoryId(null)}
            style={wide ? styles.categoryWide : undefined}
          />
        ) : null}
        </View>
        <CategorySheet
          visible={pickerOpen}
          onClose={() => setPickerOpen(false)}
          categories={categoryList}
          totalCount={catalog.products.length}
          selected={categoryId}
          onSelect={setCategoryId}
        />
      </View>

      <FlatList
        ref={listRef}
        key={columns}
        numColumns={columns}
        columnWrapperStyle={columns > 1 ? styles.gridRow : undefined}
        data={visible.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE)}
        extraData={openId}
        keyExtractor={(product) => product.id}
        contentContainerStyle={columns > 1 ? styles.gridList : styles.list}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        windowSize={7}
        renderItem={({ item }) => {
          const card = (
            <ProductCard
              product={item}
              categoryName={catalog.categoryName(item.category_id)}
              updatedByName={catalog.memberName(item.updated_by)}
              currency={currency}
              canManage={canManage}
              myUserId={userId}
              onChange={catalog.applyLocal}
              onEdit={(product) => router.navigate({ pathname: '/product-form', params: { id: product.id } })}
            />
          );
          if (columns > 1) return <View style={{ width: `${100 / columns}%`, paddingHorizontal: 6 }}>{card}</View>;
          return (
            <View>
              <ProductListRow
                product={item}
                categoryName={catalog.categoryName(item.category_id)}
                currency={currency}
                open={openId === item.id}
                onPress={() => setOpenId(openId === item.id ? null : item.id)}
              />
              {openId === item.id ? <View style={styles.openCard}>{card}</View> : null}
            </View>
          );
        }}
        ListFooterComponent={
          <>
          <PhotosAhead
            key={`${query}|${status}|${categoryId ?? ''}|${page}`}
            paths={visible.slice((page + 1) * PAGE_SIZE, (page + 2) * PAGE_SIZE).map((product) => product.image_path)}
          />
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={visible.length}
            onChange={(next) => {
              setPage(next);
              setOpenId(null);
              listRef.current?.scrollToOffset({ offset: 0, animated: false });
            }}
          />
          </>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Muted>
              {status === 'archived'
                ? 'No archived products. Archived items leave the POS and scanner but stay in your receipts.'
                : catalog.products.length === 0
                ? canManage
                  ? 'No products yet. Tap “Library” to pick many at once, or “Add product” to add one.'
                  : 'No products yet. Ask a manager to add some.'
                : 'Nothing matches your search.'}
            </Muted>
          </View>
        }
      />

      {canManage ? (
        <View pointerEvents="box-none" style={styles.fabs}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Product library: pick many products at once"
            onPress={() => router.navigate('/library' as Href)}
            style={[styles.fab, styles.fabLight]}>
            <Ionicons name="library-outline" size={20} color={Colors.terracotta} />
            <Text style={[styles.fabText, styles.fabTextLight]}>Library</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add product"
            onPress={() => router.navigate('/product-form')}
            style={styles.fab}>
            <Ionicons name="add" size={22} color={Colors.white} />
            <Text style={styles.fabText}>Add product</Text>
          </Pressable>
        </View>
      ) : null}
    </KeyboardView>
  );
}

/** One compact line: photo or category icon, name, stock (or category when stock is not counted) and price. Tapping it opens the product's full card below. */
function ProductListRow({
  product,
  categoryName,
  currency,
  open,
  onPress,
}: {
  product: ProductRow;
  categoryName: string | null;
  currency: string;
  open: boolean;
  onPress: () => void;
}) {
  const counting = useCountStock();
  const state = stockState(product, counting);
  const suffix = unitSuffix(product.unit);
  const stock = product.is_archived
    ? 'Archived'
    : !counting
      ? state === 'low'
        ? 'Flagged low'
        : (categoryName ?? 'No category')
    : state === 'out'
      ? 'Out of stock'
      : state === 'low'
        ? `Only ${product.stock}${suffix} left`
        : `${product.stock}${suffix} in stock`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityHint="Opens the product's details"
      onPress={onPress}
      style={({ pressed }) => [styles.row, open && styles.rowOpen, pressed && styles.rowPressed]}>
      <ProductThumb path={product.image_path} categoryName={categoryName} size={40} />
      <View style={styles.rowText}>
        <Text style={styles.rowName}>
          {product.name}
        </Text>
        <Text
          style={[
            styles.rowStock,
            !product.is_archived && state === 'low' && styles.rowLow,
            !product.is_archived && state === 'out' && styles.rowOut,
          ]}
          numberOfLines={1}>
          {stock}
        </Text>
      </View>
      <Text style={styles.rowPrice}>
        {moneyShort(product.selling_price, currency)}
        {product.unit === 'pc' ? '' : `/${product.unit}`}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.white },
  toolbar: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 12, backgroundColor: Colors.white },
  titleBlock: { gap: 2 },
  title: { fontSize: 32, lineHeight: 38, fontFamily: Fonts.heading, color: Colors.mocha },
  subtitle: { fontSize: 13, color: Colors.grey },
  subLow: { color: Colors.amberText, fontWeight: '600' },
  subOut: { color: Colors.danger, fontWeight: '600' },
  error: { color: Colors.danger, fontSize: 13 },
  searchRow: { flexDirection: 'row', gap: 8 },
  searchBox: {
    flex: 1,
    minHeight: Layout.minTapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    backgroundColor: Colors.cream,
  },
  searchInput: { flex: 1, minHeight: Layout.minTapTarget, fontSize: 16, color: Colors.espresso },
  clearBtn: { padding: 4 },
  scanButton: {
    width: Layout.minTapTarget,
    height: Layout.minTapTarget,
    borderRadius: 12,
    backgroundColor: Colors.highlight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segments: { flexDirection: 'row', gap: 6 },
  segment: {
    minHeight: 40,
    paddingHorizontal: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentTall: { minHeight: 52, borderRadius: 14, paddingVertical: 4 },
  filterStack: { gap: 12 },
  filterBar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  segmentsWide: { flexShrink: 0 },
  // Only the phone segments share the row equally. RN web turns `flex: 0` into a zero width, so the computer ones size to their text instead.
  segmentFill: { flex: 1 },
  segmentWide: { flexDirection: 'row', gap: 6, minHeight: 44, paddingHorizontal: 18 },
  categoryWide: { width: 320 },
  segmentOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  segmentText: { fontSize: 13, lineHeight: 16, fontWeight: '600', color: Colors.mocha, textAlign: 'center' },
  segmentCount: { fontSize: 12, fontWeight: '600', color: Colors.grey },
  countLow: { color: Colors.amberText, fontWeight: '600' },
  countOut: { color: Colors.danger, fontWeight: '600' },
  segmentTextOn: { color: Colors.white },
  list: { paddingBottom: 104, borderTopWidth: 1, borderTopColor: Colors.cream },
  gridList: { padding: 16, paddingBottom: 104, gap: 12, backgroundColor: Colors.cream },
  gridRow: { marginHorizontal: -6 },
  row: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: Colors.white,
    borderBottomWidth: 1,
    borderBottomColor: Colors.cream,
  },
  rowOpen: { backgroundColor: Colors.cream },
  rowPressed: { opacity: 0.7 },
  rowText: { flex: 1, gap: 2 },
  rowName: { fontSize: 15, fontWeight: '600', color: Colors.espresso },
  rowStock: { fontSize: 13, color: Colors.grey },
  rowLow: { color: Colors.amberText, fontWeight: '600' },
  rowOut: { color: Colors.danger, fontWeight: '600' },
  rowPrice: { fontSize: 16, fontWeight: '700', color: Colors.ink },
  openCard: { padding: 12, backgroundColor: Colors.cream },
  empty: { padding: 24, alignItems: 'center' },
  fabs: { position: 'absolute', right: 16, bottom: 16, flexDirection: 'row', gap: 10 },
  fab: {
    minHeight: 52,
    paddingLeft: 16,
    paddingRight: 20,
    borderRadius: 999,
    backgroundColor: Colors.terracotta,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    ...{ elevation: 6, shadowColor: '#1c1917', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  },
  fabLight: { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.terracotta },
  fabTextLight: { color: Colors.terracotta },
  fabText: { color: Colors.white, fontSize: 16, fontWeight: '700' },
});
