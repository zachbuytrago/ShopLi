import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { kvGet, kvRemove, kvSet } from '@/lib/kv';

const KEY = 'shopli.pin';
const LOCK_AFTER_MS = 30_000; // locks after this long away from the app

type LockState = {
  /** App lock is for phones: a PIN kept in the phone's encrypted storage. */
  available: boolean;
  enabled: boolean;
  locked: boolean;
  setPin: (pin: string) => Promise<void>;
  clearPin: () => Promise<void>;
  /** true and unlocked if the PIN is right */
  unlock: (pin: string) => boolean;
  lock: () => void;
};

const LockContext = createContext<LockState | null>(null);

export function AppLockProvider({ children }: { children: ReactNode }) {
  const available = Platform.OS !== 'web';
  const [pin, setPinState] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [loaded, setLoaded] = useState(!available);

  useEffect(() => {
    if (!available) return;
    kvGet(KEY).then((stored) => {
      setPinState(stored);
      setLocked(stored !== null);
      setLoaded(true);
    });
  }, [available]);

  // Lock again when the app comes back after being away a while.
  useEffect(() => {
    if (!available || pin === null) return;
    let leftAt: number | null = null;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt = Date.now();
      else if (state === 'active' && leftAt !== null) {
        if (Date.now() - leftAt >= LOCK_AFTER_MS) setLocked(true);
        leftAt = null;
      }
    });
    return () => sub.remove();
  }, [available, pin]);

  const setPin = useCallback(async (next: string) => {
    await kvSet(KEY, next);
    setPinState(next);
  }, []);
  const clearPin = useCallback(async () => {
    await kvRemove(KEY);
    setPinState(null);
    setLocked(false);
  }, []);
  const unlock = useCallback(
    (attempt: string) => {
      if (pin !== null && attempt === pin) {
        setLocked(false);
        return true;
      }
      return false;
    },
    [pin],
  );
  const lock = useCallback(() => setLocked(true), []);

  const value = useMemo<LockState>(
    () => ({ available, enabled: pin !== null, locked: available && locked && pin !== null, setPin, clearPin, unlock, lock }),
    [available, pin, locked, setPin, clearPin, unlock, lock],
  );
  if (!loaded) return null; // a moment on a cold start, so the app never flashes before the lock
  return <LockContext.Provider value={value}>{children}</LockContext.Provider>;
}

export function useAppLock(): LockState {
  const value = useContext(LockContext);
  if (!value) throw new Error('useAppLock must be used inside <AppLockProvider>');
  return value;
}
