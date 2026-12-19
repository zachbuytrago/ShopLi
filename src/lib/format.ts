export function money(amount: number, currency = 'PHP'): string {
  try {
    return new Intl.NumberFormat('en-PH', { style: 'currency', currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

/** "₱" for PHP, "$" for USD, and so on. */
export function currencySymbol(currency = 'PHP'): string {
  try {
    return new Intl.NumberFormat('en-PH', { style: 'currency', currency }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? currency;
  } catch {
    return currency;
  }
}

/** Like money(), but a whole amount drops the cents: ₱17 for 17, ₱17.50 for 17.5. For tiles and compact rows. */
export function moneyShort(amount: number, currency = 'PHP'): string {
  const digits = Math.round(amount * 100) % 100 === 0 ? 0 : 2;
  try {
    return new Intl.NumberFormat('en-PH', { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(digits)}`;
  }
}

/** "5 min ago", "1h ago", "3 days ago" */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

/** Parses "28", "28.5", "28,50" into a number with at most 2 decimals; null if it is not a price. */
export function parseMoney(text: string): number | null {
  const cleaned = text.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Number(cleaned);
}

/**
 * A stock or sale quantity. Products sold by the piece take whole numbers; products sold by weight or volume
 * take up to 3 decimals (0.25). Empty means 0. Null means it is not a valid quantity.
 */
export function parseQuantity(text: string, unit = 'pc'): number | null {
  const cleaned = text.trim().replace(',', '.');
  if (cleaned === '') return 0;
  return (unit === 'pc' ? /^\d+$/ : /^\d+(\.\d{1,3})?$/).test(cleaned) ? Number(cleaned) : null;
}

/** " kg" for products sold by weight, nothing for pieces. */
export const unitSuffix = (unit: string): string => (unit === 'pc' ? '' : ` ${unit}`);

/** Avoids 0.1 + 0.2 = 0.30000000000000004 in quantities. */
export const round3 = (n: number): number => Math.round(n * 1000) / 1000;

export function parseWholeNumber(text: string): number | null {
  const cleaned = text.trim();
  if (cleaned === '') return 0;
  return /^\d+$/.test(cleaned) ? Number(cleaned) : null;
}
