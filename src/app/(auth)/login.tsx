import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { AuthShell } from '@/components/auth-shell';
import { ForgotPassword } from '@/components/forgot-password';
import { Button, Card, ErrorText, Field, Notice } from '@/components/ui';
import { Colors, Layout } from '@/constants/theme';
import { supabase } from '@/lib/supabase';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);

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

  if (forgot) {
    return (
      <ForgotPassword
        startEmail={email}
        onBack={(message) => {
          setForgot(false);
          setPassword('');
          setError(null);
          setNotice(message ?? null);
        }}
      />
    );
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
        <Notice message={notice} />
        <Button title="Log in" onPress={submit} loading={busy} />
      </Card>
      <Pressable accessibilityRole="button" onPress={() => setForgot(true)} style={styles.forgot}>
        <Text style={styles.forgotText}>Forgot password?</Text>
      </Pressable>
      <Link href="/signup" style={styles.link}>
        New here? Create an account
      </Link>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  forgot: { minHeight: Layout.minTapTarget, alignItems: 'center', justifyContent: 'center' },
  forgotText: { color: Colors.terracotta, fontSize: 16, fontWeight: '600' },
  link: { color: Colors.terracotta, fontSize: 16, fontWeight: '600', textAlign: 'center', padding: 12 },
});
