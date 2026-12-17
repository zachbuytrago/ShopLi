import type { ProductRow } from '@/lib/types';

export type StockState = 'out' | 'low' | 'ok';

/** 0 pieces = out; low = stock at or below the product's level, or flagged by someone. */
export function stockState(product: ProductRow): StockState {
  if (product.stock <= 0) return 'out';
  if (product.low_stock_flag || product.stock <= product.low_stock_level) return 'low';
  return 'ok';
}
