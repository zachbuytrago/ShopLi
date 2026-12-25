import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Pager, usePage } from '@/components/pager';
import { Button, Card, ErrorText, Heading, Muted, Notice } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useCatalog } from '@/lib/catalog';
import { useWide } from '@/lib/layout';
import { supabase } from '@/lib/supabase';
import { tidyName } from '@/lib/tidy-name';

const PAGE_SIZE = 20;
const AT_ONCE = 5; // names saved at the same time

type Row = { id: string; old: string; next: string; on: boolean; note: string | null };
type Rename = { id: string; from: string; to: string };

/** Suggests cleaner product names. Nothing changes until someone has seen the list and taps save. */
export function TidyNames() {
  const catalog = useCatalog();
  const wide = useWide();
  const [open, setOpen] = useState(false);
  const [edits, setEdits] = useState<Record<string, { name?: string; on?: boolean }>>({});
  const [busy, setBusy] = useState<'save' | 'undo' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saved, setSaved] = useState<Rename[]>([]);
  const [page, setPage] = usePage('tidy');

  const suggestions = useMemo(
    () =>
      catalog.products
        .map((product) => ({ product, ...tidyName(product.name, product.unit === 'pc') }))
        .filter(({ product, name, check }) => name !== product.name || check !== null)
        // the ones that need a person come first, then A to Z
        .sort((a, b) => Number(b.check !== null) - Number(a.check !== null) || a.name.localeCompare(b.name)),
    [catalog.products],
  );
  const changes = suggestions.filter(({ product, name }) => name !== product.name).length;

  const typed = suggestions.map(({ product, name, check }) => ({
    id: product.id,
    old: product.name,
    next: edits[product.id]?.name ?? name,
    check,
  }));
  // Two products with one name cannot be told apart on Sell, so those wait for a person.
  const uses = new Map<string, number>();
  const count = (name: string) => uses.set(name.trim().toLowerCase(), (uses.get(name.trim().toLowerCase()) ?? 0) + 1);
  const listed = new Set(typed.map((row) => row.id));
  for (const row of typed) count(row.next);
  for (const product of catalog.products) if (!listed.has(product.id)) count(product.name);

  const rows: Row[] = typed.map(({ id, old, next, check }) => {
    const clash = (uses.get(next.trim().toLowerCase()) ?? 0) > 1;
    const changed = next.trim() !== '' && next.trim() !== old;
    const edited = edits[id]?.name !== undefined;
    return {
      id,
      old,
      next,
      on: changed && (edits[id]?.on ?? !clash),
      note: clash ? 'Another product has this name too. Add what makes it different.' : edited ? null : check,
    };
  });
  const ticked = rows.filter((row) => row.on);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const shown = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  const edit = (id: string, change: { name?: string; on?: boolean }) =>
    setEdits((prev) => ({ ...prev, [id]: { ...prev[id], ...change } }));

  /** Saves the names and returns the ones that went through. */
  async function rename(list: Rename[]): Promise<Rename[]> {
    const done: Rename[] = [];
    let problem: string | null = null;
    for (let i = 0; i < list.length; i += AT_ONCE) {
      const results = await Promise.all(
        list.slice(i, i + AT_ONCE).map(async (item) => {
          const { data, error: saveError } = await supabase
            .from('products')
            .update({ name: item.to })
            .eq('id', item.id)
            .select()
            .single();
          return { item, data, message: saveError?.message ?? null };
        }),
      );
      for (const { item, data, message } of results) {
        if (data) {
          done.push(item);
          catalog.applyLocal(data);
        } else problem = message ?? 'not saved';
      }
      if (done.length === 0) break; // nothing gets through: stop instead of trying all of them
    }
    const missed = list.length - done.length;
    if (missed > 0) {
      setError(`${missed} name${missed === 1 ? ' was' : 's were'} not saved. Check your connection and try again. (${problem})`);
    }
    return done;
  }

  async function save() {
    setBusy('save');
    setError(null);
    setNotice(null);
    const done = await rename(ticked.map((row) => ({ id: row.id, from: row.old, to: row.next.trim() })));
    if (done.length > 0) {
      const ids = new Set(done.map((item) => item.id));
      setEdits((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !ids.has(id))));
      setSaved(done);
      setPage(0);
      setNotice(`Renamed ${done.length} product${done.length === 1 ? '' : 's'}.`);
    }
    setBusy(null);
  }

  async function undo() {
    setBusy('undo');
    setError(null);
    setNotice(null);
    const done = await rename(saved.map((item) => ({ id: item.id, from: item.to, to: item.from })));
    const ids = new Set(done.map((item) => item.id));
    setSaved((prev) => prev.filter((item) => !ids.has(item.id)));
    if (done.length > 0) setNotice(`Put back ${done.length} old name${done.length === 1 ? '' : 's'}.`);
    setBusy(null);
  }

  return (
    <Card>
      <Heading>Tidy names</Heading>
      <Muted>
        {suggestions.length === 0
          ? 'Every product name looks good.'
          : `Makes names read the same way: brand, kind or flavor, then size. ${changes} of ${catalog.products.length} can be tidied. You check them before anything is saved.`}
      </Muted>
      <Notice message={notice} />
      {saved.length > 0 ? (
        <Button title="Undo: put the old names back" variant="secondary" onPress={undo} loading={busy === 'undo'} disabled={busy !== null} />
      ) : null}
      {suggestions.length > 0 && !open ? <Button title="See the new names" onPress={() => setOpen(true)} /> : null}

      {suggestions.length > 0 && open ? (
        <>
          <View>
            {shown.map((row) => (
              <View key={row.id} style={[styles.row, wide && styles.rowWide]}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={`Rename ${row.old}`}
                  accessibilityState={{ checked: row.on }}
                  aria-checked={row.on}
                  disabled={busy !== null}
                  onPress={() => edit(row.id, { on: !row.on })}
                  style={[styles.pick, wide && styles.pickWide]}>
                  <Ionicons name={row.on ? 'checkbox' : 'square-outline'} size={24} color={row.on ? Colors.terracotta : Colors.grey} />
                  <Text style={styles.old}>{row.old}</Text>
                </Pressable>
                <View style={wide ? styles.newWide : styles.new}>
                  <TextInput
                    value={row.next}
                    onChangeText={(name) => edit(row.id, { name, on: undefined })}
                    editable={busy === null}
                    accessibilityLabel={`New name for ${row.old}`}
                    style={styles.input}
                  />
                  {row.note ? <Text style={styles.note}>{row.note}</Text> : null}
                </View>
              </View>
            ))}
          </View>
          <Pager page={current} pageSize={PAGE_SIZE} total={rows.length} onChange={setPage} />
          <ErrorText message={error} />
          <Button
            title={`Save ${ticked.length} new name${ticked.length === 1 ? '' : 's'}`}
            onPress={save}
            loading={busy === 'save'}
            disabled={busy !== null || ticked.length === 0}
          />
          <Muted>Saves the ticked names on every page. Old receipts keep the name they were sold with.</Muted>
        </>
      ) : (
        <ErrorText message={error} />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { gap: 6, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.gold },
  rowWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  pickWide: { flex: 1, minWidth: 0 },
  old: { flex: 1, fontSize: 15, color: Colors.mocha },
  new: { gap: 4 },
  newWide: { flex: 1, minWidth: 0, gap: 4 },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 15,
    fontWeight: '600',
    color: Colors.espresso,
    backgroundColor: Colors.cream,
  },
  note: { fontSize: 13, color: Colors.amberText },
});
