/** What the store's QR code holds, so a scanner can tell it from any other QR code. */
export const JOIN_PREFIX = 'shopli-join:';

/** Pulls the 6-digit code out of a scanned QR or barcode. Returns null if it is not a ShopLi join code. */
export function parseJoinCode(scanned: string): string | null {
  const text = scanned.trim();
  const match = text.startsWith(JOIN_PREFIX) ? text.slice(JOIN_PREFIX.length) : text;
  return /^[0-9]{6}$/.test(match) ? match : null;
}
