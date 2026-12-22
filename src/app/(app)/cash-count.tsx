import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Columns } from '@/components/columns';
import { Screen } from '@/components/screen';
import { Button, Card, ErrorText, Field, Heading, Muted, Notice } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { money, parseMoney } from '@/lib/format';
import { shareText } from '@/lib/share';
import { dayKey, fetchSales, noCostNote, profitSummary } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import { useSalesSync } from '@/lib/sync-sales';

type Today = {
  cashSales: number;
  cashCount: number;
  /** utang paid back in cash (goes in the drawer) and by GCash (does not) */
  tabCash: number;
  tabGcash: number;
  sales: number;
  total: number;
  profit: number;
  noCost: number;
  byMethod: Record<string, number>;
  top: { name: string; qty: number }[];
  day: string;
};

const cents = (n: number) => Math.round(n * 100);

// End of day: compare the cash in the drawer with what today's sales say it should be.
export default function CashCountScreen() {
  const { active } = useAuth();
  const { pending } = useSalesSync();
  const [today, setToday] = useState<Today | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [floatText, setFloatText] = useState('');
  const [countedText, setCountedText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const storeId = active?.store.id;
  const zone = active?.store.time_zone ?? 'Asia/Manila';

  useEffect(() => {
    if (!storeId) return;
    let cancelled = false;
    (async () => {
      try {
        const since = new Date(Date.now() - 36 * 3_600_000).toISOString(); // covers "today" in any time zone
        const todayKey = dayKey(Date.now(), zone);
        const sales = (await fetchSales(storeId, since)).filter((s) => dayKey(s.created_at, zone) === todayKey);
        const { data: entries, error: err } = await supabase
          .from('customer_tab_entries')
          .select('amount, created_at, payment_method')
          .eq('store_id', storeId)
          .is('sale_id', null) // payments on the tab, not utang sales or voids
          .lt('amount', 0)
          .gte('created_at', since);
        if (err) throw err;
        const paid = (entries ?? []).filter((e) => dayKey(e.created_at, zone) === todayKey);
        const paidBy = (gcash: boolean) =>
          paid.filter((e) => (e.payment_method === 'ewallet') === gcash).reduce((sum, e) => sum - cents(e.amount), 0) / 100;
        if (cancelled) return;
        const cash = sales.filter((s) => s.payment_method === 'cash');
        const byMethod: Record<string, number> = {};
        const perItem = new Map<string, { name: string; qty: number }>();
        for (const s of sales) {
          byMethod[s.payment_method] = (byMethod[s.payment_method] ?? 0) + cents(s.total);
          for (const item of s.sale_items) {
            const row = perItem.get(item.product_id) ?? { name: item.product_name, qty: 0 };
            row.qty = Math.round((row.qty + item.quantity) * 1000) / 1000;
            perItem.set(item.product_id, row);
          }
        }
        setToday({
          ...profitSummary(sales),
          byMethod: Object.fromEntries(Object.entries(byMethod).map(([k, v]) => [k, v / 100])),
          top: [...perItem.values()].sort((a, b) => b.qty - a.qty).slice(0, 5),
          day: todayKey,
          cashSales: cash.reduce((sum, s) => sum + cents(s.total), 0) / 100,
          cashCount: cash.length,
          tabCash: paidBy(false),
          tabGcash: paidBy(true),
          sales: sales.length,
          total: sales.reduce((sum, s) => sum + cents(s.total), 0) / 100,
        });
      } catch {
        if (!cancelled) setError('Could not load today’s sales. Check your connection.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [storeId, zone]);

  if (!active) return null;
  if (active.role === 'cashier') {
    return (
      <Screen title="Cash count">
        <Card>
          <Muted>Only the owner and co-managers can count the cash.</Muted>
        </Card>
      </Screen>
    );
  }
  const currency = active.store.currency;
  const float = floatText.trim() === '' ? 0 : parseMoney(floatText);
  const counted = countedText.trim() === '' ? null : parseMoney(countedText);
  const expected = today && float !== null ? Math.round((float + today.cashSales + today.tabCash) * 100) / 100 : null;
  const diff = expected !== null && counted !== null ? Math.round((counted - expected) * 100) / 100 : null;

  async function shareSummary() {
    if (!today) return;
    const label: Record<string, string> = { cash: 'Cash', ewallet: 'E-wallet', card: 'Card', utang: 'Utang' };
    const lines = [
      `${active!.store.name}: summary for ${today.day}`,
      '',
      `Sales: ${money(today.total, currency)} (${today.sales} sale${today.sales === 1 ? '' : 's'})`,
      ...(active!.role === 'owner' ? [`Est. profit: ${money(today.profit, currency)}`, ...(today.noCost > 0 ? [`  (${noCostNote(today.noCost, currency)})`] : [])] : []),
      ...Object.entries(today.byMethod).map(([m, v]) => `  ${label[m] ?? m}: ${money(v, currency)}`),
      `Utang paid in cash: ${money(today.tabCash, currency)}`,
      ...(today.tabGcash > 0 ? [`Utang paid by GCash: ${money(today.tabGcash, currency)}`] : []),
    ];
    if (expected !== null) lines.push(`Drawer should have: ${money(expected, currency)}`);
    if (counted !== null && diff !== null) {
      lines.push(
        `Drawer counted: ${money(counted, currency)} (${diff === 0 ? 'exact' : diff < 0 ? `short ${money(-diff, currency)}` : `over ${money(diff, currency)}`})`,
      );
    }
    if (today.top.length > 0) {
      lines.push('', 'Top sellers:');
      today.top.forEach((t, i) => lines.push(`${i + 1}. ${t.name} × ${t.qty}`));
    }
    const result = await shareText(lines.join('\n'), 'Daily summary');
    setNotice(result === 'copied' ? 'Summary copied. Paste it in Messenger.' : result === 'failed' ? 'Could not share the summary.' : null);
  }

  return (
    <Screen title="Cash count" width="list">
      <ErrorText message={error} />
      {pending.length > 0 ? (
        <ErrorText
          message={`${pending.length} sale${pending.length === 1 ? ' is' : 's are'} still waiting to upload from this phone, so the total below is not complete yet.`}
        />
      ) : null}
      <Columns>
        <>
      {today ? (
        <Card>
          <Heading>Today so far</Heading>
          <Line label={`${today.sales} sale${today.sales === 1 ? '' : 's'} in total`} value={money(today.total, currency)} />
          <Line label={`Cash sales (${today.cashCount})`} value={money(today.cashSales, currency)} />
          <Line label="Utang paid in cash" value={money(today.tabCash, currency)} />
          {today.tabGcash > 0 ? <Line label="Utang paid by GCash (not in the drawer)" value={money(today.tabGcash, currency)} /> : null}
          <Muted>Voided sales are left out. Card, e-wallet and utang sales never go into the drawer.</Muted>
        </Card>
      ) : error ? null : (
        <Muted>Loading today’s sales…</Muted>
      )}
      <Card>
        <Field
          label="Cash you started the day with (change fund)"
          value={floatText}
          onChangeText={setFloatText}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />
        <Field
          label="Cash in the drawer now"
          value={countedText}
          onChangeText={setCountedText}
          keyboardType="decimal-pad"
          placeholder="Count it and type the total"
        />
      </Card>
        </>
        <>
      {expected !== null ? (
        <Card>
          <Line label="The drawer should have" value={money(expected, currency)} />
          {diff !== null ? (
            <>
              <Text style={[styles.result, diff === 0 ? styles.ok : styles.off]}>
                {diff === 0
                  ? 'Exact. Nothing is missing.'
                  : diff < 0
                    ? `Short by ${money(Math.abs(diff), currency)}`
                    : `Over by ${money(diff, currency)}`}
              </Text>
              {diff !== 0 ? (
                <Muted>
                  Check for sales that were not rung up, change given wrongly, money taken out for supplies, or a voided
                  sale that was not refunded.
                </Muted>
              ) : null}
            </>
          ) : null}
        </Card>
      ) : null}
      {today ? (
        <>
          <Button title="Share today’s summary" variant="secondary" onPress={shareSummary} />
          <Notice message={notice} />
        </>
      ) : null}
        </>
      </Columns>
    </Screen>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowText}>{label}</Text>
      <Text style={[styles.rowText, styles.bold]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  rowText: { fontSize: 15, color: Colors.espresso, flexShrink: 1 },
  bold: { fontWeight: '700' },
  result: { fontSize: 20, fontWeight: '700', marginTop: 4 },
  ok: { color: '#4f7d4a' },
  off: { color: Colors.danger },
});
