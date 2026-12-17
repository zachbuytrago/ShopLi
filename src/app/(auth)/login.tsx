import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { AuthShell } from '@/components/auth-shell';
import { Button, Card, ErrorText, Field } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { supabase } from '@/lib/supabase';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setError(null);
    setBusy(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (signInError) setError(signInError.message);
    // On success the session listener moves you on to the right screen.
  }

  return (
    <AuthShell title="Welcome back" subtitle="Log in to your family store.">
      <Card>
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
        />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          onSubmitEditing={submit}
        />
        <ErrorText message={error} />
        <Button title="Log in" onPress={submit} loading={busy} />
      </Card>
      <Link href="/signup" style={styles.link}>
        New here? Create an account
      </Link>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  link: { color: Colors.terracotta, fontSize: 16, fontWeight: '600', textAlign: 'center', padding: 12 },
});
