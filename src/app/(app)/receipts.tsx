import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, ErrorText, Field, Muted } from '@/components/ui';
import { Colors, Layout } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { money, timeAgo } from '@/lib/format';
import { PAYMENT_LABEL, receiptLabel, type PaymentMethod } from '@/lib/pricing';
import { supabase } from '@/lib/supabase';

type Row = {
  id: string;
  receipt_no: number;
  total: number;
  payment_method: PaymentMethod;
  cashier_id: string | null;
  created_at: string;
  voided_at: string | null;
};

const PAGE = 30;

// Past sales, newest first. The database already limits cashiers to their own sales; the owner sees all.
export default function ReceiptsScreen() {
  const router = useRouter();
  const { active } = useAuth();
  const catalog = useCatalog();
  const [rows, setRows] = useState<Row[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const storeId = active?.store.id;

  const load = useCallback(
    async (offset: number) => {
      if (!storeId) return;
      setLoading(true);
      setError(null);
      const digits = query.replace(/\D/g, '');
      let request = supabase
        .from('sales')
        .select('id, receipt_no, total, payment_method, cashier_id, created_at, voided_at')
        .eq('store_id', storeId)
        .order('created_at', { ascending: false })
        .range(offset, offset + PAGE - 1);
      if (digits) request = request.eq('receipt_no', Number(digits));
      const { data, error: err } = await request;
      setLoading(false);
      if (err) return setError('Could not load receipts. Check your connection.');
      const page = (data ?? []) as unknown as Row[];
      setRows((prev) => (offset === 0 ? page : [...prev, ...page]));
      setMore(page.length === PAGE);
    },
    [storeId, query],
  );

  useEffect(() => {
    const timer = setTimeout(() => load(0), 300);
    return () => clearTimeout(timer);
  }, [load]);

  if (!active) return null;
  const currency = active.store.currency;

  return (
    <KeyboardAvoidingView style={styles.page} behavior="padding">
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.title}>
          Receipts
        </Text>
        <Field
          label="Find by receipt number"
          value={query}
          onChangeText={setQuery}
          keyboardType="number-pad"
          placeholder="e.g. 12"
        />
        <ErrorText message={error} />
        {rows.length === 0 && !loading && !error ? <Muted>No receipts yet.</Muted> : null}
        {rows.map((row) => (
          <Pressable
            key={row.id}
            accessibilityRole="button"
            onPress={() => router.navigate({ pathname: '/receipt', params: { id: row.id } })}
            style={styles.row}>
            <View style={styles.grow}>
              <Text style={styles.name}>{receiptLabel(row.receipt_no)}</Text>
              <Text style={styles.meta}>
                {timeAgo(row.created_at)} · {PAYMENT_LABEL[row.payment_method]}
                {catalog.memberName(row.cashier_id) ? ` · ${catalog.memberName(row.cashier_id)}` : ''}
              </Text>
            </View>
            {row.voided_at ? <Text style={styles.voided}>VOIDED</Text> : null}
            <Text style={[styles.total, row.voided_at ? styles.struck : null]}>{money(row.total, currency)}</Text>
          </Pressable>
        ))}
        {more ? <Button title="Load more" variant="secondary" loading={loading} onPress={() => load(rows.length)} /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.cream },
  content: { padding: 20, gap: 12, paddingBottom: 40 },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: Colors.mocha,
    borderBottomWidth: 3,
    borderBottomColor: Colors.gold,
    alignSelf: 'flex-start',
    paddingBottom: 4,
  },
  row: {
    minHeight: Layout.minTapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.white,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.gold,
    padding: 12,
  },
  grow: { flex: 1 },
  name: { fontSize: 16, fontWeight: '700', color: Colors.espresso },
  meta: { fontSize: 13, color: Colors.grey },
  total: { fontSize: 16, fontWeight: '700', color: Colors.terracotta },
  struck: { textDecorationLine: 'line-through', color: Colors.grey },
  voided: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.white,
    backgroundColor: Colors.grey,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
});
