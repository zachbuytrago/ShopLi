import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { Button, Card, ErrorText, Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { money } from '@/lib/format';
import { PAYMENT_LABEL, receiptLabel, type PaymentMethod } from '@/lib/pricing';
import { supabase } from '@/lib/supabase';

type Sale = {
  id: string;
  receipt_no: number;
  cashier_id: string | null;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  payment_method: PaymentMethod;
  amount_tendered: number;
  change_due: number;
  created_at: string;
  customer_id: string | null;
  voided_at: string | null;
  stock_counted: boolean;
};
type Item = {
  id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
};
type StoreInfo = {
  name: string;
  tagline: string | null;
  address: string | null;
  phone: string | null;
  receipt_footer: string | null;
};

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

function whenText(iso: string, timeZone: string) {
  try {
    return new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

/**
 * One receipt with Share, Print and Void. Used by the receipt page on a phone, and beside the receipts table on a
 * computer (`panel`), where it leaves out the page's own scrolling and the New sale button.
 * Give it `key={id}` when the id can change, so it starts fresh for each receipt.
 */
export function ReceiptView({ id, panel, onVoided }: { id: string | undefined; panel?: boolean; onVoided?: (id: string) => void }) {
  const router = useRouter();
  const { active, userId } = useAuth();
  const catalog = useCatalog();
  const [sale, setSale] = useState<Sale | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [info, setInfo] = useState<StoreInfo | null>(null);
  const [customerName, setCustomerName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [voidStep, setVoidStep] = useState<'idle' | 'confirm' | 'busy'>('idle');
  const [voidError, setVoidError] = useState<string | null>(null);
  const storeId = active?.store.id;

  useEffect(() => {
    if (!id || !storeId) return;
    let cancelled = false;
    (async () => {
      const [saleRes, itemsRes, storeRes] = await Promise.all([
        supabase
          .from('sales')
          .select(
            'id, receipt_no, cashier_id, subtotal, discount, tax, total, payment_method, amount_tendered, change_due, created_at, customer_id, voided_at, stock_counted',
          )
          .eq('id', id)
          .eq('store_id', storeId)
          .maybeSingle(),
        supabase
          .from('sale_items')
          .select('id, product_id, product_name, quantity, unit_price, line_total')
          .eq('sale_id', id)
          .order('product_name'),
        supabase.from('stores').select('name, tagline, address, phone, receipt_footer').eq('id', storeId).single(),
      ]);
      if (cancelled) return;
      if (saleRes.error || !saleRes.data) return setError('That receipt could not be found.');
      setSale(saleRes.data as unknown as Sale);
      setItems((itemsRes.data ?? []) as unknown as Item[]);
      setInfo((storeRes.data ?? null) as StoreInfo | null);
      if (saleRes.data.customer_id) {
        const { data } = await supabase.from('customers').select('name').eq('id', saleRes.data.customer_id).maybeSingle();
        if (!cancelled) setCustomerName(data?.name ?? null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, storeId]);

  if (!active) return null;
  const currency = active.store.currency;

  if (error) {
    return (
      <View style={panel ? styles.panel : styles.page}>
        <ErrorText message={error} />
        {panel ? null : <Button title="Back to selling" onPress={() => router.navigate('/sell')} />}
      </View>
    );
  }
  if (!sale) {
    return (
      <View style={panel ? styles.panel : styles.page}>
        <Muted>Loading receipt…</Muted>
      </View>
    );
  }

  const label = receiptLabel(sale.receipt_no);
  // Owner and co-managers can void any sale; a cashier only their own (the database also allows 15 minutes only).
  const canVoid = !sale.voided_at && (active.role !== 'cashier' || sale.cashier_id === userId);

  async function voidSale() {
    if (!sale) return;
    setVoidError(null);
    setVoidStep('busy');
    const { error: rpcError } = await supabase.rpc('void_sale', { p_sale_id: sale.id });
    if (rpcError) {
      setVoidStep('idle');
      return setVoidError(rpcError.message || 'The sale could not be voided. Check your connection.');
    }
    // Show the stock back on the shelf right away; Realtime confirms it a moment later.
    // A sale made while Count stock was off never took any stock, so it gives none back.
    for (const item of sale.stock_counted ? items : []) {
      const product = catalog.byId(item.product_id);
      if (product) catalog.applyLocal({ ...product, stock: product.stock + item.quantity });
    }
    setSale({ ...sale, voided_at: new Date().toISOString() });
    setVoidStep('idle');
    onVoided?.(sale.id);
  }
  const cashier = catalog.memberName(sale.cashier_id);
  const when = whenText(sale.created_at, active.store.time_zone);

  function asText() {
    const out: string[] = [info?.name ?? active!.store.name];
    if (info?.address) out.push(info.address);
    if (info?.phone) out.push(info.phone);
    if (sale!.voided_at) out.push('*** VOIDED ***');
    out.push('', `${label}  ${when}`, cashier ? `Cashier: ${cashier}` : '', '');
    for (const item of items) out.push(`${item.quantity} x ${item.product_name}  ${money(item.line_total, currency)}`);
    out.push('', `Subtotal ${money(sale!.subtotal, currency)}`);
    if (sale!.discount > 0) out.push(`Discount -${money(sale!.discount, currency)}`);
    if (sale!.tax > 0) out.push(`Tax ${money(sale!.tax, currency)}`);
    out.push(`TOTAL ${money(sale!.total, currency)}`, `Paid by ${PAYMENT_LABEL[sale!.payment_method]}`);
    if (info?.receipt_footer) out.push('', info.receipt_footer);
    return out.join('\n');
  }

  function print() {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const style = document.createElement('style');
    style.textContent =
      '@media print { body * { visibility: hidden; } #receipt-slip, #receipt-slip * { visibility: visible; } #receipt-slip { position: absolute; left: 0; top: 0; width: 80mm; } }';
    document.head.appendChild(style);
    window.print();
    setTimeout(() => style.remove(), 1000);
  }

  const body = (
    <>
      {sale.voided_at ? (
        <Text style={styles.voidedBanner}>VOIDED: stock was put back{sale.payment_method === 'utang' ? ' and the tab was reduced' : ''}</Text>
      ) : null}
      <Card style={styles.slip} nativeID="receipt-slip">
        <Text style={[styles.mono, styles.center, styles.bold]}>{info?.name ?? active.store.name}</Text>
        {info?.tagline ? <Text style={[styles.mono, styles.center]}>{info.tagline}</Text> : null}
        {info?.address ? <Text style={[styles.mono, styles.center]}>{info.address}</Text> : null}
        {info?.phone ? <Text style={[styles.mono, styles.center]}>{info.phone}</Text> : null}
        <Text style={styles.mono}>{'-'.repeat(32)}</Text>
        <Text style={styles.mono}>{label}</Text>
        <Text style={styles.mono}>{when}</Text>
        {cashier ? <Text style={styles.mono}>Cashier: {cashier}</Text> : null}
        {customerName ? <Text style={styles.mono}>Customer: {customerName}</Text> : null}
        <Text style={styles.mono}>{'-'.repeat(32)}</Text>
        {items.map((item) => (
          <View key={item.id} style={styles.row}>
            <Text style={[styles.mono, styles.grow]}>
              {item.quantity} x {item.product_name}
            </Text>
            <Text style={styles.mono}>{money(item.line_total, currency)}</Text>
          </View>
        ))}
        <Text style={styles.mono}>{'-'.repeat(32)}</Text>
        <Line label="Subtotal" value={money(sale.subtotal, currency)} />
        {sale.discount > 0 ? <Line label="Discount" value={`-${money(sale.discount, currency)}`} /> : null}
        {sale.tax > 0 ? <Line label="Tax" value={money(sale.tax, currency)} /> : null}
        <Line label="TOTAL" value={money(sale.total, currency)} bold />
        <Line label={PAYMENT_LABEL[sale.payment_method]} value={money(sale.amount_tendered, currency)} />
        {sale.payment_method === 'cash' ? <Line label="Change" value={money(sale.change_due, currency)} /> : null}
        {info?.receipt_footer ? (
          <Text style={[styles.mono, styles.center, styles.top]}>{info.receipt_footer}</Text>
        ) : null}
      </Card>

      {panel ? null : <Button title="New sale" onPress={() => router.navigate('/sell')} />}
      <Button title="Share receipt" variant="secondary" onPress={() => Share.share({ message: asText() })} />
      {Platform.OS === 'web' ? <Button title="Print" variant="secondary" onPress={print} /> : null}
      <ErrorText message={voidError} />
      {canVoid && voidStep === 'idle' ? (
        <Button title="Void this sale" variant="secondary" onPress={() => setVoidStep('confirm')} />
      ) : null}
      {canVoid && voidStep !== 'idle' ? (
        <Card style={styles.voidCard}>
          <Text style={styles.voidTitle}>Void {label}?</Text>
          <Muted>
            The {money(sale.total, currency)} sale is cancelled and its items go back into stock
            {sale.payment_method === 'utang' ? ', and the amount comes off the customer’s tab' : ''}. Give back any money
            you received. The receipt stays in the list, marked VOIDED.
          </Muted>
          <Button title="Yes, void this sale" onPress={voidSale} loading={voidStep === 'busy'} />
          <Button title="Keep the sale" variant="secondary" onPress={() => setVoidStep('idle')} disabled={voidStep === 'busy'} />
        </Card>
      ) : null}
    </>
  );
  if (panel) return <View style={styles.panel}>{body}</View>;
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.page}>
      {body}
    </ScrollView>
  );
}

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.mono, styles.grow, bold && styles.bold]}>{label}</Text>
      <Text style={[styles.mono, bold && styles.bold]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: Colors.cream },
  page: { padding: 20, gap: 16, backgroundColor: Colors.cream },
  panel: { gap: 12 },
  slip: { gap: 4, maxWidth: 420, width: '100%', alignSelf: 'center' },
  mono: { fontFamily: MONO, fontSize: 14, color: Colors.espresso },
  center: { textAlign: 'center' },
  bold: { fontWeight: '700' },
  top: { marginTop: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  grow: { flex: 1 },
  voidedBanner: {
    alignSelf: 'center',
    maxWidth: 420,
    width: '100%',
    textAlign: 'center',
    fontWeight: '700',
    color: Colors.white,
    backgroundColor: Colors.terracotta,
    padding: 10,
    borderRadius: 8,
  },
  voidCard: { borderWidth: 2, borderColor: Colors.terracotta, gap: 10 },
  voidTitle: { fontSize: 17, fontWeight: '700', color: Colors.espresso },
});
