import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Pager, usePage } from '@/components/pager';
import type { ScrollHandle } from '@/components/screen';
import { Cell, Table, TableRow } from '@/components/table';
import { Button, Card, ErrorText, Field, Heading, Muted } from '@/components/ui';
import { Colors, Fonts, Layout } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { money } from '@/lib/format';
import { CONTENT_WIDTH, FitButtonsContext, useWide } from '@/lib/layout';
import { supabase } from '@/lib/supabase';

type Customer = { id: string; name: string; phone: string | null; credit_balance: number };

const PAGE_SIZE = 20;

// The computer layout shows customers as a table with these columns.
const COLUMNS = [
  { label: 'Name', flex: 3 },
  { label: 'Phone', flex: 2 },
  { label: 'Owes', flex: 2, align: 'right' },
] as const;

// Customers and what they owe (utang). Owners and co-managers manage them; the database enforces it.
export default function CustomersScreen() {
  const router = useRouter();
  const { active } = useAuth();
  const wide = useWide();
  const [rows, setRows] = useState<Customer[]>([]);
  const [query, setQuery] = useState('');
  const [owingOnly, setOwingOnly] = useState(false);
  const [page, setPage] = usePage(`${query}|${owingOnly}`);
  const scrollRef = useRef<ScrollHandle>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const storeId = active?.store.id;
  const canManage = active?.role === 'owner' || active?.role === 'co_manager';

  const load = useCallback(async () => {
    if (!storeId) return;
    const { data, error: err } = await supabase
      .from('customers')
      .select('id, name, phone, credit_balance')
      .eq('store_id', storeId)
      .order('name');
    if (err) setError('Could not load customers. Check your connection.');
    else setRows((data ?? []) as Customer[]);
  }, [storeId]);

  // reload whenever the screen comes back into view (after a payment or edit)
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!active) return null;
  const currency = active.store.currency;

  if (!canManage) {
    return (
      <View style={styles.page}>
        <Card>
          <Muted>Only the owner and co-managers can see customer tabs.</Muted>
        </Card>
      </View>
    );
  }

  async function add() {
    setError(null);
    if (!name.trim()) return setError('Enter the customer’s name.');
    setBusy(true);
    const { data, error: err } = await supabase
      .from('customers')
      .insert({ store_id: storeId!, name: name.trim(), phone: phone.trim() || null })
      .select('id, name, phone, credit_balance')
      .single();
    setBusy(false);
    if (err || !data) return setError(err?.message ?? 'Could not add the customer.');
    setRows((prev) => [...prev, data as Customer].sort((a, b) => a.name.localeCompare(b.name)));
    setName('');
    setPhone('');
    setAdding(false);
  }

  const q = query.trim().toLowerCase();
  const visible = rows.filter(
    (c) =>
      (!owingOnly || c.credit_balance > 0) &&
      (!q || c.name.toLowerCase().includes(q) || (c.phone ?? '').includes(q)),
  );
  const totalOwed = rows.reduce((sum, c) => sum + Math.round(c.credit_balance * 100), 0) / 100;

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <FitButtonsContext.Provider value={wide}>
        <ScrollView ref={scrollRef} contentContainerStyle={[styles.page, wide && styles.pageWide]} keyboardShouldPersistTaps="handled">
          <View style={wide ? styles.headWide : null}>
            <Text accessibilityRole="header" style={styles.title}>
              Customers
            </Text>
            {wide && !adding ? <Button title="+ Add customer" onPress={() => setAdding(true)} /> : null}
          </View>
          <Card>
            <Muted>Total owed to the store</Muted>
            <Text style={styles.big}>{money(totalOwed, currency)}</Text>
          </Card>

          {adding ? (
            <Card style={wide ? styles.addWide : undefined}>
              <Heading>New customer</Heading>
              <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Aling Nena" autoFocus />
              <Field label="Phone (optional)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
              <ErrorText message={error} />
              <Button title="Save customer" onPress={add} loading={busy} />
              <Button title="Cancel" variant="secondary" onPress={() => setAdding(false)} />
            </Card>
          ) : wide ? null : (
            <Button title="+ Add customer" onPress={() => setAdding(true)} />
          )}

          <View style={wide ? styles.filterBar : styles.filterStack}>
            <View style={wide ? styles.flexWide : null}>
              <Field label="Search" value={query} onChangeText={setQuery} placeholder="Name or phone" />
            </View>
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: owingOnly }}
              onPress={() => setOwingOnly((on) => !on)}
              style={[styles.chip, wide && styles.chipWide, owingOnly && styles.chipOn]}>
              <Text style={[styles.chipText, owingOnly && styles.chipTextOn]}>With utang only</Text>
            </Pressable>
          </View>
          {!adding ? <ErrorText message={error} /> : null}

          {visible.length === 0 ? <Muted>{rows.length === 0 ? 'No customers yet.' : 'No matches.'}</Muted> : null}
          {wide && visible.length > 0 ? (
            <Table columns={COLUMNS}>
              {visible.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE).map((c) => (
                <TableRow key={c.id} label={c.name} onPress={() => router.navigate({ pathname: '/customer', params: { id: c.id } })}>
                  <Cell flex={COLUMNS[0].flex} strong>
                    {c.name}
                  </Cell>
                  <Cell flex={COLUMNS[1].flex} muted>
                    {c.phone ?? '—'}
                  </Cell>
                  <Cell flex={COLUMNS[2].flex} align="right">
                    <Text style={[styles.owed, c.credit_balance <= 0 && styles.clear]}>
                      {c.credit_balance > 0 ? money(c.credit_balance, currency) : 'Paid up'}
                    </Text>
                  </Cell>
                </TableRow>
              ))}
            </Table>
          ) : null}
          {(wide ? [] : visible.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE)).map((c) => (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              onPress={() => router.navigate({ pathname: '/customer', params: { id: c.id } })}
              style={styles.row}>
              <View style={styles.flex}>
                <Text style={styles.name}>{c.name}</Text>
                {c.phone ? <Text style={styles.meta}>{c.phone}</Text> : null}
              </View>
              <Text style={[styles.owed, c.credit_balance <= 0 && styles.clear]}>
                {c.credit_balance > 0 ? money(c.credit_balance, currency) : 'Paid up'}
              </Text>
            </Pressable>
          ))}
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={visible.length}
            onChange={(next) => {
              setPage(next);
              scrollRef.current?.scrollTo({ y: 0, animated: false });
            }}
          />
        </ScrollView>
      </FitButtonsContext.Provider>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Colors.cream },
  page: { padding: 20, gap: 12, paddingBottom: 40, backgroundColor: Colors.cream },
  pageWide: { width: '100%', maxWidth: CONTENT_WIDTH.list, padding: 24, alignSelf: 'center' },
  headWide: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  addWide: { maxWidth: 560 },
  filterStack: { gap: 12 },
  filterBar: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  flexWide: { flex: 1 },
  title: { fontSize: 32, lineHeight: 38, fontFamily: Fonts.heading, color: Colors.mocha },
  big: { fontSize: 26, fontWeight: '700', color: Colors.ink },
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
  name: { fontSize: 16, fontWeight: '700', color: Colors.espresso },
  meta: { fontSize: 13, color: Colors.grey },
  owed: { fontSize: 16, fontWeight: '700', color: Colors.ink },
  clear: { color: Colors.grey, fontWeight: '400' },
  chip: {
    alignSelf: 'flex-start',
    minHeight: Layout.minTapTarget,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.gold,
    justifyContent: 'center',
    backgroundColor: Colors.white,
  },
  // Sits on the same line as the search box, so it lines up with the box rather than its label.
  chipWide: { alignSelf: 'flex-end' },
  chipOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  chipText: { fontSize: 15, fontWeight: '600', color: Colors.mocha },
  chipTextOn: { color: Colors.white },
});
