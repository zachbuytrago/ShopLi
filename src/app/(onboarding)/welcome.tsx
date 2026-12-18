import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text } from 'react-native';

import { AuthShell } from '@/components/auth-shell';
import { BarcodeScanner } from '@/components/barcode-scanner';
import { Button, Card, ErrorText, Field, Heading, Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { parseJoinCode } from '@/lib/join-code';
import { supabase } from '@/lib/supabase';

// Shown after sign-in when the person does not belong to any store yet.
export default function Welcome() {
  const { displayName, refresh, signOut } = useAuth();
  const [storeName, setStoreName] = useState('');
  const [code, setCode] = useState('');
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  async function createStore() {
    setCreateError(null);
    if (!storeName.trim()) return setCreateError('Enter your store name.');
    setCreating(true);
    const { error } = await supabase.rpc('create_store', { p_name: storeName.trim() });
    if (error) {
      setCreating(false);
      return setCreateError(error.message);
    }
    await refresh(); // you are now the Owner; the app opens
  }

  async function joinStore(withCode: string = code) {
    setJoinError(null);
    if (!/^[0-9]{6}$/.test(withCode)) return setJoinError('The code is 6 digits.');
    setJoining(true);
    const { data, error } = await supabase.rpc('join_store', { p_code: withCode });
    if (error) {
      setJoining(false);
      return setJoinError(error.message);
    }
    if (!data) {
      setJoining(false);
      return setJoinError('That code did not work. Ask the store owner for the current code.');
    }
    await refresh(); // you joined as a Cashier; the app opens
  }

  return (
    <AuthShell
      title={displayName ? `Hi, ${displayName}!` : 'Welcome'}
      subtitle="Start a new store, or join your family's store with its 6-digit code.">
      <Card>
        <Heading>Create a store</Heading>
        <Muted>You become the Owner and can invite everyone else.</Muted>
        <Field
          label="Store name"
          value={storeName}
          onChangeText={setStoreName}
          placeholder="Aling Nena's Store"
        />
        <ErrorText message={createError} />
        <Button title="Create store" onPress={createStore} loading={creating} />
      </Card>

      <Card>
        <Heading>Join a store</Heading>
        <Muted>You join as a Cashier. The owner can change your role later.</Muted>
        <Field
          label="6-digit code"
          value={code}
          onChangeText={(text) => setCode(text.replace(/[^0-9]/g, '').slice(0, 6))}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="123456"
        />
        <ErrorText message={joinError} />
        {scanning ? (
          <BarcodeScanner
            height={240}
            paused={joining}
            onScan={(scanned) => {
              const found = parseJoinCode(scanned);
              if (!found) return setJoinError('That QR code is not a ShopLi store code.');
              setScanning(false);
              setCode(found);
              joinStore(found);
            }}
          />
        ) : null}
        <Button title="Join store" onPress={() => joinStore()} loading={joining} variant="secondary" />
        {Platform.OS !== 'web' ? (
          <Button
            title={scanning ? 'Close scanner' : 'Scan the owner’s QR code'}
            variant="secondary"
            onPress={() => setScanning((on) => !on)}
            disabled={joining}
          />
        ) : null}
      </Card>

      <Pressable accessibilityRole="button" onPress={signOut} style={styles.logout}>
        <Text style={styles.logoutText}>Log out</Text>
      </Pressable>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  logout: { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  logoutText: { color: Colors.mocha, fontSize: 16, fontWeight: '600' },
});
