import { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import QRCode from 'react-native-qrcode-svg';

import { Badge, Button, Card, ErrorText, Heading, Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { ROLE_LABEL, useAuth } from '@/lib/auth';
import { JOIN_PREFIX } from '@/lib/join-code';
import { supabase } from '@/lib/supabase';

/** Who you are, which store, and (for the Owner) the invite code and cashier-utang switch. */
export function AccountPanel() {
  const { active, displayName, refresh, signOut } = useAuth();
  const storeId = active?.store.id;
  const isOwner = active?.role === 'owner';

  const [code, setCode] = useState<string | null>(null);
  const [confirmNewCode, setConfirmNewCode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!storeId || !isOwner) return;
    let cancelled = false;
    supabase.rpc('get_invite_code', { p_store_id: storeId }).then(({ data }) => {
      if (!cancelled) setCode(data ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [storeId, isOwner]);

  if (!active) return null;

  async function newCode() {
    if (!confirmNewCode) {
      setConfirmNewCode(true); // two taps, so the old code is not dropped by accident
      return;
    }
    setConfirmNewCode(false);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('regenerate_invite_code', { p_store_id: active!.store.id });
    if (rpcError) setError(rpcError.message);
    else setCode(data);
  }

  async function setCashierUtang(value: boolean) {
    setError(null);
    const { error: updateError } = await supabase
      .from('stores')
      .update({ allow_cashier_utang: value })
      .eq('id', active!.store.id);
    if (updateError) setError(updateError.message);
    else await refresh();
  }

  return (
    <View style={styles.column}>
      <Card>
        <Heading>{displayName ?? 'You'}</Heading>
        <Badge label={ROLE_LABEL[active.role]} />
        <Text style={styles.store}>{active.store.name}</Text>
        {active.store.tagline ? <Muted>{active.store.tagline}</Muted> : null}
      </Card>

      {isOwner ? (
        <Card>
          <Heading>Invite your family</Heading>
          <Muted>Share this code. People who enter it join as Cashiers.</Muted>
          <Text selectable style={styles.code}>
            {code ? `${code.slice(0, 3)} ${code.slice(3)}` : '…'}
          </Text>
          {code ? (
            <View style={styles.qr}>
              <QRCode value={`${JOIN_PREFIX}${code}`} size={160} />
              <Muted>Or let them scan this on the “Join a store” screen.</Muted>
            </View>
          ) : null}
          <Button
            title={confirmNewCode ? 'Tap again: the old code stops working' : 'Make a new code'}
            variant="secondary"
            onPress={newCode}
          />
          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={styles.switchLabel}>Cashiers can sell on utang</Text>
              <Muted>Lets cashiers charge a customer’s tab at checkout.</Muted>
            </View>
            <Switch
              value={active.store.allow_cashier_utang}
              onValueChange={setCashierUtang}
              trackColor={{ true: Colors.terracotta, false: Colors.gold }}
              accessibilityLabel="Cashiers can sell on utang"
            />
          </View>
          <ErrorText message={error} />
        </Card>
      ) : null}

      <Button title="Log out" variant="secondary" onPress={signOut} />
    </View>
  );
}

const styles = StyleSheet.create({
  column: { gap: 16, width: '100%', maxWidth: 520 },
  store: { fontSize: 18, fontWeight: '600', color: Colors.espresso },
  qr: { alignItems: 'center', gap: 8, paddingVertical: 8 },
  code: { fontSize: 36, fontWeight: '700', letterSpacing: 4, color: Colors.terracotta, textAlign: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchText: { flex: 1, gap: 2 },
  switchLabel: { fontSize: 16, fontWeight: '600', color: Colors.espresso },
});
