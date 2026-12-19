import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Pager, usePage } from '@/components/pager';
import { Screen, type ScrollHandle } from '@/components/screen';
import { Cell, Table, TableRow } from '@/components/table';
import { Card, ErrorText, Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { money, timeAgo } from '@/lib/format';
import { useWide } from '@/lib/layout';
import { supabase } from '@/lib/supabase';

type PriceRow = { id: string; product_id: string; price_type: string; old_price: number; new_price: number; changed_by: string | null; created_at: string };
type StockRow = { id: string; product_id: string; change_amount: number; reason: string; changed_by: string | null; created_at: string };

const PAGE = 20;
// The computer layout shows the history as a table with these columns.
const PRICE_COLUMNS = [
  { label: 'Product', flex: 3 },
  { label: 'What changed', flex: 2 },
  { label: 'Who', flex: 2 },
  { label: 'When', flex: 2 },
  { label: 'Old → New', flex: 3, align: 'right' },
] as const;
const STOCK_COLUMNS = [
  { label: 'Product', flex: 3 },
  { label: 'What changed', flex: 2 },
  { label: 'Who', flex: 2 },
  { label: 'When', flex: 2 },
  { label: 'Change', flex: 2, align: 'right' },
] as const;
const REASON: Record<string, string> = { sale: 'Sold', restock: 'Restocked', correction: 'Stock edited', void: 'Sale voided' };

// Who changed which price or stock, and when. The database records every change; this just shows it.
export default function HistoryScreen() {
  const { active } = useAuth();
  const catalog = useCatalog();
  const wide = useWide();
  const [tab, setTab] = useState<'price' | 'stock'>('price');
  const [prices, setPrices] = useState<PriceRow[]>([]);
  const [stock, setStock] = useState<StockRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const storeId = active?.store.id;
  const [page, setPage] = usePage(tab);
  const scrollRef = useRef<ScrollHandle>(null);

  const load = useCallback(
    async () => {
      const offset = page * PAGE;
      if (!storeId) return;
      setLoading(true);
      setError(null);
      if (tab === 'price') {
        const { data, count, error: err } = await supabase
          .from('price_history')
          .select('id, product_id, price_type, old_price, new_price, changed_by, created_at', { count: 'exact' })
          .eq('store_id', storeId)
          .order('created_at', { ascending: false })
          .range(offset, offset + PAGE - 1);
        if (err) setError('Could not load the history. Check your connection.');
        else {
          setPrices(data);
          setTotal(count ?? 0);
        }
      } else {
        const { data, count, error: err } = await supabase
          .from('stock_history')
          .select('id, product_id, change_amount, reason, changed_by, created_at', { count: 'exact' })
          .eq('store_id', storeId)
          .order('created_at', { ascending: false })
          .range(offset, offset + PAGE - 1);
        if (err) setError('Could not load the history. Check your connection.');
        else {
          setStock(data);
          setTotal(count ?? 0);
        }
      }
      setLoading(false);
    },
    [storeId, tab, page],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: load the list when the tab changes
    load();
  }, [load]);

  if (!active) return null;
  if (active.role === 'cashier') {
    return (
      <Screen title="History">
        <Card>
          <Muted>Only the owner and co-managers can see the history.</Muted>
        </Card>
      </Screen>
    );
  }
  const currency = active.store.currency;
  const nameOf = (id: string) => catalog.byId(id)?.name ?? 'Removed product';
  const who = (id: string | null) => catalog.memberName(id) ?? 'Someone';

  return (
    <Screen title="History" width="list" scrollRef={scrollRef}>
      <View style={styles.tabs}>
        {(['price', 'stock'] as const).map((t) => (
          <Pressable
            key={t}
            accessibilityRole="button"
            accessibilityState={{ selected: tab === t }}
            onPress={() => setTab(t)}
            style={[styles.tab, wide ? styles.tabWide : styles.tabFill, tab === t && styles.tabOn]}>
            <Text style={[styles.tabText, tab === t && styles.tabTextOn]}>{t === 'price' ? 'Price changes' : 'Stock changes'}</Text>
          </Pressable>
        ))}
      </View>
      <ErrorText message={error} />
      {wide && tab === 'price' && prices.length > 0 ? (
        <Table columns={PRICE_COLUMNS}>
          {prices.map((row) => (
            <TableRow key={row.id}>
              <Cell flex={PRICE_COLUMNS[0].flex} strong>
                {nameOf(row.product_id)}
              </Cell>
              <Cell flex={PRICE_COLUMNS[1].flex}>{row.price_type === 'cost' ? 'Cost' : 'Selling price'}</Cell>
              <Cell flex={PRICE_COLUMNS[2].flex} muted>
                {who(row.changed_by)}
              </Cell>
              <Cell flex={PRICE_COLUMNS[3].flex} muted>
                {timeAgo(row.created_at)}
              </Cell>
              <Cell flex={PRICE_COLUMNS[4].flex} align="right" strong>
                {`${money(row.old_price, currency)} → ${money(row.new_price, currency)}`}
              </Cell>
            </TableRow>
          ))}
        </Table>
      ) : null}
      {wide && tab === 'stock' && stock.length > 0 ? (
        <Table columns={STOCK_COLUMNS}>
          {stock.map((row) => (
            <TableRow key={row.id}>
              <Cell flex={STOCK_COLUMNS[0].flex} strong>
                {nameOf(row.product_id)}
              </Cell>
              <Cell flex={STOCK_COLUMNS[1].flex}>{REASON[row.reason] ?? row.reason}</Cell>
              <Cell flex={STOCK_COLUMNS[2].flex} muted>
                {who(row.changed_by)}
              </Cell>
              <Cell flex={STOCK_COLUMNS[3].flex} muted>
                {timeAgo(row.created_at)}
              </Cell>
              <Cell flex={STOCK_COLUMNS[4].flex} align="right">
                <Text style={[styles.value, row.change_amount < 0 && styles.down]}>
                  {row.change_amount > 0 ? '+' : ''}
                  {row.change_amount}
                </Text>
              </Cell>
            </TableRow>
          ))}
        </Table>
      ) : null}
      {wide
        ? null
        : tab === 'price'
        ? prices.map((row) => (
            <View key={row.id} style={styles.item}>
              <View style={styles.grow}>
                <Text style={styles.name}>{nameOf(row.product_id)}</Text>
                <Text style={styles.meta}>
                  {row.price_type === 'cost' ? 'Cost' : 'Selling price'} · {who(row.changed_by)} · {timeAgo(row.created_at)}
                </Text>
              </View>
              <Text style={styles.value}>
                {money(row.old_price, currency)} → {money(row.new_price, currency)}
              </Text>
            </View>
          ))
        : stock.map((row) => (
            <View key={row.id} style={styles.item}>
              <View style={styles.grow}>
                <Text style={styles.name}>{nameOf(row.product_id)}</Text>
                <Text style={styles.meta}>
                  {REASON[row.reason] ?? row.reason} · {who(row.changed_by)} · {timeAgo(row.created_at)}
                </Text>
              </View>
              <Text style={[styles.value, row.change_amount < 0 && styles.down]}>
                {row.change_amount > 0 ? '+' : ''}
                {row.change_amount}
              </Text>
            </View>
          ))}
      {!loading && !error && (tab === 'price' ? prices : stock).length === 0 ? <Muted>Nothing recorded yet.</Muted> : null}
      <Pager
        page={page}
        pageSize={PAGE}
        total={total}
        onChange={(next) => {
          setPage(next);
          scrollRef.current?.scrollTo({ y: 0, animated: false });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: Colors.gold, backgroundColor: Colors.white },
  tabFill: { flex: 1 },
  tabWide: { paddingHorizontal: 24 },
  tabOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  tabText: { fontWeight: '600', color: Colors.mocha },
  tabTextOn: { color: Colors.white },
  item: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.white, borderRadius: 8, borderWidth: 1, borderColor: Colors.gold, padding: 12 },
  grow: { flex: 1 },
  name: { fontSize: 15, fontWeight: '700', color: Colors.espresso },
  meta: { fontSize: 13, color: Colors.grey },
  value: { fontSize: 15, fontWeight: '700', color: Colors.ink },
  down: { color: Colors.grey },
});
