// A PREVIEW of what checkout will charge. The database computes the real totals and is the final word.
export type Totals = { subtotal: number; discount: number; tax: number; total: number };

const cents = (amount: number) => Math.round(amount * 100);

export function previewTotals(
  lines: { price: number; qty: number }[],
  discount: number,
  taxRatePercent: number,
): Totals {
  const subtotal = lines.reduce((sum, line) => sum + Math.round(cents(line.price) * line.qty), 0);
  const cappedDiscount = Math.min(Math.max(cents(discount), 0), subtotal);
  const tax = Math.round(((subtotal - cappedDiscount) * taxRatePercent) / 100); // half-up
  return {
    subtotal: subtotal / 100,
    discount: cappedDiscount / 100,
    tax: tax / 100,
    total: (subtotal - cappedDiscount + tax) / 100,
  };
}

export const receiptLabel = (receiptNo: number) => `SL-${String(receiptNo).padStart(6, '0')}`;

export type PaymentMethod = 'cash' | 'ewallet' | 'card' | 'utang';

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  cash: 'Cash',
  ewallet: 'GCash / e-wallet',
  card: 'Card',
  utang: 'Utang',
};
