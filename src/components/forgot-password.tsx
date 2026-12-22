import { isAuthApiError, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { AuthShell } from '@/components/auth-shell';
import { Button, Card, ErrorText, Field, Muted } from '@/components/ui';
import { Colors, Layout } from '@/constants/theme';
import { createResetClient, supabase } from '@/lib/supabase';

const SEND_AGAIN_AFTER_S = 60; // Supabase refuses a second email to the same address sooner than this

function explain(error: unknown, sending = false): string {
  // Supabase uses this one error for "no signal" (status 0) and for its own failures (status 500 and up).
  if (isAuthRetryableFetchError(error)) {
    if (!error.status) return 'No connection. Check your signal and try again.';
    return sending
      ? 'The code could not be emailed. The store email in Supabase may not be set up right. Ask the owner.'
      : 'ShopLi had a problem on its side. Wait a minute, then try again.';
  }
  const code = isAuthApiError(error) ? error.code : undefined;
  if (code === 'otp_expired') return 'That code is wrong or too old. Check the newest email, or send a new code.';
  if (code === 'same_password') return 'That is already your password. Choose a different one, or go back and log in.';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') return 'Too many tries. Wait a minute, then try again.';
  if (code === 'email_address_not_authorized') return 'Reset emails are not set up for this store yet. Ask the owner.';
  return error instanceof Error && error.message ? error.message : 'Something went wrong. Please try again.';
}

/** Reset a password with a code sent by email. Shown in place of the login form. */
export function ForgotPassword({ startEmail, onBack }: { startEmail: string; onBack: (notice?: string) => void }) {
  // Its own connection: with the app's own one, a correct code would log you in and close this form before the
  // new password is saved.
  const [client] = useState(createResetClient);
  const verified = useRef(false); // the code works only once, so a second try at the password must not send it again
  const [email, setEmail] = useState(startEmail.trim());
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'send' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function send() {
    const address = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(address)) return setError('Enter the email you signed up with.');
    setError(null);
    setBusy('send');
    const { error: sendError } = await client.auth.resetPasswordForEmail(address);
    setBusy(null);
    if (sendError) return setError(explain(sendError, true));
    verified.current = false;
    setCode('');
    setSentTo(address);
    setWait(SEND_AGAIN_AFTER_S);
  }

  async function save() {
    const token = code.replace(/\s/g, '');
    if (!verified.current && !/^\d{6,10}$/.test(token)) return setError('Enter the code from the email.');
    if (password.length < 8) return setError('Use a password of at least 8 characters.');
    setError(null);
    setBusy('save');
    if (!verified.current) {
      const { error: codeError } = await client.auth.verifyOtp({ email: sentTo!, token, type: 'recovery' });
      if (codeError) {
        setBusy(null);
        return setError(explain(codeError));
      }
      verified.current = true;
    }
    const { error: saveError } = await client.auth.updateUser({ password });
    if (saveError) {
      setBusy(null);
      return setError(explain(saveError));
    }
    // Saved. Now log in the normal way; the session listener opens the store.
    const { error: loginError } = await supabase.auth.signInWithPassword({ email: sentTo!, password });
    setBusy(null);
    if (loginError) onBack('Your new password is saved. Log in with it.');
  }

  return (
    <AuthShell
      title="Forgot password"
      subtitle={sentTo ? 'Type the code from the email and choose a new password.' : 'We will email you a code to set a new one.'}>
      <Card>
        {sentTo ? (
          <>
            <Muted>If {sentTo} has a ShopLi account, a code is on its way. It can take a minute. Look in Spam too.</Muted>
            <Field
              key="code"
              label="Code from the email"
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              autoFocus
            />
            <Field
              key="password"
              label="New password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="new-password"
              hint="At least 8 characters."
              onSubmitEditing={save}
            />
            <ErrorText message={error} />
            <Button title="Save new password" onPress={save} loading={busy === 'save'} disabled={busy !== null} />
            <Button
              title={wait > 0 ? `Send a new code (${wait}s)` : 'Send a new code'}
              variant="secondary"
              onPress={send}
              loading={busy === 'send'}
              disabled={wait > 0 || busy !== null}
            />
          </>
        ) : (
          <>
            <Field
              key="email"
              label="Email"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              onSubmitEditing={send}
            />
            <ErrorText message={error} />
            <Button title="Email me a code" onPress={send} loading={busy === 'send'} />
          </>
        )}
      </Card>
      <Pressable accessibilityRole="button" onPress={() => onBack()} disabled={busy !== null} style={styles.back}>
        <Text style={styles.backText}>Back to log in</Text>
      </Pressable>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  back: { minHeight: Layout.minTapTarget, alignItems: 'center', justifyContent: 'center' },
  backText: { color: Colors.terracotta, fontSize: 16, fontWeight: '600', textAlign: 'center' },
});
