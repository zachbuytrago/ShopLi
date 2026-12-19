import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, Card, ErrorText, Heading, Muted, Notice } from '@/components/ui';
import { Colors, Layout } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { money } from '@/lib/format';
import { supabase } from '@/lib/supabase';

const CURRENCIES = ['PHP', 'USD', 'SGD', 'MYR', 'IDR', 'THB', 'VND'];
const ZONES = ['Asia/Manila', 'Asia/Singapore', 'Asia/Kuala_Lumpur', 'Asia/Jakarta', 'Asia/Bangkok', 'Asia/Ho_Chi_Minh'];

// Currency and time zone belong to the store (receipts and reports use them). Only the owner changes them.
export default function RegionScreen() {
  const { active, refresh } = useAuth();
  const [currency, setCurrency] = useState(active?.store.currency ?? 'PHP');
  const [zone, setZone] = useState(active?.store.time_zone ?? 'Asia/Manila');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  if (!active) return null;
  const isOwner = active.role === 'owner';
  const changed = currency !== active.store.currency || zone !== active.store.time_zone;

  async function save() {
    setError(null);
    setNotice(null);
    setBusy(true);
    const { error: err } = await supabase
      .from('stores')
      .update({ currency, time_zone: zone })
      .eq('id', active!.store.id);
    setBusy(false);
    if (err) return setError(err.message);
    await refresh();
    setNotice('Saved. Receipts and prices now use these settings.');
  }

  return (
    <Screen title="Region and language">
      <Card>
        <Heading>Language</Heading>
        <Muted>English. Filipino is planned for a later update.</Muted>
      </Card>
      <Card>
        <Heading>Currency</Heading>
        <Muted>Example: {money(1234.5, currency)}</Muted>
        <Chips options={CURRENCIES} value={currency} onChange={setCurrency} disabled={!isOwner} />
      </Card>
      <Card>
        <Heading>Time zone</Heading>
        <Muted>Used for receipt times and daily totals.</Muted>
        <Chips options={ZONES} value={zone} onChange={setZone} disabled={!isOwner} label={(z) => z.split('/')[1].replace('_', ' ')} />
      </Card>
      {isOwner ? (
        <>
          <ErrorText message={error} />
          <Notice message={notice} />
          <Button title="Save" onPress={save} loading={busy} disabled={!changed} />
        </>
      ) : (
        <Muted>Only the owner can change the store’s currency and time zone.</Muted>
      )}
    </Screen>
  );
}

function Chips({
  options,
  value,
  onChange,
  disabled,
  label = (o) => o,
}: {
  options: string[];
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
  label?: (o: string) => string;
}) {
  return (
    <View style={styles.chips}>
      {options.map((o) => (
        <Pressable
          key={o}
          accessibilityRole="button"
          accessibilityState={{ selected: o === value, disabled }}
          disabled={disabled}
          onPress={() => onChange(o)}
          style={[styles.chip, o === value && styles.chipOn]}>
          <Text style={[styles.chipText, o === value && styles.chipTextOn]}>{label(o)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: Layout.minTapTarget,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.gold,
    justifyContent: 'center',
    backgroundColor: Colors.white,
  },
  chipOn: { backgroundColor: Colors.terracotta, borderColor: Colors.terracotta },
  chipText: { fontSize: 15, fontWeight: '600', color: Colors.mocha },
  chipTextOn: { color: Colors.white },
});
