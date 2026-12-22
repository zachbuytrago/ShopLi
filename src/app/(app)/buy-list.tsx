import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, Card, ErrorText, Heading, Muted, Notice } from '@/components/ui';
import { Colors, Layout } from '@/constants/theme';
import { useAuth, useCountStock } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { unitSuffix } from '@/lib/format';
import { byUrgency, stockState } from '@/lib/product';
import { shareText } from '@/lib/share';
import { supabase } from '@/lib/supabase';
import type { ProductRow } from '@/lib/types';

const NO_CATEGORY = 'No category';

// Everything that needs buying, grouped by category, ready to share before going to the supplier.
// Counting stock: what is out or running low. Not counting: what was flagged, ticked off here once bought.
export default function BuyListScreen() {
  const { active } = useAuth();
  const catalog = useCatalog();
  const counting = useCountStock();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Ticked during this visit. They stay on the list, crossed out, so a wrong tap can be undone.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [confirmAll, setConfirmAll] = useState(false);
  const [busy, setBusy] = useState(false);

  const groups = useMemo(() => {
    const map = new Map<string, ProductRow[]>();
    for (const product of catalog.products) {
      if (stockState(product, counting) === 'ok' && (counting || !ticked.has(product.id))) continue;
      const name = catalog.categoryName(product.category_id) ?? NO_CATEGORY;
      map.set(name, [...(map.get(name) ?? []), product]);
    }
    return [...map.entries()]
      .sort(([a], [b]) => (a === NO_CATEGORY ? 1 : b === NO_CATEGORY ? -1 : a.localeCompare(b)))
      .map(([name, items]) => ({ name, items: items.sort(byUrgency(counting)) }));
  }, [catalog, counting, ticked]);

  if (!active) return null;
  if (active.role === 'cashier') {
    return (
      <Screen title="What to buy">
        <Card>
          <Muted>Only the owner and co-managers can see the buying list.</Muted>
        </Card>
      </Screen>
    );
  }
  const isBought = (p: ProductRow) => !counting && !p.low_stock_flag;
  const listed = groups.flatMap((group) => group.items);
  const toBuy = listed.filter((p) => !isBought(p));
  const count = toBuy.length;
  const status = (p: ProductRow) => (p.stock <= 0 ? 'OUT' : `${p.stock}${unitSuffix(p.unit)} left`);

  async function share() {
    const lines = [`${active!.store.name}: what to buy (${count})`];
    for (const group of groups) {
      const items = group.items.filter((p) => !isBought(p));
      if (items.length === 0) continue;
      lines.push('', group.name.toUpperCase());
      for (const p of items) lines.push(counting ? `☐ ${p.name} (${status(p)})` : `☐ ${p.name}`);
    }
    const result = await shareText(lines.join('\n'), 'What to buy');
    setNotice(result === 'copied' ? 'List copied. Paste it in Messenger or a note.' : result === 'failed' ? 'Could not share the list.' : null);
  }

  /** Bought: take the "running low" flag off. Tapping again puts it back. Returns whether it was saved. */
  async function setBought(product: ProductRow, bought: boolean): Promise<boolean> {
    setTicked((now) => new Set(now).add(product.id));
    catalog.applyLocal({ ...product, low_stock_flag: !bought }); // show it at once; the database confirms
    const { error: rpcError } = await supabase.rpc('set_low_stock_flag', { p_product_id: product.id, p_flag: !bought });
    if (rpcError) catalog.applyLocal(product); // put it back
    return !rpcError;
  }

  async function toggle(product: ProductRow) {
    setError(null);
    setConfirmAll(false);
    if (!(await setBought(product, !isBought(product)))) {
      setError(`${product.name} could not be saved. Check your connection and try again.`);
    }
  }

  async function buyAll() {
    setError(null);
    setBusy(true);
    const saved = await Promise.all(toBuy.map((p) => setBought(p, true)));
    setBusy(false);
    setConfirmAll(false);
    const failed = saved.filter((ok) => !ok).length;
    if (failed > 0) setError(`${failed} item${failed === 1 ? '' : 's'} could not be saved. Check your connection and try again.`);
  }

  return (
    <Screen title="What to buy">
      <Muted>
        {counting
          ? 'Products that are out of stock, at or below their low-stock level, or flagged as low.'
          : 'Products flagged as running low. Tap one when you have bought it.'}
      </Muted>
      {listed.length === 0 ? (
        <Card>
          <Muted>
            {counting
              ? 'Nothing to buy. Everything is stocked.'
              : 'Nothing to buy. When something is running low, open it in Products and tap “Running low?”.'}
          </Muted>
        </Card>
      ) : (
        <>
          {count > 0 ? <Button title={`Share list (${count})`} onPress={share} /> : <Muted>All bought.</Muted>}
          <Notice message={notice} />
          <ErrorText message={error} />
          {groups.map((group) => (
            <Card key={group.name}>
              <Heading>{group.name}</Heading>
              {group.items.map((p) =>
                counting ? (
                  <View key={p.id} style={styles.line}>
                    <Text style={styles.name}>{p.name}</Text>
                    <Text style={[styles.value, p.stock <= 0 && styles.out]}>{status(p)}</Text>
                  </View>
                ) : (
                  <Pressable
                    key={p.id}
                    accessibilityRole="checkbox"
                    accessibilityLabel={`Bought ${p.name}`}
                    accessibilityState={{ checked: isBought(p) }}
                    disabled={busy}
                    onPress={() => toggle(p)}
                    style={[styles.line, styles.tickLine]}>
                    <Ionicons
                      name={isBought(p) ? 'checkbox' : 'square-outline'}
                      size={24}
                      color={isBought(p) ? Colors.terracotta : Colors.mocha}
                    />
                    <Text style={[styles.name, isBought(p) && styles.bought]}>{p.name}</Text>
                    {isBought(p) ? <Text style={styles.boughtLabel}>Bought</Text> : null}
                  </Pressable>
                ),
              )}
            </Card>
          ))}
          {!counting && count > 1 ? (
            confirmAll ? (
              <Card>
                <Text style={styles.question}>Mark all {count} items as bought?</Text>
                <Button title="Yes, all bought" onPress={buyAll} loading={busy} />
                <Button title="Cancel" variant="secondary" onPress={() => setConfirmAll(false)} disabled={busy} />
              </Card>
            ) : (
              <Button title="Bought all" variant="secondary" onPress={() => setConfirmAll(true)} />
            )
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 },
  tickLine: { minHeight: Layout.minTapTarget },
  name: { flex: 1, fontSize: 15, fontWeight: '600', color: Colors.espresso },
  question: { fontSize: 15, fontWeight: '600', color: Colors.espresso },
  value: { fontSize: 15, fontWeight: '700', color: Colors.espresso },
  out: { color: Colors.danger },
  bought: { color: Colors.grey, textDecorationLine: 'line-through' },
  boughtLabel: { fontSize: 13, color: Colors.grey },
});
