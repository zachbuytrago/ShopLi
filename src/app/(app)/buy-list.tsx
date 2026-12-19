import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, Card, Heading, Muted, Notice } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { unitSuffix } from '@/lib/format';
import { stockState } from '@/lib/product';
import { shareText } from '@/lib/share';
import type { ProductRow } from '@/lib/types';

const NO_CATEGORY = 'No category';

// Everything out of stock or running low, grouped by category, ready to share before going to the supplier.
export default function BuyListScreen() {
  const { active } = useAuth();
  const catalog = useCatalog();
  const [notice, setNotice] = useState<string | null>(null);

  const groups = useMemo(() => {
    const map = new Map<string, ProductRow[]>();
    for (const product of catalog.products) {
      if (stockState(product) === 'ok') continue;
      const name = catalog.categoryName(product.category_id) ?? NO_CATEGORY;
      map.set(name, [...(map.get(name) ?? []), product]);
    }
    return [...map.entries()]
      .sort(([a], [b]) => (a === NO_CATEGORY ? 1 : b === NO_CATEGORY ? -1 : a.localeCompare(b)))
      .map(([name, items]) => ({ name, items: items.sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name)) }));
  }, [catalog]);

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
  const count = groups.reduce((n, g) => n + g.items.length, 0);
  const status = (p: ProductRow) => (p.stock <= 0 ? 'OUT' : `${p.stock}${unitSuffix(p.unit)} left`);

  async function share() {
    const lines = [`${active!.store.name}: what to buy (${count})`];
    for (const group of groups) {
      lines.push('', group.name.toUpperCase());
      for (const p of group.items) lines.push(`☐ ${p.name} (${status(p)})`);
    }
    const result = await shareText(lines.join('\n'), 'What to buy');
    setNotice(result === 'copied' ? 'List copied. Paste it in Messenger or a note.' : result === 'failed' ? 'Could not share the list.' : null);
  }

  return (
    <Screen title="What to buy">
      <Muted>Products that are out of stock, at or below their low-stock level, or flagged as low.</Muted>
      {count === 0 ? (
        <Card>
          <Muted>Nothing to buy. Everything is stocked.</Muted>
        </Card>
      ) : (
        <>
          <Button title={`Share list (${count})`} onPress={share} />
          <Notice message={notice} />
          {groups.map((group) => (
            <Card key={group.name}>
              <Heading>{group.name}</Heading>
              {group.items.map((p) => (
                <View key={p.id} style={styles.line}>
                  <Text style={styles.name}>{p.name}</Text>
                  <Text style={[styles.value, p.stock <= 0 && styles.out]}>{status(p)}</Text>
                </View>
              ))}
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 },
  name: { flex: 1, fontSize: 15, fontWeight: '600', color: Colors.espresso },
  value: { fontSize: 15, fontWeight: '700', color: Colors.espresso },
  out: { color: Colors.terracotta },
});
