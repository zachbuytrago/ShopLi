import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { BarcodeScanner } from '@/components/barcode-scanner';
import { DraftPhotoPicker, ProductPhotoEditor, type DraftPhoto } from '@/components/product-photo';
import { CategoryIcon } from '@/components/category-icon';
import { Screen, type ScrollHandle } from '@/components/screen';
import { Button, Card, Field, Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAuth, useCountStock } from '@/lib/auth';
import { barcodeVariants } from '@/lib/barcode';
import { useCatalog } from '@/lib/catalog';
import { currencySymbol, money, parseMoney, parseQuantity, parseWholeNumber } from '@/lib/format';
import { guessCategory, storeCategory } from '@/lib/auto-category';
import { libraryPhoto, loadLibrary, lookUpProduct, nameKey, searchLibrary, type Library, type LibraryItem } from '@/lib/library';
import { setProductPhoto, setProductPhotoFromUrl } from '@/lib/photos';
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
  unit: string; // 'pc' (by the piece) or kg, g, L, mL (sold by weight or volume)
};

// Sold by: a short mark on top and the full word under it, so all five fit in one fixed row.
const UNITS: { value: string; short: string; label: string }[] = [
  { value: 'pc', short: 'pc', label: 'Piece' },
  { value: 'kg', short: 'kg', label: 'Kilo' },
  { value: 'g', short: 'g', label: 'Gram' },
  { value: 'L', short: 'L', label: 'Liter' },
  { value: 'mL', short: 'mL', label: 'Milliliter' },
];

// New products start with 999 in stock and a low-stock warning at 6 (change them per product if needed).
const EMPTY: FormState = {
  name: '', price: '', category: '', barcode: '', stock: '999', cost: '', lowLevel: '6', perPack: '', packCost: '', unit: 'pc',
};

/** The message floating above the Save buttons. It leaves by itself, unless `stays` (something you must not miss). */
type Note = { text: string; bad: boolean; stays: boolean };
const NOTE_MS = 4000;

/** What the barcode lookup found: a product already in your catalog, a match in the library or online, or nothing. */
type Lookup =
  | { code: string; status: 'loading' }
  | { code: string; status: 'found'; name: string; hasPhoto: boolean; source: 'library' | 'online' }
  | { code: string; status: 'missing' }
  | { code: string; status: 'duplicate'; product: ProductRow };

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
    unit: product.unit,
  };
}

// Quick Add (only name and price are required) and full edit, in one form.
export default function ProductFormScreen() {
  const params = useLocalSearchParams<Params>();
  const router = useRouter();
  const { active } = useAuth();
  const counting = useCountStock();
  const catalog = useCatalog();

  const editing = params.id ? catalog.byId(params.id) : undefined;
  const source = editing ?? (params.copyFrom ? catalog.byId(params.copyFrom) : undefined);

  const [form, setForm] = useState<FormState>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [camera, setCamera] = useState<'closed' | 'scanning' | 'paused'>('closed'); // paused: open, waiting for Scan again
  const scroll = useRef<ScrollHandle>(null);
  const [categoryAuto, setCategoryAuto] = useState(true); // true until you type or pick a category yourself
  // A photo for a product that is not saved yet: taken, picked, or found online. Uploaded on save.
  const [draftPhoto, setDraftPhoto] = useState<DraftPhoto | null>(() =>
    params.photo ? { kind: 'online', url: params.photo } : null,
  );
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [library, setLibrary] = useState<Library | null>(null);
  const [typingName, setTypingName] = useState(false); // library names are offered while you type a name yourself
  const lookupCode = useRef(''); // the barcode we last looked up, so a slow answer for an old code is ignored
  // What the last lookup filled in, so scanning another barcode replaces it instead of keeping the wrong name.
  const filled = useRef<{ name: string; categoryBefore: string } | null>(null);

  useEffect(() => {
    if (!note || note.stays) return;
    const timer = setTimeout(() => setNote(null), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);

  // Fill the form once the product we are editing or copying is available.
  const sourceId = source?.id;
  useEffect(() => {
    lookupCode.current = '';
    filled.current = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: a different product clears the old barcode notice
    setLookup(null);
    if (source) {
      const values = fromProduct(source, catalog.categoryName(source.category_id));
      setForm(editing ? values : { ...values, barcode: '', stock: EMPTY.stock }); // a copy gets its own barcode and stock
    } else {
      const name = params.name ?? '';
      const category = params.category || guessCategory(name, catalog.categories.map((c) => c.name)) || '';
      setForm({ ...EMPTY, barcode: params.barcode ?? '', name, category });
      if (name) {
        // The Scan screen already looked this barcode up and found the name.
        filled.current = { name, categoryBefore: '' };
        lookupCode.current = params.barcode ?? '';
      }
      setDraftPhoto(params.photo ? { kind: 'online', url: params.photo } : null);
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
    setNote(null);
  };

  // New products: the category follows the name until you choose one yourself.
  const suggestCategory = !source && categoryAuto;
  function setName(value: string) {
    setNote(null);
    setForm((prev) => ({
      ...prev,
      name: value,
      ...(suggestCategory ? { category: guessCategory(value, catalog.categories.map((c) => c.name)) ?? '' } : {}),
    }));
  }
  function typeName(value: string) {
    setName(value);
    setTypingName(true);
    if (!library && !source) loadLibrary().then(setLibrary, () => undefined); // no library, no suggestions
  }
  /** Fills in a product from the library. The barcode you scanned stays, since the library didn't know it. */
  function fillFrom(item: LibraryItem) {
    setTypingName(false);
    setNote(null);
    setForm((prev) => ({
      ...prev,
      name: item.name,
      category: suggestCategory && item.category ? storeCategory(item.category, catalog.categories.map((c) => c.name)) : prev.category,
    }));
    const url = libraryPhoto(item, 400);
    setDraftPhoto((prev) => (prev?.kind === 'picked' ? prev : url ? { kind: 'online', url } : null));
  }
  function setCategory(value: string) {
    setCategoryAuto(false);
    set('category')(value);
  }

  /**
   * After a scan (or typing a barcode): warn if the barcode is already in the catalog, otherwise look it up in
   * the library and on Open Food Facts and fill in the name, photo and category. Never overwrites a name you already typed.
   */
  async function lookUpBarcode(raw: string) {
    const code = raw.trim();
    if (!code || code === lookupCode.current) return;
    lookupCode.current = code;
    const last = filled.current;
    filled.current = null;
    if (last && !source) {
      // A different barcode: take out what the one before it filled in, but keep anything you typed.
      setForm((prev) =>
        prev.name === last.name
          ? { ...prev, name: '', category: suggestCategory ? last.categoryBefore : prev.category }
          : prev,
      );
      setDraftPhoto((prev) => (prev?.kind === 'online' ? null : prev));
    }
    for (const variant of barcodeVariants(code)) {
      const match = catalog.byBarcode(variant);
      if (match && match.id !== editing?.id) {
        setLookup({ code, status: 'duplicate', product: match });
        return;
      }
    }
    if (source) {
      setLookup(null); // editing or duplicating: the product already has its name and photo
      return;
    }
    setLookup({ code, status: 'loading' });
    const info = await lookUpProduct(code);
    if (lookupCode.current !== code) return; // a newer barcode was entered meanwhile
    if (!info) {
      setLookup({ code, status: 'missing' });
      return;
    }
    setLookup({ code, status: 'found', name: info.name, hasPhoto: Boolean(info.imageUrl), source: info.source });
    setForm((prev) => {
      if (!prev.name.trim()) filled.current = { name: info.name, categoryBefore: prev.category };
      const name = prev.name.trim() ? prev.name : info.name;
      const mine = catalog.categories.map((c) => c.name);
      const guessed = !suggestCategory
        ? null
        : info.category
          ? storeCategory(info.category, mine)
          : guessCategory(name, mine, info.categories);
      return { ...prev, name, category: guessed ?? prev.category };
    });
    const imageUrl = info.imageUrl;
    if (imageUrl) setDraftPhoto((prev) => (prev?.kind === 'picked' ? prev : { kind: 'online', url: imageUrl }));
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

  /** Something to fill in. It goes away by itself. */
  const warn = (text: string) => setNote({ text, bad: true, stays: false });
  /** A save that failed stays until you close it or change something. */
  const fail = (e: unknown) => setNote({ text: friendly(e), bad: true, stays: true });

  async function save(addNext: boolean) {
    setNote(null);
    const name = form.name.trim();
    const price = parseMoney(form.price);
    const cost = perPiece !== null ? perPiece : form.cost.trim() === '' ? 0 : parseMoney(form.cost);
    // While stock is not counted these boxes are hidden, so a new product gets the usual starting numbers.
    const stock = parseQuantity(counting ? form.stock : EMPTY.stock, form.unit);
    const lowLevel = parseWholeNumber(counting ? form.lowLevel : EMPTY.lowLevel);
    const perPack = form.perPack.trim() === '' ? null : parseWholeNumber(form.perPack);
    const packCost = form.packCost.trim() === '' ? null : parseMoney(form.packCost);

    if (!name) return warn('Enter the product name.');
    if (price === null) return warn('Enter the selling price, like 28 or 28.50.');
    if (cost === null) return warn('The cost must be a price like 20 or 20.50.');
    if (stock === null) {
      return warn(form.unit === 'pc' ? 'Stock is a whole number.' : 'Stock is a number like 12 or 12.5.');
    }
    if (lowLevel === null) return warn('Low-stock level is a whole number.');
    if (perPack !== null && perPack < 1) return warn('Pieces per pack must be 1 or more.');
    if ((perPack === null) !== (packCost === null)) {
      return warn('Fill in both pieces per pack and pack cost, or leave both empty.');
    }
    if (packCost === null && perPack !== null) return warn('Enter the pack cost.');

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
            // Hidden while stock is not counted, so leave the saved numbers alone
            ...(counting ? { stock, low_stock_level: lowLevel } : {}),
            unit: form.unit,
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
          unit: form.unit,
          low_stock_level: lowLevel,
          pieces_per_pack: perPack,
          pack_cost: packCost,
        })
        .select()
        .single();
      if (insertError) throw insertError;
      catalog.applyLocal(data);

      // Upload the photo you took or the one found online. If it fails, the product is still saved.
      let photoFailed = false;
      if (draftPhoto) {
        try {
          const imagePath =
            draftPhoto.kind === 'picked'
              ? await setProductPhoto(storeId, data.id, draftPhoto.photo, null)
              : await setProductPhotoFromUrl(storeId, data.id, draftPhoto.url);
          catalog.applyLocal({ ...data, image_path: imagePath });
        } catch {
          photoFailed = true;
        }
      }

      if (addNext) {
        // Keep the category so aisle-by-aisle cataloguing is quick.
        setForm({ ...EMPTY, category: form.category });
        setDraftPhoto(null);
        setLookup(null);
        lookupCode.current = '';
        filled.current = null;
        setNote(
          photoFailed
            ? { text: `Saved “${name}”, but the photo could not be uploaded. Open the product to add it again.`, bad: true, stays: true }
            : { text: `Saved “${name}”.`, bad: false, stays: false },
        );
        scroll.current?.scrollTo({ y: 0, animated: true }); // back to the camera and the name
      } else if (photoFailed) {
        // Open the saved product so the photo can be tried again from there.
        router.replace({ pathname: '/product-form', params: { id: data.id } });
      } else {
        router.navigate('/products');
      }
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function setArchived(archived: boolean) {
    if (!editing) return;
    setBusy(true);
    setNote(null);
    const { data, error: updateError } = await supabase
      .from('products')
      .update({ is_archived: archived })
      .eq('id', editing.id)
      .select()
      .single();
    setBusy(false);
    if (updateError) return fail(updateError);
    catalog.applyLocal(data);
    router.navigate('/products');
  }

  /**
   * Delete: the product disappears from every list, including Archived. Old receipts and analytics keep its
   * name. The row stays in the database because past sales point to it.
   */
  async function deleteProduct() {
    if (!editing) return;
    setBusy(true);
    setNote(null);
    const { data, error: updateError } = await supabase
      .from('products')
      .update({ is_archived: true, is_deleted: true })
      .eq('id', editing.id)
      .select()
      .single();
    setBusy(false);
    if (updateError) return fail(updateError);
    catalog.applyLocal(data);
    router.navigate('/products');
  }

  const categoryHints = catalog.categories
    .filter((c) => form.category.trim() && c.name.toLowerCase().includes(form.category.trim().toLowerCase()))
    .filter((c) => c.name.toLowerCase() !== form.category.trim().toLowerCase())
    .slice(0, 6);

  const typedName = form.name.trim();
  const suggestions =
    library && !source && typingName && typedName.length >= 2
      ? searchLibrary(library, typedName, 12)
          .filter((item) => !catalog.products.some((product) => nameKey(product.name) === item.key))
          .slice(0, 5)
      : [];

  // Under the camera while it is open, otherwise under the barcode box.
  const lookupNotice =
    lookup && lookup.code === form.barcode.trim() ? (
      <View style={[styles.notice, lookup.status === 'found' ? styles.noticeGood : lookup.status === 'loading' ? null : styles.noticeWarn]}>
        {lookup.status === 'loading' ? (
          <View style={styles.row}>
            <ActivityIndicator color={Colors.mocha} />
            <Text style={styles.noticeText}>Looking up this barcode…</Text>
          </View>
        ) : lookup.status === 'found' ? (
          <>
            <Text style={styles.noticeTitle}>{lookup.source === 'library' ? 'In the product library' : 'Found online'}: {lookup.name}</Text>
            <Text style={styles.noticeText}>
              {lookup.hasPhoto ? 'Name and photo filled in.' : 'Name filled in (no photo).'}{' '}
              Check them before saving.
            </Text>
            {form.name !== lookup.name ? (
              <Pressable onPress={() => setName(lookup.name)} style={styles.hint}>
                <Text style={styles.hintText}>Use this name instead</Text>
              </Pressable>
            ) : null}
          </>
        ) : lookup.status === 'missing' ? (
          <>
            <Text style={styles.noticeTitle}>Not found</Text>
            <Text style={styles.noticeText}>
              It is not in the product library or on Open Food Facts (or you’re offline). Start typing its name: if the library has it under another barcode, you can pick it.
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.noticeTitle}>Already in your catalog: {lookup.product.name}</Text>
            <Text style={styles.noticeText}>
              {lookup.product.is_archived ? 'It is archived. ' : ''}Two active products can’t share a barcode.
            </Text>
            <Pressable
              onPress={() => router.replace({ pathname: '/product-form', params: { id: lookup.product.id } })}
              style={styles.hint}>
              <Text style={styles.hintText}>Open that product</Text>
            </Pressable>
          </>
        )}
      </View>
    ) : null;

  return (
    <Screen
      scrollRef={scroll}
      title={editing ? 'Edit product' : params.copyFrom ? 'Duplicate product' : 'Add product'}
      footer={
        <>
          {note ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${note.text} Tap to close.`}
              accessibilityLiveRegion="polite"
              onPress={() => setNote(null)}
              style={styles.floatNote}>
              <Text style={[styles.noteText, note.bad && styles.noteBad]}>{note.text}</Text>
              <Ionicons name="close" size={20} color={Colors.grey} />
            </Pressable>
          ) : null}
          <View style={styles.row}>
            {!editing ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => save(true)}
                disabled={busy}
                style={[styles.pill, styles.pillSecondary, busy && styles.pillOff]}>
                <Text style={styles.pillSecondaryText}>Save & add next</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => save(false)}
              disabled={busy}
              style={[styles.pill, styles.pillPrimary, busy && styles.pillOff]}>
              {busy ? (
                <ActivityIndicator color={Colors.white} />
              ) : (
                <Text style={styles.pillPrimaryText}>{editing ? 'Save changes' : 'Save'}</Text>
              )}
            </Pressable>
          </View>
        </>
      }>
      <View style={styles.topRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cancel and go back to products"
          onPress={() => router.navigate('/products')}
          disabled={busy}
          style={styles.back}>
          <Ionicons name="chevron-back" size={22} color={Colors.terracotta} />
          <Text style={styles.backText}>Cancel</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setCamera((now) => (now === 'closed' ? 'scanning' : 'closed'))}
          style={styles.scan}>
          <Ionicons name={camera === 'closed' ? 'barcode-outline' : 'close'} size={20} color={Colors.mocha} />
          <Text style={styles.scanText}>{camera === 'closed' ? 'Scan barcode' : 'Close camera'}</Text>
        </Pressable>
      </View>

      {camera !== 'closed' ? (
        <View style={styles.camera}>
          <BarcodeScanner
            height={190}
            paused={camera === 'paused'}
            onScan={(code) => {
              setCamera('paused');
              set('barcode')(code);
              lookUpBarcode(code);
            }}
          />
          {camera === 'paused' ? <Button title="Scan again" variant="secondary" onPress={() => setCamera('scanning')} /> : null}
          {lookupNotice}
        </View>
      ) : null}

      <Card>
        <Field label="Name *" value={form.name} onChangeText={typeName} placeholder="Sardines 155g" autoCorrect={false} />
        {suggestions.length > 0 ? (
          <View style={styles.suggestions}>
            <Text style={styles.suggestTitle}>From the product library</Text>
            {suggestions.map((item) => (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                accessibilityLabel={`Use ${item.name}`}
                onPress={() => fillFrom(item)}
                style={styles.suggestion}>
                <CategoryIcon name={item.category} size={32} />
                <Text style={styles.suggestName} numberOfLines={2}>
                  {item.name}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Field
          label={form.unit === 'pc' ? 'Selling price *' : `Selling price per ${form.unit} *`}
          value={form.price}
          onChangeText={set('price')}
          keyboardType="decimal-pad"
          prefix={currencySymbol(currency)}
          placeholder="28.00"
        />
        <Field
          label={suggestCategory && form.category ? 'Category (suggested, change it if wrong)' : 'Category'}
          value={form.category}
          onChangeText={setCategory}
          placeholder="Canned goods"
          hint="Type a new name to create a category."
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
        <Field
          label="Barcode"
          value={form.barcode}
          onChangeText={set('barcode')}
          onSubmitEditing={() => lookUpBarcode(form.barcode)}
          onBlur={() => lookUpBarcode(form.barcode)}
          keyboardType="number-pad"
          returnKeyType="search"
        />
        {camera === 'closed' ? lookupNotice : null}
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
          <DraftPhotoPicker value={draftPhoto} onChange={setDraftPhoto} />
        )}
      </Card>

      <Card>
        <Muted>Optional. You can fill these in later.</Muted>
        <Muted>Sold by</Muted>
        <View style={styles.units}>
          {UNITS.map((u) => {
            const on = form.unit === u.value;
            return (
              <Pressable
                key={u.value}
                accessibilityRole="button"
                accessibilityLabel={`Sold by ${u.label.toLowerCase()}`}
                accessibilityState={{ selected: on }}
                onPress={() => set('unit')(u.value)}
                style={[styles.unit, on && styles.unitOn]}>
                <Text style={[styles.unitShort, on && styles.hintTextOn]}>{u.short}</Text>
                <Text style={[styles.unitLabel, on && styles.hintTextOn]} numberOfLines={1}>
                  {u.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {form.unit !== 'pc' ? (
          <Text style={styles.calc}>
            The price{counting ? ' and the stock are' : ' is'} per {form.unit}. At the counter you type how much the customer wants, like 0.25.
          </Text>
        ) : null}
        {counting ? (
          <Field
            label={form.unit === 'pc' ? 'Stock (pieces)' : `Stock (${form.unit})`}
            value={form.stock}
            onChangeText={set('stock')}
            keyboardType={form.unit === 'pc' ? 'number-pad' : 'decimal-pad'}
            placeholder="0"
          />
        ) : null}
        <Field
          label={perPiece !== null ? 'Cost price (worked out from the pack)' : 'Cost price'}
          value={perPiece !== null ? perPiece.toFixed(2) : form.cost}
          onChangeText={set('cost')}
          editable={perPiece === null}
          keyboardType="decimal-pad"
          prefix={currencySymbol(currency)}
          placeholder="0.00"
        />
        {perPiece !== null ? (
          <Text style={styles.calc}>
            {money(packPrice ?? 0, currency)} ÷ {packPieces} pieces = {money(perPiece, currency)} per piece
          </Text>
        ) : null}
        {profitHint ? <Text style={styles.calc}>{profitHint}</Text> : null}
        {counting ? (
          <Field
            label="Low-stock level"
            value={form.lowLevel}
            onChangeText={set('lowLevel')}
            keyboardType="number-pad"
            placeholder="6"
            hint="Warn me at or below this many."
          />
        ) : null}
        <Field
          label="Pieces per pack (tingî)"
          value={form.perPack}
          onChangeText={set('perPack')}
          keyboardType="number-pad"
          placeholder="12"
          hint="For items bought by the box and sold one by one."
        />
        <Field
          label="Pack cost"
          value={form.packCost}
          onChangeText={set('packCost')}
          keyboardType="decimal-pad"
          prefix={currencySymbol(currency)}
          placeholder="0.00"
          hint="The cost per piece is worked out for you."
        />
      </Card>

      {editing ? (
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
          {confirmDelete ? (
            <Card style={styles.danger}>
              <Text style={styles.noticeTitle}>Delete “{editing.name}” for good?</Text>
              <Muted>It disappears from products, Archived, Sell and the scanner. This cannot be undone in the app. Old receipts keep its name.</Muted>
              <Button title="Yes, delete it" onPress={deleteProduct} loading={busy} />
              <Button title="Keep it" variant="secondary" onPress={() => setConfirmDelete(false)} disabled={busy} />
            </Card>
          ) : (
            <Button title="Delete product" variant="secondary" onPress={() => setConfirmDelete(true)} disabled={busy} />
          )}
        </>
      ) : null}
      <Button title="Cancel" variant="secondary" onPress={() => router.navigate('/products')} disabled={busy} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hints: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: Colors.gold, backgroundColor: Colors.white },
  hintText: { color: Colors.mocha, fontSize: 13, fontWeight: '600' },
  suggestions: { borderRadius: 12, borderWidth: 1, borderColor: Colors.gold, backgroundColor: Colors.white, overflow: 'hidden' },
  suggestTitle: { fontSize: 13, color: Colors.grey, paddingHorizontal: 12, paddingTop: 8 },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 12, paddingVertical: 6 },
  suggestName: { flex: 1, fontSize: 15, fontWeight: '600', color: Colors.espresso },
  hintOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  hintTextOn: { color: Colors.white },
  units: { flexDirection: 'row', gap: 6 },
  unit: {
    flex: 1,
    minHeight: 52,
    paddingHorizontal: 2,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unitOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  unitShort: { fontSize: 16, fontWeight: '700', color: Colors.mocha },
  unitLabel: { fontSize: 11, color: Colors.grey },
  calc: { color: Colors.mocha, backgroundColor: Colors.cream, padding: 8, borderRadius: 8, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: -4 },
  back: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginLeft: -6 },
  backText: { color: Colors.terracotta, fontSize: 16, fontWeight: '600' },
  scan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: Colors.highlight,
  },
  scanText: { color: Colors.mocha, fontSize: 15, fontWeight: '700' },
  camera: { gap: 10 },
  pill: {
    minHeight: 52,
    paddingHorizontal: 22,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#1c1917',
    shadowOpacity: 0.22,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  pillPrimary: { backgroundColor: Colors.terracotta },
  pillSecondary: { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.terracotta },
  pillOff: { opacity: 0.6 },
  pillPrimaryText: { color: Colors.white, fontSize: 16, fontWeight: '700' },
  pillSecondaryText: { color: Colors.terracotta, fontSize: 16, fontWeight: '700' },
  floatNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.white,
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.gold,
  },
  noteText: { flex: 1, color: Colors.mocha, fontSize: 14 },
  noteBad: { color: Colors.danger, fontWeight: '600' },
  notice: { gap: 6, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: Colors.gold, backgroundColor: Colors.cream },
  noticeGood: { borderColor: '#4f7d4a', backgroundColor: '#eef5ec' },
  noticeWarn: { borderColor: Colors.amber, backgroundColor: '#fbf1dc' },
  noticeTitle: { color: Colors.espresso, fontWeight: '700', fontSize: 15 },
  noticeText: { color: Colors.espresso, fontSize: 14 },
  danger: { borderWidth: 2, borderColor: Colors.terracotta, gap: 10 },
});
