// Phone: the catalog is kept in a local SQLite database so lookups answer instantly, even offline.
// (The web version, catalog-cache.web.ts, keeps nothing on disk.)
import * as SQLite from 'expo-sqlite';

import type { ProductRow } from '@/lib/types';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function db() {
  dbPromise ??= SQLite.openDatabaseAsync('shopli-catalog.db').then(async (database) => {
    await database.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY NOT NULL,
        store_id TEXT NOT NULL,
        modified_at TEXT NOT NULL,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS products_store_idx ON products (store_id);
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
    `);
    return database;
  });
  return dbPromise;
}

export async function loadCachedProducts(storeId: string): Promise<ProductRow[]> {
  const rows = await (await db()).getAllAsync<{ data: string }>(
    'SELECT data FROM products WHERE store_id = ?',
    storeId,
  );
  return rows.map((row) => JSON.parse(row.data) as ProductRow);
}

export async function saveProducts(storeId: string, products: ProductRow[]): Promise<void> {
  if (products.length === 0) return;
  const database = await db();
  await database.withTransactionAsync(async () => {
    for (const product of products) {
      await database.runAsync(
        'INSERT OR REPLACE INTO products (id, store_id, modified_at, data) VALUES (?, ?, ?, ?)',
        product.id,
        storeId,
        product.modified_at,
        JSON.stringify(product),
      );
    }
  });
}

export async function getLastSync(storeId: string): Promise<string | null> {
  const row = await (await db()).getFirstAsync<{ value: string }>(
    'SELECT value FROM meta WHERE key = ?',
    `lastSync:${storeId}`,
  );
  return row?.value ?? null;
}

export async function setLastSync(storeId: string, iso: string): Promise<void> {
  await (await db()).runAsync(
    'INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)',
    `lastSync:${storeId}`,
    iso,
  );
}

/** Small lists the counter needs without a signal, such as customers and categories. */
export async function loadList<T>(name: string, storeId: string): Promise<T[]> {
  try {
    const row = await (await db()).getFirstAsync<{ value: string }>(
      'SELECT value FROM meta WHERE key = ?',
      `${name}:${storeId}`,
    );
    return row ? (JSON.parse(row.value) as T[]) : [];
  } catch {
    return [];
  }
}

export async function saveList<T>(name: string, storeId: string, items: T[]): Promise<void> {
  try {
    await (await db()).runAsync(
      'INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)',
      `${name}:${storeId}`,
      JSON.stringify(items),
    );
  } catch {
    // the live list still works; there is just no copy for later
  }
}

/** Forget everything on this phone (used when someone logs out). */
export async function clearCache(): Promise<void> {
  const database = await db();
  await database.execAsync('DELETE FROM products; DELETE FROM meta;');
}
