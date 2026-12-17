import { useState } from 'react';

import { Screen } from '@/components/screen';
import { Button, Card, ErrorText, Field, Muted, Notice } from '@/components/ui';
import { ROLE_LABEL, useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export default function ProfileScreen() {
  const { session, displayName, active, refresh } = useAuth();
  const [name, setName] = useState(displayName ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  if (!session) return null;

  async function save() {
    setError(null);
    setNotice(null);
    if (!name.trim()) return setError('Enter the name other people in the store will see.');
    setBusy(true);
    const { error: err } = await supabase
      .from('profiles')
      .update({ display_name: name.trim() })
      .eq('id', session!.user.id);
    setBusy(false);
    if (err) return setError(err.message);
    await refresh();
    setNotice('Saved.');
  }

  return (
    <Screen title="Profile">
      <Card>
        <Field label="Your name" value={name} onChangeText={setName} placeholder="e.g. Mama" />
        <Muted>Shown on price changes (“updated by Mama”) and receipts.</Muted>
        <ErrorText message={error} />
        <Notice message={notice} />
        <Button title="Save name" onPress={save} loading={busy} />
      </Card>
      <Card>
        <Muted>Email</Muted>
        <Muted>{session.user.email ?? '—'}</Muted>
        {active ? (
          <>
            <Muted>Role in {active.store.name}</Muted>
            <Muted>{ROLE_LABEL[active.role]}</Muted>
          </>
        ) : null}
      </Card>
    </Screen>
  );
}
