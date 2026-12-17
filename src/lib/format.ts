export function money(amount: number, currency = 'PHP'): string {
  try {
    return new Intl.NumberFormat('en-PH', { style: 'currency', currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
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

export function parseWholeNumber(text: string): number | null {
  const cleaned = text.trim();
  if (cleaned === '') return 0;
  return /^\d+$/.test(cleaned) ? Number(cleaned) : null;
}
