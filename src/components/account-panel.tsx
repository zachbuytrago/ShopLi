import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import QRCode from 'react-native-qrcode-svg';

import { CountStockCard } from '@/components/count-stock-card';
import { Badge, Button, Card, ErrorText, Field, Heading, Muted, Toggle } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAppLock } from '@/lib/app-lock';
import { ROLE_LABEL, useAuth } from '@/lib/auth';
import { JOIN_PREFIX } from '@/lib/join-code';
import { supabase } from '@/lib/supabase';

/** Who you are, which store, and (for the Owner) the invite code and cashier-utang switch. */
export function AccountPanel() {
  const { active, displayName, memberships, switchStore, refresh, signOut } = useAuth();
  const appLock = useAppLock();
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
            <Toggle
              value={active.store.allow_cashier_utang}
              onValueChange={setCashierUtang}
              accessibilityLabel="Cashiers can sell on utang"
            />
          </View>
          <ErrorText message={error} />
        </Card>
      ) : null}

      {isOwner ? <CountStockCard storeId={active.store.id} onSaved={refresh} /> : null}

      <StoresCard
        memberships={memberships}
        activeId={active.store.id}
        onSwitch={switchStore}
        onAdded={async (storeId) => {
          await refresh();
          switchStore(storeId);
        }}
      />

      {appLock.available ? <AppLockCard /> : null}

      <Button title="Log out" variant="secondary" onPress={signOut} />
    </View>
  );
}

/** Switch between your stores, or join or start another one. */
function StoresCard({
  memberships,
  activeId,
  onSwitch,
  onAdded,
}: {
  memberships: { role: string; store: { id: string; name: string } }[];
  activeId: string;
  onSwitch: (id: string) => void;
  onAdded: (storeId: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    setError(null);
    if (!/^[0-9]{6}$/.test(code.trim())) return setError('The code is 6 digits.');
    setBusy(true);
    const { data, error: rpcError } = await supabase.rpc('join_store', { p_code: code.trim() });
    setBusy(false);
    if (rpcError) return setError(rpcError.message);
    if (!data) return setError('That code did not work. Ask the store owner for the current code.');
    setCode('');
    setOpen(false);
    await onAdded(data);
  }

  async function create() {
    setError(null);
    if (!name.trim()) return setError('Enter the store name.');
    setBusy(true);
    const { data, error: rpcError } = await supabase.rpc('create_store', { p_name: name.trim() });
    setBusy(false);
    if (rpcError) return setError(rpcError.message);
    setName('');
    setOpen(false);
    await onAdded(data);
  }

  return (
    <Card>
      <Heading>{memberships.length > 1 ? 'Your stores' : 'Another store?'}</Heading>
      {memberships.length > 1
        ? memberships.map((m) => (
            <Pressable
              key={m.store.id}
              accessibilityRole="button"
              accessibilityState={{ selected: m.store.id === activeId }}
              onPress={() => onSwitch(m.store.id)}
              style={[styles.storeRow, m.store.id === activeId && styles.storeRowOn]}>
              <Text style={[styles.storeName, m.store.id === activeId && styles.storeNameOn]}>{m.store.name}</Text>
              <Text style={[styles.storeRole, m.store.id === activeId && styles.storeNameOn]}>
                {ROLE_LABEL[m.role as keyof typeof ROLE_LABEL]}
              </Text>
            </Pressable>
          ))
        : null}
      {open ? (
        <>
          <Field label="Join with a 6-digit code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} />
          <Button title="Join store" variant="secondary" onPress={join} loading={busy} />
          <Field label="Or start a new store" value={name} onChangeText={setName} placeholder="Store name" />
          <Button title="Create store" variant="secondary" onPress={create} disabled={busy} />
          <ErrorText message={error} />
        </>
      ) : (
        <Button title="Join or start another store" variant="secondary" onPress={() => setOpen(true)} />
      )}
    </Card>
  );
}

/** A 4-digit PIN that locks ShopLi on this phone after 30 seconds away. */
function AppLockCard() {
  const lock = useAppLock();
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function turnOn() {
    setError(null);
    if (!/^[0-9]{4}$/.test(pin)) return setError('The PIN is 4 digits.');
    if (pin !== again) return setError('The two PINs are different.');
    await lock.setPin(pin);
    setPin('');
    setAgain('');
  }

  return (
    <Card>
      <Heading>App lock</Heading>
      {lock.enabled ? (
        <>
          <Muted>ShopLi asks for your PIN when you come back to it after 30 seconds. It is kept on this phone only.</Muted>
          <Button title="Lock now" variant="secondary" onPress={lock.lock} />
          <Button title="Turn off the PIN" variant="secondary" onPress={lock.clearPin} />
        </>
      ) : (
        <>
          <Muted>Useful on a shared phone: nobody else can sell or change prices without the PIN.</Muted>
          <Field label="New 4-digit PIN" value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry maxLength={4} />
          <Field label="Type it again" value={again} onChangeText={setAgain} keyboardType="number-pad" secureTextEntry maxLength={4} />
          <Button title="Turn on app lock" variant="secondary" onPress={turnOn} />
          <ErrorText message={error} />
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  storeRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderRadius: 8, borderWidth: 1, borderColor: Colors.gold, paddingHorizontal: 12, backgroundColor: Colors.cream },
  storeRowOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  storeName: { fontSize: 16, fontWeight: '600', color: Colors.espresso, flexShrink: 1 },
  storeNameOn: { color: Colors.white },
  storeRole: { fontSize: 13, color: Colors.grey },
  column: { gap: 16, width: '100%', maxWidth: 520 },
  store: { fontSize: 18, fontWeight: '600', color: Colors.espresso },
  qr: { alignItems: 'center', gap: 8, paddingVertical: 8 },
  code: { fontSize: 36, fontWeight: '700', letterSpacing: 4, color: Colors.terracotta, textAlign: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchText: { flex: 1, gap: 2 },
  switchLabel: { fontSize: 16, fontWeight: '600', color: Colors.espresso },
});
