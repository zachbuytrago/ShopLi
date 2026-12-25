import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { ProductThumb } from '@/components/product-photo';
import { Button, ErrorText } from '@/components/ui';
import { Colors, Layout, Radius, Shadow } from '@/constants/theme';
import { useCountStock } from '@/lib/auth';
import { money, parseMoney, timeAgo, unitSuffix } from '@/lib/format';
import { stockState } from '@/lib/product';
import { supabase } from '@/lib/supabase';
import type { ProductRow } from '@/lib/types';

type SetPriceResult = {
  ok: boolean;
  conflict: boolean;
  current_price: number;
  updated_by_name?: string | null;
  updated_at?: string | null;
};

type Props = {
  product: ProductRow;
  categoryName: string | null;
  updatedByName: string | null;
  currency: string;
  canManage: boolean;
  myUserId: string;
  onChange: (product: ProductRow) => void;
  onEdit: (product: ProductRow) => void;
};

const STATE_LABEL = { ok: 'Available', low: 'Low stock', out: 'Out of stock' } as const;

export function ProductCard({
  product,
  categoryName,
  updatedByName,
  currency,
  canManage,
  myUserId,
  onChange,
  onEdit,
}: Props) {
  const counting = useCountStock();
  const state = stockState(product, counting);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<SetPriceResult | null>(null);

  function startEdit() {
    setText(product.selling_price.toFixed(2));
    setError(null);
    setConflict(null);
    setEditing(true);
  }

  async function savePrice(force: boolean) {
    const next = parseMoney(text);
    if (next === null) return setError('Enter a price like 28 or 28.50.');
    setBusy(true);
    setError(null);
    // The database compares against the price this phone showed, so two people cannot silently overwrite each other.
    const { data, error: rpcError } = await supabase.rpc('set_price', {
      p_product_id: product.id,
      p_expected: product.selling_price,
      p_new: next,
      p_force: force,
    });
    setBusy(false);
    if (rpcError) return setError(rpcError.message);
    const result = data as unknown as SetPriceResult;
    if (result.conflict) return setConflict(result);
    onChange({
      ...product,
      selling_price: next,
      updated_by: myUserId,
      updated_at: new Date().toISOString(),
    });
    setEditing(false);
    setConflict(null);
  }

  async function toggleFlag() {
    const flag = !product.low_stock_flag;
    onChange({ ...product, low_stock_flag: flag }); // show it at once; the database confirms
    const { error: rpcError } = await supabase.rpc('set_low_stock_flag', {
      p_product_id: product.id,
      p_flag: flag,
    });
    if (rpcError) {
      onChange(product); // put it back
      setError(rpcError.message);
    }
  }

  return (
    <View style={[styles.card, state === 'low' && styles.cardLow, state === 'out' && styles.cardOut]}>
      <View style={styles.topRow}>
        <ProductThumb path={product.image_path} categoryName={categoryName} size={48} />
        <View style={styles.flex}>
          <Text style={styles.name} numberOfLines={2}>
            {product.name}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {[categoryName, product.barcode].filter(Boolean).join(' · ') || 'No category or barcode'}
          </Text>
        </View>
        {canManage ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Edit ${product.name}`}
            onPress={() => onEdit(product)}
            style={styles.iconButton}>
            <Ionicons name="create-outline" size={22} color={Colors.mocha} />
          </Pressable>
        ) : null}
      </View>

      {editing ? (
        <View style={styles.editBox}>
          <TextInput
            value={text}
            onChangeText={setText}
            keyboardType="decimal-pad"
            autoFocus
            selectTextOnFocus
            accessibilityLabel={`New price for ${product.name}`}
            onSubmitEditing={() => savePrice(false)}
            style={styles.priceInput}
          />
          {conflict ? (
            <View style={styles.conflict}>
              <Text style={styles.conflictText}>
                {conflict.updated_by_name ?? 'Someone'} changed this to{' '}
                {money(conflict.current_price, currency)}
                {conflict.updated_at ? ` ${timeAgo(conflict.updated_at)}` : ''}. Replace it with{' '}
                {money(parseMoney(text) ?? 0, currency)}?
              </Text>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Button title="Replace" onPress={() => savePrice(true)} loading={busy} />
                </View>
                <View style={styles.flex}>
                  <Button title="Cancel" variant="secondary" onPress={() => setEditing(false)} />
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.row}>
              <View style={styles.flex}>
                <Button title="Save" onPress={() => savePrice(false)} loading={busy} />
              </View>
              <View style={styles.flex}>
                <Button title="Cancel" variant="secondary" onPress={() => setEditing(false)} />
              </View>
            </View>
          )}
        </View>
      ) : (
        <Pressable
          accessibilityRole={canManage ? 'button' : undefined}
          accessibilityLabel={canManage ? `Change price of ${product.name}` : undefined}
          disabled={!canManage}
          onPress={startEdit}
          style={styles.priceBlock}>
          <Text style={styles.price}>{money(product.selling_price, currency)}</Text>
          <Text style={styles.stamp}>
            updated {timeAgo(product.updated_at)}
            {updatedByName ? ` by ${updatedByName}` : ''}
            {canManage ? ' · tap to change' : ''}
          </Text>
        </Pressable>
      )}

      <ErrorText message={error} />

      <View style={styles.bottomRow}>
        {counting ? (
          <View style={[styles.badge, styles[`badge_${state}`]]}>
            <Text style={[styles.badgeText, state !== 'ok' && styles.badgeTextOn]}>
              {STATE_LABEL[state]} · {product.stock}{unitSuffix(product.unit)}
            </Text>
          </View>
        ) : null}
        {state !== 'out' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: product.low_stock_flag }}
            onPress={toggleFlag}
            style={[styles.flagButton, product.low_stock_flag && styles.flagButtonOn]}>
            <Ionicons
              name={product.low_stock_flag ? 'flag' : 'flag-outline'}
              size={18}
              color={product.low_stock_flag ? Colors.espresso : Colors.mocha}
            />
            <Text style={styles.flagText}>{product.low_stock_flag ? 'Flagged low' : 'Running low?'}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: 8 },
  card: {
    backgroundColor: Colors.white,
    borderRadius: Radius.card,
    borderLeftWidth: 4,
    borderLeftColor: Colors.gold,
    padding: 16,
    gap: 10,
    ...Shadow.card,
  },
  cardLow: { borderLeftWidth: 4, borderLeftColor: Colors.amber },
  cardOut: { borderLeftWidth: 4, borderLeftColor: Colors.danger },
  topRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  name: { fontSize: 17, fontWeight: '700', color: Colors.mocha },
  meta: { fontSize: 13, color: Colors.grey, marginTop: 2 },
  iconButton: { width: Layout.minTapTarget, height: Layout.minTapTarget, alignItems: 'center', justifyContent: 'center' },
  priceBlock: { minHeight: Layout.minTapTarget, justifyContent: 'center' },
  price: { fontSize: 28, fontWeight: '700', color: Colors.ink },
  stamp: { fontSize: 12, color: Colors.grey },
  editBox: { gap: 10 },
  priceInput: {
    minHeight: Layout.minTapTarget,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    borderRadius: 8,
    backgroundColor: Colors.cream,
    paddingHorizontal: 12,
    fontSize: 24,
    fontWeight: '700',
    color: Colors.ink,
  },
  conflict: { gap: 10, backgroundColor: Colors.cream, borderRadius: 8, padding: 10 },
  conflictText: { fontSize: 14, color: Colors.espresso },
  bottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1 },
  badge_ok: { borderColor: Colors.gold },
  badge_low: { borderColor: Colors.amber, backgroundColor: Colors.amber },
  badge_out: { borderColor: Colors.terracotta, backgroundColor: Colors.terracotta },
  badgeText: { fontSize: 12, fontWeight: '600', color: Colors.mocha },
  badgeTextOn: { color: Colors.white },
  flagButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: Layout.minTapTarget,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.gold,
  },
  flagButtonOn: { backgroundColor: Colors.amber, borderColor: Colors.amber },
  flagText: { fontSize: 13, fontWeight: '600', color: Colors.espresso },
});
