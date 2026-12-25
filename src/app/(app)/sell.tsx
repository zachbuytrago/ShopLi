import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  Vibration,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarcodeScanner } from '@/components/barcode-scanner';
import { BottomSheet } from '@/components/bottom-sheet';
import { CategoryIcon } from '@/components/category-icon';
import { CategoryBar } from '@/components/category-picker';
import { KeyboardScroll, KeyboardView } from '@/components/keyboard';
import { OrderCard, type OrderItem } from '@/components/order-card';
import { PaymentTiles } from '@/components/payment-tiles';
import { ProductThumb } from '@/components/product-photo';
import { Button, Card, ErrorText, Field, Heading, Muted } from '@/components/ui';
import { Colors, Fonts, Layout } from '@/constants/theme';
import { useAuth, useCountStock } from '@/lib/auth';
import { barcodeVariants } from '@/lib/barcode';
import { useCart } from '@/lib/cart';
import { useCatalog } from '@/lib/catalog';
import { loadList, saveList } from '@/lib/catalog-cache';
import { currencySymbol, money, moneyShort, parseMoney, parseQuantity, round3, timeAgo, unitSuffix } from '@/lib/format';
import { PAYMENT_LABEL, previewTotals, type PaymentMethod } from '@/lib/pricing';
import { stockState } from '@/lib/product';
import { readOrder } from '@/lib/spoken-order';
import { fetchSales } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import type { ProductRow } from '@/lib/types';
import { isUnclear, newClientRef, useSalesSync } from '@/lib/sync-sales';

type Customer = { id: string; name: string; phone: string | null; credit_balance: number };
type CheckoutResult = { sale_id: string };

const NO_CATEGORY = 'No category';
const BEST_COUNT = 12;
const TILE_GAP = 8;
const MEDIA_HEIGHT = 84;

// The time in ms. Kept outside the component because event handlers may read the clock but rendering may not.
const clockMs = () => Date.now();

/** How long to wait for the server before a phone keeps the sale for later. Safe, because a sale has one reference. */
const ANSWER_WITHIN_MS = 10_000;
const noAnswer = { data: null, error: null, status: 0 };
const giveUp = () => new Promise<typeof noAnswer>((resolve) => setTimeout(() => resolve(noAnswer), ANSWER_WITHIN_MS));

/** Room at the bottom of the screen for the collapsed cart bar, so nothing hides behind it. */
const CART_BAR_SPACE = 88;
const SIDE_PANEL_WIDTH = 380;

/** The next amounts a customer can hand over for this total, using ordinary bills (20, 50, 100, 200, 500, 1000). */
function quickCash(total: number): number[] {
  const amounts = new Set<number>();
  for (const bill of [20, 50, 100, 200, 500, 1000]) {
    const amount = Math.ceil(total / bill - 1e-9) * bill;
    if (amount > total + 1e-9) amounts.add(amount);
  }
  return [...amounts].sort((a, b) => a - b).slice(0, 3);
}

// The counter: scan or search to fill the cart, pick how they pay, charge. The database does the real checkout.
export default function SellScreen() {
  const router = useRouter();
  const { active, session } = useAuth();
  const counting = useCountStock();
  /** The most of a product one sale can hold: what is in stock, or no limit when stock is not counted. */
  const maxQty = (product: ProductRow) => (counting ? product.stock : Infinity);
  const catalog = useCatalog();
  const cart = useCart();
  const sync = useSalesSync();

  const [scanning, setScanning] = useState(false);
  const [bar, setBar] = useState<{ text: string; undo?: () => void } | null>(null);
  const [peekId, setPeekId] = useState<string | null>(null);
  const [gridWidth, setGridWidth] = useState(0);
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  // Wide browser windows get the dashboard layout: tiles on the left, the cart as a panel on the right.
  const wide = Platform.OS === 'web' && windowWidth >= 900;
  const barTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hit, setHit] = useState<{ text: string; ok: boolean } | null>(null);
  const [flashOpacity] = useState(() => new Animated.Value(0));
  const [totalScale] = useState(() => new Animated.Value(1)); // the cart bar total's little bump
  const hitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [search, setSearch] = useState('');
  const [discountText, setDiscountText] = useState('');
  const [discountOpen, setDiscountOpen] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [tenderedText, setTenderedText] = useState('');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState<string | null>(null); // the waiting sale asked about before it is discarded
  // The reference of the sale being rung up. It stays the same until that sale is finished, so a second tap
  // on Charge can never record it twice. `sent` is the sale we got no clear answer about.
  const saleRef = useRef<string | null>(null);
  const unclear = useRef<{ sent: string } | null>(null);
  const lastScan = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  // An emptied cart (Clear, or the last item taken out) is a new customer: nothing typed for the last one may stay.
  const cartEmpty = cart.lines.length === 0;
  const [wasEmpty, setWasEmpty] = useState(cartEmpty);
  if (cartEmpty !== wasEmpty) {
    setWasEmpty(cartEmpty);
    if (cartEmpty) resetPayment();
  }

  const storeId = active?.store.id;
  const store = active?.store;
  const isCashier = active?.role === 'cashier';
  const utangAllowed = !isCashier || !!store?.allow_cashier_utang;

  useEffect(() => {
    if (method !== 'utang' || !storeId) return;
    let cancelled = false;
    let fresh = false;
    // The list saved on this phone first, so utang works without a signal, then the live one.
    loadList<Customer>('customers', storeId).then((saved) => {
      if (!cancelled && !fresh && saved.length > 0) setCustomers(saved);
    });
    supabase
      .from('customers')
      .select('id, name, phone, credit_balance')
      .eq('store_id', storeId)
      .order('name')
      .then(({ data }) => {
        if (!data) return; // no signal: keep the saved list
        fresh = true;
        if (!cancelled) setCustomers(data);
        saveList('customers', storeId, data);
      });
    return () => {
      cancelled = true;
    };
  }, [method, storeId]);

  const lines = useMemo(
    () =>
      cart.lines.flatMap((line) => {
        const product = catalog.byId(line.productId);
        return product ? [{ product, qty: line.qty, price: product.selling_price }] : [];
      }),
    [cart.lines, catalog],
  );

  const discountValue = discountText.trim() === '' ? 0 : parseMoney(discountText);
  const totals = previewTotals(lines, discountValue ?? 0, store?.tax_rate ?? 0);
  const currency = store?.currency ?? 'PHP';
  const tendered = parseMoney(tenderedText);
  const change = method === 'cash' && tendered !== null ? tendered - totals.total : null;

  // The cart sheet (the cart, discount, payment and the Charge button) opens from the bar at the bottom.
  const [sheetOpen, setSheetOpen] = useState(false);

  // How often each product sold in the last 30 days (of the sales you can see), to put best sellers first
  const [sold, setSold] = useState<Map<string, number>>(new Map());
  const [category, setCategory] = useState<string | null>(null); // null = All categories
  const [bestChoice, setBestChoice] = useState<boolean | null>(null); // null = on once something has sold
  useEffect(() => {
    if (!storeId) return;
    let cancelled = false;
    fetchSales(storeId, new Date(Date.now() - 30 * 86_400_000).toISOString())
      .then((sales) => {
        if (cancelled) return;
        const counts = new Map<string, number>();
        for (const sale of sales) {
          for (const item of sale.sale_items) counts.set(item.product_id, (counts.get(item.product_id) ?? 0) + item.quantity);
        }
        setSold(counts);
      })
      .catch(() => {}); // offline: buttons still show, in A to Z order
    return () => {
      cancelled = true;
    };
  }, [storeId]);

  // Quick buttons: every product with no barcode (softdrinks in glass bottles, eggs, ice, loose items),
  // grouped by category (A to Z, "No category" last), best sellers first inside each group.
  const quickGroups = useMemo(() => {
    const groups = new Map<string, typeof catalog.products>();
    for (const product of catalog.products) {
      if (product.barcode) continue;
      const name = catalog.categoryName(product.category_id) ?? NO_CATEGORY;
      groups.set(name, [...(groups.get(name) ?? []), product]);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => (a === NO_CATEGORY ? 1 : b === NO_CATEGORY ? -1 : a.localeCompare(b)))
      .map(([name, items]) => ({
        name,
        items: items.sort((a, b) => (sold.get(b.id) ?? 0) - (sold.get(a.id) ?? 0) || a.name.localeCompare(b.name)),
      }));
  }, [catalog, sold]);
  // Best sellers: the top sellers of the last 30 days. The pill is hidden until something has sold.
  const bestSellers = useMemo(() => {
    const all = quickGroups.flatMap((g) => g.items).filter((p) => (sold.get(p.id) ?? 0) > 0);
    return all.sort((a, b) => (sold.get(b.id) ?? 0) - (sold.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  }, [quickGroups, sold]);
  const hasBest = bestSellers.length > 0;
  const bestOn = hasBest && (bestChoice ?? true);
  // A category that no longer exists (renamed or emptied) falls back to All categories.
  const pickedCategory = category && quickGroups.some((g) => g.name === category) ? category : null;
  const pickerCategories = quickGroups.map((g) => ({ key: g.name, name: g.name, count: g.items.length }));
  const totalTiles = quickGroups.reduce((sum, g) => sum + g.items.length, 0);
  const tileProducts = useMemo(() => {
    const inCategory = pickedCategory ? (quickGroups.find((g) => g.name === pickedCategory)?.items ?? []) : quickGroups.flatMap((g) => g.items);
    if (!bestOn) return inCategory;
    return bestSellers.filter((p) => inCategory.includes(p)).slice(0, BEST_COUNT);
  }, [quickGroups, bestSellers, pickedCategory, bestOn]);
  const tileColumns = Math.max(3, Math.floor((gridWidth + TILE_GAP) / (150 + TILE_GAP)));
  const tileWidth = gridWidth > 0 ? Math.floor((gridWidth - TILE_GAP * (tileColumns - 1)) / tileColumns) : 0;

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 2) return [];
    return catalog.products
      .filter((p) => p.name.toLowerCase().includes(q) || (p.barcode ?? '').includes(q))
      .slice(0, 8);
  }, [search, catalog.products]);
  // "usa ka rebisco ug duha ka kopiko", said with the keyboard's mic or typed; null for an ordinary search
  const order = useMemo(() => readOrder(search, catalog.products, sold), [search, catalog.products, sold]);

  if (!active || !store || !storeId) return null;

  /** A short message pinned to the bottom of the screen. With `undo` it shows an Undo button for a few seconds. */
  function showBar(text: string, undo?: () => void) {
    setBar({ text, undo });
    if (barTimer.current) clearTimeout(barTimer.current);
    barTimer.current = setTimeout(() => setBar(null), undo ? 4500 : 2500);
  }
  const flash = showBar;

  /** What the cashier sees and feels on a scan: a green (added) or amber (not added) flash over the
   *  camera, a banner with the item and how many are now in the cart, and a short or double buzz. */
  function signal(text: string, ok: boolean) {
    setHit({ text, ok });
    if (hitTimer.current) clearTimeout(hitTimer.current);
    hitTimer.current = setTimeout(() => setHit(null), 1600);
    flashOpacity.setValue(0.55);
    Animated.timing(flashOpacity, { toValue: 0, duration: 450, useNativeDriver: true }).start();
    if (Platform.OS !== 'web') Vibration.vibrate(ok ? 60 : [0, 80, 80, 80]);
  }

  /** A quick bump on the cart bar total, so the cashier sees an item register without reading. */
  function bumpTotal() {
    totalScale.setValue(1);
    Animated.sequence([
      Animated.timing(totalScale, { toValue: 1.14, duration: 90, useNativeDriver: true }),
      Animated.spring(totalScale, { toValue: 1, speed: 24, bounciness: 8, useNativeDriver: true }),
    ]).start();
  }

  function addProduct(productId: string, fromScanner = false) {
    const product = catalog.byId(productId);
    if (!product) return;
    const warn = (text: string) => (fromScanner ? signal(text, false) : showBar(text));
    if (maxQty(product) <= 0) return warn(`${product.name} is out of stock`);
    const before = cart.lines.find((line) => line.productId === product.id)?.qty ?? 0;
    const result = cart.add(product.id, maxQty(product));
    if (result !== 'added') return warn(`Only ${product.stock}${unitSuffix(product.unit)} of ${product.name} in stock`);
    const text = `${product.name} · ${round3(before + 1)}${unitSuffix(product.unit)} in cart`;
    bumpTotal();
    if (fromScanner) return signal(`✓ ${text}`, true);
    showBar(`Added ${text}`, () => (before === 0 ? cart.remove(product.id) : cart.setQty(product.id, before)));
  }

  /** Everything from one sentence at once, with one Undo for all of it. */
  function addOrder(items: OrderItem[]) {
    const before = new Map(cart.lines.map((line) => [line.productId, line.qty]));
    for (const { product, qty } of items) cart.add(product.id, maxQty(product), qty);
    setSearch('');
    bumpTotal();
    const [first] = items;
    const text = items.length === 1 ? `${first.qty}${unitSuffix(first.product.unit)} × ${first.product.name}` : `${items.length} products`;
    showBar(`Added ${text}`, () => {
      for (const { product } of items) {
        const had = before.get(product.id);
        if (had === undefined) cart.remove(product.id);
        else cart.setQty(product.id, had);
      }
    });
  }

  /** Takes one off a tile that is in the cart (a weight item comes out whole). */
  function takeOne(productId: string) {
    const product = catalog.byId(productId);
    const qty = cart.lines.find((line) => line.productId === productId)?.qty ?? 0;
    if (!product) return;
    if (product.unit === 'pc' && qty > 1) cart.setQty(productId, qty - 1);
    else cart.remove(productId);
  }

  /** Enter key, which is also how a USB barcode scanner ends a scan: a barcode adds that product. */
  function submitSearch() {
    const code = search.trim();
    if (!code) return;
    for (const variant of barcodeVariants(code)) {
      const product = catalog.byBarcode(variant);
      if (product) {
        addProduct(product.id);
        return setSearch('');
      }
    }
    if (order) return showBar('Check the list, then tap Add to cart.');
    if (matches.length === 1) {
      addProduct(matches[0].id);
      return setSearch('');
    }
    showBar(matches.length > 1 ? 'Tap one of the matches below.' : `No product matches “${code}”.`);
  }

  function onScan(raw: string) {
    const code = raw.trim();
    const now = clockMs();
    // The camera reports a barcode many times a second while it is in view. Count it once, and only
    // count the same barcode again after it has been out of view for a moment (or use the + button).
    const repeat = code === lastScan.current.code && now - lastScan.current.at < 1200;
    lastScan.current = { code, at: now };
    if (repeat) return;
    for (const variant of barcodeVariants(code)) {
      const product = catalog.byBarcode(variant);
      if (product) return addProduct(product.id, true);
    }
    signal(`No product with barcode ${code}`, false);
  }

  /** Checks the sale can go through before anything is sent. Shows the problem and returns false if not. */
  function validate(): boolean {
    const fail = (message: string) => {
      setError(message);
      return false;
    };
    if (lines.length === 0) return fail('Add something to sell first.');
    if (discountValue === null) return fail('Enter the discount like 5 or 5.50.');
    if (method === 'cash' && (tendered === null || tendered < totals.total)) {
      return fail('Enter the cash received. It must cover the total.');
    }
    if (method === 'utang' && !customerId) return fail('Choose who is buying on utang.');
    return true;
  }

  async function charge() {
    setError(null);
    if (!validate()) return;
    const soldAt = new Date(clockMs()).toISOString();
    const items = lines.map((line) => ({ product_id: line.product.id, quantity: line.qty, unit_price: line.price }));
    const discount = discountValue ?? 0;
    const paid = method === 'cash' ? (tendered ?? 0) : totals.total;
    const buyer = method === 'utang' ? customerId : null;
    const thisSale = JSON.stringify([items.map((item) => [item.product_id, item.quantity]), discount, method, buyer]);
    setBusy(true);

    // The last tap got no clear answer: find out what happened to it before sending anything.
    if (unclear.current && saleRef.current) {
      const { data: earlier, error: checkError } = await supabase
        .from('sales')
        .select('id')
        .eq('store_id', storeId!)
        .eq('client_ref', saleRef.current)
        .maybeSingle();
      if (checkError) {
        setBusy(false);
        return setError('Still no connection, so ShopLi cannot check the last sale. Try again in a moment.');
      }
      const same = unclear.current.sent === thisSale;
      unclear.current = null;
      if (earlier) {
        setBusy(false);
        saleRef.current = null;
        catalog.sync(); // the stock that sale took
        if (!same) {
          return setError(
            'The sale before this one did go through, and the cart has changed since. See it in Receipts, then take out anything already paid before you charge.',
          );
        }
        resetSale();
        router.navigate({ pathname: '/receipt', params: { id: earlier.id } });
        return flash('That sale had already gone through. It was not charged twice.');
      }
    }

    const clientRef = (saleRef.current ??= newClientRef());
    // Opened without a signal and not signed in again yet: straight to the waiting list.
    const send = async () =>
      supabase.rpc('checkout', {
        p_store_id: storeId!,
        p_items: items,
        p_discount: discount,
        p_payment_method: method,
        p_amount_tendered: paid,
        p_customer_id: buyer ?? undefined,
        p_client_ref: clientRef,
      });
    const {
      data,
      error: rpcError,
      status,
    } = !session ? noAnswer : sync.available ? await Promise.race([send(), giveUp()]) : await send();
    if (data) {
      setBusy(false);
      finishSale();
      router.navigate({ pathname: '/receipt', params: { id: (data as unknown as CheckoutResult).sale_id } });
      return;
    }
    if (rpcError && !isUnclear(status)) {
      setBusy(false);
      return setError(rpcError.message || 'The sale did not go through. Nothing was charged.');
    }
    if (!sync.available) {
      setBusy(false);
      unclear.current = { sent: thisSale };
      return setError(
        'No answer from the server, so this sale may or may not be saved. Tap Charge again when you are online: ShopLi checks first and never records it twice.',
      );
    }
    // Phone: keep the sale and upload it later under the same reference, in case it did arrive.
    try {
      await sync.enqueue({
        clientRef,
        storeId: storeId!,
        createdAt: soldAt,
        items,
        discount,
        method,
        tendered: paid,
        customerId: buyer,
        total: totals.total,
        itemCount,
      });
    } catch {
      setBusy(false);
      return setError('The sale could not be saved on this phone. Write it down and try again.');
    }
    setBusy(false);
    finishSale();
    flash('No signal. The sale is saved on this phone and will upload by itself.');
  }

  /** After a sale (sent or saved for later): show the new stock at once, and start a fresh cart. */
  function finishSale() {
    // Realtime confirms the stock a moment later (do not touch modified_at)
    if (counting) {
      for (const line of lines) catalog.applyLocal({ ...line.product, stock: round3(line.product.stock - line.qty) });
    }
    resetSale();
  }

  /** Empties the counter for the next customer. */
  function resetSale() {
    saleRef.current = null;
    unclear.current = null;
    cart.clear();
    setSheetOpen(false);
    resetPayment();
  }

  /** Forgets the discount, the cash received and who is paying how. */
  function resetPayment() {
    setDiscountText('');
    setDiscountOpen(false);
    setTenderedText('');
    setCustomerId(null);
    setCustomerSearch('');
    setMethod('cash');
    setError(null);
  }

  /** The Clear button. Undo brings back the items and everything typed for them. saleRef and unclear stay as they
   *  are: they are what stops a sale we got no answer about from being recorded twice. */
  function clearCart() {
    const before = cart.lines;
    cart.clear();
    setSheetOpen(false);
    showBar('Cart cleared', () => {
      cart.restore(before);
      setDiscountText(discountText);
      setDiscountOpen(discountOpen);
      setTenderedText(tenderedText);
      setCustomerId(customerId);
      setMethod(method);
    });
  }

  function openSheet() {
    setError(null);
    setSheetOpen(true);
  }

  const peek = peekId ? (catalog.byId(peekId) ?? null) : null;
  const itemCount = round3(lines.reduce((sum, line) => sum + line.qty, 0));

  const visibleCustomers = customers.filter((c) =>
    c.name.toLowerCase().includes(customerSearch.trim().toLowerCase()),
  );

  // The cart: a bottom sheet on a phone, a panel beside the tiles on a wide browser window.
  const cartContent = (
    <>
            {!wide ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close the cart"
              onPress={() => setSheetOpen(false)}
              style={styles.grabber}>
              <View style={styles.grabberBar} />
            </Pressable>
            ) : null}
            <View style={styles.sheetHead}>
              <Text accessibilityRole="header" style={styles.sheetTitle}>
                Cart <Text style={styles.sheetCount}>{itemCount} item{itemCount === 1 ? '' : 's'}</Text>
              </Text>
              {lines.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={clearCart}
                  style={styles.sheetClear}>
                  <Text style={styles.sheetClearText}>Clear</Text>
                </Pressable>
              ) : null}
              {!wide ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close the cart"
                onPress={() => setSheetOpen(false)}
                style={styles.sheetClose}>
                <Ionicons name="chevron-down" size={24} color={Colors.espresso} />
              </Pressable>
              ) : null}
            </View>

            {/* One scrolling area (items, discount, payment). Only the Total and Charge stay pinned below. */}
            <KeyboardScroll style={styles.sheetScroll} contentContainerStyle={styles.sheetBody}>
              {lines.length === 0 ? <Muted>The cart is empty. Tap a tile or scan to add items.</Muted> : null}
              {lines.map(({ product, qty, price }) => (
                <View key={product.id} style={styles.cartLine}>
                  <ProductThumb path={product.image_path} size={44} categoryName={catalog.categoryName(product.category_id)} />
                  <View style={styles.cartLineBody}>
                    <View style={styles.cartLineTop}>
                      <Text style={styles.lineName}>
                        {product.name}
                      </Text>
                      <Text style={styles.lineTotal}>{money(Math.round(price * qty * 100) / 100, currency)}</Text>
                    </View>
                    <View style={styles.cartLineBottom}>
                      <Text style={styles.matchMeta}>
                        {moneyShort(price, currency)} {product.unit === 'pc' ? 'each' : `per ${product.unit}`}
                      </Text>
                      {product.unit === 'pc' ? (
                        <View style={styles.stepper}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={qty <= 1 ? `Remove ${product.name}` : `One less ${product.name}`}
                            onPress={() => (qty <= 1 ? cart.remove(product.id) : cart.setQty(product.id, qty - 1))}
                            style={[styles.stepBtn, qty <= 1 && styles.stepBtnRemove]}>
                            {qty <= 1 ? (
                              <Ionicons name="trash-outline" size={20} color={Colors.danger} />
                            ) : (
                              <Ionicons name="remove" size={22} color={Colors.mocha} />
                            )}
                          </Pressable>
                          <Text style={styles.qty}>{qty}</Text>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`One more ${product.name}`}
                            onPress={() => {
                              if (cart.add(product.id, maxQty(product)) === 'at-limit') setError(`Only ${product.stock} ${product.name} in stock.`);
                            }}
                            style={styles.stepBtn}>
                            <Ionicons name="add" size={22} color={Colors.mocha} />
                          </Pressable>
                        </View>
                      ) : (
                        <View style={styles.stepper}>
                          <WeightQty
                            name={product.name}
                            qty={qty}
                            unit={product.unit}
                            max={maxQty(product)}
                            onChange={(next) => cart.setQty(product.id, next)}
                          />
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Remove ${product.name}`}
                            onPress={() => cart.remove(product.id)}
                            style={[styles.stepBtn, styles.stepBtnRemove]}>
                            <Ionicons name="trash-outline" size={20} color={Colors.danger} />
                          </Pressable>
                        </View>
                      )}
                    </View>
                  </View>
                </View>
              ))}
              {lines.length > 0 ? (
                <>
                  <View style={styles.divider} />
                  {discountOpen || discountText !== '' ? (
                    <Field
                      label="Discount"
                      value={discountText}
                      onChangeText={setDiscountText}
                      keyboardType="decimal-pad"
                      placeholder="0"
                      prefix={currencySymbol(currency)}
                    />
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setDiscountOpen(true)}
                      style={styles.addDiscount}>
                      <Text style={styles.addDiscountText}>+ Add discount</Text>
                    </Pressable>
                  )}

                  <Text style={styles.sheetLabel}>Payment</Text>
                  <PaymentTiles method={method} onChange={setMethod} utangAllowed={utangAllowed} />
                  {method === 'ewallet' ? <Muted>GCash, Maya, or QR Ph</Muted> : null}
                  {!utangAllowed ? <Muted>Utang is turned off for cashiers. Ask the owner to allow it in More.</Muted> : null}

              {method === 'cash' ? (
                <>
                  <Field
                    label="Cash received"
                    value={tenderedText}
                    onChangeText={setTenderedText}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    prefix={currencySymbol(currency)}
                  />
                  <View style={styles.chips}>
                    {[totals.total, ...quickCash(totals.total)].map((amount, i) => (
                        <Pressable
                          key={`${amount}-${i}`}
                          accessibilityRole="button"
                          onPress={() => setTenderedText(String(amount))}
                          style={styles.chip}>
                          <Text style={styles.chipText}>{i === 0 ? 'Exact' : moneyShort(amount, currency)}</Text>
                        </Pressable>
                      ))}
                  </View>
                </>
              ) : null}

              {method === 'utang' && utangAllowed ? (
                <>
                  <Field
                    label="Who is buying on utang?"
                    value={customerSearch}
                    onChangeText={setCustomerSearch}
                    placeholder="Search customers"
                  />
                  {customers.length === 0 ? <Muted>No customers yet. Add them in More, then Customers and utang.</Muted> : null}
                  {visibleCustomers.slice(0, 6).map((c) => (
                    <Pressable
                      key={c.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: customerId === c.id }}
                      onPress={() => setCustomerId(c.id)}
                      style={[styles.match, customerId === c.id && styles.chipOn]}>
                      <Text style={[styles.matchName, customerId === c.id && styles.chipTextOn]}>{c.name}</Text>
                      <Text style={[styles.matchMeta, customerId === c.id && styles.chipTextOn]}>
                        Owes {money(c.credit_balance, currency)}
                      </Text>
                    </Pressable>
                  ))}
                </>
              ) : null}

                  {totals.discount > 0 || totals.tax > 0 ? (
                    <View style={styles.totals}>
                      <Row label="Subtotal" value={money(totals.subtotal, currency)} />
                      {totals.discount > 0 ? <Row label="Discount" value={`− ${money(totals.discount, currency)}`} /> : null}
                      {totals.tax > 0 ? <Row label={`Tax (${store.tax_rate}%)`} value={money(totals.tax, currency)} /> : null}
                      <DashedLine />
                      <Row label="Total" value={money(totals.total, currency)} big />
                    </View>
                  ) : null}
                </>
              ) : null}
            </KeyboardScroll>

            {lines.length > 0 ? (
              <View style={styles.sheetFooter}>
                <ErrorText message={error} />
                <View style={styles.footerRow}>
                  <View style={styles.footerTotal}>
                    <Text style={styles.footerLabel}>Total</Text>
                    <Text style={styles.footerAmount}>{money(totals.total, currency)}</Text>
                    {method === 'cash' && change !== null ? (
                      <Text style={[styles.footerChange, change < 0 && styles.footerShort]}>
                        {change >= 0 ? 'Change' : 'Short by'} {money(Math.abs(Math.round(change * 100) / 100), currency)}
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.footerButton}>
                    <Button title="Charge" onPress={charge} loading={busy} />
                  </View>
                </View>
              </View>
            ) : null}
    </>
  );

  return (
    <KeyboardView style={[styles.page, wide && styles.pageWide]}>
      <KeyboardScroll
        coveredBelow={!wide && lines.length > 0 ? CART_BAR_SPACE : 0}
        style={styles.mainScroll}
        contentContainerStyle={[styles.content, !wide && lines.length > 0 && { paddingBottom: CART_BAR_SPACE + 40 }]}>
        <Text accessibilityRole="header" style={styles.title}>
          Sell
        </Text>

        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={20} color={Colors.grey} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              onSubmitEditing={submitSearch}
              submitBehavior="submit"
              returnKeyType="search"
              placeholder="Search or scan a barcode"
              placeholderTextColor={Colors.placeholder}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus={Platform.OS === 'web'}
              accessibilityLabel="Search products or scan a barcode"
              style={styles.searchInput}
            />
            {search ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setSearch('')} style={styles.clearBtn}>
                <Ionicons name="close-circle" size={20} color={Colors.placeholder} />
              </Pressable>
            ) : null}
          </View>
          {Platform.OS !== 'web' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={scanning ? 'Hide the scanner' : 'Scan items with the camera'}
              accessibilityState={{ selected: scanning }}
              onPress={() => setScanning((on) => !on)}
              style={[styles.scanBtn, scanning && styles.scanBtnOn]}>
              <Ionicons name="barcode-outline" size={24} color={scanning ? Colors.highlight : Colors.bar} />
            </Pressable>
          ) : null}
        </View>

        {Platform.OS !== 'web' && scanning ? (
          <View>
            <BarcodeScanner onScan={onScan} height={200} />
            <Animated.View
              pointerEvents="none"
              style={[styles.flash, { opacity: flashOpacity, backgroundColor: hit?.ok === false ? Colors.amber : '#3a9d5d' }]}
            />
            {hit ? (
              <View pointerEvents="none" style={[styles.hit, hit.ok ? styles.hitOk : styles.hitWarn]}>
                <Text style={styles.hitText} numberOfLines={2}>
                  {hit.text}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {order ? (
          <OrderCard
            key={search.trim()}
            lines={order}
            products={catalog.products}
            currency={currency}
            roomFor={(product) => round3(maxQty(product) - (cart.lines.find((line) => line.productId === product.id)?.qty ?? 0))}
            onAdd={addOrder}
          />
        ) : matches.length > 0 ? (
          <View style={styles.results}>
            {matches.map((product) => (
              <Pressable
                key={product.id}
                accessibilityRole="button"
                accessibilityHint="Hold to check the price without adding"
                onPress={() => {
                  addProduct(product.id);
                  setSearch('');
                }}
                onLongPress={() => setPeekId(product.id)}
                style={styles.resultRow}>
                <CategoryIcon name={catalog.categoryName(product.category_id)} size={40} />
                <View style={styles.resultText}>
                  <Text style={styles.matchName}>
                    {product.name}
                  </Text>
                  <Text style={styles.matchMeta}>
                    {counting
                      ? `${product.stock}${unitSuffix(product.unit)} left`
                      : (catalog.categoryName(product.category_id) ?? 'No category')}
                  </Text>
                </View>
                <Text style={styles.resultPrice}>
                  {moneyShort(product.selling_price, currency)}
                  {product.unit === 'pc' ? '' : `/${product.unit}`}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : search.trim().length >= 2 ? (
          <Muted>No product matches. Press Enter to try it as a barcode.</Muted>
        ) : null}

        {sync.pending.length > 0 ? (
          <Card style={styles.pendingCard}>
            <Heading>Waiting to upload ({sync.pending.length})</Heading>
            {sync.pending.map((sale) => (
              <View key={sale.clientRef} style={styles.gap}>
                <Text style={styles.matchName}>
                  {money(sale.total, currency)} · {sale.itemCount} item{sale.itemCount === 1 ? '' : 's'} · {PAYMENT_LABEL[sale.method]} ·{' '}
                  {timeAgo(sale.createdAt)}
                </Text>
                {sale.status === 'failed' && discarding === sale.clientRef ? (
                  <>
                    <Text style={styles.pendingError}>Could not be recorded: {sale.error}</Text>
                    {/* As tall as the button it replaces, so a quick second tap lands on Keep, never on discard */}
                    <View style={styles.discardAsk}>
                      <Text style={styles.matchName}>Discard this {money(sale.total, currency)} sale? This cannot be undone.</Text>
                    </View>
                    <Button title="Keep the sale" variant="secondary" onPress={() => setDiscarding(null)} />
                    <Button
                      title="Yes, discard it"
                      onPress={() => {
                        setDiscarding(null);
                        sync.discard(sale.clientRef);
                      }}
                    />
                  </>
                ) : sale.status === 'failed' ? (
                  <>
                    <Text style={styles.pendingError}>Could not be recorded: {sale.error}</Text>
                    <Button title="Try again" variant="secondary" onPress={() => sync.retry(sale.clientRef)} />
                    <Button title="Discard this sale" variant="secondary" onPress={() => setDiscarding(sale.clientRef)} />
                  </>
                ) : (
                  <Muted>Sends by itself when there is signal.</Muted>
                )}
              </View>
            ))}
            {sync.pending.some((sale) => sale.status === 'pending') ? (
              <Button title="Upload now" variant="secondary" onPress={sync.flush} loading={sync.syncing} />
            ) : null}
          </Card>
        ) : null}

        {totalTiles > 0 ? (
          <View style={styles.gap}>
            <CategoryBar
              categories={pickerCategories}
              totalCount={totalTiles}
              selected={pickedCategory}
              onSelect={setCategory}
              showBest={hasBest}
              bestOn={bestOn}
              onToggleBest={() => setBestChoice(!bestOn)}
              wide={wide}
            />
            <Text style={styles.hint}>Tap to add. Hold a tile to check its price. Or say or type “2 kopiko 1 rebisco” in the search box.</Text>
            <View style={styles.tiles} onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}>
              {tileWidth > 0
                ? tileProducts.map((product) => {
                    const inCart = cart.lines.find((line) => line.productId === product.id)?.qty ?? 0;
                    const out = maxQty(product) <= 0;
                    return (
                      <ScaleTile
                        key={product.id}
                        accessibilityRole="button"
                        accessibilityLabel={`Add ${product.name}${inCart ? `, ${inCart} in cart` : ''}`}
                        accessibilityHint="Hold to check the price without adding"
                        disabled={out}
                        onPress={() => addProduct(product.id)}
                        onLongPress={() => setPeekId(product.id)}
                        delayLongPress={350}
                        frameStyle={[styles.tile, { width: tileWidth }, inCart > 0 && styles.tileOn, out && styles.tileOut]}>
                        <View style={styles.tileMedia}>
                          {product.image_path ? (
                            <ProductThumb path={product.image_path} size={tileWidth} />
                          ) : (
                            <CategoryIcon name={catalog.categoryName(product.category_id)} size={48} />
                          )}
                          {inCart > 0 ? (
                            <View style={styles.tileBadge}>
                              <Text style={styles.tileBadgeText}>{inCart}</Text>
                            </View>
                          ) : null}
                          {inCart > 0 ? (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Take one ${product.name} out of the cart`}
                              onPress={() => takeOne(product.id)}
                              style={styles.tileMinus}>
                              <View style={styles.tileMinusCircle}>
                                <Ionicons name="remove" size={22} color={Colors.espresso} />
                              </View>
                            </Pressable>
                          ) : null}
                        </View>
                        <View style={styles.tileText}>
                          {/* never cut: the size is at the end of the name, and it is what tells two products apart */}
                          <Text style={styles.tileName}>
                            {product.name}
                          </Text>
                          <Text style={[styles.tilePrice, out && styles.tileOutText]}>
                            {out
                              ? 'Out of stock'
                              : `${moneyShort(product.selling_price, currency)}${product.unit === 'pc' ? '' : `/${product.unit}`}`}
                          </Text>
                        </View>
                      </ScaleTile>
                    );
                  })
                : null}
            </View>
            {tileProducts.length === 0 ? (
              <Muted>{bestOn ? 'No best sellers in this category yet. Turn off Best sellers to see everything.' : 'Nothing in this category.'}</Muted>
            ) : null}
          </View>
        ) : catalog.products.length > 0 ? (
          <Muted>Products without a barcode appear here as tiles. Search or scan to sell the rest.</Muted>
        ) : catalog.syncing ? (
          <View style={styles.loading} accessibilityLiveRegion="polite">
            <ActivityIndicator color={Colors.terracotta} />
            <Muted>Loading products…</Muted>
          </View>
        ) : catalog.error ? (
          <View style={styles.gap}>
            <Muted>The products could not be loaded. Check your connection, then try again.</Muted>
            <Button title="Try again" variant="secondary" onPress={catalog.sync} />
          </View>
        ) : (
          <View style={styles.gap}>
            <Muted>{isCashier ? 'No products yet. Ask the owner to add some.' : 'No products yet. Add your first one to start selling.'}</Muted>
            {isCashier ? null : <Button title="Add product" onPress={() => router.navigate('/product-form')} />}
          </View>
        )}

      </KeyboardScroll>

      {wide ? (
        <View style={styles.sidePanel}>{cartContent}</View>
      ) : (
        <>
      {lines.length > 0 ? (
        <View pointerEvents="box-none" style={styles.cartBarWrap}>
          <View style={styles.cartBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open the cart: ${itemCount} item${itemCount === 1 ? '' : 's'}, total ${money(totals.total, currency)}`}
              onPress={openSheet}
              style={styles.cartBarInfo}>
              {bar ? (
                <View style={styles.cartBarNote}>
                  <Text style={styles.cartBarNoteText} numberOfLines={1}>
                    {bar.text}
                  </Text>
                  {bar.undo ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Undo"
                      onPress={() => {
                        bar.undo?.();
                        setBar(null);
                      }}
                      style={styles.cartBarUndoTap}>
                      <Text style={styles.cartBarUndo}>Undo</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : (
                <Text style={styles.cartBarCount}>
                  {itemCount} item{itemCount === 1 ? '' : 's'} · tap to review
                </Text>
              )}
              <Animated.Text style={[styles.cartBarTotal, { transform: [{ scale: totalScale }] }]}>{moneyShort(totals.total, currency)}</Animated.Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={openSheet} style={styles.cartBarCharge}>
              <Text style={styles.cartBarChargeText}>Charge</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <BottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        closeLabel="Close the cart"
        style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {cartContent}
      </BottomSheet>
        </>
      )}

      {bar && (wide || lines.length === 0) ? (
        <View pointerEvents="box-none" style={[styles.barWrap, wide && { right: SIDE_PANEL_WIDTH + 16 }]}>
          <View style={styles.bar} accessibilityLiveRegion="polite">
            <Text style={styles.barText} numberOfLines={2}>
              {bar.text}
            </Text>
            {bar.undo ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Undo"
                onPress={() => {
                  bar.undo?.();
                  setBar(null);
                }}
                style={styles.barUndo}>
                <Text style={styles.barUndoText}>Undo</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      <Modal visible={peek !== null} transparent animationType="fade" onRequestClose={() => setPeekId(null)}>
        <Pressable style={styles.backdrop} onPress={() => setPeekId(null)} accessibilityLabel="Close price check">
          <Pressable style={styles.peekCard} onPress={() => {}} accessible={false}>
            {peek ? (
              <>
                <View style={styles.peekHead}>
                  {peek.image_path ? (
                    <ProductThumb path={peek.image_path} size={56} />
                  ) : (
                    <CategoryIcon name={catalog.categoryName(peek.category_id)} size={56} />
                  )}
                  <View style={styles.resultText}>
                    <Text style={styles.peekName}>{peek.name}</Text>
                    <Text style={styles.matchMeta}>
                      {[catalog.categoryName(peek.category_id), peek.barcode].filter(Boolean).join(' · ') || 'No category or barcode'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.peekPrice}>
                  {moneyShort(peek.selling_price, currency)}
                  {peek.unit === 'pc' ? '' : ` per ${peek.unit}`}
                </Text>
                {counting ? (
                  <Text style={[styles.peekStock, stockState(peek, counting) !== 'ok' && styles.peekStockLow]}>
                    {peek.stock <= 0 ? 'Out of stock' : `${peek.stock}${unitSuffix(peek.unit)} in stock`}
                    {peek.stock > 0 && stockState(peek, counting) === 'low' ? ' (running low)' : ''}
                  </Text>
                ) : peek.low_stock_flag ? (
                  <Text style={[styles.peekStock, styles.peekStockLow]}>Flagged low</Text>
                ) : null}
                <Button
                  title="Add to cart"
                  disabled={maxQty(peek) <= 0}
                  onPress={() => {
                    addProduct(peek.id);
                    setPeekId(null);
                  }}
                />
                <Button title="Close" variant="secondary" onPress={() => setPeekId(null)} />
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </KeyboardView>
  );
}

/** Amount box for products sold by weight or volume, such as 0.25 kg. Only a valid amount within stock reaches the cart. */
function WeightQty({
  name,
  qty,
  unit,
  max,
  onChange,
}: {
  name: string;
  qty: number;
  unit: string;
  max: number;
  onChange: (qty: number) => void;
}) {
  const [text, setText] = useState(String(qty));
  const [seen, setSeen] = useState(qty);
  if (qty !== seen) {
    // the cart changed from elsewhere (for example a second scan added one more)
    setSeen(qty);
    setText(String(qty));
  }
  const parsed = parseQuantity(text, unit);
  const tooMuch = parsed !== null && parsed > max;
  return (
    <View style={styles.weightBox}>
      <TextInput
        value={text}
        onChangeText={(next) => {
          setText(next);
          const value = parseQuantity(next, unit);
          if (value !== null && value > 0 && value <= max) {
            setSeen(value);
            onChange(value);
          }
        }}
        keyboardType="decimal-pad"
        selectTextOnFocus
        accessibilityLabel={`Amount of ${name} in ${unit}`}
        style={[styles.weightInput, (tooMuch || parsed === null || parsed <= 0) && styles.weightBad]}
      />
      <Text style={styles.weightUnit}>{unit}</Text>
      {tooMuch ? <Text style={styles.weightWarn}>Only {max} {unit} in stock</Text> : null}
    </View>
  );
}

/** A tile that sinks a little while pressed and springs back, like a real button. */
function ScaleTile({
  frameStyle,
  children,
  ...props
}: Omit<ComponentProps<typeof Pressable>, 'style' | 'children'> & {
  frameStyle: ComponentProps<typeof View>['style'];
  children: ReactNode;
}) {
  const [scale] = useState(() => new Animated.Value(1));
  const springTo = (toValue: number) => Animated.spring(scale, { toValue, speed: 40, bounciness: 6, useNativeDriver: true }).start();
  return (
    <Animated.View style={[frameStyle, { transform: [{ scale }] }]}>
      <Pressable
        {...props}
        onPressIn={(event) => {
          springTo(0.95);
          props.onPressIn?.(event);
        }}
        onPressOut={(event) => {
          springTo(1);
          props.onPressOut?.(event);
        }}
        style={({ pressed }) => [styles.tilePress, pressed && styles.tilePressed]}>
        {children}
      </Pressable>
    </Animated.View>
  );
}

/** A thin dashed line (a plain dashed border is unreliable on Android when only one side has it). */
function DashedLine() {
  return (
    <View style={{ height: 1, overflow: 'hidden' }}>
      <View style={{ height: 3, borderWidth: 1, borderStyle: 'dashed', borderColor: Colors.placeholder, borderRadius: 0 }} />
    </View>
  );
}

function Row({ label, value, big }: { label: string; value: string; big?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowText, big && styles.big]}>{label}</Text>
      <Text style={[styles.rowText, big && styles.big]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.cream },
  pageWide: { flexDirection: 'row' },
  mainScroll: { flex: 1 },
  sidePanel: {
    width: SIDE_PANEL_WIDTH,
    backgroundColor: Colors.white,
    borderLeftWidth: 1,
    borderLeftColor: Colors.gold,
    paddingTop: 12,
    paddingBottom: 12,
  },
  flash: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 12 },
  hit: { position: 'absolute', left: 8, right: 60, top: 8, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  hitOk: { backgroundColor: '#2f7d4a' },
  hitWarn: { backgroundColor: Colors.terracotta },
  hitText: { color: Colors.white, fontSize: 15, fontWeight: '700' },
  content: { padding: 20, gap: 16, paddingBottom: 40 },
  gap: { gap: 12 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cartBarWrap: { position: 'absolute', left: 12, right: 12, bottom: 12, alignItems: 'center' },
  cartBar: {
    width: '100%',
    maxWidth: 520,
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    paddingLeft: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
    elevation: 8,
    shadowColor: '#1c1917',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  cartBarInfo: { flex: 1, minHeight: 48, justifyContent: 'center' },
  cartBarCount: { fontSize: 13, color: Colors.grey },
  cartBarNote: { zIndex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  cartBarNoteText: { flex: 1, fontSize: 13, fontWeight: '600', color: Colors.terracotta },
  // 48 to tap: the extra room reaches over the empty space beside the total, without moving anything
  cartBarUndoTap: { paddingTop: 8, paddingBottom: 24, paddingHorizontal: 12, marginTop: -8, marginBottom: -24, marginHorizontal: -12 },
  cartBarUndo: { lineHeight: 17, fontSize: 13, fontWeight: '800', color: Colors.terracotta, textDecorationLine: 'underline' },
  cartBarTotal: { fontSize: 28, lineHeight: 32, fontFamily: Fonts.heading, color: Colors.ink },
  cartBarCharge: {
    minHeight: 48,
    paddingHorizontal: 26,
    borderRadius: 14,
    backgroundColor: Colors.terracotta,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartBarChargeText: { color: Colors.white, fontSize: 17, fontWeight: '700' },
  sheet: { maxHeight: '90%', backgroundColor: Colors.white, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  grabber: { height: 28, alignItems: 'center', justifyContent: 'center' },
  grabberBar: { width: 40, height: 5, borderRadius: 3, backgroundColor: Colors.gold },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 6 },
  sheetTitle: { flex: 1, fontSize: 26, lineHeight: 32, fontFamily: Fonts.heading, color: Colors.mocha },
  sheetCount: { fontSize: 14, fontWeight: '400', color: Colors.grey },
  sheetClear: { minHeight: Layout.minTapTarget, paddingHorizontal: 12, borderRadius: 10, backgroundColor: Colors.cream, justifyContent: 'center' },
  sheetClearText: { fontSize: 14, fontWeight: '600', color: Colors.mocha },
  sheetClose: { width: Layout.minTapTarget, height: Layout.minTapTarget, alignItems: 'center', justifyContent: 'center' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: Colors.gold },
  sheetScroll: { flexShrink: 1 },
  sheetBody: { paddingHorizontal: 16, paddingBottom: 10, gap: 10 },
  addDiscount: { alignSelf: 'flex-start', minHeight: Layout.minTapTarget, justifyContent: 'center' },
  addDiscountText: { fontSize: 15, fontWeight: '600', color: Colors.terracotta },
  sheetLabel: { fontSize: 14, fontWeight: '600', color: Colors.espresso },
  totals: { gap: 8, paddingTop: 4 },
  sheetFooter: { paddingHorizontal: 16, paddingTop: 10, gap: 8, borderTopWidth: 1, borderTopColor: Colors.gold },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footerTotal: { flex: 1 },
  footerLabel: { fontSize: 13, color: Colors.grey },
  footerAmount: { fontSize: 30, lineHeight: 34, fontFamily: Fonts.heading, color: Colors.ink },
  footerChange: { fontSize: 14, fontWeight: '600', color: Colors.online },
  footerShort: { color: Colors.danger },
  footerButton: { minWidth: 150 },
  pendingCard: { borderWidth: 2, borderColor: Colors.amber, gap: 10 },
  discardAsk: { minHeight: Layout.minTapTarget, justifyContent: 'center' },
  pendingError: { color: Colors.danger, fontSize: 14 },
  title: { fontSize: 32, lineHeight: 38, fontFamily: Fonts.heading, color: Colors.mocha },
  searchRow: { flexDirection: 'row', gap: 8 },
  searchBox: {
    flex: 1,
    minHeight: Layout.minTapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    backgroundColor: Colors.white,
  },
  searchInput: { flex: 1, minWidth: 0, minHeight: Layout.minTapTarget, fontSize: 16, color: Colors.espresso },
  clearBtn: { width: Layout.minTapTarget, height: Layout.minTapTarget, marginRight: -12, alignItems: 'center', justifyContent: 'center' },
  scanBtn: {
    width: Layout.minTapTarget,
    height: Layout.minTapTarget,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.highlight,
    backgroundColor: Colors.highlight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanBtnOn: { backgroundColor: Colors.bar, borderColor: Colors.bar },
  results: { backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.gold, overflow: 'hidden' },
  resultRow: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.gold,
  },
  resultText: { flex: 1 },
  resultPrice: { fontSize: 16, fontWeight: '700', color: Colors.ink },
  hint: { fontSize: 13, color: Colors.grey },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: TILE_GAP },
  tile: { borderRadius: 14, borderWidth: 1, borderColor: Colors.gold, backgroundColor: Colors.white, overflow: 'hidden' },
  tileOn: { borderColor: Colors.terracotta, borderWidth: 2 },
  tileOut: { opacity: 0.5 },
  tilePress: { flexGrow: 1 }, // the whole tile takes a tap, also when a longer name beside it makes the row taller
  tilePressed: { opacity: 0.85 },
  tileMedia: { height: MEDIA_HEIGHT, backgroundColor: Colors.cream, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tileBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    minWidth: 26,
    height: 26,
    paddingHorizontal: 6,
    borderRadius: 13,
    backgroundColor: Colors.mocha,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileBadgeText: { color: Colors.white, fontSize: 13, fontWeight: '700' },
  tileMinus: { position: 'absolute', right: 0, bottom: 0, padding: 6 }, // 52 to tap around a 40 circle, so the icon stays visible
  tileMinusCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileText: { paddingHorizontal: 8, paddingVertical: 6, gap: 2, minHeight: 62 },
  tileName: { fontSize: 13, lineHeight: 17, fontWeight: '500', color: Colors.espresso },
  tilePrice: { fontSize: 18, lineHeight: 22, fontFamily: Fonts.heading, color: Colors.ink },
  tileOutText: { fontSize: 13, fontWeight: '600', color: Colors.danger },
  barWrap: { position: 'absolute', left: 16, right: 16, bottom: 16, alignItems: 'center' },
  bar: {
    minHeight: 48,
    maxWidth: 520,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 16,
    paddingRight: 4,
    borderRadius: 14,
    backgroundColor: Colors.mocha,
  },
  barText: { flex: 1, color: Colors.white, fontSize: 15 },
  barUndo: { minHeight: Layout.minTapTarget, minWidth: 64, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  barUndoText: { color: Colors.white, fontSize: 15, fontWeight: '800', textDecorationLine: 'underline' },
  backdrop: { flex: 1, backgroundColor: 'rgba(28, 25, 23, 0.5)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  peekCard: { width: '100%', maxWidth: 380, backgroundColor: Colors.white, borderRadius: 20, padding: 20, gap: 12 },
  peekHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  peekName: { fontSize: 18, fontWeight: '700', color: Colors.espresso },
  peekPrice: { fontSize: 36, lineHeight: 40, fontFamily: Fonts.heading, color: Colors.ink },
  peekStock: { fontSize: 15, color: Colors.grey },
  peekStockLow: { color: Colors.amberText, fontWeight: '600' },
  match: {
    minHeight: Layout.minTapTarget,
    backgroundColor: Colors.white,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.gold,
    paddingHorizontal: 12,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  matchName: { fontSize: 16, fontWeight: '600', color: Colors.espresso },
  matchMeta: { fontSize: 13, color: Colors.grey },
  cartLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  cartLineBody: { flex: 1, gap: 6 },
  cartLineTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  cartLineBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  lineName: { flex: 1, fontSize: 16, lineHeight: 20, fontWeight: '600', color: Colors.espresso },
  lineTotal: { fontSize: 16, lineHeight: 20, fontWeight: '800', color: Colors.ink },
  stepper: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: {
    width: Layout.minTapTarget,
    height: Layout.minTapTarget,
    borderRadius: Layout.minTapTarget / 2,
    borderWidth: 1,
    borderColor: Colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.cream,
  },
  stepBtnRemove: { backgroundColor: Colors.white },
  weightBox: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap', maxWidth: 190 },
  weightInput: {
    width: 78,
    minHeight: Layout.minTapTarget,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    borderRadius: 8,
    backgroundColor: Colors.cream,
    paddingHorizontal: 8,
    fontSize: 17,
    fontWeight: '700',
    color: Colors.espresso,
    textAlign: 'right',
  },
  weightBad: { borderColor: Colors.terracotta },
  weightUnit: { fontSize: 15, fontWeight: '600', color: Colors.grey },
  weightWarn: { fontSize: 12, color: Colors.danger, flexBasis: '100%' },
  qty: { minWidth: 28, textAlign: 'center', fontSize: 18, fontWeight: '700', color: Colors.espresso },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  rowText: { fontSize: 16, color: Colors.espresso },
  big: { fontSize: 20, fontWeight: '700', color: Colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: Layout.minTapTarget,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.white,
  },
  chipOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  chipText: { fontSize: 15, fontWeight: '600', color: Colors.mocha },
  chipTextOn: { color: Colors.white },
});
