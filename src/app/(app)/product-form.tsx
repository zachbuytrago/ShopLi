import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BarcodeScanner } from '@/components/barcode-scanner';
import { ProductPhotoEditor } from '@/components/product-photo';
import { Screen } from '@/components/screen';
import { Button, Card, ErrorText, Field, Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { money, parseMoney, parseWholeNumber } from '@/lib/format';
import { guessCategory } from '@/lib/auto-category';
import { setProductPhotoFromUrl } from '@/lib/photos';
import { supabase } from '@/lib/supabase';
import type { ProductRow } from '@/lib/types';

type Params = { id?: string; copyFrom?: string; barcode?: string; name?: string; photo?: string; category?: string };

type FormState = {
  name: string;
  price: string;
  category: string;
  barcode: string;
  stock: string;
  cost: string;
  lowLevel: string;
  perPack: string;
  packCost: string;
};

const EMPTY: FormState = {
  name: '', price: '', category: '', barcode: '', stock: '', cost: '', lowLevel: '', perPack: '', packCost: '',
};

function fromProduct(product: ProductRow, categoryName: string | null): FormState {
  return {
    name: product.name,
    price: product.selling_price.toFixed(2),
    category: categoryName ?? '',
    barcode: product.barcode ?? '',
    stock: String(product.stock),
    cost: product.cost_price ? product.cost_price.toFixed(2) : '',
    lowLevel: product.low_stock_level ? String(product.low_stock_level) : '',
    perPack: product.pieces_per_pack ? String(product.pieces_per_pack) : '',
    packCost: product.pack_cost != null ? product.pack_cost.toFixed(2) : '',
  };
}

// Quick Add (only name and price are required) and full edit, in one form.
export default function ProductFormScreen() {
  const params = useLocalSearchParams<Params>();
  const router = useRouter();
  const { active } = useAuth();
  const catalog = useCatalog();

  const editing = params.id ? catalog.byId(params.id) : undefined;
  const source = editing ?? (params.copyFrom ? catalog.byId(params.copyFrom) : undefined);

  const [form, setForm] = useState<FormState>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [categoryAuto, setCategoryAuto] = useState(true); // true until you type or pick a category yourself
  const [photoUsed, setPhotoUsed] = useState(false); // the online photo belongs to the first product saved only

  // Fill the form once the product we are editing or copying is available.
  const sourceId = source?.id;
  useEffect(() => {
    if (source) {
      const filled = fromProduct(source, catalog.categoryName(source.category_id));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: fill the form once the product is known
      setForm(editing ? filled : { ...filled, barcode: '', stock: '' }); // a copy gets its own barcode and stock
    } else {
      const name = params.name ?? '';
      const category = params.category || guessCategory(name, catalog.categories.map((c) => c.name)) || '';
      setForm({ ...EMPTY, barcode: params.barcode ?? '', name, category });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceId, params.barcode, params.name]);

  // Cost per piece worked out live from the pack fields (the database does the same sum when you save)
  const packPieces = form.perPack.trim() === '' ? null : parseWholeNumber(form.perPack);
  const packPrice = form.packCost.trim() === '' ? null : parseMoney(form.packCost);
  const perPiece =
    packPieces !== null && packPieces >= 1 && packPrice !== null ? Math.round((packPrice / packPieces) * 100) / 100 : null;
  const effectiveCost = perPiece ?? (form.cost.trim() === '' ? null : parseMoney(form.cost));
  const sellingNow = parseMoney(form.price);
  const currency = active?.store.currency ?? 'PHP';
  const profitHint =
    sellingNow !== null && effectiveCost !== null && effectiveCost > 0
      ? `Profit per piece: ${money(sellingNow - effectiveCost, currency)}` +
        (sellingNow > 0 ? ` (${Math.round(((sellingNow - effectiveCost) / sellingNow) * 100)}%)` : '')
      : null;

  if (!active) return null;
  if (active.role === 'cashier') {
    return (
      <Screen title="Add product">
        <Card>
          <Muted>Only the owner and co-managers can add or edit products.</Muted>
        </Card>
      </Screen>
    );
  }
  const storeId = active.store.id;

  const set = (key: keyof FormState) => (value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setSaved(null);
  };

  // New products: the category follows the name until you choose one yourself.
  const suggestCategory = !source && categoryAuto;
  function setName(value: string) {
    setSaved(null);
    setForm((prev) => ({
      ...prev,
      name: value,
      ...(suggestCategory ? { category: guessCategory(value, catalog.categories.map((c) => c.name)) ?? '' } : {}),
    }));
  }
  function setCategory(value: string) {
    setCategoryAuto(false);
    set('category')(value);
  }

  /** Finds the category by name (any capitalisation), or creates it. Returns its id, or null for none. */
  async function resolveCategory(name: string): Promise<string | null> {
    const wanted = name.trim();
    if (!wanted) return null;
    const existing = catalog.categories.find((c) => c.name.toLowerCase() === wanted.toLowerCase());
    if (existing) return existing.id;
    const { data, error: insertError } = await supabase
      .from('categories')
      .insert({ store_id: storeId, name: wanted })
      .select('id, name')
      .single();
    if (insertError) throw insertError;
    catalog.applyLocalCategory(data);
    return data.id;
  }

  function friendly(e: unknown): string {
    const err = e as { code?: string; message?: string };
    if (err.code === '23505') return 'That barcode already belongs to another active product.';
    return err.message ?? 'Something went wrong. Please try again.';
  }

  async function save(addNext: boolean) {
    setError(null);
    const name = form.name.trim();
    const price = parseMoney(form.price);
    const cost = perPiece !== null ? perPiece : form.cost.trim() === '' ? 0 : parseMoney(form.cost);
    const stock = parseWholeNumber(form.stock);
    const lowLevel = parseWholeNumber(form.lowLevel);
    const perPack = form.perPack.trim() === '' ? null : parseWholeNumber(form.perPack);
    const packCost = form.packCost.trim() === '' ? null : parseMoney(form.packCost);

    if (!name) return setError('Enter the product name.');
    if (price === null) return setError('Enter the selling price, like 28 or 28.50.');
    if (cost === null) return setError('The cost must be a price like 20 or 20.50.');
    if (stock === null || lowLevel === null) return setError('Stock and low-stock level are whole numbers.');
    if (perPack !== null && perPack < 1) return setError('Pieces per pack must be 1 or more.');
    if ((perPack === null) !== (packCost === null)) {
      return setError('Fill in both pieces per pack and pack cost, or leave both empty.');
    }
    if (packCost === null && perPack !== null) return setError('Enter the pack cost.');

    setBusy(true);
    try {
      const categoryId = await resolveCategory(form.category);
      const barcode = form.barcode.trim() || null;

      if (editing) {
        // Prices go through set_price so a change made by someone else in the meantime is caught.
        const { data, error: updateError } = await supabase
          .from('products')
          .update({
            name,
            barcode,
            category_id: categoryId,
            stock,
            low_stock_level: lowLevel,
            pieces_per_pack: perPack,
            pack_cost: packCost,
          })
          .eq('id', editing.id)
          .select()
          .single();
        if (updateError) throw updateError;
        let latest: ProductRow = data;

        for (const [type, next, current] of [
          ['selling', price, editing.selling_price],
          ['cost', cost, editing.cost_price],
        ] as const) {
          if (next === current) continue;
          if (type === 'cost' && perPiece !== null) continue; // the database sets the cost from the pack fields
          const { data: result, error: rpcError } = await supabase.rpc('set_price', {
            p_product_id: editing.id,
            p_expected: current,
            p_new: next,
            p_price_type: type,
          });
          if (rpcError) throw rpcError;
          const outcome = result as unknown as { conflict: boolean; current_price: number; updated_by_name?: string };
          if (outcome.conflict) {
            throw new Error(
              `${outcome.updated_by_name ?? 'Someone'} changed the ${type} price to ${outcome.current_price.toFixed(2)} ` +
                'while you were editing. Your other changes were saved. Reopen the product to review the price.',
            );
          }
        }
        const { data: fresh } = await supabase.from('products').select('*').eq('id', editing.id).single();
        latest = fresh ?? latest;
        catalog.applyLocal(latest);
        router.navigate('/products');
        return;
      }

      const { data, error: insertError } = await supabase
        .from('products')
        .insert({
          store_id: storeId,
          name,
          barcode,
          category_id: categoryId,
          selling_price: price,
          cost_price: cost,
          stock,
          low_stock_level: lowLevel,
          pieces_per_pack: perPack,
          pack_cost: packCost,
        })
        .select()
        .single();
      if (insertError) throw insertError;
      catalog.applyLocal(data);

      // A photo found on Open Food Facts comes along with the product. If it fails, the product is still saved.
      if (params.photo && !photoUsed) {
        setPhotoUsed(true);
        try {
          const imagePath = await setProductPhotoFromUrl(storeId, data.id, params.photo);
          catalog.applyLocal({ ...data, image_path: imagePath });
        } catch {
          setSaved('Saved, but the online photo could not be added. You can add one from the product.');
        }
      }

      if (addNext) {
        // Keep the category so aisle-by-aisle cataloguing is quick.
        setForm({ ...EMPTY, category: form.category });
        setSaved(`Saved “${name}”. Add the next one.`);
      } else {
        router.navigate('/products');
      }
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  async function setArchived(archived: boolean) {
    if (!editing) return;
    setBusy(true);
    setError(null);
    const { data, error: updateError } = await supabase
      .from('products')
      .update({ is_archived: archived })
      .eq('id', editing.id)
      .select()
      .single();
    setBusy(false);
    if (updateError) return setError(friendly(updateError));
    catalog.applyLocal(data);
    router.navigate('/products');
  }

  const categoryHints = catalog.categories
    .filter((c) => form.category.trim() && c.name.toLowerCase().includes(form.category.trim().toLowerCase()))
    .filter((c) => c.name.toLowerCase() !== form.category.trim().toLowerCase())
    .slice(0, 6);

  return (
    <Screen title={editing ? 'Edit product' : params.copyFrom ? 'Duplicate product' : 'Add product'}>
      <Card>
        <Field label="Name *" value={form.name} onChangeText={setName} placeholder="Sardines 155g" />
        <Field
          label="Selling price *"
          value={form.price}
          onChangeText={set('price')}
          keyboardType="decimal-pad"
          placeholder="28.00"
        />
        <Field
          label={suggestCategory && form.category ? 'Category (suggested, change it if wrong)' : 'Category'}
          value={form.category}
          onChangeText={setCategory}
          placeholder="Canned goods (a new name creates the category)"
        />
        {categoryHints.length > 0 ? (
          <View style={styles.hints}>
            {categoryHints.map((c) => (
              <Pressable key={c.id} onPress={() => setCategory(c.name)} style={styles.hint}>
                <Text style={styles.hintText}>{c.name}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Field label="Barcode" value={form.barcode} onChangeText={set('barcode')} keyboardType="number-pad" />
        {scanning ? (
          <BarcodeScanner
            height={220}
            onScan={(code) => {
              set('barcode')(code);
              setScanning(false);
            }}
          />
        ) : null}
        <Button
          title={scanning ? 'Close scanner' : 'Scan barcode'}
          variant="secondary"
          onPress={() => setScanning((on) => !on)}
        />
      </Card>

      <Card>
        <Muted>Photo (optional)</Muted>
        {editing ? (
          <ProductPhotoEditor
            storeId={storeId}
            productId={editing.id}
            path={editing.image_path}
            onChanged={(path) => catalog.applyLocal({ ...editing, image_path: path })}
          />
        ) : (
          <Muted>Save the product first, then open it again to add a photo.</Muted>
        )}
      </Card>

      <Card>
        <Muted>Optional. You can fill these in later.</Muted>
        <Field label="Stock (pieces)" value={form.stock} onChangeText={set('stock')} keyboardType="number-pad" placeholder="0" />
        <Field
          label={perPiece !== null ? 'Cost price (worked out from the pack)' : 'Cost price'}
          value={perPiece !== null ? perPiece.toFixed(2) : form.cost}
          onChangeText={set('cost')}
          editable={perPiece === null}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />
        {perPiece !== null ? (
          <Text style={styles.calc}>
            {money(packPrice ?? 0, currency)} ÷ {packPieces} pieces = {money(perPiece, currency)} per piece
          </Text>
        ) : null}
        {profitHint ? <Text style={styles.calc}>{profitHint}</Text> : null}
        <Field
          label="Low-stock level"
          value={form.lowLevel}
          onChangeText={set('lowLevel')}
          keyboardType="number-pad"
          placeholder="Warn me at or below this many"
        />
        <Field
          label="Pieces per pack (tingî)"
          value={form.perPack}
          onChangeText={set('perPack')}
          keyboardType="number-pad"
          placeholder="For items bought by the box, sold one by one"
        />
        <Field
          label="Pack cost"
          value={form.packCost}
          onChangeText={set('packCost')}
          keyboardType="decimal-pad"
          placeholder="Cost per piece is worked out for you"
        />
      </Card>

      <ErrorText message={error} />
      {saved ? <Text style={styles.saved}>{saved}</Text> : null}

      <Button title={editing ? 'Save changes' : 'Save'} onPress={() => save(false)} loading={busy} />
      {!editing ? (
        <Button title="Save & add next" variant="secondary" onPress={() => save(true)} disabled={busy} />
      ) : (
        <>
          <Button
            title="Duplicate item"
            variant="secondary"
            onPress={() => router.navigate({ pathname: '/product-form', params: { copyFrom: editing.id } })}
            disabled={busy}
          />
          <Button
            title={editing.is_archived ? 'Restore product' : 'Archive product'}
            variant="secondary"
            onPress={() => setArchived(!editing.is_archived)}
            disabled={busy}
          />
          {!editing.is_archived ? (
            <Muted>Archived products leave the POS, search and scanner, but stay in receipts and analytics.</Muted>
          ) : null}
        </>
      )}
      <Button title="Cancel" variant="secondary" onPress={() => router.navigate('/products')} disabled={busy} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hints: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: Colors.gold, backgroundColor: Colors.cream },
  hintText: { color: Colors.mocha, fontSize: 13, fontWeight: '600' },
  calc: { color: Colors.mocha, backgroundColor: Colors.cream, padding: 8, borderRadius: 8, fontSize: 14 },
  saved: { color: Colors.mocha, backgroundColor: Colors.white, padding: 10, borderRadius: 8 },
});
