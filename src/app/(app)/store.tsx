import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AccountPanel } from '@/components/account-panel';
import { Columns } from '@/components/columns';
import { Screen } from '@/components/screen';
import { Button, Card, ErrorText, Field, Heading, Muted, Notice } from '@/components/ui';
import { Colors, Layout } from '@/constants/theme';
import { ROLE_LABEL, useAuth, type Role } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { supabase } from '@/lib/supabase';

type Member = { user_id: string; role: Role };
type Details = { name: string; tagline: string; address: string; phone: string; tax: string; footer: string };

const ROLES: Role[] = ['owner', 'co_manager', 'cashier'];

// Store settings and who works here. Owner only (the database enforces it too).
export default function StoreScreen() {
  const { active, session, refresh } = useAuth();
  const catalog = useCatalog();
  const [details, setDetails] = useState<Details | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const storeId = active?.store.id;

  const loadMembers = useCallback(async () => {
    if (!storeId) return;
    const { data } = await supabase.from('store_members').select('user_id, role').eq('store_id', storeId);
    setMembers((data ?? []) as Member[]);
  }, [storeId]);

  useEffect(() => {
    if (!storeId) return;
    let cancelled = false;
    supabase
      .from('stores')
      .select('name, tagline, address, phone, tax_rate, receipt_footer')
      .eq('id', storeId)
      .single()
      .then(({ data }) => {
        if (cancelled || !data) return;
        setDetails({
          name: data.name,
          tagline: data.tagline ?? '',
          address: data.address ?? '',
          phone: data.phone ?? '',
          tax: String(data.tax_rate),
          footer: data.receipt_footer ?? '',
        });
      });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: load the roster on open
    loadMembers();
    return () => {
      cancelled = true;
    };
  }, [storeId, loadMembers]);

  if (!active || !session) return null;
  if (active.role !== 'owner') {
    return (
      <Screen title="Store">
        <Muted>Only the owner can change store settings.</Muted>
        <AccountPanel />
      </Screen>
    );
  }

  const set = (key: keyof Details) => (value: string) => setDetails((d) => (d ? { ...d, [key]: value } : d));

  async function save() {
    if (!details) return;
    setError(null);
    setNotice(null);
    const tax = Number(details.tax.trim().replace(',', '.'));
    if (!details.name.trim()) return setError('The store needs a name.');
    if (!Number.isFinite(tax) || tax < 0 || tax > 100) return setError('Tax is a percentage from 0 to 100.');
    setBusy(true);
    const { error: err } = await supabase
      .from('stores')
      .update({
        name: details.name.trim(),
        tagline: details.tagline.trim() || null,
        address: details.address.trim() || null,
        phone: details.phone.trim() || null,
        tax_rate: Math.round(tax * 100) / 100,
        receipt_footer: details.footer.trim() || null,
      })
      .eq('id', active!.store.id);
    setBusy(false);
    if (err) return setError(err.message);
    await refresh();
    setNotice('Saved.');
  }

  async function changeRole(userId: string, role: Role) {
    setError(null);
    const { error: err } = await supabase
      .from('store_members')
      .update({ role })
      .eq('store_id', active!.store.id)
      .eq('user_id', userId);
    if (err) setError(/owner/i.test(err.message) ? 'A store needs at least one owner.' : err.message);
    loadMembers();
  }

  async function removeMember(userId: string) {
    if (removing !== userId) return setRemoving(userId);
    setRemoving(null);
    setError(null);
    const { error: err } = await supabase
      .from('store_members')
      .delete()
      .eq('store_id', active!.store.id)
      .eq('user_id', userId);
    if (err) setError(/owner/i.test(err.message) ? 'A store needs at least one owner.' : err.message);
    loadMembers();
  }

  return (
    <Screen title="Store">
      <Columns weights={[3, 2]}>
      {details ? (
        <Card>
          <Heading>Store details</Heading>
          <Field label="Store name" value={details.name} onChangeText={set('name')} />
          <Field label="Tagline" value={details.tagline} onChangeText={set('tagline')} />
          <Field label="Address" value={details.address} onChangeText={set('address')} multiline />
          <Field label="Phone" value={details.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
          <Field label="Tax rate (%)" value={details.tax} onChangeText={set('tax')} keyboardType="decimal-pad" />
          <Field label="Receipt footer" value={details.footer} onChangeText={set('footer')} placeholder="Thank you, come again!" multiline />
          <ErrorText message={error} />
          <Notice message={notice} />
          <Button title="Save store details" onPress={save} loading={busy} />
        </Card>
      ) : (
        <Muted>Loading…</Muted>
      )}

      <>
      <Card>
        <Heading>People</Heading>
        {members.map((m) => {
          const me = m.user_id === session.user.id;
          return (
            <View key={m.user_id} style={styles.member}>
              <Text style={styles.name}>
                {catalog.memberName(m.user_id) ?? 'Member'}
                {me ? ' (you)' : ''}
              </Text>
              <View style={styles.roles}>
                {ROLES.map((r) => (
                  <Pressable
                    key={r}
                    accessibilityRole="button"
                    accessibilityState={{ selected: m.role === r }}
                    disabled={m.role === r}
                    onPress={() => changeRole(m.user_id, r)}
                    style={[styles.chip, m.role === r && styles.chipOn]}>
                    <Text style={[styles.chipText, m.role === r && styles.chipTextOn]}>{ROLE_LABEL[r]}</Text>
                  </Pressable>
                ))}
                {!me ? (
                  <Pressable accessibilityRole="button" onPress={() => removeMember(m.user_id)} style={styles.chip}>
                    <Text style={[styles.chipText, styles.remove]}>{removing === m.user_id ? 'Tap again to remove' : 'Remove'}</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        })}
        <Muted>Cashiers sell and scan. Co-managers also edit products and customers. Only owners see analytics and this page.</Muted>
      </Card>

      <AccountPanel />
      </>
      </Columns>
    </Screen>
  );
}

const styles = StyleSheet.create({
  member: { gap: 6, paddingVertical: 6 },
  name: { fontSize: 16, fontWeight: '600', color: Colors.espresso },
  roles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: Layout.minTapTarget - 8, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: Colors.gold, justifyContent: 'center', backgroundColor: Colors.white },
  chipOn: { backgroundColor: Colors.mocha, borderColor: Colors.mocha },
  chipText: { fontSize: 14, fontWeight: '600', color: Colors.mocha },
  chipTextOn: { color: Colors.white },
  remove: { color: Colors.danger },
});
