import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card, ErrorText, Muted, Toggle } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useCountStock } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

/** Turns stock counting on or off for the whole store. It asks first, because every phone in the store changes with it. */
export function CountStockCard({ storeId, onSaved }: { storeId: string; onSaved: () => Promise<void> }) {
  const counting = useCountStock();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function apply() {
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.from('stores').update({ count_stock: !counting }).eq('id', storeId);
    if (!err) await onSaved();
    setBusy(false);
    if (err) return setError(err.message || 'Could not save. Check your connection.');
    setAsking(false);
  }

  return (
    <Card>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <Text style={styles.label}>Count stock</Text>
          <Muted>Track how many of each product you have. Turn off to just flag items as running low.</Muted>
        </View>
        <Toggle
          value={asking ? !counting : counting}
          onValueChange={() => {
            setError(null);
            setAsking(!asking);
          }}
          disabled={busy}
          accessibilityLabel="Count stock"
        />
      </View>
      {asking ? (
        <>
          <Text style={styles.confirm}>
            {counting
              ? 'Stock numbers will be hidden and sales won’t lower them. You can turn this back on later.'
              : 'Stock numbers are where you left them. Recount in Inventory when you can.'}
          </Text>
          <Button title={counting ? 'Stop counting stock' : 'Count stock again'} onPress={apply} loading={busy} />
          <Button title="Cancel" variant="secondary" onPress={() => setAsking(false)} disabled={busy} />
        </>
      ) : null}
      <ErrorText message={error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchText: { flex: 1, gap: 2 },
  confirm: { fontSize: 15, color: Colors.espresso },
  label: { fontSize: 16, fontWeight: '600', color: Colors.espresso },
});
