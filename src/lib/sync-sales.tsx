import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { useAuth, useCountStock } from '@/lib/auth';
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

/**
 * True when the database gave no clear answer: no signal (0), a server that is down (500 and up), or a
 * login that still has to be refreshed (401). The sale may or may not be recorded, so send the same sale
 * reference again: the database never records one reference twice. Any other error means it said no.
 */
export function isUnclear(status: number): boolean {
  return status === 0 || status === 401 || status >= 500;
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
  const { active, session } = useAuth();
  const signedIn = session !== null; // false while the app is open from the copy on this phone
  const catalog = useCatalog();
  const counting = useCountStock();
  const storeId = active?.store.id;
  const [pending, setPending] = useState<PendingSale[]>([]);
  const [syncing, setSyncing] = useState(false);
  const running = useRef(false);

  const reload = useCallback(async () => {
    if (!storeId) return;
    setPending(await listPending(storeId));
  }, [storeId]);

  const flush = useCallback(async () => {
    if (!storeId || !signedIn || !offlineAvailable || running.current) return;
    running.current = true;
    setSyncing(true);
    try {
      const waiting = (await listPending(storeId)).filter((sale) => sale.status === 'pending');
      for (const sale of waiting) {
        const { error, status } = await supabase.rpc('checkout', {
          p_store_id: sale.storeId,
          p_items: sale.items,
          p_discount: sale.discount,
          p_payment_method: sale.method,
          p_amount_tendered: sale.method === 'cash' ? sale.tendered : sale.total,
          p_customer_id: sale.customerId ?? undefined,
          p_client_ref: sale.clientRef,
          p_sold_at: sale.createdAt, // keeps the time of the sale and the prices charged (unit_price in items)
        });
        if (!error) {
          await removePending(sale.clientRef);
        } else if (isUnclear(status)) {
          break; // no clear answer; try again later
        } else {
          await markFailed(sale.clientRef, error.message);
        }
      }
    } finally {
      running.current = false;
      setSyncing(false);
      await reload();
    }
  }, [storeId, signedIn, reload]);

  useEffect(() => {
    if (!offlineAvailable) return;
    const first = setTimeout(() => (signedIn ? flush() : reload()), 0);
    const timer = setInterval(() => flush(), RETRY_EVERY_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') flush();
    });
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      sub.remove();
    };
  }, [flush, reload, signedIn]);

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
      if (sale && counting) {
        // put the stock this sale took on this phone back; the real numbers come from the database anyway
        for (const item of sale.items) {
          const product = catalog.byId(item.product_id);
          if (product) catalog.applyLocal({ ...product, stock: round3(product.stock + item.quantity) });
        }
      }
      await removePending(clientRef);
      await reload();
    },
    [pending, catalog, counting, reload],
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
