import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { ProductCard } from '@/components/product-card';
import { Muted } from '@/components/ui';
import { Colors, Layout } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { stockState } from '@/lib/product';

type Filter = 'all' | 'low' | 'out' | 'archived';

export default function ProductsScreen() {
  const router = useRouter();
  const { active, session } = useAuth();
  const catalog = useCatalog();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const { width } = useWindowDimensions();
  // On a wide web window the list becomes a grid of cards (the dashboard's product grid)
  const columns = Platform.OS === 'web' && width >= 900 ? Math.max(2, Math.floor((width - 220 - 32) / 340)) : 1;

  const canManage = active?.role !== 'cashier';

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    // Archived products are not in catalog.products (that list is only what you can sell), so they come from `all`.
    const source = filter === 'archived' ? catalog.all.filter((p) => p.is_archived) : catalog.products;
    return source.filter((product) => {
      if ((filter === 'low' || filter === 'out') && stockState(product) !== filter) return false;
      if (!needle) return true;
      return (
        product.name.toLowerCase().includes(needle) ||
        (product.barcode ?? '').includes(needle) ||
        (catalog.categoryName(product.category_id) ?? '').toLowerCase().includes(needle)
      );
    });
  }, [catalog, query, filter]);

  if (!active || !session) return null;

  return (
    <KeyboardAvoidingView style={styles.page} behavior="padding">
      <View style={styles.toolbar}>
        <View style={styles.searchRow}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search name, barcode or category"
          placeholderTextColor={Colors.placeholder}
          autoCorrect={false}
          clearButtonMode="while-editing"
          accessibilityLabel="Search products"
          style={[styles.search, styles.searchFlex]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Scan a barcode to check a price"
          onPress={() => router.navigate('/scan')}
          style={styles.scanButton}>
          <Ionicons name="barcode-outline" size={24} color={Colors.espresso} />
        </Pressable>
        </View>
        <View style={styles.chips}>
          {(canManage ? (['all', 'low', 'out', 'archived'] as const) : (['all', 'low', 'out'] as const)).map((value) => (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === value }}
              onPress={() => setFilter(value)}
              style={[styles.chip, filter === value && styles.chipOn]}>
              <Text style={[styles.chipText, filter === value && styles.chipTextOn]}>
                {value === 'all' ? 'All' : value === 'low' ? 'Low stock' : value === 'out' ? 'Out of stock' : 'Archived'}
              </Text>
            </Pressable>
          ))}
          <Text style={styles.count}>
            {catalog.syncing ? 'Updating…' : `${visible.length} item${visible.length === 1 ? '' : 's'}`}
          </Text>
        </View>
        {catalog.error ? <Text style={styles.error}>{catalog.error} Showing saved prices.</Text> : null}
      </View>

      <FlatList
        key={columns}
        numColumns={columns}
        columnWrapperStyle={columns > 1 ? styles.gridRow : undefined}
        data={visible}
        keyExtractor={(product) => product.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        windowSize={7}
        renderItem={({ item }) => (
          <View style={columns > 1 ? { width: `${100 / columns}%`, paddingHorizontal: 6 } : undefined}>
          <ProductCard
            product={item}
            categoryName={catalog.categoryName(item.category_id)}
            updatedByName={catalog.memberName(item.updated_by)}
            currency={active.store.currency}
            canManage={canManage}
            myUserId={session.user.id}
            onChange={catalog.applyLocal}
            onEdit={(product) => router.navigate({ pathname: '/product-form', params: { id: product.id } })}
          />
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Muted>
              {filter === 'archived'
                ? 'No archived products. Archived items leave the POS and scanner but stay in your receipts.'
                : catalog.products.length === 0
                ? canManage
                  ? 'No products yet. Tap “Add product” to start your catalog.'
                  : 'No products yet. Ask a manager to add some.'
                : 'Nothing matches your search.'}
            </Muted>
          </View>
        }
      />

      {canManage ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add product"
          onPress={() => router.navigate('/product-form')}
          style={styles.fab}>
          <Text style={styles.fabText}>+ Add product</Text>
        </Pressable>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.cream },
  toolbar: { padding: 16, paddingBottom: 8, gap: 10 },
  search: {
    minHeight: Layout.minTapTarget,
    borderWidth: 1,
    borderColor: Colors.gold,
    borderRadius: 12,
    backgroundColor: Colors.white,
    paddingHorizontal: 12,
    fontSize: 16,
    color: Colors.espresso,
  },
  searchRow: { flexDirection: 'row', gap: 8 },
  searchFlex: { flex: 1 },
  scanButton: {
    width: Layout.minTapTarget,
    height: Layout.minTapTarget,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
  },
  chipOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  chipText: { fontSize: 13, color: Colors.mocha, fontWeight: '600' },
  chipTextOn: { color: Colors.cream },
  count: { marginLeft: 'auto', fontSize: 13, color: Colors.grey },
  error: { color: Colors.danger, fontSize: 13 },
  list: { padding: 16, paddingTop: 8, paddingBottom: 96, gap: 12 },
  gridRow: { marginHorizontal: -6 },
  empty: { padding: 24, alignItems: 'center' },
  fab: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    minHeight: Layout.minTapTarget,
    paddingHorizontal: 20,
    borderRadius: 999,
    backgroundColor: Colors.terracotta,
    alignItems: 'center',
    justifyContent: 'center',
    ...{ elevation: 4, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  },
  fabText: { color: Colors.white, fontSize: 16, fontWeight: '700' },
});
