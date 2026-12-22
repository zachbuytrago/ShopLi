import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Pager, usePage } from '@/components/pager';
import { Button, Card, ErrorText, Field, Heading, Muted, Notice } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { money, parseMoney, timeAgo } from '@/lib/format';
import { receiptLabel, type PaymentMethod } from '@/lib/pricing';
import { supabase } from '@/lib/supabase';

type Customer = { id: string; name: string; phone: string | null; notes: string | null; credit_balance: number };
const PAGE_SIZE = 20;

type Entry = {
  id: string;
  amount: number;
  sale_id: string | null;
  recorded_by: string | null;
  created_at: string;
  payment_method: PaymentMethod | null;
  sales: { receipt_no: number } | null;
};

// One customer: details, what they owe, record a payment, and the tab history.
export default function CustomerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { active } = useAuth();
  const catalog = useCatalog();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', notes: '' });
  const [payText, setPayText] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'ewallet'>('cash');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const storeId = active?.store.id;
  const [page, setPage] = usePage(id ?? '');

  const load = useCallback(async () => {
    if (!id || !storeId) return;
    const [c, e] = await Promise.all([
      supabase
        .from('customers')
        .select('id, name, phone, notes, credit_balance')
        .eq('id', id)
        .eq('store_id', storeId)
        .maybeSingle(),
      supabase
        .from('customer_tab_entries')
        .select('id, amount, sale_id, recorded_by, created_at, payment_method, sales(receipt_no)')
        .eq('customer_id', id)
        .order('created_at', { ascending: false })
        .limit(500),
    ]);
    if (c.error || !c.data) return setError('That customer could not be found.');
    setCustomer(c.data as Customer);
    setEntries((e.data ?? []) as unknown as Entry[]);
  }, [id, storeId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: fetch on open
    load();
  }, [load]);

  if (!active) return null;
  const currency = active.store.currency;
  const canManage = active.role === 'owner' || active.role === 'co_manager';

  if (!canManage) {
    return (
      <View style={styles.page}>
        <Muted>Only the owner and co-managers can see customer tabs.</Muted>
      </View>
    );
  }
  if (!customer) {
    return (
      <View style={styles.page}>
        {error ? <ErrorText message={error} /> : <Muted>Loading…</Muted>}
      </View>
    );
  }

  async function pay(amountOverride?: number) {
    setError(null);
    setNotice(null);
    const amount = amountOverride ?? parseMoney(payText);
    if (amount === null || amount <= 0) return setError('Enter the amount paid, like 50 or 50.25.');
    if (amount > customer!.credit_balance) return setError('That is more than they owe.');
    setBusy(true);
    const { error: err } = await supabase.rpc('record_tab_payment', {
      p_customer_id: customer!.id,
      p_amount: amount,
      p_payment_method: payMethod,
    });
    setBusy(false);
    if (err) return setError(err.message);
    setPayText('');
    setPayMethod('cash');
    setNotice(`Recorded a ${payMethod === 'cash' ? 'cash' : 'GCash'} payment of ${money(amount, currency)}.`);
    load();
  }

  async function save() {
    setError(null);
    if (!form.name.trim()) return setError('Enter the customer’s name.');
    setBusy(true);
    const { error: err } = await supabase
      .from('customers')
      .update({ name: form.name.trim(), phone: form.phone.trim() || null, notes: form.notes.trim() || null })
      .eq('id', customer!.id);
    setBusy(false);
    if (err) return setError(err.message);
    setEditing(false);
    load();
  }

  async function remove() {
    if (!confirmDelete) return setConfirmDelete(true);
    setBusy(true);
    const { error: err } = await supabase.from('customers').delete().eq('id', customer!.id);
    setBusy(false);
    if (err) {
      setConfirmDelete(false);
      return setError(/balance/i.test(err.message) ? 'They still owe money, so they cannot be removed.' : err.message);
    }
    router.navigate('/customers');
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Pressable accessibilityRole="link" onPress={() => router.navigate('/customers')}>
          <Text style={styles.back}>‹ Customers</Text>
        </Pressable>

        {editing ? (
          <Card>
            <Heading>Edit customer</Heading>
            <Field label="Name" value={form.name} onChangeText={(name) => setForm((f) => ({ ...f, name }))} />
            <Field
              label="Phone"
              value={form.phone}
              onChangeText={(phone) => setForm((f) => ({ ...f, phone }))}
              keyboardType="phone-pad"
            />
            <Field
              label="Notes"
              value={form.notes}
              onChangeText={(notes) => setForm((f) => ({ ...f, notes }))}
              multiline
            />
            <Button title="Save" onPress={save} loading={busy} />
            <Button title="Cancel" variant="secondary" onPress={() => setEditing(false)} />
          </Card>
        ) : (
          <Card>
            <Heading>{customer.name}</Heading>
            {customer.phone ? <Muted>{customer.phone}</Muted> : null}
            {customer.notes ? <Text style={styles.body}>{customer.notes}</Text> : null}
            <Muted>Owes</Muted>
            <Text style={styles.big}>{money(customer.credit_balance, currency)}</Text>
            <Button
              title="Edit details"
              variant="secondary"
              onPress={() => {
                setForm({ name: customer.name, phone: customer.phone ?? '', notes: customer.notes ?? '' });
                setEditing(true);
              }}
            />
          </Card>
        )}

        {customer.credit_balance > 0 ? (
          <Card>
            <Heading>Record a payment</Heading>
            <Field
              label="Amount paid"
              value={payText}
              onChangeText={setPayText}
              keyboardType="decimal-pad"
              placeholder="0.00"
            />
            <View style={styles.methods}>
              {(['cash', 'ewallet'] as const).map((option) => (
                <Pressable
                  key={option}
                  accessibilityRole="button"
                  accessibilityState={{ selected: payMethod === option }}
                  onPress={() => setPayMethod(option)}
                  style={[styles.method, payMethod === option && styles.methodOn]}>
                  <Text style={[styles.methodText, payMethod === option && styles.methodTextOn]}>
                    {option === 'cash' ? 'Cash' : 'GCash'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Button title="Record payment" onPress={() => pay()} loading={busy} />
            <Button
              title={`Paid in full (${money(customer.credit_balance, currency)})`}
              variant="secondary"
              onPress={() => pay(customer.credit_balance)}
              disabled={busy}
            />
          </Card>
        ) : null}
        <ErrorText message={error} />
        <Notice message={notice} />

        <Card>
          <Heading>History</Heading>
          {entries.length === 0 ? <Muted>No utang or payments yet.</Muted> : null}
          {entries.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE).map((entry) => {
            const isCharge = entry.amount > 0;
            const who = catalog.memberName(entry.recorded_by);
            return (
              <Pressable
                key={entry.id}
                disabled={!entry.sale_id}
                onPress={() => entry.sale_id && router.navigate({ pathname: '/receipt', params: { id: entry.sale_id } })}
                style={styles.entry}>
                <View style={styles.flexNone}>
                  <Text style={styles.body}>
                    {isCharge
                      ? `Utang${entry.sales ? ` · ${receiptLabel(entry.sales.receipt_no)}` : ''}`
                      : entry.sale_id
                        ? 'Voided sale'
                        : entry.payment_method === 'ewallet'
                          ? 'Payment · GCash'
                          : 'Payment · Cash'}
                  </Text>
                  <Text style={styles.meta}>
                    {timeAgo(entry.created_at)}
                    {who ? ` · ${who}` : ''}
                  </Text>
                </View>
                <Text style={[styles.amount, !isCharge && styles.paid]}>
                  {isCharge ? '+' : '−'}
                  {money(Math.abs(entry.amount), currency)}
                </Text>
              </Pressable>
            );
          })}
          <Pager page={page} pageSize={PAGE_SIZE} total={entries.length} onChange={setPage} />
        </Card>

        {customer.credit_balance <= 0 ? (
          <Button
            title={confirmDelete ? 'Tap again to remove this customer' : 'Remove customer'}
            variant="secondary"
            onPress={remove}
            loading={busy}
          />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Colors.cream },
  flexNone: { flex: 1 },
  page: { padding: 20, gap: 12, paddingBottom: 40, backgroundColor: Colors.cream },
  back: { color: Colors.terracotta, fontSize: 16, fontWeight: '600', paddingVertical: 8 },
  big: { fontSize: 26, fontWeight: '700', color: Colors.ink },
  body: { fontSize: 15, color: Colors.espresso },
  meta: { fontSize: 13, color: Colors.grey },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.gold,
  },
  methods: { flexDirection: 'row', gap: 8 },
  method: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  methodOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  methodText: { fontSize: 15, fontWeight: '600', color: Colors.mocha },
  methodTextOn: { color: Colors.white },
  amount: { fontSize: 15, fontWeight: '700', color: Colors.ink },
  paid: { color: '#2f7d4a' },
});
