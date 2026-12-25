import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

export type CartLine = { productId: string; qty: number };

type CartState = {
  lines: CartLine[];
  count: number;
  /** Adds one piece (or `qty`), never more than `max` (the stock we know about) */
  add: (productId: string, max: number, qty?: number) => 'added' | 'at-limit';
  setQty: (productId: string, qty: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
  /** Puts back lines from before a clear. Anything added since then stays. */
  restore: (before: CartLine[]) => void;
};

const CartContext = createContext<CartState | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);

  const add = useCallback(
    (productId: string, max: number, qty = 1): 'added' | 'at-limit' => {
      const existing = lines.find((line) => line.productId === productId);
      const next = Math.round(((existing?.qty ?? 0) + qty) * 1000) / 1000;
      if (next > max) return 'at-limit';
      setLines((prev) =>
        existing
          ? prev.map((line) => (line.productId === productId ? { ...line, qty: next } : line))
          : [...prev, { productId, qty: next }],
      );
      return 'added';
    },
    [lines],
  );

  const setQty = useCallback((productId: string, qty: number) => {
    setLines((prev) =>
      qty <= 0
        ? prev.filter((line) => line.productId !== productId)
        : prev.map((line) => (line.productId === productId ? { ...line, qty } : line)),
    );
  }, []);

  const remove = useCallback((productId: string) => {
    setLines((prev) => prev.filter((line) => line.productId !== productId));
  }, []);

  const clear = useCallback(() => setLines([]), []);

  const restore = useCallback((before: CartLine[]) => {
    setLines((now) => [...before, ...now.filter((line) => !before.some((old) => old.productId === line.productId))]);
  }, []);

  const value = useMemo<CartState>(
    () => ({ lines, count: lines.reduce((n, line) => n + line.qty, 0), add, setQty, remove, clear, restore }),
    [lines, add, setQty, remove, clear, restore],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartState {
  const value = useContext(CartContext);
  if (!value) throw new Error('useCart must be used inside <CartProvider>');
  return value;
}
