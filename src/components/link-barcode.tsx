import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ProductThumb } from '@/components/product-photo';
import { Button, Card, ErrorText, Field, Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useCatalog } from '@/lib/catalog';
import { plain } from '@/lib/library';
import { supabase } from '@/lib/supabase';
import type { ProductRow } from '@/lib/types';

const SHOWN = 6;

/**
 * "I already have this": the scanned pack is a product you added before with no barcode or another one.
 * Pick it, and it takes the barcode of the real pack.
 */
export function LinkBarcode({
  barcode,
  likely,
  onLinked,
}: {
  barcode: string;
  /** The name found for this barcode, if any. Products that share its words are offered first. */
  likely: string;
  onLinked: (product: ProductRow) => void;
}) {
  const catalog = useCatalog();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<ProductRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matches = useMemo(() => {
    const typed = plain(query).split(/\s+/).filter(Boolean);
    const words = plain(likely).split(/\s+/).filter((word) => word.length > 2);
    return catalog.products
      .map((product) => {
        const name = plain(product.name);
        const fits = typed.every((word) => name.includes(word));
        const shared = words.filter((word) => name.includes(word)).length;
        return { product, fits, shared };
      })
      .filter(({ fits, shared }) => fits && (typed.length > 0 || shared > 0))
      .sort((a, b) => b.shared - a.shared || Number(a.product.barcode !== null) - Number(b.product.barcode !== null))
      .slice(0, SHOWN)
      .map(({ product }) => product);
  }, [catalog.products, query, likely]);

  async function link(product: ProductRow) {
    setBusy(true);
    setError(null);
    const { data, error: saveError } = await supabase
      .from('products')
      .update({ barcode })
      .eq('id', product.id)
      .select()
      .single();
    setBusy(false);
    if (saveError) {
      setError(
        saveError.code === '23505'
          ? 'That barcode already belongs to another product.'
          : 'The barcode was not saved. Check your connection and try again.',
      );
      return;
    }
    catalog.applyLocal(data);
    onLinked(data);
  }

  if (!open) return <Button title="I already have this" variant="secondary" onPress={() => setOpen(true)} />;

  if (picked) {
    return (
      <Card>
        <Text style={styles.title}>Give “{picked.name}” this barcode?</Text>
        <Muted>
          {picked.barcode ? `It has ${picked.barcode} now. ${barcode} takes its place.` : `It has no barcode yet. It gets ${barcode}.`}
        </Muted>
        <ErrorText message={error} />
        <Button title="Yes, save the barcode" onPress={() => link(picked)} loading={busy} />
        <Button
          title="Pick another"
          variant="secondary"
          disabled={busy}
          onPress={() => {
            setPicked(null);
            setError(null);
          }}
        />
      </Card>
    );
  }

  return (
    <Card>
      <Field label="Which product is it?" value={query} onChangeText={setQuery} placeholder="Search your products" autoCorrect={false} />
      {matches.map((product) => (
        <Pressable
          key={product.id}
          accessibilityRole="button"
          accessibilityLabel={`It is ${product.name}`}
          onPress={() => setPicked(product)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <ProductThumb path={product.image_path} categoryName={catalog.categoryName(product.category_id)} size={40} />
          <View style={styles.text}>
            <Text style={styles.name}>{product.name}</Text>
            <Muted>{product.barcode ?? 'No barcode'}</Muted>
          </View>
          <Ionicons name="chevron-forward" size={20} color={Colors.grey} />
        </Pressable>
      ))}
      {matches.length === 0 && query.trim() ? <Muted>None of your products match.</Muted> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '700', color: Colors.mocha },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pressed: { opacity: 0.7 },
  text: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '600', color: Colors.espresso },
});
