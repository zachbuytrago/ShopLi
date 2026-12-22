import type { ProductRow } from '@/lib/types';

export type StockState = 'out' | 'low' | 'ok';

/**
 * Counting stock: 0 pieces = out; low = at or below the product's level, or flagged by someone.
 * Not counting (see useCountStock): low = flagged by someone, and nothing is ever out.
 */
export function stockState(product: ProductRow, counting: boolean): StockState {
  if (!counting) return product.low_stock_flag ? 'low' : 'ok';
  if (product.stock <= 0) return 'out';
  if (product.low_stock_flag || product.stock <= product.low_stock_level) return 'low';
  return 'ok';
}

/** Sorts what needs buying: the least stock first, or by name when stock is not counted. */
export function byUrgency(counting: boolean) {
  return (a: ProductRow, b: ProductRow) => (counting ? a.stock - b.stock : 0) || a.name.localeCompare(b.name);
}
