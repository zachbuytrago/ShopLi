// Web: no offline queue. The dashboard needs the internet, so a sale without a connection just shows an error.
export const offlineAvailable = false;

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
  status: 'pending' | 'failed';
  error: string | null;
};

export async function enqueueSale(_sale: Omit<PendingSale, 'status' | 'error'>): Promise<void> {}
export async function listPending(_storeId: string): Promise<PendingSale[]> {
  return [];
}
export async function removePending(_clientRef: string): Promise<void> {}
export async function markFailed(_clientRef: string, _message: string): Promise<void> {}
export async function markPending(_clientRef: string): Promise<void> {}
