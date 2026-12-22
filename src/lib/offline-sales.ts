// Phone: sales made without a signal wait here, in a small SQLite file, until they can be uploaded.
import * as SQLite from 'expo-sqlite';

export const offlineAvailable = true;

export type PendingSale = {
  clientRef: string;
  storeId: string;
  createdAt: string;
  /** unit_price is what the customer was charged (missing on sales queued by an older version of the app) */
  items: { product_id: string; quantity: number; unit_price?: number }[];
  discount: number;
  method: 'cash' | 'ewallet' | 'card' | 'utang';
  tendered: number;
  customerId: string | null;
  total: number;
  itemCount: number;
  /** 'failed' means the database refused it (for example, not enough stock by then). It needs a decision. */
  status: 'pending' | 'failed';
  error: string | null;
};

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
function db() {
  dbPromise ??= SQLite.openDatabaseAsync('shopli-offline.db').then(async (database) => {
    await database.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS pending_sales (
        client_ref TEXT PRIMARY KEY NOT NULL,
        store_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        status TEXT NOT NULL,
        error TEXT,
        data TEXT NOT NULL
      );
    `);
    return database;
  });
  return dbPromise;
}

type Row = { client_ref: string; store_id: string; created_at: string; status: string; error: string | null; data: string };

function fromRow(row: Row): PendingSale {
  return {
    ...(JSON.parse(row.data) as Omit<PendingSale, 'clientRef' | 'storeId' | 'createdAt' | 'status' | 'error'>),
    clientRef: row.client_ref,
    storeId: row.store_id,
    createdAt: row.created_at,
    status: row.status === 'failed' ? 'failed' : 'pending',
    error: row.error,
  };
}

export async function enqueueSale(sale: Omit<PendingSale, 'status' | 'error'>): Promise<void> {
  const { clientRef, storeId, createdAt, ...rest } = sale;
  await (await db()).runAsync(
    "INSERT OR REPLACE INTO pending_sales (client_ref, store_id, created_at, status, error, data) VALUES (?, ?, ?, 'pending', NULL, ?)",
    clientRef,
    storeId,
    createdAt,
    JSON.stringify(rest),
  );
}

export async function listPending(storeId: string): Promise<PendingSale[]> {
  const rows = await (await db()).getAllAsync<Row>(
    'SELECT * FROM pending_sales WHERE store_id = ? ORDER BY created_at',
    storeId,
  );
  return rows.map(fromRow);
}

export async function removePending(clientRef: string): Promise<void> {
  await (await db()).runAsync('DELETE FROM pending_sales WHERE client_ref = ?', clientRef);
}

export async function markFailed(clientRef: string, message: string): Promise<void> {
  await (await db()).runAsync("UPDATE pending_sales SET status = 'failed', error = ? WHERE client_ref = ?", message, clientRef);
}

export async function markPending(clientRef: string): Promise<void> {
  await (await db()).runAsync("UPDATE pending_sales SET status = 'pending', error = NULL WHERE client_ref = ?", clientRef);
}
