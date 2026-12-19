import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Vibration,
  View,
} from 'react-native';

import { BarcodeScanner } from '@/components/barcode-scanner';
import { Button, Card, ErrorText, Field, Heading, Muted, Notice } from '@/components/ui';
import { Colors, Layout } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { barcodeVariants } from '@/lib/barcode';
import { useCart } from '@/lib/cart';
import { useCatalog } from '@/lib/catalog';
import { money, parseMoney, parseQuantity, round3, timeAgo, unitSuffix } from '@/lib/format';
import { PAYMENT_LABEL, previewTotals, type PaymentMethod } from '@/lib/pricing';
import { fetchSales } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import { isNetworkError, newClientRef, useSalesSync } from '@/lib/sync-sales';

type Customer = { id: string; name: string; phone: string | null; credit_balance: number };
type CheckoutResult = { sale_id: string };

const METHODS: PaymentMethod[] = ['cash', 'ewallet', 'card', 'utang'];
const NO_CATEGORY = 'No category';

// The counter: scan or search to fill the cart, pick how they pay, charge. The database does the real checkout.
export default function SellScreen() {
  const router = useRouter();
  const { active } = useAuth();
  const catalog = useCatalog();
  const cart = useCart();
  const sync = useSalesSync();

  const [scanning, setScanning] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [hit, setHit] = useState<{ text: string; ok: boolean } | null>(null);
  const [flashOpacity] = useState(() => new Animated.Value(0));
  const hitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [search, setSearch] = useState('');
  const [discountText, setDiscountText] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [tenderedText, setTenderedText] = useState('');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastScan = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  const storeId = active?.store.id;
  const store = active?.store;
  const isCashier = active?.role === 'cashier';
  const utangAllowed = !isCashier || !!store?.allow_cashier_utang;

  useEffect(() => {
    if (method !== 'utang' || !storeId) return;
    let cancelled = false;
    supabase
      .from('customers')
      .select('id, name, phone, credit_balance')
      .eq('store_id', storeId)
      .order('name')
      .then(({ data }) => {
        if (!cancelled) setCustomers((data ?? []) as Customer[]);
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

  // The review step stays open only while the sale is exactly what was reviewed: any change to the cart,
  // discount, payment or customer closes it, so you never confirm something you did not see.
  const reviewKey = [
    lines.map((line) => `${line.product.id}x${line.qty}@${line.price}`).join(','),
    totals.total,
    method,
    tenderedText,
    customerId ?? '',
  ].join('|');
  const [reviewedKey, setReviewedKey] = useState<string | null>(null);
  const confirming = reviewedKey === reviewKey;

  // How often each product sold in the last 30 days (of the sales you can see), to put best sellers first
  const [sold, setSold] = useState<Map<string, number>>(new Map());
  const [quickCategory, setQuickCategory] = useState<string | null>(null); // null shows every group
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
  const pickedGroup = quickGroups.some((g) => g.name === quickCategory) ? quickCategory : null;
  const shownGroups = quickGroups.filter((g) => pickedGroup === null || g.name === pickedGroup);

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 2) return [];
    return catalog.products
      .filter((p) => p.name.toLowerCase().includes(q) || (p.barcode ?? '').includes(q))
      .slice(0, 8);
  }, [search, catalog.products]);

  if (!active || !store || !storeId) return null;

  function flash(message: string) {
    setToast(message);
    setTimeout(() => setToast((current) => (current === message ? null : current)), 1800);
  }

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

  function addProduct(productId: string, fromScanner = false) {
    const product = catalog.byId(productId);
    if (!product) return;
    const show = fromScanner ? signal : (text: string) => flash(text);
    if (product.stock <= 0) return show(`${product.name} is out of stock`, false);
    const inCart = cart.lines.find((line) => line.productId === product.id)?.qty ?? 0;
    const result = cart.add(product.id, product.stock);
    if (result === 'added') show(`✓ ${product.name} · ${round3(inCart + 1)}${unitSuffix(product.unit)} in cart`, true);
    else show(`Only ${product.stock}${unitSuffix(product.unit)} of ${product.name} in stock`, false);
  }

  function onScan(raw: string) {
    const code = raw.trim();
    const now = Date.now();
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

  /** Checks the sale can go through, then shows the review step. Nothing is charged yet. */
  function review() {
    setError(null);
    if (lines.length === 0) return setError('Add something to sell first.');
    if (discountValue === null) return setError('Enter the discount like 5 or 5.50.');
    if (method === 'cash' && (tendered === null || tendered < totals.total)) {
      return setError('Enter the cash received. It must cover the total.');
    }
    if (method === 'utang' && !customerId) return setError('Choose who is buying on utang.');
    setReviewedKey(reviewKey);
  }

  async function charge() {
    setError(null);
    if (!confirming) return review();
    setBusy(true);
    // The reference lets the database recognise this sale if it is ever sent twice (a lost reply, a retry).
    const clientRef = newClientRef();
    const items = lines.map((line) => ({ product_id: line.product.id, quantity: line.qty }));
    const { data, error: rpcError } = await supabase.rpc('checkout', {
      p_store_id: storeId!,
      p_items: items,
      p_discount: discountValue ?? 0,
      p_payment_method: method,
      p_amount_tendered: method === 'cash' ? (tendered ?? 0) : totals.total,
      p_customer_id: method === 'utang' ? (customerId ?? undefined) : undefined,
      p_client_ref: clientRef,
    });
    setBusy(false);
    if (rpcError || !data) {
      if (isNetworkError(rpcError)) {
        if (!sync.available) {
          return setError('No connection. Selling on the website needs the internet. Try again when you are back online.');
        }
        // No signal: keep the sale on this phone and upload it automatically later.
        await sync.enqueue({
          clientRef,
          storeId: storeId!,
          createdAt: new Date().toISOString(),
          items,
          discount: discountValue ?? 0,
          method,
          tendered: method === 'cash' ? (tendered ?? 0) : totals.total,
          customerId: method === 'utang' ? customerId : null,
          total: totals.total,
          itemCount,
        });
        finishSale();
        return flash('No signal. The sale is saved on this phone and will upload by itself.');
      }
      return setError(rpcError?.message || 'The sale did not go through. Nothing was charged.');
    }
    const result = data as unknown as CheckoutResult;
    finishSale();
    router.navigate({ pathname: '/receipt', params: { id: result.sale_id } });
  }

  /** After a sale (sent or saved for later): show the new stock at once, and start a fresh cart. */
  function finishSale() {
    // Realtime confirms the stock a moment later (do not touch modified_at)
    for (const line of lines) catalog.applyLocal({ ...line.product, stock: round3(line.product.stock - line.qty) });
    cart.clear();
    setReviewedKey(null);
    setDiscountText('');
    setTenderedText('');
    setCustomerId(null);
    setMethod('cash');
  }

  const chosenCustomer = customers.find((c) => c.id === customerId);
  const itemCount = round3(lines.reduce((sum, line) => sum + line.qty, 0));

  const visibleCustomers = customers.filter((c) =>
    c.name.toLowerCase().includes(customerSearch.trim().toLowerCase()),
  );

  return (
    <KeyboardAvoidingView style={styles.page} behavior="padding">
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.title}>
          Sell
        </Text>

        {Platform.OS !== 'web' ? (
          <View style={styles.gap}>
            <Button
              title={scanning ? 'Hide scanner' : 'Scan items'}
              variant="secondary"
              onPress={() => setScanning((on) => !on)}
            />
            {scanning ? (
              <View>
                <BarcodeScanner onScan={onScan} height={200} />
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.flash,
                    { opacity: flashOpacity, backgroundColor: hit?.ok === false ? Colors.amber : '#3a9d5d' },
                  ]}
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
          </View>
        ) : null}
        <Notice message={toast} />

        {sync.pending.length > 0 ? (
          <Card style={styles.pendingCard}>
            <Heading>Waiting to upload ({sync.pending.length})</Heading>
            {sync.pending.map((sale) => (
              <View key={sale.clientRef} style={styles.gap}>
                <Text style={styles.matchName}>
                  {money(sale.total, currency)} · {sale.itemCount} item{sale.itemCount === 1 ? '' : 's'} · {PAYMENT_LABEL[sale.method]} ·{' '}
                  {timeAgo(sale.createdAt)}
                </Text>
                {sale.status === 'failed' ? (
                  <>
                    <Text style={styles.pendingError}>Could not be recorded: {sale.error}</Text>
                    <Button title="Try again" variant="secondary" onPress={() => sync.retry(sale.clientRef)} />
                    <Button title="Discard this sale" variant="secondary" onPress={() => sync.discard(sale.clientRef)} />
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

        {quickGroups.length > 0 ? (
          <View style={styles.gap}>
            <Text style={styles.quickTitle}>Quick add (items without a barcode)</Text>
            {quickGroups.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {[null, ...quickGroups.map((g) => g.name)].map((name) => (
                  <Pressable
                    key={name ?? 'all'}
                    accessibilityRole="button"
                    accessibilityState={{ selected: pickedGroup === name }}
                    onPress={() => setQuickCategory(name)}
                    style={[styles.chip, pickedGroup === name && styles.chipOn]}>
                    <Text style={[styles.chipText, pickedGroup === name && styles.chipTextOn]}>{name ?? 'All'}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
            {shownGroups.map((group) => (
              <View key={group.name} style={styles.gap}>
                {quickGroups.length > 1 ? <Text style={styles.quickGroup}>{group.name}</Text> : null}
                <View style={styles.quickGrid}>
              {group.items.map((product) => {
                const inCart = cart.lines.find((line) => line.productId === product.id)?.qty ?? 0;
                const out = product.stock <= 0;
                return (
                  <Pressable
                    key={product.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${product.name}${inCart ? `, ${inCart} in cart` : ''}`}
                    disabled={out}
                    onPress={() => addProduct(product.id)}
                    style={({ pressed }) => [
                      styles.quickBtn,
                      inCart > 0 && styles.quickBtnOn,
                      out && styles.quickBtnOut,
                      pressed && styles.quickPressed,
                    ]}>
                    <Text style={[styles.quickName, inCart > 0 && styles.quickTextOn]} numberOfLines={2}>
                      {product.name}
                    </Text>
                    <Text style={[styles.quickPrice, inCart > 0 && styles.quickTextOn]}>
                      {out ? 'Out of stock' : money(product.selling_price, currency)}
                      {inCart > 0 ? `  ×${inCart}` : ''}
                    </Text>
                  </Pressable>
                );
              })}
                </View>
              </View>
            ))}
          </View>
        ) : null}

        <Field
          label="Search products"
          value={search}
          onChangeText={setSearch}
          placeholder="Type a name or barcode"
        />
        {matches.map((product) => (
          <Pressable
            key={product.id}
            accessibilityRole="button"
            onPress={() => {
              addProduct(product.id);
              setSearch('');
            }}
            style={styles.match}>
            <Text style={styles.matchName}>{product.name}</Text>
            <Text style={styles.matchMeta}>
              {money(product.selling_price, currency)}
              {product.unit === 'pc' ? '' : ` per ${product.unit}`} · {product.stock}
              {unitSuffix(product.unit)} left
            </Text>
          </Pressable>
        ))}

        <Card>
          <Heading>Cart</Heading>
          {lines.length === 0 ? <Muted>Scan or search to add items.</Muted> : null}
          {lines.map(({ product, qty, price }) => (
            <View key={product.id} style={styles.line}>
              <View style={styles.lineInfo}>
                <Text style={styles.lineName}>{product.name}</Text>
                <Text style={styles.matchMeta}>
                  {money(price, currency)} {product.unit === 'pc' ? 'each' : `per ${product.unit}`} ·{' '}
                  {money(Math.round(price * qty * 100) / 100, currency)}
                </Text>
              </View>
              <View style={styles.stepper}>
                {product.unit === 'pc' ? (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`One less ${product.name}`}
                      onPress={() => cart.setQty(product.id, qty - 1)}
                      style={styles.stepBtn}>
                      <Text style={styles.stepText}>−</Text>
                    </Pressable>
                    <Text style={styles.qty}>{qty}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`One more ${product.name}`}
                      onPress={() => {
                        if (cart.add(product.id, product.stock) === 'at-limit') flash(`Only ${product.stock} in stock.`);
                      }}
                      style={styles.stepBtn}>
                      <Text style={styles.stepText}>+</Text>
                    </Pressable>
                  </>
                ) : (
                  <WeightQty
                    name={product.name}
                    qty={qty}
                    unit={product.unit}
                    max={product.stock}
                    onChange={(next) => cart.setQty(product.id, next)}
                  />
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${product.name}`}
                  onPress={() => cart.remove(product.id)}
                  style={styles.stepBtn}>
                  <Text style={styles.removeText}>✕</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </Card>

        {lines.length > 0 ? (
          <>
            <Card>
              <Field
                label="Discount (optional)"
                value={discountText}
                onChangeText={setDiscountText}
                keyboardType="decimal-pad"
                placeholder="0"
              />
              <Row label="Subtotal" value={money(totals.subtotal, currency)} />
              {totals.discount > 0 ? <Row label="Discount" value={`− ${money(totals.discount, currency)}`} /> : null}
              {totals.tax > 0 ? <Row label={`Tax (${store.tax_rate}%)`} value={money(totals.tax, currency)} /> : null}
              <Row label="Total" value={money(totals.total, currency)} big />
            </Card>

            <Card>
              <Heading>Payment</Heading>
              <View style={styles.chips}>
                {METHODS.map((m) => {
                  const blocked = m === 'utang' && !utangAllowed;
                  return (
                    <Pressable
                      key={m}
                      accessibilityRole="button"
                      accessibilityState={{ selected: method === m, disabled: blocked }}
                      disabled={blocked}
                      onPress={() => setMethod(m)}
                      style={[styles.chip, method === m && styles.chipOn, blocked && styles.chipOff]}>
                      <Text style={[styles.chipText, method === m && styles.chipTextOn]}>{PAYMENT_LABEL[m]}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {!utangAllowed ? <Muted>Utang is turned off for cashiers. Ask the owner to allow it in More.</Muted> : null}

              {method === 'cash' ? (
                <>
                  <Field
                    label="Cash received"
                    value={tenderedText}
                    onChangeText={setTenderedText}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                  />
                  <View style={styles.chips}>
                    {[totals.total, 100, 200, 500, 1000]
                      .filter((amount, i) => i === 0 || amount >= totals.total)
                      .map((amount, i) => (
                        <Pressable
                          key={`${amount}-${i}`}
                          accessibilityRole="button"
                          onPress={() => setTenderedText(String(amount))}
                          style={styles.chip}>
                          <Text style={styles.chipText}>{i === 0 ? 'Exact' : money(amount, currency)}</Text>
                        </Pressable>
                      ))}
                  </View>
                  {change !== null ? (
                    <Row
                      label={change >= 0 ? 'Change' : 'Short by'}
                      value={money(Math.abs(Math.round(change * 100) / 100), currency)}
                      big
                    />
                  ) : null}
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
            </Card>

            <ErrorText message={error} />
            {confirming ? (
              <Card style={styles.review}>
                <Heading>Check before charging</Heading>
                <Row label={`${itemCount} item${itemCount === 1 ? '' : 's'}`} value={money(totals.subtotal, currency)} />
                {totals.discount > 0 ? <Row label="Discount" value={`− ${money(totals.discount, currency)}`} /> : null}
                <Row label="Total" value={money(totals.total, currency)} big />
                <Row
                  label="Payment"
                  value={method === 'utang' ? `Utang: ${chosenCustomer?.name ?? ''}` : PAYMENT_LABEL[method]}
                />
                {method === 'cash' && tendered !== null && change !== null ? (
                  <>
                    <Row label="Cash received" value={money(tendered, currency)} />
                    <Row label="Change" value={money(Math.round(change * 100) / 100, currency)} big />
                  </>
                ) : null}
                <Button title={`Confirm and charge ${money(totals.total, currency)}`} onPress={charge} loading={busy} />
                <Button title="Back to cart" variant="secondary" onPress={() => setReviewedKey(null)} disabled={busy} />
              </Card>
            ) : (
              <>
                <Button title={`Charge ${money(totals.total, currency)}`} onPress={review} />
                <Button title="Clear cart" variant="secondary" onPress={cart.clear} />
              </>
            )}
          </>
        ) : (
          <ErrorText message={error} />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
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
  flash: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 12 },
  hit: { position: 'absolute', left: 8, right: 60, top: 8, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  hitOk: { backgroundColor: '#2f7d4a' },
  hitWarn: { backgroundColor: Colors.terracotta },
  hitText: { color: Colors.white, fontSize: 15, fontWeight: '700' },
  content: { padding: 20, gap: 16, paddingBottom: 40 },
  gap: { gap: 12 },
  quickTitle: { fontSize: 15, fontWeight: '700', color: Colors.mocha },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quickBtn: {
    flexGrow: 1,
    flexBasis: 140,
    maxWidth: 220,
    minHeight: 64,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
    justifyContent: 'space-between',
  },
  quickBtnOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  quickBtnOut: { opacity: 0.45 },
  quickPressed: { opacity: 0.7 },
  quickName: { fontSize: 15, fontWeight: '600', color: Colors.espresso },
  quickPrice: { fontSize: 14, fontWeight: '700', color: Colors.terracotta },
  quickTextOn: { color: Colors.white },
  quickGroup: { fontSize: 13, fontWeight: '700', color: Colors.grey, textTransform: 'uppercase', letterSpacing: 0.5 },
  pendingCard: { borderWidth: 2, borderColor: Colors.amber, gap: 10 },
  pendingError: { color: Colors.terracotta, fontSize: 14 },
  review: { borderWidth: 2, borderColor: Colors.terracotta, gap: 10 },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: Colors.mocha,
    borderBottomWidth: 3,
    borderBottomColor: Colors.gold,
    alignSelf: 'flex-start',
    paddingBottom: 4,
  },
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
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  lineInfo: { flex: 1, minWidth: 140 },
  lineName: { fontSize: 16, fontWeight: '600', color: Colors.espresso },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepBtn: {
    width: Layout.minTapTarget,
    height: Layout.minTapTarget,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.cream,
  },
  stepText: { fontSize: 22, color: Colors.mocha, fontWeight: '700' },
  removeText: { fontSize: 16, color: Colors.terracotta },
  weightBox: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap', maxWidth: 190 },
  weightInput: {
    minWidth: 80,
    minHeight: 40,
    borderWidth: 1,
    borderColor: Colors.gold,
    borderRadius: 8,
    backgroundColor: Colors.cream,
    paddingHorizontal: 10,
    fontSize: 17,
    fontWeight: '700',
    color: Colors.espresso,
    textAlign: 'right',
  },
  weightBad: { borderColor: Colors.terracotta },
  weightUnit: { fontSize: 15, fontWeight: '600', color: Colors.grey },
  weightWarn: { fontSize: 12, color: Colors.terracotta, flexBasis: '100%' },
  qty: { minWidth: 28, textAlign: 'center', fontSize: 18, fontWeight: '700', color: Colors.espresso },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  rowText: { fontSize: 16, color: Colors.espresso },
  big: { fontSize: 20, fontWeight: '700', color: Colors.terracotta },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: {
    minHeight: Layout.minTapTarget,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.white,
  },
  chipOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  chipOff: { opacity: 0.4 },
  chipText: { fontSize: 15, fontWeight: '600', color: Colors.mocha },
  chipTextOn: { color: Colors.white },
});
