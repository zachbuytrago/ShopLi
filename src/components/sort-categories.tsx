import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CategoryIcon } from '@/components/category-icon';
import { CategorySheet } from '@/components/category-picker';
import { Pager, usePage } from '@/components/pager';
import { Button, Card, ErrorText, Heading, Muted, Notice } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { guessCategory, isOldCategory, storeCategory, SUGGESTED_CATEGORIES } from '@/lib/auto-category';
import { useCatalog } from '@/lib/catalog';
import { supabase } from '@/lib/supabase';

const PAGE_SIZE = 20;
const AT_ONCE = 5; // products saved at the same time

type Move = { id: string; from: string | null; to: string | null };

/** Suggests a category for every product. Nothing changes until someone has seen the list and taps save. */
export function SortCategories() {
  const { active } = useAuth();
  const catalog = useCatalog();
  const [open, setOpen] = useState(false);
  const [edits, setEdits] = useState<Record<string, { to?: string; on?: boolean }>>({});
  const [choosing, setChoosing] = useState<string | null>(null); // the product whose category is being picked
  const [busy, setBusy] = useState<'save' | 'undo' | 'empty' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saved, setSaved] = useState<Move[]>([]);
  const [page, setPage] = usePage('sort');

  const names = useMemo(() => catalog.categories.map((c) => c.name), [catalog.categories]);
  const suggestions = useMemo(() => {
    const standard = new Set(SUGGESTED_CATEGORIES.map((name) => name.toLowerCase()));
    return catalog.products
      .map((product) => {
        const now = catalog.categoryName(product.category_id);
        return { product, now, guess: guessCategory(product.name, names) };
      })
      .filter(({ now, guess }) => {
        if (now === null) return true;
        // A category somebody made up themselves is never questioned
        return guess !== null && guess !== now && (isOldCategory(now) || standard.has(now.toLowerCase()));
      })
      .sort(
        (a, b) =>
          Number(a.guess !== null) - Number(b.guess !== null) || // the ones that need a person come first
          (a.guess ?? '').localeCompare(b.guess ?? '') ||
          a.product.name.localeCompare(b.product.name),
      );
  }, [catalog, names]);

  const rows = suggestions.map(({ product, now, guess }) => {
    const to = edits[product.id]?.to ?? guess;
    return { id: product.id, name: product.name, now, to, on: to !== null && to !== now && (edits[product.id]?.on ?? true) };
  });
  const ticked = rows.filter((row) => row.on);
  const unplaced = rows.filter((row) => row.to === null).length;
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1));
  const shown = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const choices = useMemo(
    () => [...new Set([...names, ...SUGGESTED_CATEGORIES.map((name) => storeCategory(name, names))])].sort((a, b) => a.localeCompare(b)).map((name) => ({ key: name, name, count: 0 })),
    [names],
  );
  const empty = catalog.categories.filter((c) => !catalog.all.some((product) => product.category_id === c.id));

  if (!active) return null;
  const storeId = active.store.id;

  const edit = (id: string, change: { to?: string; on?: boolean }) =>
    setEdits((prev) => ({ ...prev, [id]: { ...prev[id], ...change } }));

  /** Moves the products, creating categories that are missing, and returns the ones that went through. */
  async function move(list: Move[]): Promise<Move[]> {
    const ids = new Map(catalog.categories.map((c) => [c.name, c.id]));
    let problem = '';
    for (const name of new Set(list.map((item) => item.to))) {
      if (name === null || ids.has(name)) continue;
      const { data, error: createError } = await supabase
        .from('categories')
        .insert({ store_id: storeId, name })
        .select('id, name')
        .single();
      if (data) {
        ids.set(name, data.id);
        catalog.applyLocalCategory(data);
      } else problem = createError?.message ?? problem;
    }
    const done: Move[] = [];
    const able = list.filter((item) => item.to === null || ids.has(item.to));
    for (let i = 0; i < able.length; i += AT_ONCE) {
      const results = await Promise.all(
        able.slice(i, i + AT_ONCE).map(async (item) => {
          const { data, error: saveError } = await supabase
            .from('products')
            .update({ category_id: item.to === null ? null : (ids.get(item.to) ?? null) })
            .eq('id', item.id)
            .select()
            .single();
          return { item, data, message: saveError?.message ?? '' };
        }),
      );
      for (const { item, data, message } of results) {
        if (data) {
          done.push(item);
          catalog.applyLocal(data);
        } else problem = message || problem;
      }
      if (done.length === 0) break; // nothing gets through: stop instead of trying all of them
    }
    const missed = list.length - done.length;
    if (missed > 0) {
      setError(`${missed} product${missed === 1 ? ' was' : 's were'} not saved. Check your connection and try again. (${problem})`);
    }
    return done;
  }

  async function save() {
    setBusy('save');
    setError(null);
    setNotice(null);
    const done = await move(ticked.map((row) => ({ id: row.id, from: row.now, to: row.to })));
    if (done.length > 0) {
      setSaved(done);
      setPage(0);
      setNotice(`Sorted ${done.length} product${done.length === 1 ? '' : 's'}.`);
    }
    setBusy(null);
  }

  async function undo() {
    setBusy('undo');
    setError(null);
    setNotice(null);
    const done = await move(saved.map((item) => ({ id: item.id, from: item.to, to: item.from })));
    const ids = new Set(done.map((item) => item.id));
    setSaved((prev) => prev.filter((item) => !ids.has(item.id)));
    if (done.length > 0) setNotice(`Put ${done.length} product${done.length === 1 ? '' : 's'} back.`);
    setBusy(null);
  }

  async function removeEmpty() {
    setBusy('empty');
    setError(null);
    setNotice(null);
    let removed = 0;
    for (const category of empty) {
      const { error: deleteError } = await supabase.from('categories').delete().eq('id', category.id);
      if (deleteError) {
        setError(`“${category.name}” was not removed. (${deleteError.message})`);
        break;
      }
      catalog.removeLocalCategory(category.id);
      removed += 1;
    }
    if (removed > 0) setNotice(`Removed ${removed} empty categor${removed === 1 ? 'y' : 'ies'}.`);
    setBusy(null);
  }

  return (
    <Card>
      <Heading>Sort into categories</Heading>
      <Muted>
        {rows.length === 0
          ? 'Every product is in a category that fits.'
          : `ShopLi has a better category for ${rows.length - unplaced} of ${catalog.products.length} products.` +
            (unplaced > 0 ? ` ${unplaced} more need${unplaced === 1 ? 's' : ''} you to pick one.` : '') +
            ' You check them before anything is saved.'}
      </Muted>
      <Notice message={notice} />
      {saved.length > 0 ? (
        <Button title="Undo: put them back" variant="secondary" onPress={undo} loading={busy === 'undo'} disabled={busy !== null} />
      ) : null}
      {rows.length > 0 && !open ? <Button title="See the new categories" onPress={() => setOpen(true)} /> : null}

      {rows.length > 0 && open ? (
        <>
          <View>
            {shown.map((row) => (
              <View key={row.id} style={styles.row}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={`Move ${row.name}`}
                  accessibilityState={{ checked: row.on }}
                  aria-checked={row.on}
                  disabled={busy !== null || row.to === null}
                  onPress={() => edit(row.id, { on: !row.on })}
                  style={styles.pick}>
                  <Ionicons name={row.on ? 'checkbox' : 'square-outline'} size={24} color={row.on ? Colors.terracotta : Colors.grey} />
                  <View style={styles.text}>
                    <Text style={styles.name}>{row.name}</Text>
                    <Text style={styles.now}>Now: {row.now ?? 'no category'}</Text>
                  </View>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Category for ${row.name}: ${row.to ?? 'none yet'}. Tap to change`}
                  disabled={busy !== null}
                  onPress={() => setChoosing(row.id)}
                  style={styles.to}>
                  {row.to ? <CategoryIcon name={row.to} size={26} /> : null}
                  <Text style={[styles.toText, !row.to && styles.toEmpty]} numberOfLines={2}>
                    {row.to ?? 'Pick one'}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color={Colors.grey} />
                </Pressable>
              </View>
            ))}
          </View>
          <Pager page={current} pageSize={PAGE_SIZE} total={rows.length} onChange={setPage} />
          <ErrorText message={error} />
          <Button
            title={`Move ${ticked.length} product${ticked.length === 1 ? '' : 's'}`}
            onPress={save}
            loading={busy === 'save'}
            disabled={busy !== null || ticked.length === 0}
          />
          <Muted>Moves the ticked products on every page. Categories you made up yourself are left alone.</Muted>
          <CategorySheet
            visible={choosing !== null}
            onClose={() => setChoosing(null)}
            categories={choices}
            totalCount={0}
            selected={rows.find((row) => row.id === choosing)?.to ?? null}
            withAll={false}
            onSelect={(name) => {
              if (choosing && name) edit(choosing, { to: name, on: true });
            }}
          />
        </>
      ) : (
        <ErrorText message={error} />
      )}

      {empty.length > 0 && busy !== 'save' ? (
        <>
          <Muted>Empty categories: {empty.map((c) => c.name).join(', ')}.</Muted>
          <Button
            title={`Remove ${empty.length} empty categor${empty.length === 1 ? 'y' : 'ies'}`}
            variant="secondary"
            onPress={removeEmpty}
            loading={busy === 'empty'}
            disabled={busy !== null}
          />
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.gold,
  },
  pick: { flex: 1, minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 15, fontWeight: '600', color: Colors.espresso },
  now: { fontSize: 13, color: Colors.grey },
  to: {
    width: 170,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
  },
  toText: { flex: 1, fontSize: 13, fontWeight: '600', color: Colors.mocha },
  toEmpty: { color: Colors.grey },
});
