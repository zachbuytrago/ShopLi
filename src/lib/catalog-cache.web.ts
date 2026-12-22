// Web: no local database. The dashboard loads the catalog from Supabase each time it opens.
import type { ProductRow } from '@/lib/types';

export async function loadCachedProducts(_storeId: string): Promise<ProductRow[]> {
  return [];
}
export async function saveProducts(_storeId: string, _products: ProductRow[]): Promise<void> {}
export async function getLastSync(_storeId: string): Promise<string | null> {
  return null;
}
export async function setLastSync(_storeId: string, _iso: string): Promise<void> {}
export async function loadList<T>(_name: string, _storeId: string): Promise<T[]> {
  return [];
}
export async function saveList<T>(_name: string, _storeId: string, _items: T[]): Promise<void> {}
export async function clearCache(): Promise<void> {}
