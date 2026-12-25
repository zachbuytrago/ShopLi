import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Card, Heading, Muted } from '@/components/ui';
import { Colors, Layout } from '@/constants/theme';
import { money, moneyShort, round3, unitSuffix } from '@/lib/format';
import { quantityFor, type OrderLine } from '@/lib/spoken-order';
import type { ProductRow } from '@/lib/types';

export type OrderItem = { product: ProductRow; qty: number };

/**
 * What ShopLi understood from a sentence in the Sell search box. Nothing reaches the cart until every line has a
 * product and someone taps Add to cart. Give it `key={text}` so it starts over when the sentence changes.
 */
export function OrderCard({
  lines,
  products,
  currency,
  roomFor,
  onAdd,
}: {
  lines: OrderLine<ProductRow>[];
  products: ProductRow[];
  currency: string;
  /** How many more of a product this sale can hold (no limit when stock is not counted) */
  roomFor: (product: ProductRow) => number;
  onAdd: (items: OrderItem[]) => void;
}) {
  const [picked, setPicked] = useState<Record<number, ProductRow>>({});
  const [removed, setRemoved] = useState<Record<number, boolean>>({});
  const [changing, setChanging] = useState<number | null>(null); // a settled line being changed

  const shown = lines.flatMap((line, index) => {
    if (removed[index]) return [];
    const product = picked[index] ?? (line.sure ? line.choices[0] : null);
    return [{ line, index, product, qty: product ? quantityFor(line, product) : null }];
  });

  // The same product said twice counts together
  const wanted = new Map<string, number>();
  for (const { product, qty } of shown) {
    if (product && qty !== null) wanted.set(product.id, round3((wanted.get(product.id) ?? 0) + qty));
  }
  const tooMany = (product: ProductRow) => (wanted.get(product.id) ?? 0) > roomFor(product);
  const settled = shown.length > 0 && shown.every(({ product, qty, index }) => product && qty !== null && !tooMany(product) && changing !== index);
  const total = shown.reduce((sum, { product, qty }) => sum + (product && qty !== null ? Math.round(product.selling_price * qty * 100) : 0), 0) / 100;

  function pick(index: number, product: ProductRow) {
    setPicked((now) => ({ ...now, [index]: product }));
    setChanging(null);
  }

  function add() {
    const items = new Map<string, OrderItem>();
    for (const { product, qty } of shown) {
      if (product && qty !== null) items.set(product.id, { product, qty: wanted.get(product.id) ?? qty });
    }
    onAdd([...items.values()]);
  }

  return (
    <Card>
      <Heading>Is this right?</Heading>
      {shown.length === 0 ? <Muted>No items left. Say or type it again.</Muted> : null}
      {shown.map(({ line, index, product, qty }) => (
        <View key={index} style={styles.line}>
          <View style={styles.top}>
            {product && changing !== index ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Change ${product.name}`}
                onPress={() => setChanging(index)}
                style={styles.main}>
                <Text style={styles.name}>
                  {qty === null ? '' : `${qty}${unitSuffix(product.unit)} × `}
                  {product.name}
                </Text>
                {qty === null ? (
                  <Text style={styles.warn}>Sold by the piece, so it needs a whole number. Say it again or remove it.</Text>
                ) : tooMany(product) ? (
                  <Text style={styles.warn}>
                    {roomFor(product) > 0 ? `Only ${roomFor(product)}${unitSuffix(product.unit)} more in stock.` : 'No more in stock.'}
                  </Text>
                ) : (
                  <Muted>Tap to change</Muted>
                )}
              </Pressable>
            ) : (
              <View style={styles.main}>
                <Text style={styles.name}>
                  {line.amount}
                  {line.unit ? ` ${line.unit}` : ''} × {line.heard ? `“${line.heard}”` : '?'}
                </Text>
                <Muted>{line.choices.length > 0 ? 'Which one?' : 'No product fits. Find it here, or remove it.'}</Muted>
              </View>
            )}
            {product && qty !== null && changing !== index ? (
              <Text style={styles.price}>{money(Math.round(product.selling_price * qty * 100) / 100, currency)}</Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${product?.name ?? (line.heard || 'this line')}`}
              onPress={() => {
                setRemoved((now) => ({ ...now, [index]: true }));
                setChanging((now) => (now === index ? null : now));
              }}
              style={styles.remove}>
              <Ionicons name="close" size={22} color={Colors.grey} />
            </Pressable>
          </View>
          {!product || changing === index ? (
            <Choices choices={line.choices} products={products} currency={currency} onPick={(choice) => pick(index, choice)} />
          ) : null}
        </View>
      ))}
      {shown.length > 0 ? (
        <>
          <View style={styles.totalRow}>
            <Text style={styles.name}>Total</Text>
            <Text style={styles.total}>{money(total, currency)}</Text>
          </View>
          <Button title="Add to cart" onPress={add} disabled={!settled} block />
        </>
      ) : null}
    </Card>
  );
}

/** The products that could be meant, and a small search for any other. */
function Choices({
  choices,
  products,
  currency,
  onPick,
}: {
  choices: ProductRow[];
  products: ProductRow[];
  currency: string;
  onPick: (product: ProductRow) => void;
}) {
  const [text, setText] = useState('');
  const needle = text.trim().toLowerCase();
  const list = needle.length >= 2 ? products.filter((p) => p.name.toLowerCase().includes(needle)).slice(0, 6) : choices;
  return (
    <View style={styles.choices}>
      {list.map((product) => (
        <Pressable
          key={product.id}
          accessibilityRole="button"
          accessibilityLabel={`Pick ${product.name}`}
          onPress={() => onPick(product)}
          style={styles.choice}>
          <Text style={styles.choiceName}>{product.name}</Text>
          <Text style={styles.choicePrice}>
            {moneyShort(product.selling_price, currency)}
            {product.unit === 'pc' ? '' : `/${product.unit}`}
          </Text>
        </Pressable>
      ))}
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder={choices.length > 0 ? 'Or find another product' : 'Find the product'}
        placeholderTextColor={Colors.placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Find the product"
        style={styles.find}
      />
      {needle.length >= 2 && list.length === 0 ? <Muted>No product matches.</Muted> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { gap: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: Colors.gold },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  main: { flex: 1, minHeight: Layout.minTapTarget, justifyContent: 'center', gap: 2 },
  name: { fontSize: 16, fontWeight: '600', color: Colors.espresso },
  warn: { fontSize: 13, fontWeight: '600', color: Colors.danger },
  price: { fontSize: 16, fontWeight: '700', color: Colors.ink },
  remove: { width: Layout.minTapTarget, height: Layout.minTapTarget, alignItems: 'center', justifyContent: 'center' },
  choices: { gap: 8 },
  choice: {
    minHeight: Layout.minTapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
  },
  choiceName: { flex: 1, fontSize: 15, fontWeight: '600', color: Colors.mocha },
  choicePrice: { fontSize: 15, fontWeight: '700', color: Colors.ink },
  find: {
    minHeight: Layout.minTapTarget,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 15,
    color: Colors.espresso,
    backgroundColor: Colors.cream,
  },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  total: { fontSize: 20, fontWeight: '700', color: Colors.ink },
});
