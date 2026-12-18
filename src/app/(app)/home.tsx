import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Card, ErrorText, Heading, Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { money, timeAgo } from '@/lib/format';
import { receiptLabel } from '@/lib/pricing';
import { stockState } from '@/lib/product';
import { dayKey, fetchSales, profitOf, type SaleRow } from '@/lib/stats';

// Today at a glance. Owners also see profit; everyone sees only the sales the database lets them see.
export default function HomeScreen() {
  const router = useRouter();
  const { active } = useAuth();
  const catalog = useCatalog();
  const [sales, setSales] = useState<SaleRow[] | null>(null);
  const [loadedAt, setLoadedAt] = useState(0); // when the sales were fetched; "today" is judged at that moment
  const [error, setError] = useState<string | null>(null);
  const storeId = active?.store.id;
  const zone = active?.store.time_zone ?? 'Asia/Manila';

  useFocusEffect(
    useCallback(() => {
      if (!storeId) return;
      const since = new Date(Date.now() - 36 * 3_600_000).toISOString(); // covers today in any time zone
      fetchSales(storeId, since)
        .then((rows) => {
          setSales(rows);
          setLoadedAt(Date.now());
          setError(null);
        })
        .catch(() => setError('Could not load today’s sales. Check your connection.'));
    }, [storeId]),
  );

  const today = dayKey(loadedAt, zone);
  const todays = useMemo(() => (sales ?? []).filter((s) => dayKey(s.created_at, zone) === today), [sales, zone, today]);
  const lowItems = useMemo(
    () => catalog.products.filter((p) => stockState(p) !== 'ok').sort((a, b) => a.stock - b.stock),
    [catalog.products],
  );

  if (!active) return null;
  const currency = active.store.currency;
  const isOwner = active.role === 'owner';
  const revenue = todays.reduce((sum, s) => sum + Math.round(s.total * 100), 0) / 100;
  const profit = todays.reduce((sum, s) => sum + Math.round(profitOf(s) * 100), 0) / 100;
  const flagged = catalog.products.filter((p) => p.low_stock_flag).length;

  return (
    <Screen title="Home">
      <ErrorText message={error} />
      <View style={styles.tiles}>
        <Tile label="Sales today" value={sales ? money(revenue, currency) : '…'} />
        <Tile label="Orders today" value={sales ? String(todays.length) : '…'} />
        {isOwner ? <Tile label="Est. profit today" value={sales ? money(profit, currency) : '…'} /> : null}
        <Tile label="Products" value={String(catalog.products.length)} />
        <Tile label="Low or flagged" value={`${lowItems.length}${flagged ? ` (${flagged} flagged)` : ''}`} />
      </View>

      <Card>
        <Heading>Running low</Heading>
        {lowItems.length === 0 ? <Muted>Everything is stocked.</Muted> : null}
        {lowItems.slice(0, 8).map((p) => (
          <View key={p.id} style={styles.line}>
            <Text style={styles.name}>{p.name}</Text>
            <Text style={[styles.value, p.stock <= 0 && styles.out]}>{p.stock <= 0 ? 'Out' : `${p.stock} left`}</Text>
          </View>
        ))}
        {lowItems.length > 8 ? <Muted>+ {lowItems.length - 8} more in Inventory</Muted> : null}
      </Card>

      <Card>
        <Heading>Latest receipts</Heading>
        {sales && sales.length === 0 ? <Muted>No sales yet today.</Muted> : null}
        {(sales ?? []).slice(0, 6).map((s) => (
          <Pressable
            key={s.id}
            accessibilityRole="button"
            onPress={() => router.navigate({ pathname: '/receipt', params: { id: s.id } })}
            style={styles.line}>
            <View style={styles.grow}>
              <Text style={styles.name}>{receiptLabel(s.receipt_no)}</Text>
              <Text style={styles.meta}>{timeAgo(s.created_at)}</Text>
            </View>
            <Text style={styles.value}>{money(s.total, currency)}</Text>
          </Pressable>
        ))}
      </Card>
    </Screen>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.tileValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: {
    flexGrow: 1,
    flexBasis: 150,
    backgroundColor: Colors.white,
    borderRadius: 12,
    borderLeftWidth: 4,
    borderLeftColor: Colors.gold,
    padding: 16,
    gap: 4,
  },
  tileLabel: { fontSize: 13, color: Colors.grey },
  tileValue: { fontSize: 24, fontWeight: '700', color: Colors.terracotta },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  grow: { flex: 1 },
  name: { flex: 1, fontSize: 15, fontWeight: '600', color: Colors.espresso },
  meta: { fontSize: 13, color: Colors.grey },
  value: { fontSize: 15, fontWeight: '700', color: Colors.espresso },
  out: { color: Colors.terracotta },
});
