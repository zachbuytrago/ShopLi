import { money } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { PaymentMethod } from '@/lib/pricing';

export type SaleItemRow = {
  product_id: string;
  product_name: string;
  quantity: number;
  unit_cost: number;
  line_total: number;
};
export type SaleRow = {
  id: string;
  receipt_no: number;
  total: number;
  discount: number;
  payment_method: PaymentMethod;
  created_at: string;
  sale_items: SaleItemRow[];
};

/** "2026-12-18" for an instant, in the store's time zone (en-CA prints year-month-day). */
export function dayKey(iso: string | number | Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
      new Date(iso),
    );
  } catch {
    return new Date(iso).toISOString().slice(0, 10);
  }
}

/** The last `days` day keys ending today, oldest first. */
export function lastDays(days: number, timeZone: string, now = Date.now()): string[] {
  const keys: string[] = [];
  for (let i = days - 1; i >= 0; i -= 1) keys.push(dayKey(now - i * 86_400_000, timeZone));
  return [...new Set(keys)];
}

/** All sales (with their items) since `sinceIso`, newest first. Reads pages of 500 until done. */
export async function fetchSales(storeId: string, sinceIso: string): Promise<SaleRow[]> {
  const out: SaleRow[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await supabase
      .from('sales')
      .select(
        'id, receipt_no, total, discount, payment_method, created_at, sale_items(product_id, product_name, quantity, unit_cost, line_total)',
      )
      .eq('store_id', storeId)
      .is('voided_at', null) // voided sales do not count in totals, profit or best sellers
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .range(from, from + 499);
    if (error) throw error;
    const page = (data ?? []) as unknown as SaleRow[];
    out.push(...page);
    if (page.length < 500) return out;
  }
}

const cents = (n: number) => Math.round(n * 100);

/**
 * Estimated profit: sales minus what the items cost, minus discounts. Items sold without a cost price are left
 * out, because counting them would make the whole price look like profit. `noCost` is how much was left out.
 */
export function profitSummary(sales: SaleRow[]): { profit: number; noCost: number } {
  let profit = 0;
  let noCost = 0;
  for (const sale of sales) {
    const total = sale.sale_items.reduce((sum, item) => sum + cents(item.line_total), 0);
    const costed = sale.sale_items.filter((item) => item.unit_cost > 0);
    const revenue = costed.reduce((sum, item) => sum + cents(item.line_total), 0);
    const cost = costed.reduce((sum, item) => sum + cents(item.unit_cost) * item.quantity, 0);
    // A discount is on the whole sale, so each part carries its share of it.
    const discount = total > 0 ? (cents(sale.discount) * revenue) / total : 0;
    profit += revenue - cost - discount;
    noCost += total - revenue - (cents(sale.discount) - discount);
  }
  return { profit: Math.round(profit) / 100, noCost: Math.round(noCost) / 100 };
}

/** The line shown next to a profit that leaves some sales out. */
export function noCostNote(noCost: number, currency: string): string {
  return `Profit leaves out ${money(noCost, currency)} of sales with no cost price yet.`;
}
