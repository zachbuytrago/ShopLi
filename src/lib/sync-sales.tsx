import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/lib/auth';
import { useCatalog } from '@/lib/catalog';
import { round3 } from '@/lib/format';
import {
  enqueueSale,
  listPending,
  markFailed,
  markPending,
  offlineAvailable,
  removePending,
  type PendingSale,
} from '@/lib/offline-sales';
import { supabase } from '@/lib/supabase';

const RETRY_EVERY_MS = 30_000;

/** True for "no signal" style failures (as opposed to the database saying no). */
export function isNetworkError(error: { message?: string; code?: string } | null | undefined): boolean {
  if (!error) return false;
  return !error.code && /fetch|network|Failed to|timed? ?out|abort/i.test(error.message ?? '');
}

/** A random reference made on the phone, so the database can recognise the same sale if it arrives twice. */
export function newClientRef(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });
}

type SyncState = {
  /** false on the web, which has no offline queue */
  available: boolean;
  pending: PendingSale[];
  syncing: boolean;
  enqueue: (sale: Omit<PendingSale, 'status' | 'error'>) => Promise<void>;
  /** Try uploading now */
  flush: () => Promise<void>;
  retry: (clientRef: string) => Promise<void>;
  discard: (clientRef: string) => Promise<void>;
};

const SyncContext = createContext<SyncState | null>(null);

// Keeps sales made without a signal and uploads them when the connection is back.
export function SalesSyncProvider({ children }: { children: ReactNode }) {
  const { active } = useAuth();
  const catalog = useCatalog();
  const storeId = active?.store.id;
  const [pending, setPending] = useState<PendingSale[]>([]);
  const [syncing, setSyncing] = useState(false);
  const running = useRef(false);

  const reload = useCallback(async () => {
    if (!storeId) return;
    setPending(await listPending(storeId));
  }, [storeId]);

  const flush = useCallback(async () => {
    if (!storeId || !offlineAvailable || running.current) return;
    running.current = true;
    setSyncing(true);
    try {
      const waiting = (await listPending(storeId)).filter((sale) => sale.status === 'pending');
      for (const sale of waiting) {
        const { error } = await supabase.rpc('checkout', {
          p_store_id: sale.storeId,
          p_items: sale.items,
          p_discount: sale.discount,
          p_payment_method: sale.method,
          p_amount_tendered: sale.method === 'cash' ? sale.tendered : sale.total,
          p_customer_id: sale.customerId ?? undefined,
          p_client_ref: sale.clientRef,
        });
        if (!error) {
          await removePending(sale.clientRef);
        } else if (isNetworkError(error)) {
          break; // still no signal; try again later
        } else {
          await markFailed(sale.clientRef, error.message);
        }
      }
    } finally {
      running.current = false;
      setSyncing(false);
      await reload();
    }
  }, [storeId, reload]);

  useEffect(() => {
    if (!offlineAvailable) return;
    const first = setTimeout(() => flush(), 0);
    const timer = setInterval(() => flush(), RETRY_EVERY_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') flush();
    });
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      sub.remove();
    };
  }, [flush]);

  const enqueue = useCallback(
    async (sale: Omit<PendingSale, 'status' | 'error'>) => {
      await enqueueSale(sale);
      await reload();
    },
    [reload],
  );

  const retry = useCallback(
    async (clientRef: string) => {
      await markPending(clientRef);
      await reload();
      await flush();
    },
    [reload, flush],
  );

  const discard = useCallback(
    async (clientRef: string) => {
      const sale = pending.find((s) => s.clientRef === clientRef);
      if (sale) {
        // put the stock this sale took on this phone back; the real numbers come from the database anyway
        for (const item of sale.items) {
          const product = catalog.byId(item.product_id);
          if (product) catalog.applyLocal({ ...product, stock: round3(product.stock + item.quantity) });
        }
      }
      await removePending(clientRef);
      await reload();
    },
    [pending, catalog, reload],
  );

  const value = useMemo<SyncState>(
    () => ({ available: offlineAvailable, pending, syncing, enqueue, flush, retry, discard }),
    [pending, syncing, enqueue, flush, retry, discard],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSalesSync(): SyncState {
  const value = useContext(SyncContext);
  if (!value) throw new Error('useSalesSync must be used inside <SalesSyncProvider>');
  return value;
}
