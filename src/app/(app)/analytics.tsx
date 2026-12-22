import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BarChart } from '@/components/bar-chart';
import { Screen } from '@/components/screen';
import { Card, ErrorText, Heading, Muted } from '@/components/ui';
import { Colors, Layout } from '@/constants/theme';
import { useAuth, useCountStock } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { money } from '@/lib/format';
import { byUrgency, stockState } from '@/lib/product';
import { dayKey, fetchSales, lastDays, noCostNote, profitSummary, type SaleRow } from '@/lib/stats';

const RANGES = [7, 30, 90] as const;

// Owner-only: sales, estimated profit, top products, categories and a restock list.
export default function AnalyticsScreen() {
  const { active } = useAuth();
  const counting = useCountStock();
  const catalog = useCatalog();
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const [sales, setSales] = useState<SaleRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const storeId = active?.store.id;
  const zone = active?.store.time_zone ?? 'Asia/Manila';

  useEffect(() => {
    if (!storeId) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: show loading while a new range loads
    setSales(null);
    const since = new Date(Date.now() - (days + 1) * 86_400_000).toISOString();
    fetchSales(storeId, since)
      .then((rows) => {
        if (!cancelled) {
          setSales(rows);
          setError(null);
        }
      })
      .catch(() => !cancelled && setError('Could not load sales. Check your connection.'));
    return () => {
      cancelled = true;
    };
  }, [storeId, days]);

  const keys = useMemo(() => lastDays(days, zone), [days, zone]);
  const inRange = useMemo(() => {
    const set = new Set(keys);
    return (sales ?? []).filter((s) => set.has(dayKey(s.created_at, zone)));
  }, [sales, keys, zone]);

  const summary = useMemo(() => {
    const perDay = new Map<string, number>(keys.map((k) => [k, 0]));
    const perProduct = new Map<string, { name: string; qty: number; revenue: number }>();
    const perCategory = new Map<string, number>();
    const perHour = new Array<number>(24).fill(0);
    const hourOf = new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: zone });
    let revenue = 0;
    let items = 0;
    for (const sale of inRange) {
      const cents = Math.round(sale.total * 100);
      revenue += cents;
      const key = dayKey(sale.created_at, zone);
      perDay.set(key, (perDay.get(key) ?? 0) + cents);
      const hour = Number(hourOf.format(new Date(sale.created_at))) % 24;
      if (Number.isFinite(hour)) perHour[hour] += 1;
      for (const item of sale.sale_items) {
        items += item.quantity;
        const row = perProduct.get(item.product_id) ?? { name: item.product_name, qty: 0, revenue: 0 };
        row.qty += item.quantity;
        row.revenue += Math.round(item.line_total * 100);
        perProduct.set(item.product_id, row);
        const category = catalog.categoryName(catalog.byId(item.product_id)?.category_id ?? null) ?? 'No category';
        perCategory.set(category, (perCategory.get(category) ?? 0) + Math.round(item.line_total * 100));
      }
    }
    return {
      revenue: revenue / 100,
      ...profitSummary(inRange),
      orders: inRange.length,
      items,
      average: inRange.length ? revenue / inRange.length / 100 : 0,
      perDay,
      perHour,
      top: [...perProduct.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 8),
      categories: [...perCategory.entries()].sort((a, b) => b[1] - a[1]),
    };
  }, [inRange, keys, zone, catalog]);

  if (!active) return null;
  if (active.role !== 'owner') {
    return (
      <Screen title="Analytics">
        <Muted>Only the owner can see analytics.</Muted>
      </Screen>
    );
  }
  const currency = active.store.currency;
  const restock = catalog.products.filter((p) => stockState(p, counting) !== 'ok').sort(byUrgency(counting)).slice(0, 12);
  const label = (key: string) =>
    new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${key}T00:00:00Z`));

  return (
    <Screen title="Analytics">
      <View style={styles.ranges}>
        {RANGES.map((r) => (
          <Pressable
            key={r}
            accessibilityRole="button"
            accessibilityState={{ selected: r === days }}
            onPress={() => setDays(r)}
            style={[styles.chip, r === days && styles.chipOn]}>
            <Text style={[styles.chipText, r === days && styles.chipTextOn]}>{r} days</Text>
          </Pressable>
        ))}
      </View>
      <ErrorText message={error} />
      {!sales && !error ? <Muted>Loading…</Muted> : null}

      {sales ? (
        <>
          <View style={styles.tiles}>
            <Tile label="Sales" value={money(summary.revenue, currency)} />
            <Tile label="Est. profit" value={money(summary.profit, currency)} />
            <Tile label="Orders" value={String(summary.orders)} />
            <Tile label="Items sold" value={String(summary.items)} />
            <Tile label="Average order" value={money(summary.average, currency)} />
          </View>
          <Muted>
            Profit is sales minus the cost price saved on each item when it was sold, minus discounts.
            {summary.noCost > 0 ? ` ${noCostNote(summary.noCost, currency)}` : ''}
          </Muted>

          <Card>
            <Heading>Daily sales</Heading>
            <BarChart
              bars={keys.map((k) => ({ key: k, label: label(k), value: (summary.perDay.get(k) ?? 0) / 100 }))}
              format={(v) => money(v, currency)}
            />
          </Card>

          <Card>
            <Heading>Busiest hours</Heading>
            <Muted>Number of sales in each hour of the day, over the last {days} days.</Muted>
            <BarChart
              bars={summary.perHour
                .map((value, hour) => ({ key: String(hour), label: hourLabel(hour), value }))
                .filter((bar, hour) => hour >= 5 || bar.value > 0)}
              format={(v) => `${v} sale${v === 1 ? '' : 's'}`}
            />
          </Card>

          <Card>
            <Heading>Top products</Heading>
            {summary.top.length === 0 ? <Muted>No sales in this period.</Muted> : null}
            {summary.top.map((row) => (
              <View key={row.name} style={styles.line}>
                <Text style={styles.name}>{row.name}</Text>
                <Text style={styles.meta}>{row.qty} sold</Text>
                <Text style={styles.value}>{money(row.revenue / 100, currency)}</Text>
              </View>
            ))}
          </Card>

          <Card>
            <Heading>Sales by category</Heading>
            {summary.categories.length === 0 ? <Muted>No sales in this period.</Muted> : null}
            {summary.categories.map(([name, cents]) => (
              <View key={name} style={styles.line}>
                <Text style={styles.name}>{name}</Text>
                <Text style={styles.value}>{money(cents / 100, currency)}</Text>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <Card>
        <Heading>Restock list</Heading>
        {restock.length === 0 ? <Muted>Nothing is running low.</Muted> : null}
        {restock.map((p) => (
          <View key={p.id} style={styles.line}>
            <Text style={styles.name}>{p.name}</Text>
            {counting ? (
              <Text style={[styles.value, p.stock <= 0 && styles.out]}>{p.stock <= 0 ? 'Out' : `${p.stock} left`}</Text>
            ) : null}
          </View>
        ))}
      </Card>
    </Screen>
  );
}

/** 0 → "12 AM", 13 → "1 PM" */
function hourLabel(hour: number): string {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h} ${hour < 12 ? 'AM' : 'PM'}`;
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
  ranges: { flexDirection: 'row', gap: 8 },
  chip: {
    minHeight: Layout.minTapTarget,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.gold,
    justifyContent: 'center',
    backgroundColor: Colors.white,
  },
  chipOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  chipText: { fontSize: 15, fontWeight: '600', color: Colors.mocha },
  chipTextOn: { color: Colors.white },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flexGrow: 1, flexBasis: 150, backgroundColor: Colors.white, borderRadius: 12, borderLeftWidth: 4, borderLeftColor: Colors.gold, padding: 16, gap: 4 },
  tileLabel: { fontSize: 13, color: Colors.grey },
  tileValue: { fontSize: 22, fontWeight: '700', color: Colors.ink },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 },
  name: { flex: 1, fontSize: 15, fontWeight: '600', color: Colors.espresso },
  meta: { fontSize: 13, color: Colors.grey },
  value: { fontSize: 15, fontWeight: '700', color: Colors.espresso },
  out: { color: Colors.danger },
});
