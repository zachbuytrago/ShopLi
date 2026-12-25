import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';

import {
  getLastSync,
  loadCachedProducts,
  loadList,
  saveList,
  saveProducts,
  setLastSync,
} from '@/lib/catalog-cache';
import { supabase } from '@/lib/supabase';
import type { CategoryRow, ProductRow } from '@/lib/types';

const PAGE = 1000; // PostgREST returns at most 1000 rows per request
const OVERLAP_MS = 5 * 60 * 1000; // re-read the last 5 minutes on each sync, so nothing slips through

type CatalogState = {
  /** Active (not archived) products, A to Z */
  products: ProductRow[];
  /** Everything, including archived (deleted products are left out everywhere) */
  all: ProductRow[];
  byId: (id: string) => ProductRow | undefined;
  byBarcode: (barcode: string) => ProductRow | undefined;
  categories: CategoryRow[];
  categoryName: (id: string | null) => string | null;
  /** Display name for a user id, for price stamps like "updated by Mama" */
  memberName: (userId: string | null) => string | null;
  syncing: boolean;
  error: string | null;
  /** false when the live connection is down (no signal); selling still works from the phone's copy */
  online: boolean;
  /** Put a row you just wrote into the local copy right away; Realtime confirms it a moment later */
  applyLocal: (product: ProductRow) => void;
  applyLocalCategory: (category: CategoryRow) => void;
  removeLocalCategory: (id: string) => void;
  sync: () => Promise<void>;
};

const CatalogContext = createContext<CatalogState | null>(null);

export function CatalogProvider({ storeId, children }: { storeId: string; children: ReactNode }) {
  const [rows, setRows] = useState<Map<string, ProductRow>>(new Map());
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [members, setMembers] = useState<Record<string, string>>({});
  const [syncing, setSyncing] = useState(true); // the first sync starts as soon as this opens
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const running = useRef(false);

  const merge = useCallback((incoming: ProductRow[]) => {
    if (incoming.length === 0) return;
    setRows((prev) => {
      const next = new Map(prev);
      for (const row of incoming) {
        const existing = next.get(row.id);
        // never replace a newer copy with an older one (a slow sync vs a fast Realtime event)
        if (!existing || existing.modified_at <= row.modified_at) next.set(row.id, row);
      }
      return next;
    });
  }, []);

  const sync = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setSyncing(true);
    try {
      const since = await getLastSync(storeId);
      const startedAt = Date.now();
      for (let from = 0; ; from += PAGE) {
        let query = supabase
          .from('products')
          .select('*')
          .eq('store_id', storeId)
          .order('modified_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, from + PAGE - 1);
        if (since) query = query.gte('modified_at', since);
        const { data, error: queryError } = await query;
        if (queryError) throw queryError;
        merge(data);
        await saveProducts(storeId, data);
        if (data.length < PAGE) break;
      }
      await setLastSync(storeId, new Date(startedAt - OVERLAP_MS).toISOString());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the product list.');
    } finally {
      running.current = false;
      setSyncing(false);
    }
  }, [storeId, merge]);

  // First open: show what is on the phone, then bring it up to date.
  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: start empty when the store changes
    setRows(new Map());
    loadCachedProducts(storeId).then((cached) => {
      if (!cancelled) merge(cached);
    });
    sync();

    let freshCategories = false;
    loadList<CategoryRow>('categories', storeId).then((saved) => {
      if (!cancelled && !freshCategories && saved.length > 0) setCategories(saved);
    });
    supabase
      .from('categories')
      .select('id, name')
      .eq('store_id', storeId)
      .order('name')
      .then(({ data }) => {
        if (!data) return; // no signal: keep the saved list
        freshCategories = true;
        if (!cancelled) setCategories(data);
        saveList('categories', storeId, data);
      });

    supabase
      .from('store_members')
      .select('user_id, profiles(display_name)')
      .eq('store_id', storeId)
      .then(({ data }) => {
        if (cancelled) return;
        const names: Record<string, string> = {};
        for (const row of (data ?? []) as unknown as {
          user_id: string;
          profiles: { display_name: string } | { display_name: string }[] | null;
        }[]) {
          const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
          if (profile) names[row.user_id] = profile.display_name;
        }
        setMembers(names);
      });

    return () => {
      cancelled = true;
    };
  }, [storeId, sync, merge]);

  // Live changes from other phones and the dashboard.
  useEffect(() => {
    let subscribedBefore = false;
    const channel = supabase
      .channel(`catalog-${storeId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products', filter: `store_id=eq.${storeId}` },
        (payload) => {
          if (payload.eventType === 'DELETE') return; // products are archived, never deleted
          const row = payload.new as ProductRow;
          merge([row]);
          saveProducts(storeId, [row]);
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'categories', filter: `store_id=eq.${storeId}` },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const id = (payload.old as { id?: string }).id;
            if (id) setCategories((prev) => prev.filter((c) => c.id !== id));
            return;
          }
          const row = payload.new as CategoryRow;
          setCategories((prev) =>
            [...prev.filter((c) => c.id !== row.id), { id: row.id, name: row.name }].sort((a, b) =>
              a.name.localeCompare(b.name),
            ),
          );
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setOnline(true);
          if (subscribedBefore) sync(); // reconnected: catch up on anything we missed
          subscribedBefore = true;
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setOnline(false);
        }
      });

    // A browser tells us at once when the connection drops or returns.
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    if (Platform.OS === 'web') {
      window.addEventListener('online', goOnline);
      window.addEventListener('offline', goOffline);
    }

    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync();
    });

    return () => {
      if (Platform.OS === 'web') {
        window.removeEventListener('online', goOnline);
        window.removeEventListener('offline', goOffline);
      }
      appState.remove();
      supabase.removeChannel(channel);
    };
  }, [storeId, sync, merge]);

  const value = useMemo<CatalogState>(() => {
    // Deleted products stay in `rows` so old receipts can still look them up by id, but are hidden from every list.
    const all = [...rows.values()].filter((p) => !p.is_deleted).sort((a, b) => a.name.localeCompare(b.name));
    const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
    const barcodes = new Map<string, ProductRow>();
    for (const product of all) {
      if (product.barcode && !product.is_archived) barcodes.set(product.barcode, product);
    }
    return {
      all,
      products: all.filter((p) => !p.is_archived),
      byId: (id) => rows.get(id),
      byBarcode: (barcode) => barcodes.get(barcode),
      categories,
      categoryName: (id) => (id ? (categoryMap.get(id) ?? null) : null),
      memberName: (userId) => (userId ? (members[userId] ?? null) : null),
      syncing,
      error,
      online,
      applyLocal: (product) => merge([product]),
      applyLocalCategory: (category) =>
        setCategories((prev) =>
          [...prev.filter((c) => c.id !== category.id), category].sort((a, b) =>
            a.name.localeCompare(b.name),
          ),
        ),
      removeLocalCategory: (id) => setCategories((prev) => prev.filter((c) => c.id !== id)),
      sync,
    };
  }, [rows, categories, members, syncing, error, online, merge, sync]);

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useCatalog(): CatalogState {
  const value = useContext(CatalogContext);
  if (!value) throw new Error('useCatalog must be used inside <CatalogProvider>');
  return value;
}
