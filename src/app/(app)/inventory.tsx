import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, ErrorText, Field, Muted, Notice } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { money, parseMoney, parseQuantity, unitSuffix } from '@/lib/format';
import { stockState } from '@/lib/product';
import { supabase } from '@/lib/supabase';
import type { ProductRow } from '@/lib/types';

type SortKey = 'name' | 'selling_price' | 'cost_price' | 'stock';
const PAGE = 25;

// Spreadsheet-style table for the computer. Each cell saves on its own (Enter or leaving the cell).
export default function InventoryScreen() {
  const { active } = useAuth();
  const catalog = useCatalog();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'name', dir: 1 });
  const [page, setPage] = useState(0);
  const [restocking, setRestocking] = useState<ProductRow | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = catalog.products.filter(
      (p) =>
        (!category || p.category_id === category) &&
        (!q || p.name.toLowerCase().includes(q) || (p.barcode ?? '').includes(q)),
    );
    return filtered.sort((a, b) => {
      const x = a[sort.key];
      const y = b[sort.key];
      const cmp = typeof x === 'string' ? x.localeCompare(y as string) : Number(x) - Number(y);
      return cmp * sort.dir;
    });
  }, [catalog.products, query, category, sort]);

  if (!active) return null;
  if (active.role === 'cashier') {
    return (
      <Screen title="Inventory">
        <Muted>Only the owner and co-managers can edit inventory.</Muted>
      </Screen>
    );
  }
  const currency = active.store.currency;
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const safePage = Math.min(page, pages - 1);
  const visible = rows.slice(safePage * PAGE, safePage * PAGE + PAGE);

  function header(key: SortKey, label: string, style?: object) {
    const on = sort.key === key;
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : 1 }))}
        style={style}>
        <Text style={styles.th}>
          {label}
          {on ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
        </Text>
      </Pressable>
    );
  }

  return (
    <Screen title="Inventory">
      <View style={styles.toolbar}>
        <View style={styles.search}>
          <Field label="Search" value={query} onChangeText={(t) => { setQuery(t); setPage(0); }} placeholder="Name or barcode" />
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip label="All" on={!category} onPress={() => { setCategory(null); setPage(0); }} />
        {catalog.categories.map((c) => (
          <Chip key={c.id} label={c.name} on={category === c.id} onPress={() => { setCategory(c.id); setPage(0); }} />
        ))}
      </ScrollView>
      <ErrorText message={error} />
      <Notice message={message} />

      {restocking ? (
        <RestockPanel
          product={restocking}
          onDone={(text, updated) => {
            setRestocking(null);
            setMessage(text);
            if (updated) catalog.applyLocal(updated);
          }}
          onCancel={() => setRestocking(null)}
        />
      ) : null}

      <ScrollView horizontal>
        <View style={styles.table}>
          <View style={styles.headRow}>
            {header('name', 'Product', styles.cName)}
            <Text style={[styles.th, styles.cCat]}>Category</Text>
            {header('selling_price', 'Price', styles.cNum)}
            {header('cost_price', 'Cost', styles.cNum)}
            {header('stock', 'Stock', styles.cNum)}
            <Text style={[styles.th, styles.cAct]}> </Text>
          </View>
          {visible.map((p, i) => (
            <Row
              key={p.id}
              product={p}
              striped={i % 2 === 1}
              categoryName={catalog.categoryName(p.category_id)}
              currency={currency}
              onSaved={(updated) => {
                catalog.applyLocal(updated);
                setError(null);
              }}
              onError={setError}
              onRestock={() => {
                setMessage(null);
                setRestocking(p);
              }}
            />
          ))}
          {visible.length === 0 ? <Muted>No products match.</Muted> : null}
        </View>
      </ScrollView>

      <View style={styles.pager}>
        <Button title="‹ Previous" variant="secondary" onPress={() => setPage(Math.max(0, safePage - 1))} disabled={safePage === 0} />
        <Text style={styles.pageText}>
          Page {safePage + 1} of {pages} · {rows.length} products
        </Text>
        <Button title="Next ›" variant="secondary" onPress={() => setPage(Math.min(pages - 1, safePage + 1))} disabled={safePage >= pages - 1} />
      </View>
    </Screen>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={[styles.chip, on && styles.chipOn]}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

type RowProps = {
  product: ProductRow;
  striped: boolean;
  categoryName: string | null;
  currency: string;
  onSaved: (product: ProductRow) => void;
  onError: (message: string | null) => void;
  onRestock: () => void;
};

function Row({ product, striped, categoryName, currency, onSaved, onError, onRestock }: RowProps) {
  const state = stockState(product);
  return (
    <View style={[styles.row, striped && styles.striped, state !== 'ok' && styles.lowRow]}>
      <Text style={[styles.cell, styles.cName]} numberOfLines={1}>
        {product.name}
      </Text>
      <Text style={[styles.cell, styles.cCat, styles.muted]} numberOfLines={1}>
        {categoryName ?? '—'}
      </Text>
      <PriceCell product={product} type="selling" currency={currency} onSaved={onSaved} onError={onError} />
      <PriceCell product={product} type="cost" currency={currency} onSaved={onSaved} onError={onError} />
      <StockCell product={product} onSaved={onSaved} onError={onError} />
      <View style={styles.cAct}>
        <Pressable accessibilityRole="button" onPress={onRestock} style={styles.restockBtn}>
          <Text style={styles.restockText}>Restock</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** An editable number cell. Saves on Enter or when you click away; Escape puts the old value back. */
function useCell(initial: string) {
  const [text, setText] = useState(initial);
  const [focused, setFocused] = useState(false);
  const [saving, setSaving] = useState(false);
  const [original, setOriginal] = useState(initial);
  // When the saved value changes (a save, or a change from another phone) and we are not typing, show it.
  if (!focused && !saving && original !== initial) {
    setOriginal(initial);
    setText(initial);
  }
  return { text, setText, focused, setFocused, saving, setSaving, original };
}

function PriceCell({
  product,
  type,
  currency,
  onSaved,
  onError,
}: {
  product: ProductRow;
  type: 'selling' | 'cost';
  currency: string;
  onSaved: (p: ProductRow) => void;
  onError: (m: string | null) => void;
}) {
  const current = type === 'selling' ? product.selling_price : product.cost_price;
  const cell = useCell(current.toFixed(2));

  async function save() {
    cell.setFocused(false);
    if (cell.text === cell.original) return;
    const next = parseMoney(cell.text);
    if (next === null) {
      onError('Enter a price like 28 or 28.50.');
      return cell.setText(cell.original);
    }
    if (next === current) return cell.setText(cell.original);
    cell.setSaving(true);
    const { data, error } = await supabase.rpc('set_price', {
      p_product_id: product.id,
      p_expected: current,
      p_new: next,
      p_price_type: type,
    });
    cell.setSaving(false);
    if (error) {
      onError(error.message);
      return cell.setText(cell.original);
    }
    const result = data as unknown as { conflict: boolean; current_price: number; updated_by_name?: string };
    if (result.conflict) {
      onError(
        `${result.updated_by_name ?? 'Someone'} changed ${product.name} to ${money(result.current_price, currency)} first. Showing their price.`,
      );
    }
    const { data: fresh } = await supabase.from('products').select('*').eq('id', product.id).single();
    if (fresh) onSaved(fresh);
  }

  return (
    <TextInput
      value={cell.text}
      onChangeText={cell.setText}
      onFocus={() => cell.setFocused(true)}
      onBlur={save}
      onSubmitEditing={save}
      selectTextOnFocus
      keyboardType="decimal-pad"
      accessibilityLabel={`${type === 'selling' ? 'Price' : 'Cost'} of ${product.name}`}
      style={[styles.input, styles.cNum, cell.saving && styles.saving]}
    />
  );
}

function StockCell({
  product,
  onSaved,
  onError,
}: {
  product: ProductRow;
  onSaved: (p: ProductRow) => void;
  onError: (m: string | null) => void;
}) {
  const cell = useCell(String(product.stock));

  async function save() {
    cell.setFocused(false);
    if (cell.text === cell.original) return;
    const next = parseQuantity(cell.text, product.unit);
    if (next === null || cell.text.trim() === '') {
      onError(product.unit === 'pc' ? 'Stock is a whole number.' : 'Stock is a number like 12 or 12.5.');
      return cell.setText(cell.original);
    }
    cell.setSaving(true);
    const { data, error } = await supabase.from('products').update({ stock: next }).eq('id', product.id).select().single();
    cell.setSaving(false);
    if (error || !data) {
      onError(error?.message ?? 'Could not save the stock.');
      return cell.setText(cell.original);
    }
    onSaved(data);
  }

  return (
    <TextInput
      value={cell.text}
      onChangeText={cell.setText}
      onFocus={() => cell.setFocused(true)}
      onBlur={save}
      onSubmitEditing={save}
      selectTextOnFocus
      keyboardType={product.unit === 'pc' ? 'number-pad' : 'decimal-pad'}
      accessibilityLabel={`Stock of ${product.name}${unitSuffix(product.unit)}`}
      style={[styles.input, styles.cNum, cell.saving && styles.saving]}
    />
  );
}

function RestockPanel({
  product,
  onDone,
  onCancel,
}: {
  product: ProductRow;
  onDone: (message: string, updated: ProductRow | null) => void;
  onCancel: () => void;
}) {
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState<'pieces' | 'packs'>('pieces');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasPacks = !!product.pieces_per_pack;

  async function save() {
    setError(null);
    const n = parseQuantity(qty, unit === 'packs' ? 'pc' : product.unit);
    if (!n || n <= 0) return setError('Enter how many were received.');
    setBusy(true);
    const { data, error: err } = await supabase.rpc('restock', {
      p_product_id: product.id,
      p_quantity: n,
      p_unit: unit,
    });
    if (err) {
      setBusy(false);
      return setError(err.message);
    }
    const { data: fresh } = await supabase.from('products').select('*').eq('id', product.id).single();
    setBusy(false);
    onDone(`${product.name}: stock is now ${data}.`, fresh ?? null);
  }

  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Restock {product.name}</Text>
      <Field
        label={product.unit === 'pc' ? 'Received' : `Received (${product.unit})`}
        value={qty}
        onChangeText={setQty}
        keyboardType={product.unit === 'pc' || unit === 'packs' ? 'number-pad' : 'decimal-pad'}
        placeholder="How many"
      />
      {hasPacks ? (
        <View style={styles.chips}>
          <Chip label="Pieces" on={unit === 'pieces'} onPress={() => setUnit('pieces')} />
          <Chip label={`Packs (${product.pieces_per_pack} each)`} on={unit === 'packs'} onPress={() => setUnit('packs')} />
        </View>
      ) : null}
      <ErrorText message={error} />
      <Button title="Add to stock" onPress={save} loading={busy} />
      <Button title="Cancel" variant="secondary" onPress={onCancel} disabled={busy} />
    </View>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row' },
  search: { flex: 1, maxWidth: 420 },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: Colors.gold, justifyContent: 'center', backgroundColor: Colors.white },
  chipOn: { backgroundColor: Colors.terracotta, borderColor: Colors.terracotta },
  chipText: { fontSize: 14, fontWeight: '600', color: Colors.mocha },
  chipTextOn: { color: Colors.white },
  table: { minWidth: 760, backgroundColor: Colors.white, borderRadius: 8, borderWidth: 1, borderColor: Colors.gold, overflow: 'hidden' },
  headRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.mocha, paddingHorizontal: 8, minHeight: 44 },
  th: { color: Colors.cream, fontWeight: '700', fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.gold },
  striped: { backgroundColor: '#fffaf3' },
  lowRow: { borderLeftWidth: 3, borderLeftColor: Colors.amber },
  cell: { fontSize: 14, color: Colors.espresso },
  muted: { color: Colors.grey },
  cName: { width: 260, paddingRight: 8 },
  cCat: { width: 150, paddingRight: 8 },
  cNum: { width: 96 },
  cAct: { width: 100, alignItems: 'flex-end' },
  input: {
    height: 36,
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: 6,
    paddingHorizontal: 8,
    fontSize: 14,
    color: Colors.espresso,
    textAlign: 'right',
    marginRight: 8,
  },
  saving: { opacity: 0.5 },
  restockBtn: { minHeight: 32, paddingHorizontal: 10, justifyContent: 'center', borderRadius: 6, borderWidth: 1, borderColor: Colors.terracotta },
  restockText: { fontSize: 13, fontWeight: '600', color: Colors.terracotta },
  panel: { backgroundColor: Colors.white, borderRadius: 12, borderLeftWidth: 4, borderLeftColor: Colors.gold, padding: 16, gap: 10, maxWidth: 420 },
  panelTitle: { fontSize: 17, fontWeight: '700', color: Colors.mocha },
  pager: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  pageText: { color: Colors.grey, fontSize: 14 },
});
