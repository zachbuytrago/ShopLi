import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { CategoryButton, CategorySheet } from '@/components/category-picker';
import { CategoryIcon } from '@/components/category-icon';
import { KeyboardScroll, KeyboardView } from '@/components/keyboard';
import { Pager, usePage } from '@/components/pager';
import { PhotosAhead } from '@/components/product-photo';
import { Screen, type ScrollHandle } from '@/components/screen';
import { Button, Card, Muted } from '@/components/ui';
import { Colors, Fonts, Layout } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { storeCategory } from '@/lib/auto-category';
import { barcodeVariants } from '@/lib/barcode';
import { useCatalog } from '@/lib/catalog';
import { currencySymbol, parseMoney } from '@/lib/format';
import {
  libraryPhoto,
  loadLibrary,
  loadTicks,
  nameKey,
  plain,
  saveTicks,
  type Library,
  type LibraryItem,
  type Tick,
} from '@/lib/library';
import { setProductPhotoFromUrl } from '@/lib/photos';
import { supabase } from '@/lib/supabase';
import type { ProductRow } from '@/lib/types';

const PAGE_SIZE = 20;
const AT_ONCE = 50; // products sent in one go
const PHOTOS_AT_ONCE = 3;
const NOTE_MS = 5000;

/** The message above the Add button. It leaves by itself unless something went wrong while saving. */
type Note = { text: string; bad: boolean; stays: boolean };
type Ready = { item: LibraryItem; price: number };

// Pick many products from a ready-made list, type their prices, and add them all with one tap.
export default function LibraryScreen() {
  const router = useRouter();
  const { active } = useAuth();
  const catalog = useCatalog();
  const storeId = active?.store.id;

  const [library, setLibrary] = useState<Library | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [ticks, setTicks] = useState<Tick[] | null>(null); // null until the saved ones are read
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reviewing, setReviewing] = useState(false); // showing only what is ticked
  const [busy, setBusy] = useState(false);
  const [photos, setPhotos] = useState<{ done: number; total: number } | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [footerHeight, setFooterHeight] = useState(0);
  const scroll = useRef<ScrollHandle>(null);
  const [page, setPage] = usePage(`${query}|${category ?? ''}|${reviewing}`);

  useEffect(() => {
    let left = false;
    loadLibrary().then(
      (next) => {
        if (!left) setLibrary(next);
      },
      () => {
        if (!left) setFailed(true);
      },
    );
    return () => {
      left = true;
    };
  }, [attempt]);

  useEffect(() => {
    if (!storeId) return;
    let left = false;
    loadTicks(storeId).then((saved) => {
      if (!left) setTicks(saved);
    });
    return () => {
      left = true;
    };
  }, [storeId]);

  useEffect(() => {
    if (storeId && ticks) saveTicks(storeId, ticks);
  }, [storeId, ticks]);

  useEffect(() => {
    if (!note || note.stays) return;
    const timer = setTimeout(() => setNote(null), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);

  // What the store already has, by barcode or by name, so nothing is added twice.
  const ownedNames = useMemo(() => new Set(catalog.products.map((product) => nameKey(product.name))), [catalog.products]);
  const isOwned = (item: LibraryItem) =>
    ownedNames.has(item.key) ||
    item.barcodes.some((code) => barcodeVariants(code).some((variant) => catalog.byBarcode(variant)?.is_archived === false));

  const searchable = useMemo(() => library?.items.map((item) => ({ item, text: ` ${plain(item.name)}` })) ?? [], [library]);
  const byKey = useMemo(() => new Map(library?.items.map((item) => [item.key, item])), [library]);
  const categoryList = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { category: name } of library?.items ?? []) if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    return (library?.categories ?? []).map((name) => ({ key: name, name, count: counts.get(name) ?? 0 }));
  }, [library]);

  const found = useMemo(() => {
    const words = plain(query).split(/\s+/).filter(Boolean);
    const inCategory = searchable.filter(({ item }) => !category || item.category === category);
    if (words.length === 0) return inCategory.map(({ item }) => item);
    if (words.length === 1 && /^\d{6,}$/.test(words[0])) {
      return inCategory.filter(({ item }) => item.barcodes.some((code) => code.includes(words[0]))).map(({ item }) => item);
    }
    const hits = inCategory.filter(({ text }) => words.every((word) => text.includes(word)));
    // "tide" should list Tide before anything that merely has those letters in the middle of a word
    const starts = (text: string) => words.every((word) => text.includes(` ${word}`));
    return [...hits.filter(({ text }) => starts(text)), ...hits.filter(({ text }) => !starts(text))].map(({ item }) => item);
  }, [searchable, query, category]);

  if (!active || !storeId) return null;
  if (active.role === 'cashier') {
    return (
      <Screen title="Product library">
        <Card>
          <Muted>Only the owner and co-managers can add products.</Muted>
        </Card>
      </Screen>
    );
  }

  const store = storeId;
  const currency = active.store.currency;
  const prices = new Map((ticks ?? []).map((tick) => [tick.key, tick.price]));
  const ticked = (ticks ?? []).flatMap((tick) => {
    const item = byKey.get(tick.key);
    return item && !isOwned(item) ? [item] : [];
  });
  const review = reviewing && ticked.length > 0;
  const list = review ? ticked : found;
  const pageCount = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const shown = list.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const ahead = list.slice((current + 1) * PAGE_SIZE, (current + 2) * PAGE_SIZE).flatMap((item) => libraryPhoto(item, 100) ?? []);
  const priceOf = (item: LibraryItem) => {
    const price = parseMoney(prices.get(item.key) ?? '');
    return price !== null && price > 0 ? price : null;
  };

  function turnTo(next: number) {
    setPage(next);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }

  function toggle(item: LibraryItem) {
    setNote(null);
    setTicks((prev) =>
      (prev ?? []).some((tick) => tick.key === item.key)
        ? (prev ?? []).filter((tick) => tick.key !== item.key)
        : [...(prev ?? []), { key: item.key, price: '' }],
    );
  }

  function setPrice(item: LibraryItem, price: string) {
    setTicks((prev) => (prev ?? []).map((tick) => (tick.key === item.key ? { ...tick, price } : tick)));
  }

  /** The id of every category the ticked items need. Missing ones are created first. */
  async function categoryIds(items: LibraryItem[]): Promise<Map<string, string>> {
    const ids = new Map<string, string>();
    const mine = catalog.categories.map((c) => c.name);
    for (const name of new Set(items.flatMap((item) => (item.category ? [item.category] : [])))) {
      const wanted = storeCategory(name, mine);
      const existing = catalog.categories.find((c) => c.name === wanted);
      if (existing) {
        ids.set(name, existing.id);
        continue;
      }
      const { data, error } = await supabase
        .from('categories')
        .insert({ store_id: store, name: wanted })
        .select('id, name')
        .single();
      if (error) throw error;
      catalog.applyLocalCategory(data);
      ids.set(name, data.id);
    }
    return ids;
  }

  async function addAll() {
    const ready: Ready[] = ticked.flatMap((item) => {
      const price = priceOf(item);
      return price === null ? [] : [{ item, price }];
    });
    const missing = ticked.length - ready.length;
    if (missing > 0) {
      // Bring the ones without a price to the top of the ticked list
      const lacking = new Set(ticked.filter((item) => priceOf(item) === null).map((item) => item.key));
      setTicks((prev) => [...(prev ?? [])].sort((a, b) => Number(lacking.has(b.key)) - Number(lacking.has(a.key))));
      setReviewing(true);
      setQuery('');
      turnTo(0);
      setNote({ text: `${missing} ${missing === 1 ? 'product still needs' : 'products still need'} a price.`, bad: true, stays: false });
      return;
    }

    setBusy(true);
    setNote(null);
    const added: { row: ProductRow; item: LibraryItem }[] = [];
    const refused: string[] = [];
    let lost = false;
    try {
      const ids = await categoryIds(ready.map(({ item }) => item));
      const toRow = ({ item, price }: Ready) => ({
        store_id: store,
        name: item.name,
        barcode: item.barcodes[0] ?? null,
        category_id: item.category ? (ids.get(item.category) ?? null) : null,
        selling_price: price,
        cost_price: 0,
        stock: 999, // the same starting numbers as the Add product form
        low_stock_level: 6,
        unit: 'pc',
      });
      const keep = (row: ProductRow, item: LibraryItem) => {
        added.push({ row, item });
        catalog.applyLocal(row);
      };
      for (let i = 0; i < ready.length && !lost; i += AT_ONCE) {
        const group = ready.slice(i, i + AT_ONCE);
        const { data, error, status } = await supabase.from('products').insert(group.map(toRow)).select();
        if (!error) {
          for (const row of data) {
            const match = group.find(({ item }) => item.name === row.name);
            if (match) keep(row, match.item);
          }
          continue;
        }
        if (status === 0 || status >= 500) {
          lost = true;
          break;
        }
        // One product the database refuses stops its whole group, so send these one by one.
        for (const entry of group) {
          const single = await supabase.from('products').insert(toRow(entry)).select().single();
          if (single.data) keep(single.data, entry.item);
          else if (single.status === 0 || single.status >= 500) {
            lost = true;
            break;
          } else refused.push(entry.item.name);
        }
      }
    } catch {
      lost = true;
    }
    if (lost) await catalog.sync(); // some may have been saved even though the answer never came

    const addedKeys = new Set(added.map(({ item }) => item.key));
    setTicks((prev) => (prev ?? []).filter((tick) => !addedKeys.has(tick.key)));
    setBusy(false);
    const count = `${added.length} product${added.length === 1 ? '' : 's'}`;
    if (lost) {
      setNote({ text: `Added ${count}. The rest could not be saved and are still ticked. Check your connection and try again.`, bad: true, stays: true });
    } else if (refused.length > 0) {
      setNote({ text: `Added ${count}. Not saved: ${refused.join(', ')}.`, bad: true, stays: true });
    } else {
      setReviewing(false);
      turnTo(0);
      setNote({ text: `Added ${count}.`, bad: false, stays: false });
    }
    await savePhotos(added);
  }

  /** Copies the photos into the store's own space. The products are saved already, so one that fails is skipped. */
  async function savePhotos(added: { row: ProductRow; item: LibraryItem }[]) {
    const waiting = added.flatMap(({ row, item }) => {
      const url = libraryPhoto(item, 400);
      return url ? [{ row, url }] : [];
    });
    if (waiting.length === 0) return;
    setPhotos((prev) => ({ done: prev?.done ?? 0, total: (prev?.total ?? 0) + waiting.length }));
    for (let i = 0; i < waiting.length; i += PHOTOS_AT_ONCE) {
      const group = waiting.slice(i, i + PHOTOS_AT_ONCE);
      await Promise.all(
        group.map(async ({ row, url }) => {
          try {
            catalog.applyLocal({ ...row, image_path: await setProductPhotoFromUrl(store, row.id, url) });
          } catch {
            // no photo: the list shows the category's icon, and one can be taken any time
          }
        }),
      );
      setPhotos((prev) => prev && { ...prev, done: prev.done + group.length });
    }
    setPhotos((prev) => (prev && prev.done >= prev.total ? null : prev));
  }

  const photoLine = photos ? (
    <View accessibilityLiveRegion="polite" style={styles.photoLine}>
      <ActivityIndicator color={Colors.mocha} />
      <Text style={styles.photoText}>
        Saving photos: {photos.done} of {photos.total}. Keep the app open.
      </Text>
    </View>
  ) : null;

  return (
    <KeyboardView style={styles.page}>
      <View style={styles.toolbar}>
        <View style={styles.titleRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to products"
            onPress={() => router.navigate('/products')}
            style={styles.back}>
            <Ionicons name="chevron-back" size={24} color={Colors.terracotta} />
          </Pressable>
          <Text accessibilityRole="header" style={styles.title}>
            Product library
          </Text>
        </View>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={20} color={Colors.grey} />
          <TextInput
            value={query}
            onChangeText={(text) => {
              setQuery(text);
              setReviewing(false);
              scroll.current?.scrollTo({ y: 0, animated: false });
            }}
            placeholder={library ? `Search ${library.items.length.toLocaleString('en-US')} products` : 'Search'}
            placeholderTextColor={Colors.placeholder}
            autoCorrect={false}
            accessibilityLabel="Search the library"
            style={styles.searchInput}
          />
          {query ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} style={styles.clear}>
              <Ionicons name="close-circle" size={20} color={Colors.placeholder} />
            </Pressable>
          ) : null}
        </View>
        <View style={styles.filters}>
          <CategoryButton
            selectedName={category}
            onPress={() => setPickerOpen(true)}
            onClear={() => setCategory(null)}
            style={styles.category}
          />
          {ticked.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: review }}
              onPress={() => {
                setReviewing(!review);
                setQuery('');
                turnTo(0);
              }}
              style={[styles.review, review && styles.reviewOn]}>
              <Text style={[styles.reviewText, review && styles.reviewTextOn]}>Ticked ({ticked.length})</Text>
            </Pressable>
          ) : null}
        </View>
        <CategorySheet
          visible={pickerOpen}
          onClose={() => setPickerOpen(false)}
          categories={categoryList}
          totalCount={library?.items.length ?? 0}
          selected={category}
          onSelect={(name) => {
            setCategory(name);
            setReviewing(false);
          }}
        />
      </View>

      <KeyboardScroll
        ref={scroll}
        coveredBelow={footerHeight}
        style={styles.page}
        contentContainerStyle={{ paddingBottom: footerHeight + 24 }}>
        {!library || !ticks ? (
          <View style={styles.empty}>
            {failed ? (
              <>
                <Muted>The library could not be opened. Check your connection.</Muted>
                <Button
                  title="Try again"
                  onPress={() => {
                    setFailed(false);
                    setAttempt(attempt + 1);
                  }}
                />
              </>
            ) : (
              <ActivityIndicator color={Colors.mocha} />
            )}
          </View>
        ) : (
          shown.map((item) => (
            <LibraryRow
              key={item.key}
              item={item}
              owned={isOwned(item)}
              price={prices.get(item.key) ?? null}
              symbol={currencySymbol(currency)}
              disabled={busy}
              onToggle={() => toggle(item)}
              onPrice={(price) => setPrice(item, price)}
            />
          ))
        )}
        {library && list.length === 0 ? (
          <View style={styles.empty}>
            <Muted>Not in the library. You can still add it yourself.</Muted>
            <Button
              title="Add it by hand"
              variant="secondary"
              onPress={() =>
                router.navigate({ pathname: '/product-form', params: /^\d+$/.test(query.trim()) ? { barcode: query.trim() } : { name: query.trim() } })
              }
            />
          </View>
        ) : null}
        <PhotosAhead
          key={`${query}|${category ?? ''}|${review}|${current}`}
          sources={ahead}
        />
        <Pager page={current} pageSize={PAGE_SIZE} total={list.length} onChange={turnTo} />
      </KeyboardScroll>

      <View
        pointerEvents="box-none"
        onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
        style={[styles.footer, { marginTop: -footerHeight }]}>
        {note ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${note.text} Tap to close.`}
            accessibilityLiveRegion="polite"
            onPress={() => setNote(null)}
            style={styles.note}>
            <Text style={[styles.noteText, note.bad && styles.noteBad]}>{note.text}</Text>
            <Ionicons name="close" size={20} color={Colors.grey} />
          </Pressable>
        ) : null}
        {photoLine}
        {ticked.length > 0 ? (
          <Pressable accessibilityRole="button" onPress={addAll} disabled={busy} style={[styles.add, busy && styles.addOff]}>
            {busy ? (
              <ActivityIndicator color={Colors.white} />
            ) : (
              <Text style={styles.addText}>
                Add {ticked.length} product{ticked.length === 1 ? '' : 's'}
              </Text>
            )}
          </Pressable>
        ) : null}
      </View>
    </KeyboardView>
  );
}

/** One product: tap to tick it, and a box for its price opens on the same line. */
function LibraryRow({
  item,
  owned,
  price,
  symbol,
  disabled,
  onToggle,
  onPrice,
}: {
  item: LibraryItem;
  owned: boolean;
  /** What was typed so far, or null when it is not ticked */
  price: string | null;
  symbol: string;
  disabled: boolean;
  onToggle: () => void;
  onPrice: (price: string) => void;
}) {
  const [justTicked, setJustTicked] = useState(false); // opens the number pad right away, but not when a page is turned
  const on = price !== null && !owned;
  return (
    <View style={[styles.row, on && styles.rowOn]}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={owned ? `${item.name}, you have this` : item.name}
        accessibilityState={{ checked: on, disabled: owned || disabled }}
        aria-checked={on}
        disabled={owned || disabled}
        onPress={() => {
          setJustTicked(!on);
          onToggle();
        }}
        style={[styles.pick, owned && styles.owned]}>
        <Ionicons
          name={owned ? 'checkmark-done' : on ? 'checkbox' : 'square-outline'}
          size={24}
          color={on ? Colors.terracotta : Colors.grey}
        />
        <LibraryThumb item={item} />
        <View style={styles.rowText}>
          <Text style={styles.rowName} numberOfLines={2}>
            {item.name}
          </Text>
          <Text style={styles.rowNote} numberOfLines={1}>
            {owned ? 'You have this' : (item.category ?? 'No category')}
          </Text>
        </View>
      </Pressable>
      {on ? (
        <View style={styles.priceBox}>
          <Text style={styles.priceSymbol}>{symbol}</Text>
          <TextInput
            value={price}
            onChangeText={onPrice}
            editable={!disabled}
            autoFocus={justTicked}
            keyboardType="decimal-pad"
            placeholder="Price"
            placeholderTextColor={Colors.placeholder}
            accessibilityLabel={`Price of ${item.name}`}
            style={styles.priceInput}
          />
        </View>
      ) : null}
    </View>
  );
}

function LibraryThumb({ item }: { item: LibraryItem }) {
  const [broken, setBroken] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const uri = libraryPhoto(item, 100);
  // The icon shows until the photo is there
  return (
    <View>
      <CategoryIcon name={item.category} size={44} />
      {uri && !broken ? (
        <Image
          source={{ uri }}
          style={[StyleSheet.absoluteFill, styles.thumb, loaded && styles.thumbLoaded]}
          contentFit="contain"
          cachePolicy="memory-disk"
          onLoad={() => setLoaded(true)}
          onError={() => setBroken(true)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.white },
  toolbar: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, gap: 10, borderBottomWidth: 1, borderBottomColor: Colors.gold },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  back: { width: 44, height: 44, marginLeft: -12, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 26, lineHeight: 32, fontFamily: Fonts.heading, color: Colors.mocha },
  searchBox: {
    minHeight: Layout.minTapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    backgroundColor: Colors.cream,
  },
  searchInput: { flex: 1, minWidth: 0, minHeight: Layout.minTapTarget, fontSize: 16, color: Colors.espresso },
  clear: { padding: 4 },
  filters: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  category: { flex: 1, maxWidth: 420 },
  review: {
    minHeight: Layout.minTapTarget,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
    justifyContent: 'center',
  },
  reviewOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  reviewText: { fontSize: 15, fontWeight: '600', color: Colors.mocha },
  reviewTextOn: { color: Colors.white },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.cream,
  },
  rowOn: { backgroundColor: Colors.cream },
  pick: { flex: 1, minWidth: 0, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingVertical: 8 },
  owned: { opacity: 0.55 },
  thumb: { width: 44, height: 44, borderRadius: 8 },
  thumbLoaded: { backgroundColor: Colors.white },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowName: { fontSize: 15, fontWeight: '600', color: Colors.espresso },
  rowNote: { fontSize: 13, color: Colors.grey },
  priceBox: {
    width: 104,
    minHeight: Layout.minTapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.terracotta,
    backgroundColor: Colors.white,
  },
  priceSymbol: { fontSize: 16, fontWeight: '600', color: Colors.grey },
  priceInput: { flex: 1, minWidth: 0, minHeight: 46, fontSize: 16, fontWeight: '700', color: Colors.ink },
  empty: { padding: 24, gap: 12, alignItems: 'center' },
  footer: { zIndex: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, gap: 8, alignItems: 'center' },
  note: {
    alignSelf: 'stretch',
    maxWidth: 560,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
  },
  noteText: { flex: 1, fontSize: 14, fontWeight: '600', color: Colors.mocha },
  noteBad: { color: Colors.danger },
  photoLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
  },
  photoText: { fontSize: 13, color: Colors.mocha },
  add: {
    minHeight: 52,
    minWidth: 220,
    paddingHorizontal: 28,
    borderRadius: 999,
    backgroundColor: Colors.terracotta,
    alignItems: 'center',
    justifyContent: 'center',
    ...{ elevation: 6, shadowColor: '#1c1917', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  },
  addOff: { opacity: 0.7 },
  addText: { color: Colors.white, fontSize: 16, fontWeight: '700' },
});
