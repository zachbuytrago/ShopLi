import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Columns } from '@/components/columns';
import { Screen } from '@/components/screen';
import { Button, Card, ErrorText, Heading, Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAuth, useCountStock } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { money, round3, timeAgo, unitSuffix } from '@/lib/format';
import { kvGet, kvSet } from '@/lib/kv';
import { useWide } from '@/lib/layout';
import { receiptLabel } from '@/lib/pricing';
import { byUrgency, stockState } from '@/lib/product';
import { dayKey, fetchSales, noCostNote, profitSummary, type SaleRow } from '@/lib/stats';
import { supabase } from '@/lib/supabase';

// Today at a glance. Owners also see profit; everyone sees only the sales the database lets them see.
export default function HomeScreen() {
  const router = useRouter();
  const { active } = useAuth();
  const counting = useCountStock();
  const catalog = useCatalog();
  const [sales, setSales] = useState<SaleRow[] | null>(null);
  const [loadedAt, setLoadedAt] = useState(0); // when the sales were fetched; "today" is judged at that moment
  const [error, setError] = useState<string | null>(null);
  const storeId = active?.store.id;
  const [lastBackup, setLastBackup] = useState<number | null | undefined>(undefined); // undefined = not read yet
  const zone = active?.store.time_zone ?? 'Asia/Manila';
  const wide = useWide();
  // Utang owed to the store: total and how many customers owe. Only loaded for the computer layout's side column.
  const [owed, setOwed] = useState<{ total: number; customers: number } | null>(null);
  const canSeeCustomers = active?.role === 'owner' || active?.role === 'co_manager';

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

  useFocusEffect(
    useCallback(() => {
      if (!wide || !storeId || !canSeeCustomers) return;
      supabase
        .from('customers')
        .select('credit_balance')
        .eq('store_id', storeId)
        .gt('credit_balance', 0)
        .then(({ data, error: err }) => {
          if (err) return;
          const rows = data ?? [];
          setOwed({
            total: rows.reduce((sum, c) => sum + Math.round(c.credit_balance * 100), 0) / 100,
            customers: rows.length,
          });
        });
    }, [wide, storeId, canSeeCustomers]),
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || !storeId) return;
    kvGet(`shopli.lastBackup:${storeId}`).then((v) => setLastBackup(v ? Number(v) : null));
  }, [storeId]);

  const today = dayKey(loadedAt, zone);
  const todays = useMemo(() => (sales ?? []).filter((s) => dayKey(s.created_at, zone) === today), [sales, zone, today]);
  const lowItems = useMemo(
    () => catalog.products.filter((p) => stockState(p, counting) !== 'ok').sort(byUrgency(counting)),
    [catalog.products, counting],
  );

  // Today's best sellers by quantity (voided sales are already left out).
  const topSellers = useMemo(() => {
    const byProduct = new Map<string, { name: string; quantity: number }>();
    for (const sale of todays) {
      for (const item of sale.sale_items) {
        const entry = byProduct.get(item.product_id) ?? { name: item.product_name, quantity: 0 };
        entry.quantity = round3(entry.quantity + item.quantity);
        byProduct.set(item.product_id, entry);
      }
    }
    return [...byProduct.entries()]
      .map(([id, entry]) => ({ id, ...entry }))
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);
  }, [todays]);

  if (!active) return null;
  const currency = active.store.currency;
  const isOwner = active.role === 'owner';
  const revenue = todays.reduce((sum, s) => sum + Math.round(s.total * 100), 0) / 100;
  const { profit, noCost } = profitSummary(todays);
  const nothingLow = counting ? 'Everything is stocked.' : 'Nothing is flagged as running low.';
  const flagged = catalog.products.filter((p) => p.low_stock_flag).length;

  // Backups run on the computer (npm run backup), so the reminder lives on the computer's dashboard only.
  const backupDue =
    Platform.OS === 'web' && isOwner && lastBackup !== undefined && loadedAt > 0 &&
    (lastBackup === null || loadedAt - lastBackup > 7 * 86_400_000);

  function backedUp() {
    const now = Date.now();
    setLastBackup(now);
    if (storeId) kvSet(`shopli.lastBackup:${storeId}`, String(now));
  }

  return (
    <Screen title="Home">
      <ErrorText message={error} />
      {backupDue ? (
        <Card style={[styles.backup, wide && styles.backupWide]}>
          <View style={styles.backupText}>
            <Heading>Time for a backup</Heading>
            <Muted>
              {lastBackup ? `Your last backup was ${timeAgo(new Date(lastBackup).toISOString())}.` : 'No backup recorded yet.'} On
              this computer, open a terminal in the ShopLi folder and run npm run backup. It asks for your email and password, then saves your products, sales and
              customers to the backups folder.
            </Muted>
          </View>
          <Button title="I backed up today" variant="secondary" onPress={backedUp} />
        </Card>
      ) : null}
      <View style={styles.tiles}>
        <Tile label="Sales today" value={sales ? money(revenue, currency) : '…'} />
        <Tile label="Orders today" value={sales ? String(todays.length) : '…'} />
        {isOwner ? <Tile label="Est. profit today" value={sales ? money(profit, currency) : '…'} /> : null}
        <Tile label="Products" value={String(catalog.products.length)} />
        {counting ? (
          <Tile label="Low or flagged" value={`${lowItems.length}${flagged ? ` (${flagged} flagged)` : ''}`} />
        ) : (
          <Tile label="Flagged" value={String(flagged)} />
        )}
      </View>
      {isOwner && noCost > 0 ? <Muted>{noCostNote(noCost, currency)} Fill it in under Inventory, No cost.</Muted> : null}

      <Columns>
        {lowItems.length === 0 && wide ? (
          // Nothing to show, so a slim line instead of a big empty card.
          <View style={styles.allStocked}>
            <Ionicons name="checkmark-circle" size={20} color={Colors.online} />
            <Text style={styles.allStockedText}>{nothingLow}</Text>
          </View>
        ) : (
          <Card>
            <Heading>Running low</Heading>
            {lowItems.length === 0 ? <Muted>{nothingLow}</Muted> : null}
            {lowItems.slice(0, 8).map((p) => (
              <View key={p.id} style={styles.line}>
                <Text style={styles.name}>{p.name}</Text>
                {counting ? (
                  <Text style={[styles.value, p.stock <= 0 && styles.out]}>{p.stock <= 0 ? 'Out' : `${p.stock} left`}</Text>
                ) : null}
              </View>
            ))}
            {lowItems.length > 8 ? <Muted>+ {lowItems.length - 8} more in {counting ? 'Inventory' : 'What to buy'}</Muted> : null}
          </Card>
        )}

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

        {wide ? (
          <>
            <Card>
              <Heading>Top sellers today</Heading>
              {sales && topSellers.length === 0 ? <Muted>Nothing sold yet today.</Muted> : null}
              {topSellers.map((item, i) => (
                <View key={item.id} style={styles.line}>
                  <Text style={styles.rank}>{i + 1}</Text>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.value}>
                    {item.quantity}
                    {unitSuffix(catalog.byId(item.id)?.unit ?? 'pc')}
                  </Text>
                </View>
              ))}
            </Card>
            {canSeeCustomers ? (
              <Pressable accessibilityRole="button" onPress={() => router.navigate('/customers')}>
                <Card>
                  <Heading>Utang owed</Heading>
                  <Text style={styles.big}>{owed ? money(owed.total, currency) : '…'}</Text>
                  <Muted>
                    {owed
                      ? owed.customers === 0
                        ? 'Nobody owes the store.'
                        : `${owed.customers} customer${owed.customers === 1 ? '' : 's'} owe${owed.customers === 1 ? 's' : ''}. Open Customers to see who.`
                      : 'Loading…'}
                  </Muted>
                </Card>
              </Pressable>
            ) : null}
          </>
        ) : null}
      </Columns>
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
  backup: { borderWidth: 2, borderColor: Colors.amber, gap: 8 },
  backupWide: { flexDirection: 'row', alignItems: 'center', gap: 24 },
  backupText: { flex: 1, gap: 4 },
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
  tileValue: { fontSize: 24, fontWeight: '700', color: Colors.ink },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  grow: { flex: 1 },
  name: { flex: 1, fontSize: 15, fontWeight: '600', color: Colors.espresso },
  meta: { fontSize: 13, color: Colors.grey },
  value: { fontSize: 15, fontWeight: '700', color: Colors.espresso },
  out: { color: Colors.danger },
  rank: { width: 20, fontSize: 14, fontWeight: '700', color: Colors.grey },
  big: { fontSize: 26, fontWeight: '700', color: Colors.ink },
  allStocked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.gold,
    paddingHorizontal: 16,
    minHeight: 48,
  },
  allStockedText: { fontSize: 15, fontWeight: '600', color: Colors.espresso },
});
