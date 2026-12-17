import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { AuthShell } from '@/components/auth-shell';
import { Button, Card, ErrorText, Field, Notice } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { supabase } from '@/lib/supabase';

export default function Signup() {
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit() {
    setError(null);
    setNotice(null);
    if (!displayName.trim()) return setError('Enter the name others will see, such as "Zach".');
    if (!email.trim()) return setError('Enter your email.');
    if (password.length < 8) return setError('Use a password of at least 8 characters.');
    setBusy(true);
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { display_name: displayName.trim() } },
    });
    setBusy(false);
    if (signUpError) return setError(signUpError.message);
    if (!data.session) {
      // Happens when "Confirm email" is on in the Supabase Auth settings.
      setNotice('Almost there. Check your email for a confirmation link, then log in.');
    }
    // With a session, the listener moves you on to store setup.
  }

  return (
    <AuthShell title="Create your account" subtitle="Your name appears on price changes, like “updated by Zach”.">
      <Card>
        <Field
          label="Your name"
          value={displayName}
          onChangeText={setDisplayName}
          placeholder="Zach, Sarah…"
          autoComplete="name"
        />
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
          autoComplete="new-password"
          onSubmitEditing={submit}
        />
        <ErrorText message={error} />
        <Notice message={notice} />
        <Button title="Sign up" onPress={submit} loading={busy} />
      </Card>
      <Link href="/login" style={styles.link}>
        Already have an account? Log in
      </Link>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  link: { color: Colors.terracotta, fontSize: 16, fontWeight: '600', textAlign: 'center', padding: 12 },
});
