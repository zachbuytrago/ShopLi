import { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { CategoryButton, CategorySheet } from '@/components/category-picker';
import { Screen, type ScrollHandle } from '@/components/screen';
import { Button, ErrorText, Field, Muted, Notice } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAuth, useCountStock } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { money, parseMoney, parseQuantity, unitSuffix } from '@/lib/format';
import { useWide } from '@/lib/layout';
import { stockState } from '@/lib/product';
import { supabase } from '@/lib/supabase';
import type { ProductRow } from '@/lib/types';

const UNIT_NAME: Record<string, string> = { pc: 'Piece', kg: 'Kilo', g: 'Gram', L: 'Liter', mL: 'Milliliter' };

type SortKey = 'name' | 'selling_price' | 'cost_price' | 'stock';
const PAGE = 25;

// Spreadsheet-style table for the computer. Each cell saves on its own (Enter or leaving the cell).
export default function InventoryScreen() {
  const { active } = useAuth();
  const counting = useCountStock();
  const catalog = useCatalog();
  const wide = useWide();
  const scrollRef = useRef<ScrollHandle>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [noCost, setNoCost] = useState(false); // only products whose cost price is still empty
  const [chosenSort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'name', dir: 1 });
  const sortKey = !counting && chosenSort.key === 'stock' ? 'name' : chosenSort.key; // that column is hidden
  const sortDir = chosenSort.dir;
  const [page, setPage] = useState(0);
  const [chosenRestock, setRestocking] = useState<ProductRow | null>(null);
  const restocking = counting ? chosenRestock : null;
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = catalog.products.filter(
      (p) =>
        (!category || p.category_id === category) &&
        (!noCost || p.cost_price <= 0) &&
        (!q || p.name.toLowerCase().includes(q) || (p.barcode ?? '').includes(q)),
    );
    return filtered.sort((a, b) => {
      const x = a[sortKey];
      const y = b[sortKey];
      const cmp = typeof x === 'string' ? x.localeCompare(y as string) : Number(x) - Number(y);
      return cmp * sortDir;
    });
  }, [catalog.products, query, category, noCost, sortKey, sortDir]);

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
    const on = sortKey === key;
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : 1 }))}
        style={style}>
        <Text style={styles.th}>
          {label}
          {on ? (sortDir === 1 ? ' ▲' : ' ▼') : ''}
        </Text>
      </Pressable>
    );
  }

  return (
    <Screen title="Inventory" scrollRef={scrollRef}>
      <View style={styles.toolbar}>
        <View style={styles.search}>
          <Field label="Search" value={query} onChangeText={(t) => { setQuery(t); setPage(0); }} placeholder="Name or barcode" />
        </View>
      </View>
      <View style={styles.chips}>
        <Chip label="All" on={!category && !noCost} onPress={() => { setCategory(null); setNoCost(false); setPage(0); }} />
        <Chip label={`No cost (${catalog.products.filter((p) => p.cost_price <= 0).length})`} on={noCost} onPress={() => { setNoCost((on) => !on); setPage(0); }} />
        {catalog.categories.length > 0 ? (
          <CategoryButton
            selectedName={catalog.categoryName(category)}
            onPress={() => setPickerOpen(true)}
            onClear={() => { setCategory(null); setPage(0); }}
            style={styles.category}
          />
        ) : null}
      </View>
      <CategorySheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        categories={catalog.categories.map((c) => ({
          key: c.id,
          name: c.name,
          count: catalog.products.filter((p) => p.category_id === c.id).length,
        }))}
        totalCount={catalog.products.length}
        selected={category}
        onSelect={(id) => { setCategory(id); setPage(0); }}
      />
      <ErrorText message={error} />
      <Notice message={message} />

      {restocking && !wide ? (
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

      <View style={wide ? styles.split : null}>
        <ScrollView horizontal style={wide ? styles.splitMain : null} contentContainerStyle={styles.tableScroll}>
          <View style={[styles.table, !counting && styles.tableNarrow]}>
            <View style={styles.headRow}>
              {header('name', 'Product', styles.cName)}
              <Text style={[styles.th, styles.cCat]}>Category</Text>
              {header('selling_price', 'Price', styles.cNum)}
              {header('cost_price', 'Cost', styles.cNum)}
              {counting ? header('stock', 'Stock', styles.cNum) : null}
              <Text style={[styles.th, styles.cUnit]}>Sold by</Text>
              {counting ? <Text style={[styles.th, styles.cLow]}>Low at</Text> : null}
              <Text style={[styles.th, styles.cStatus]}>Status</Text>
              {counting ? <Text style={[styles.th, styles.cAct]}> </Text> : null}
            </View>
            {visible.map((p, i) => (
              <Row
                key={p.id}
                product={p}
                counting={counting}
                striped={i % 2 === 1}
                restocking={restocking?.id === p.id}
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
                  // The restock panel sits at the top (beside the table on a computer), so bring it into view.
                  scrollRef.current?.scrollTo({ y: 0, animated: true });
                }}
              />
            ))}
            {visible.length === 0 ? <Muted>No products match.</Muted> : null}
          </View>
        </ScrollView>
        {restocking && wide ? (
          <View style={styles.splitSide}>
            <RestockPanel
              product={restocking}
              onDone={(text, updated) => {
                setRestocking(null);
                setMessage(text);
                if (updated) catalog.applyLocal(updated);
              }}
              onCancel={() => setRestocking(null)}
            />
          </View>
        ) : null}
      </View>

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
  counting: boolean;
  striped: boolean;
  restocking: boolean;
  categoryName: string | null;
  currency: string;
  onSaved: (product: ProductRow) => void;
  onError: (message: string | null) => void;
  onRestock: () => void;
};

function Row({ product, counting, striped, restocking, categoryName, currency, onSaved, onError, onRestock }: RowProps) {
  const state = stockState(product, counting);
  return (
    <View style={[styles.row, striped && styles.striped, state !== 'ok' && styles.lowRow, restocking && styles.restockingRow]}>
      <Text style={[styles.cell, styles.cName]} numberOfLines={1}>
        {product.name}
      </Text>
      <Text style={[styles.cell, styles.cCat, styles.muted]} numberOfLines={1}>
        {categoryName ?? '—'}
      </Text>
      <PriceCell product={product} type="selling" currency={currency} onSaved={onSaved} onError={onError} />
      <PriceCell product={product} type="cost" currency={currency} onSaved={onSaved} onError={onError} />
      {counting ? <StockCell product={product} onSaved={onSaved} onError={onError} /> : null}
      <Text style={[styles.cell, styles.cUnit, styles.muted]}>{UNIT_NAME[product.unit] ?? product.unit}</Text>
      {counting ? (
        <Text style={[styles.cell, styles.cLow, styles.muted]}>
          {product.low_stock_level}
          {unitSuffix(product.unit)}
        </Text>
      ) : null}
      <View style={styles.cStatus}>
        {counting ? (
          <Text style={[styles.badge, state === 'low' && styles.badgeLow, state === 'out' && styles.badgeOut]}>
            {state === 'out' ? 'Out of stock' : state === 'low' ? 'Low stock' : 'In stock'}
          </Text>
        ) : state === 'low' ? (
          <Text style={[styles.badge, styles.badgeLow]}>Flagged</Text>
        ) : null}
      </View>
      {counting ? (
        <View style={styles.cAct}>
          <Pressable accessibilityRole="button" onPress={onRestock} style={styles.restockBtn}>
            <Text style={styles.restockText}>Restock</Text>
          </Pressable>
        </View>
      ) : null}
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
  chips: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  category: { flexGrow: 1, maxWidth: 320 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: Colors.gold, justifyContent: 'center', backgroundColor: Colors.white },
  chipOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  chipText: { fontSize: 14, fontWeight: '600', color: Colors.mocha },
  chipTextOn: { color: Colors.white },
  tableScroll: { flexGrow: 1 },
  split: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  splitMain: { flex: 1, minWidth: 0 },
  splitSide: { width: 280 },
  table: { flexGrow: 1, minWidth: 880, backgroundColor: Colors.white, borderRadius: 8, borderWidth: 1, borderColor: Colors.gold, overflow: 'hidden' },
  tableNarrow: { minWidth: 640 },
  headRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.mocha, paddingHorizontal: 8, minHeight: 44 },
  th: { color: Colors.cream, fontWeight: '700', fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.gold },
  striped: { backgroundColor: '#fffaf3' },
  restockingRow: { backgroundColor: Colors.cream },
  lowRow: { borderLeftWidth: 3, borderLeftColor: Colors.amber },
  cell: { fontSize: 14, color: Colors.espresso },
  muted: { color: Colors.grey },
  cName: { flex: 1, minWidth: 160, paddingRight: 8 },
  cCat: { width: 130, paddingRight: 8 },
  cNum: { width: 80 },
  cUnit: { width: 84, paddingRight: 8 },
  cLow: { width: 64, paddingRight: 8 },
  cStatus: { width: 110, alignItems: 'flex-start' },
  cAct: { width: 90, alignItems: 'flex-end' },
  // Amber is only for low stock and red only for out of stock, the same as on the phone.
  badge: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.grey,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  badgeLow: { color: Colors.amberText, backgroundColor: '#fff3d6' },
  badgeOut: { color: Colors.danger, backgroundColor: '#fde7e5' },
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
  panel: { backgroundColor: Colors.white, borderRadius: 12, borderLeftWidth: 4, borderLeftColor: Colors.terracotta, padding: 16, gap: 10, maxWidth: 420 },
  panelTitle: { fontSize: 17, fontWeight: '700', color: Colors.mocha },
  pager: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  pageText: { color: Colors.grey, fontSize: 14 },
});
