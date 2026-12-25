import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { KeyboardView } from '@/components/keyboard';
import { Button, Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAppLock } from '@/lib/app-lock';
import { useAuth } from '@/lib/auth';

const MAX_TRIES = 5;
const WAIT_MS = 30_000;

/** Covers the app until the 4-digit PIN is entered. Five wrong tries make you wait 30 seconds. */
export function LockScreen() {
  const lock = useAppLock();
  const { active, signOut } = useAuth();
  const [text, setText] = useState('');
  const [tries, setTries] = useState(0);
  const [waitUntil, setWaitUntil] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (waitUntil === null) return;
    const timer = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= waitUntil) {
        setWaitUntil(null);
        setTries(0);
        setError(null);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [waitUntil]);

  if (!lock.locked) return null;
  const waiting = waitUntil !== null && now < waitUntil;

  function change(next: string) {
    const digits = next.replace(/\D/g, '').slice(0, 4);
    setText(digits);
    if (digits.length < 4 || waiting) return;
    if (lock.unlock(digits)) {
      setText('');
      setTries(0);
      setError(null);
      return;
    }
    setText('');
    const used = tries + 1;
    setTries(used);
    if (used >= MAX_TRIES) {
      setNow(Date.now());
      setWaitUntil(Date.now() + WAIT_MS);
      setError('Too many wrong tries. Wait 30 seconds.');
    } else {
      setError(`Wrong PIN. ${MAX_TRIES - used} ${MAX_TRIES - used === 1 ? 'try' : 'tries'} left.`);
    }
  }

  async function forgot() {
    await lock.clearPin();
    await signOut(); // sign in again with your password
  }

  return (
    <View style={styles.cover} accessibilityViewIsModal>
      <KeyboardView style={styles.center}>
        <Text style={styles.title}>{active?.store.name ?? 'ShopLi'}</Text>
        <Muted>Enter your 4-digit PIN</Muted>
        <TextInput
          value={text}
          onChangeText={change}
          keyboardType="number-pad"
          secureTextEntry
          maxLength={4}
          autoFocus
          editable={!waiting}
          accessibilityLabel="PIN"
          style={styles.input}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button title="Forgot PIN? Sign out" variant="secondary" onPress={forgot} />
      </KeyboardView>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000,
    elevation: 1000,
    backgroundColor: Colors.cream,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  title: { fontSize: 24, fontWeight: '700', color: Colors.mocha, textAlign: 'center' },
  input: {
    width: 180,
    minHeight: 56,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    borderRadius: 12,
    backgroundColor: Colors.white,
    textAlign: 'center',
    fontSize: 28,
    letterSpacing: 10,
    color: Colors.espresso,
  },
  error: { color: Colors.danger, fontWeight: '600', textAlign: 'center' },
});
