import { Ionicons } from '@expo/vector-icons';
import { useState, type ComponentProps } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Columns } from '@/components/columns';
import { Screen } from '@/components/screen';
import { TidyNames } from '@/components/tidy-names';
import { Button, Card, ErrorText, Heading, Muted, Notice } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { guessCategory } from '@/lib/auto-category';
import { useCatalog } from '@/lib/catalog';
import { downloadText, parseCsv, pickTextFile, toCsv } from '@/lib/csv';
import { parseMoney, parseWholeNumber } from '@/lib/format';
import { useWide } from '@/lib/layout';
import { fetchSales } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import type { ProductRow } from '@/lib/types';
import type { TablesUpdate } from '@/types/database';

type FieldKey = 'name' | 'barcode' | 'price' | 'cost' | 'stock' | 'category' | 'low';
const FIELDS: { key: FieldKey; label: string; required?: boolean; hints: string[] }[] = [
  { key: 'name', label: 'Name', required: true, hints: ['name', 'product', 'item', 'description'] },
  { key: 'barcode', label: 'Barcode', hints: ['barcode', 'upc', 'ean', 'sku', 'code'] },
  { key: 'price', label: 'Selling price', hints: ['selling', 'price', 'srp', 'retail'] },
  { key: 'cost', label: 'Cost price', hints: ['cost', 'capital', 'wholesale'] },
  { key: 'stock', label: 'Stock', hints: ['stock', 'qty', 'quantity', 'on hand', 'pieces'] },
  { key: 'category', label: 'Category', hints: ['category', 'type', 'group'] },
  { key: 'low', label: 'Low-stock level', hints: ['low', 'reorder', 'min'] },
];

type Parsed = { name: string; header: string[]; rows: string[][] };
type Plan = { create: Record<FieldKey, string>[]; update: { product: ProductRow; row: Record<FieldKey, string> }[]; bad: string[] };

const today = () => new Date().toISOString().slice(0, 10);

const guess = (header: string[]): Record<FieldKey, number> => {
  const out = {} as Record<FieldKey, number>;
  const used = new Set<number>();
  for (const field of FIELDS) {
    let found = -1;
    for (const hint of field.hints) {
      found = header.findIndex((h, i) => !used.has(i) && h.trim().toLowerCase().includes(hint));
      if (found >= 0) break;
    }
    out[field.key] = found;
    if (found >= 0) used.add(found);
  }
  return out;
};

// Back-office data tools: export to CSV (spreadsheets, backups) and import products from a CSV file.
export default function DataScreen() {
  const wide = useWide();
  const { active } = useAuth();
  const catalog = useCatalog();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [file, setFile] = useState<Parsed | null>(null);
  const [map, setMap] = useState<Record<FieldKey, number> | null>(null);
  const [addStock, setAddStock] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  if (!active) return null;
  if (active.role === 'cashier') {
    return (
      <Screen title="Import and export">
        <Muted>Only the owner and co-managers can import or export data.</Muted>
      </Screen>
    );
  }
  if (Platform.OS !== 'web') {
    return (
      <Screen title="Import and export">
        <Muted>Importing and exporting files works in the web dashboard on a computer.</Muted>
      </Screen>
    );
  }
  const store = active.store;
  const isOwner = active.role === 'owner';

  async function run(name: string, job: () => Promise<void>) {
    setBusy(name);
    setError(null);
    setNotice(null);
    try {
      await job();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work. Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  }

  const exportProducts = () =>
    run('products', async () => {
      const rows = catalog.all.map((p) => [
        p.name, p.barcode, catalog.categoryName(p.category_id), p.selling_price, p.cost_price, p.stock,
        p.low_stock_level, p.pieces_per_pack, p.pack_cost, p.is_archived ? 'yes' : '',
      ]);
      downloadText(
        `shopli-products-${today()}.csv`,
        toCsv(['name', 'barcode', 'category', 'selling price', 'cost price', 'stock', 'low stock level', 'pieces per pack', 'pack cost', 'archived'], rows),
      );
      setNotice(`Exported ${rows.length} products.`);
    });

  const exportSales = () =>
    run('sales', async () => {
      const sales = await fetchSales(store.id, '2000-01-01T00:00:00Z');
      const rows: unknown[][] = [];
      for (const s of sales) {
        for (const item of s.sale_items) {
          rows.push([
            `SL-${String(s.receipt_no).padStart(6, '0')}`, s.created_at, s.payment_method, item.product_name,
            item.quantity, item.unit_cost, item.line_total, s.discount, s.total,
          ]);
        }
      }
      downloadText(
        `shopli-sales-${today()}.csv`,
        toCsv(['receipt', 'time (UTC)', 'payment', 'product', 'quantity', 'unit cost', 'line total', 'sale discount', 'sale total'], rows),
      );
      setNotice(`Exported ${sales.length} sales (${rows.length} item lines).`);
    });

  const exportTabs = () =>
    run('tabs', async () => {
      const { data: customers, error: cErr } = await supabase
        .from('customers').select('id, name, phone, credit_balance').eq('store_id', store.id).order('name');
      if (cErr) throw cErr;
      const { data: entries, error: eErr } = await supabase
        .from('customer_tab_entries').select('customer_id, amount, created_at').eq('store_id', store.id).order('created_at');
      if (eErr) throw eErr;
      const names = new Map((customers ?? []).map((c) => [c.id, c.name]));
      downloadText(
        `shopli-customers-${today()}.csv`,
        toCsv(['name', 'phone', 'owes'], (customers ?? []).map((c) => [c.name, c.phone, c.credit_balance])),
      );
      downloadText(
        `shopli-tab-history-${today()}.csv`,
        toCsv(['customer', 'time (UTC)', 'amount (+ utang, - payment)'], (entries ?? []).map((e) => [names.get(e.customer_id) ?? '', e.created_at, e.amount])),
      );
      setNotice(`Exported ${customers?.length ?? 0} customers and ${entries?.length ?? 0} tab entries.`);
    });

  async function chooseFile() {
    setError(null);
    setNotice(null);
    const picked = await pickTextFile();
    if (!picked) return;
    const rows = parseCsv(picked.text);
    if (rows.length < 2) return setError('That file has no data rows.');
    const header = rows[0];
    setFile({ name: picked.name, header, rows: rows.slice(1) });
    setMap(guess(header));
  }

  const cellOf = (row: string[], key: FieldKey) => (map && map[key] >= 0 ? (row[map[key]] ?? '').trim() : '');

  function plan(): Plan {
    const out: Plan = { create: [], update: [], bad: [] };
    if (!file || !map) return out;
    const byBarcode = new Map(catalog.all.filter((p) => p.barcode).map((p) => [p.barcode as string, p]));
    const byName = new Map(catalog.all.map((p) => [p.name.trim().toLowerCase(), p]));
    const seen = new Set<string>();
    file.rows.forEach((raw, i) => {
      const row = {} as Record<FieldKey, string>;
      for (const f of FIELDS) row[f.key] = cellOf(raw, f.key);
      const line = i + 2;
      if (!row.name) return void out.bad.push(`Row ${line}: no name`);
      if (row.price && parseMoney(row.price) === null) return void out.bad.push(`Row ${line} (${row.name}): price “${row.price}” is not a number`);
      if (row.cost && parseMoney(row.cost) === null) return void out.bad.push(`Row ${line} (${row.name}): cost “${row.cost}” is not a number`);
      if (row.stock && parseWholeNumber(row.stock) === null) return void out.bad.push(`Row ${line} (${row.name}): stock “${row.stock}” is not a whole number`);
      if (row.low && parseWholeNumber(row.low) === null) return void out.bad.push(`Row ${line} (${row.name}): low-stock level is not a whole number`);
      const id = row.barcode || row.name.toLowerCase();
      if (seen.has(id)) return void out.bad.push(`Row ${line} (${row.name}): appears twice in the file`);
      seen.add(id);
      const match = (row.barcode && byBarcode.get(row.barcode)) || byName.get(row.name.toLowerCase());
      if (match) out.update.push({ product: match, row });
      else if (!row.price) out.bad.push(`Row ${line} (${row.name}): new products need a selling price`);
      else out.create.push(row);
    });
    return out;
  }

  const current = file && map ? plan() : null;
  const missingName = !!map && map.name < 0;

  // Products with no category that the name rules can place
  const categoryNames = catalog.categories.map((c) => c.name);
  const autoPlan = catalog.products
    .filter((p) => !p.category_id)
    .map((p) => ({ product: p, category: guessCategory(p.name, categoryNames) }))
    .filter((x): x is { product: ProductRow; category: string } => x.category !== null);
  const uncategorized = catalog.products.filter((p) => !p.category_id).length;

  const autoCategorize = () =>
    run('auto', async () => {
      const ids = new Map(catalog.categories.map((c) => [c.name.toLowerCase(), c.id]));
      let done = 0;
      const failures: string[] = [];
      for (const { product, category } of autoPlan) {
        let id = ids.get(category.toLowerCase());
        if (!id) {
          const { data, error: err } = await supabase
            .from('categories')
            .insert({ store_id: store.id, name: category })
            .select('id, name')
            .single();
          if (err || !data) {
            failures.push(`${category}: ${err?.message ?? 'not created'}`);
            continue;
          }
          id = data.id;
          ids.set(category.toLowerCase(), data.id);
          catalog.applyLocalCategory(data);
        }
        const { data, error: err } = await supabase
          .from('products')
          .update({ category_id: id })
          .eq('id', product.id)
          .select()
          .single();
        if (err || !data) failures.push(`${product.name}: ${err?.message ?? 'not saved'}`);
        else {
          done += 1;
          catalog.applyLocal(data);
        }
      }
      setNotice(
        `Categorized ${done} product${done === 1 ? '' : 's'}.` +
          (failures.length ? ` ${failures.length} failed: ${failures.slice(0, 3).join(' · ')}` : ''),
      );
    });

  const doImport = () =>
    run('import', async () => {
      if (!current) return;
      const categoryIds = new Map(catalog.categories.map((c) => [c.name.toLowerCase(), c.id]));
      const categoryFor = async (name: string): Promise<string | null> => {
        if (!name) return null;
        const known = categoryIds.get(name.toLowerCase());
        if (known) return known;
        const { data, error: err } = await supabase.from('categories').insert({ store_id: store.id, name }).select('id, name').single();
        if (err || !data) return null;
        categoryIds.set(name.toLowerCase(), data.id);
        catalog.applyLocalCategory(data);
        return data.id;
      };
      let created = 0;
      let updated = 0;
      const failures: string[] = [];
      const total = current.create.length + current.update.length;
      let done = 0;
      const tick = () => setProgress(`Imported ${++done} of ${total}…`);

      for (const row of current.create) {
        const category_id = await categoryFor(row.category || guessCategory(row.name, categoryNames) || '');
        const { data, error: err } = await supabase.from('products').insert({
          store_id: store.id, name: row.name, barcode: row.barcode || null, category_id,
          selling_price: parseMoney(row.price) ?? 0, cost_price: parseMoney(row.cost) ?? 0,
          // empty cells get the same defaults as the Add product form: 999 in stock, warn at 6
          stock: (row.stock ? parseWholeNumber(row.stock) : null) ?? 999,
          low_stock_level: (row.low ? parseWholeNumber(row.low) : null) ?? 6,
        }).select().single();
        if (err || !data) failures.push(`${row.name}: ${err?.message ?? 'not saved'}`);
        else {
          created += 1;
          catalog.applyLocal(data);
        }
        tick();
      }

      for (const { product, row } of current.update) {
        try {
          const price = row.price ? parseMoney(row.price) : null;
          const cost = row.cost ? parseMoney(row.cost) : null;
          for (const [type, next, was] of [['selling', price, product.selling_price], ['cost', cost, product.cost_price]] as const) {
            if (next === null || next === was) continue;
            const { error: err } = await supabase.rpc('set_price', { p_product_id: product.id, p_expected: was, p_new: next, p_price_type: type, p_force: true });
            if (err) throw err;
          }
          const patch: TablesUpdate<'products'> = {};
          if (row.category) patch.category_id = await categoryFor(row.category);
          if (row.low) patch.low_stock_level = parseWholeNumber(row.low) ?? 0;
          if (row.stock && !addStock) patch.stock = parseWholeNumber(row.stock) ?? 0;
          if (Object.keys(patch).length > 0) {
            const { error: err } = await supabase.from('products').update(patch).eq('id', product.id);
            if (err) throw err;
          }
          const received = row.stock ? parseWholeNumber(row.stock) : null;
          if (addStock && received && received > 0 && !product.is_archived) {
            const { error: err } = await supabase.rpc('restock', { p_product_id: product.id, p_quantity: received, p_unit: 'pieces' });
            if (err) throw err;
          }
          const { data: fresh } = await supabase.from('products').select('*').eq('id', product.id).single();
          if (fresh) catalog.applyLocal(fresh);
          updated += 1;
        } catch (e) {
          failures.push(`${product.name}: ${e instanceof Error ? e.message : (e as { message?: string }).message ?? 'not saved'}`);
        }
        tick();
      }
      setProgress(null);
      setFile(null);
      setMap(null);
      setNotice(
        `Import finished: ${created} added, ${updated} updated${failures.length ? `, ${failures.length} failed` : ''}.` +
          (failures.length ? ` ${failures.slice(0, 5).join(' · ')}` : ''),
      );
    });

  return (
    <Screen title="Import and export">
      <ErrorText message={error} />
      <Notice message={notice} />
      <Notice message={progress} />

      {wide ? (
        <View style={styles.exportSection}>
          <Heading>Export</Heading>
          <Muted>Downloads CSV files you can open in Excel or Google Sheets. Good for backups too.</Muted>
          <View style={styles.exportRow}>
            <ExportCard
              icon="cube-outline"
              title="Products"
              text="Every product with its price, cost, stock and category."
              onPress={exportProducts}
              loading={busy === 'products'}
            />
            {isOwner ? (
              <>
                <ExportCard
                  icon="receipt-outline"
                  title="Sales"
                  text="One line per item sold, with the receipt, date and payment."
                  onPress={exportSales}
                  loading={busy === 'sales'}
                />
                <ExportCard
                  icon="people-outline"
                  title="Customers"
                  text="Two files: customers with what they owe, and every utang and payment."
                  onPress={exportTabs}
                  loading={busy === 'tabs'}
                />
              </>
            ) : null}
          </View>
        </View>
      ) : (
        <Card>
          <Heading>Export</Heading>
          <Muted>Downloads CSV files you can open in Excel or Google Sheets. Good for backups too.</Muted>
          <Button title="Products" variant="secondary" onPress={exportProducts} loading={busy === 'products'} />
          {isOwner ? (
            <>
              <Button title="Sales (one line per item)" variant="secondary" onPress={exportSales} loading={busy === 'sales'} />
              <Button title="Customers and utang history" variant="secondary" onPress={exportTabs} loading={busy === 'tabs'} />
            </>
          ) : null}
        </Card>
      )}

      <TidyNames />

      <Columns weights={[2, 3]}>
        <Card>
          <Heading>Auto-categorize</Heading>
          <Muted>
            {uncategorized === 0
              ? 'Every product has a category.'
              : `${uncategorized} product${uncategorized === 1 ? ' has' : 's have'} no category. ShopLi can place ${autoPlan.length} of them from their names; the rest need you.`}
          </Muted>
          {autoPlan.slice(0, 8).map(({ product, category }) => (
            <Text key={product.id} style={styles.previewLine}>
              {product.name} → {category}
            </Text>
          ))}
          {autoPlan.length > 8 ? <Muted>…and {autoPlan.length - 8} more</Muted> : null}
          {autoPlan.length > 0 ? (
            <Button
              title={`Categorize ${autoPlan.length} product${autoPlan.length === 1 ? '' : 's'}`}
              onPress={autoCategorize}
              loading={busy === 'auto'}
            />
          ) : null}
          <Muted>Products that already have a category are never changed.</Muted>
        </Card>

        <Card>
          <Heading>Import products</Heading>
          <Muted>
            Use a CSV with a header row. Rows match an existing product by barcode first, then by name. Matches are
            updated; everything else is added (new products need a selling price).
          </Muted>
          {!file ? <Button title="Choose CSV file" onPress={chooseFile} /> : null}

          {file && map ? (
            <View style={styles.gap}>
              <Text style={styles.strong}>{file.name} · {file.rows.length} rows</Text>
              <Text style={styles.label}>Match each ShopLi field to a column</Text>
              {FIELDS.map((f) => (
                <View key={f.key} style={styles.mapRow}>
                  <Text style={styles.fieldName}>{f.label}{f.required ? ' *' : ''}</Text>
                  <View style={styles.chips}>
                    <Chip label="— none —" on={map[f.key] < 0} onPress={() => setMap({ ...map, [f.key]: -1 })} />
                    {file.header.map((h, i) => (
                      <Chip key={`${h}-${i}`} label={h || `Column ${i + 1}`} on={map[f.key] === i} onPress={() => setMap({ ...map, [f.key]: i })} />
                    ))}
                  </View>
                </View>
              ))}

              {current ? (
                <View style={styles.gap}>
                  <Text style={styles.strong}>
                    Preview: {current.create.length} to add, {current.update.length} to update, {current.bad.length} skipped
                  </Text>
                  {current.bad.slice(0, 6).map((b) => (
                    <Text key={b} style={styles.bad}>{b}</Text>
                  ))}
                  {current.bad.length > 6 ? <Muted>…and {current.bad.length - 6} more skipped rows</Muted> : null}
                  <Pressable accessibilityRole="switch" accessibilityState={{ checked: addStock }} onPress={() => setAddStock((on) => !on)} style={styles.toggle}>
                    <Text style={styles.toggleText}>
                      {addStock ? '☑' : '☐'} Stock column is pieces received: add to current stock (for supplier deliveries)
                    </Text>
                  </Pressable>
                  <Muted>{addStock ? 'Existing products get the stock added and a restock entry.' : 'Existing products get their stock set to the number in the file.'}</Muted>
                </View>
              ) : null}

              {missingName ? <ErrorText message="Choose the column that holds the product name." /> : null}
              <Button
                title={`Import ${current ? current.create.length + current.update.length : 0} rows`}
                onPress={doImport}
                loading={busy === 'import'}
                disabled={missingName || !current || current.create.length + current.update.length === 0}
              />
              <Button title="Choose a different file" variant="secondary" onPress={chooseFile} disabled={busy === 'import'} />
            </View>
          ) : null}
        </Card>
      </Columns>
    </Screen>
  );
}

/** One export on the computer layout: an icon, what the file holds, and a download button. */
function ExportCard({
  icon,
  title,
  text,
  onPress,
  loading,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  text: string;
  onPress: () => void;
  loading: boolean;
}) {
  return (
    <Card style={styles.exportCard}>
      <View style={styles.exportIcon}>
        <Ionicons name={icon} size={22} color={Colors.terracotta} />
      </View>
      <Heading>{title}</Heading>
      <View style={styles.exportText}>
        <Muted>{text}</Muted>
      </View>
      <Button title="Download CSV" variant="secondary" onPress={onPress} loading={loading} block />
    </Card>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={[styles.chip, on && styles.chipOn]}>
      <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  exportSection: { gap: 8 },
  exportRow: { flexDirection: 'row', alignItems: 'stretch', gap: 16, marginTop: 4 },
  exportCard: { flex: 1, minWidth: 0 },
  exportIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportText: { flex: 1 },
  strong: { fontSize: 15, fontWeight: '700', color: Colors.espresso },
  label: { fontSize: 14, fontWeight: '600', color: Colors.mocha },
  mapRow: { gap: 6 },
  fieldName: { fontSize: 14, color: Colors.espresso, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { minHeight: 34, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: Colors.gold, justifyContent: 'center', backgroundColor: Colors.white, maxWidth: 220 },
  chipOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  chipText: { fontSize: 13, fontWeight: '600', color: Colors.mocha },
  chipTextOn: { color: Colors.white },
  bad: { fontSize: 13, color: Colors.danger },
  previewLine: { fontSize: 14, color: Colors.espresso },
  toggle: { minHeight: 44, justifyContent: 'center' },
  toggleText: { fontSize: 14, color: Colors.espresso },
});
