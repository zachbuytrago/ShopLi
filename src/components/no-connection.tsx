import { useState } from 'react';

import { AuthShell } from '@/components/auth-shell';
import { Button, Card, Muted } from '@/components/ui';
import { useAuth } from '@/lib/auth';

/** Shown when you are signed in but your stores could not be loaded and this device has no saved copy yet. */
export function NoConnection() {
  const { refresh, signOut } = useAuth();
  const [busy, setBusy] = useState(false);

  async function tryAgain() {
    setBusy(true);
    await refresh();
    setBusy(false);
  }

  return (
    <AuthShell title="No connection" subtitle="ShopLi could not load your store.">
      <Card>
        <Muted>Check your internet connection. After the app has opened online once, it also opens without a signal.</Muted>
        <Button title="Try again" onPress={tryAgain} loading={busy} />
        <Button title="Log out" variant="secondary" onPress={signOut} />
      </Card>
    </AuthShell>
  );
}
