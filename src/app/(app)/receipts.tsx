import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Pager, usePage } from '@/components/pager';
import { ReceiptView } from '@/components/receipt-view';
import type { ScrollHandle } from '@/components/screen';
import { Cell, Table, TableRow } from '@/components/table';
import { Card, ErrorText, Muted } from '@/components/ui';
import { Colors, Fonts, Layout } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { money } from '@/lib/format';
import { CONTENT_WIDTH, useWide } from '@/lib/layout';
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

/** Which days to show: everything, or one day (`day` is that day's midnight in ms, `today` is today's). */
type DateFilter = { mode: 'all' } | { mode: 'today' | 'yesterday' | 'pick'; day: number; today: number };

const PAGE_SIZE = 20;

// The computer layout shows receipts as a table with these columns.
const COLUMNS = [
  { label: 'Receipt', flex: 2 },
  { label: 'Date and time', flex: 3 },
  { label: 'Payment', flex: 2 },
  { label: 'Cashier', flex: 3 },
  { label: 'Total', flex: 3, align: 'right' },
] as const;

// The time in ms. Only read in tap handlers, never while drawing the screen.
const clockMs = () => Date.now();

function midnight(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** The midnight `days` days after (or before, if negative) a given midnight. Calendar-safe. */
function addDays(dayMs: number, days: number): number {
  const d = new Date(dayMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
}

function hourLabel(hour: number): string {
  if (hour === 0) return 'Start of day';
  if (hour === 24) return 'End of day';
  if (hour === 12) return '12 PM';
  return hour < 12 ? `${hour} AM` : `${hour - 12} PM`;
}

function dayLabel(dayMs: number): string {
  return new Date(dayMs).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

// Past sales, newest first, a page at a time. The database already limits cashiers to their own sales; the owner and co-managers see all.
export default function ReceiptsScreen() {
  const router = useRouter();
  const { active } = useAuth();
  const catalog = useCatalog();
  const wide = useWide();
  const scrollRef = useRef<ScrollHandle>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [date, setDate] = useState<DateFilter>({ mode: 'all' });
  // The receipt shown beside the table on a computer.
  const [openId, setOpenId] = useState<string | null>(null);
  const [hours, setHours] = useState<{ from: number; to: number }>({ from: 0, to: 24 });
  const storeId = active?.store.id;
  const digits = query.replace(/\D/g, '');
  const dayStart = date.mode === 'all' ? null : date.day;
  const [page, setPage] = usePage(`${digits}|${dayStart ?? ''}|${hours.from}-${hours.to}`);

  const load = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    setError(null);
    let request = supabase
      .from('sales')
      .select('id, receipt_no, total, payment_method, cashier_id, created_at, voided_at', { count: 'exact' })
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (digits) request = request.eq('receipt_no', Number(digits));
    if (dayStart !== null) {
      // Hours count from that day's midnight on this phone's clock (the store's time zone)
      const start = new Date(dayStart + hours.from * 3_600_000);
      const end = hours.to === 24 ? new Date(addDays(dayStart, 1)) : new Date(dayStart + hours.to * 3_600_000);
      request = request.gte('created_at', start.toISOString()).lt('created_at', end.toISOString());
    }
    const { data, count, error: err } = await request;
    setLoading(false);
    if (err) return setError('Could not load receipts. Check your connection.');
    setRows((data ?? []) as unknown as Row[]);
    setTotal(count ?? 0);
  }, [storeId, digits, dayStart, hours, page]);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  if (!active) return null;
  const currency = active.store.currency;

  function chooseDate(mode: 'all' | 'today' | 'yesterday' | 'pick') {
    if (mode === 'all') return setDate({ mode: 'all' });
    const today = midnight(clockMs());
    const day = mode === 'yesterday' ? addDays(today, -1) : mode === 'pick' && date.mode !== 'all' ? date.day : today;
    setDate({ mode, day, today });
  }

  function stepDay(days: number) {
    if (date.mode === 'all') return;
    const day = addDays(date.day, days);
    if (day > date.today) return;
    setDate({ mode: 'pick', day, today: date.today });
  }

  function stepHour(which: 'from' | 'to', by: number) {
    setHours((h) => {
      const next = { ...h, [which]: h[which] + by };
      if (next.from < 0 || next.to > 24 || next.from >= next.to) return h;
      return next;
    });
  }

  const wholeDay = hours.from === 0 && hours.to === 24;
  const DATE_MODES = [
    { mode: 'all', label: 'All' },
    { mode: 'today', label: 'Today' },
    { mode: 'yesterday', label: 'Yesterday' },
    { mode: 'pick', label: 'Pick day' },
  ] as const;

  return (
    <KeyboardAvoidingView style={styles.page} behavior="padding">
      <ScrollView ref={scrollRef} contentContainerStyle={[styles.content, wide && styles.contentWide]} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.title}>
          Receipts
        </Text>

        <View style={wide ? styles.filterBar : styles.filterStack}>
          <View style={[styles.searchBox, wide && styles.searchWide]}>
            <Ionicons name="search-outline" size={20} color={Colors.grey} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              keyboardType="number-pad"
              placeholder="Receipt number"
              placeholderTextColor={Colors.placeholder}
              accessibilityLabel="Find by receipt number"
              style={styles.searchInput}
            />
            {query ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} style={styles.clearBtn}>
                <Ionicons name="close-circle" size={20} color={Colors.placeholder} />
              </Pressable>
            ) : null}
          </View>

          <View style={[styles.segments, wide && styles.segmentsWide]}>
            {DATE_MODES.map(({ mode, label }) => {
              const on = date.mode === mode;
              return (
                <Pressable
                  key={mode}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => chooseDate(mode)}
                  style={[styles.segment, wide ? styles.segmentWide : styles.segmentFill, on && styles.segmentOn]}>
                  <Text style={[styles.segmentText, on && styles.segmentTextOn]} numberOfLines={1}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {date.mode !== 'all' ? (
          <View style={[styles.filterCard, wide && styles.filterCardWide]}>
            {date.mode === 'pick' ? (
              <Stepper
                label="Day"
                value={dayLabel(date.day)}
                onPrev={() => stepDay(-1)}
                onNext={() => stepDay(1)}
                nextDisabled={date.day >= date.today}
              />
            ) : (
              <Text style={styles.dayText}>{dayLabel(date.day)}</Text>
            )}
            <Stepper
              label="From"
              value={hourLabel(hours.from)}
              onPrev={() => stepHour('from', -1)}
              onNext={() => stepHour('from', 1)}
              prevDisabled={hours.from <= 0}
              nextDisabled={hours.from + 1 >= hours.to}
            />
            <Stepper
              label="To"
              value={hourLabel(hours.to)}
              onPrev={() => stepHour('to', -1)}
              onNext={() => stepHour('to', 1)}
              prevDisabled={hours.to - 1 <= hours.from}
              nextDisabled={hours.to >= 24}
            />
            {!wholeDay ? (
              <Pressable accessibilityRole="button" onPress={() => setHours({ from: 0, to: 24 })} hitSlop={6} style={styles.reset}>
                <Text style={styles.resetText}>Whole day</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <Text style={styles.count}>
          {loading ? 'Loading…' : `${total} receipt${total === 1 ? '' : 's'}`}
        </Text>
        <ErrorText message={error} />
        {rows.length === 0 && !loading && !error ? (
          <Muted>{date.mode === 'all' && !digits ? 'No receipts yet.' : 'No receipts match these filters.'}</Muted>
        ) : null}
        {wide ? (
          <View style={styles.split}>
            <View style={styles.splitMain}>
              {rows.length > 0 ? (
              <Table columns={COLUMNS}>
                {rows.map((row) => (
                  <TableRow
                    key={row.id}
                    label={receiptLabel(row.receipt_no)}
                    selected={openId === row.id}
                    onPress={() => setOpenId(row.id)}>
                    <Cell flex={COLUMNS[0].flex} strong>
                      {receiptLabel(row.receipt_no)}
                    </Cell>
                    <Cell flex={COLUMNS[1].flex}>{timeLabel(row.created_at)}</Cell>
                    <Cell flex={COLUMNS[2].flex}>{PAYMENT_LABEL[row.payment_method]}</Cell>
                    <Cell flex={COLUMNS[3].flex} muted>
                      {catalog.memberName(row.cashier_id) ?? '—'}
                    </Cell>
                    <Cell flex={COLUMNS[4].flex} align="right">
                      <View style={styles.totalCell}>
                        {row.voided_at ? <Text style={styles.voided}>VOIDED</Text> : null}
                        <Text style={[styles.total, row.voided_at ? styles.struck : null]}>{money(row.total, currency)}</Text>
                      </View>
                    </Cell>
                  </TableRow>
                ))}
              </Table>
              ) : null}
            </View>
            <View style={styles.splitSide}>
              {openId ? (
                <ReceiptView
                  key={openId}
                  id={openId}
                  panel
                  onVoided={(id) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, voided_at: new Date().toISOString() } : r)))}
                />
              ) : (
                <Card>
                  <Muted>Click a receipt to see it here.</Muted>
                </Card>
              )}
            </View>
          </View>
        ) : null}
        {!wide ? rows.map((row) => (
          <Pressable
            key={row.id}
            accessibilityRole="button"
            onPress={() => router.navigate({ pathname: '/receipt', params: { id: row.id } })}
            style={styles.row}>
            <View style={styles.grow}>
              <Text style={styles.name}>{receiptLabel(row.receipt_no)}</Text>
              <Text style={styles.meta}>
                {timeLabel(row.created_at)} · {PAYMENT_LABEL[row.payment_method]}
                {catalog.memberName(row.cashier_id) ? ` · ${catalog.memberName(row.cashier_id)}` : ''}
              </Text>
            </View>
            {row.voided_at ? <Text style={styles.voided}>VOIDED</Text> : null}
            <Text style={[styles.total, row.voided_at ? styles.struck : null]}>{money(row.total, currency)}</Text>
          </Pressable>
        )) : null}
        <Pager
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          onChange={(next) => {
            setPage(next);
            scrollRef.current?.scrollTo({ y: 0, animated: false });
          }}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** A label with ‹ value › arrows, for stepping a day or an hour. */
function Stepper({
  label,
  value,
  onPrev,
  onNext,
  prevDisabled,
  nextDisabled,
}: {
  label: string;
  value: string;
  onPrev: () => void;
  onNext: () => void;
  prevDisabled?: boolean;
  nextDisabled?: boolean;
}) {
  return (
    <View style={styles.stepper}>
      <Text style={styles.stepLabel}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Earlier ${label.toLowerCase()}`}
        disabled={prevDisabled}
        onPress={onPrev}
        style={[styles.stepBtn, prevDisabled && styles.off]}>
        <Ionicons name="chevron-back" size={20} color={Colors.mocha} />
      </Pressable>
      <Text style={styles.stepValue} numberOfLines={1}>
        {value}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Later ${label.toLowerCase()}`}
        disabled={nextDisabled}
        onPress={onNext}
        style={[styles.stepBtn, nextDisabled && styles.off]}>
        <Ionicons name="chevron-forward" size={20} color={Colors.mocha} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.cream },
  content: { padding: 20, gap: 12, paddingBottom: 40 },
  contentWide: { width: '100%', maxWidth: CONTENT_WIDTH.wide, padding: 24, alignSelf: 'center' },
  filterStack: { gap: 12 },
  filterBar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  searchWide: { flex: 1 },
  segmentsWide: { flexShrink: 0 },
  segmentFill: { flex: 1 },
  segmentWide: { minHeight: 44, paddingHorizontal: 18 },
  filterCardWide: { maxWidth: 520 },
  split: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  splitMain: { flex: 1, minWidth: 0 },
  splitSide: { width: 380 },
  totalCell: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 32, lineHeight: 38, fontFamily: Fonts.heading, color: Colors.mocha },
  searchBox: {
    minHeight: Layout.minTapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
  },
  searchInput: { flex: 1, minHeight: Layout.minTapTarget, fontSize: 16, color: Colors.espresso },
  clearBtn: { padding: 4 },
  segments: { flexDirection: 'row', gap: 6 },
  segment: {
    minHeight: 40,
    paddingHorizontal: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  segmentText: { fontSize: 14, fontWeight: '600', color: Colors.mocha },
  segmentTextOn: { color: Colors.white },
  filterCard: { backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.gold, padding: 12, gap: 8 },
  dayText: { fontSize: 15, fontWeight: '700', color: Colors.espresso },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepLabel: { width: 44, fontSize: 14, color: Colors.grey },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: { flex: 1, textAlign: 'center', fontSize: 15, fontWeight: '600', color: Colors.espresso },
  off: { opacity: 0.35 },
  reset: { alignSelf: 'flex-end' },
  resetText: { fontSize: 14, fontWeight: '600', color: Colors.terracotta },
  count: { fontSize: 13, color: Colors.grey },
  row: {
    minHeight: Layout.minTapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.gold,
    padding: 12,
  },
  grow: { flex: 1 },
  name: { fontSize: 16, fontWeight: '700', color: Colors.espresso },
  meta: { fontSize: 13, color: Colors.grey },
  total: { fontSize: 16, fontWeight: '700', color: Colors.ink },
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
