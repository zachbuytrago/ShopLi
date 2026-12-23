import { isAuthRetryableFetchError, type Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { clearCache } from '@/lib/catalog-cache';
import { kvGet, kvRemove, kvSet } from '@/lib/kv';
import { forgetPhotoLinks } from '@/lib/photos';
import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database';

export type Role = Database['public']['Enums']['member_role'];

export type StoreSummary = {
  id: string;
  name: string;
  tagline: string | null;
  logo_path: string | null;
  tax_rate: number;
  currency: string;
  time_zone: string;
  allow_cashier_utang: boolean;
  /** Missing in a copy saved by an older version of the app, which means true. See useCountStock. */
  count_stock?: boolean;
};

export type Membership = { role: Role; store: StoreSummary };

type AuthState = {
  /** false until we know whether someone is signed in and which stores they belong to */
  ready: boolean;
  /** null when signed out, and also while the app is open without a signal (see userId) */
  session: Session | null;
  /** Who is signed in. Still set when the app was opened without a signal, from the copy on this device. */
  userId: string | null;
  /** true when the stores could not be loaded and this device has no saved copy of them */
  loadFailed: boolean;
  displayName: string | null;
  memberships: Membership[];
  /** The store the app is showing. One person can belong to several; switchStore picks which. */
  active: Membership | null;
  switchStore: (storeId: string) => void;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

// Always list columns for stores: invite_code and next_receipt_no are not readable by the app.
const ACTIVE_KEY = 'shopli.activeStore';
const SAVED_USER_KEY = 'shopli.savedUser';
const OPEN_FROM_COPY_AFTER_MS = 4000;
const RETRY_EVERY_MS = 30_000;
const REFRESH_AFTER_MS = 60_000;
const MEMBERSHIP_SELECT =
  'role, joined_at, stores(id, name, tagline, logo_path, tax_rate, currency, time_zone, allow_cashier_utang, count_stock)';

/** Who was signed in last and their stores, kept on this device so the app can open without a signal. */
type SavedUser = { userId: string; displayName: string | null; memberships: Membership[] };

async function readSavedUser(): Promise<SavedUser | null> {
  try {
    const saved = JSON.parse((await kvGet(SAVED_USER_KEY)) ?? 'null') as SavedUser | null;
    return saved?.userId && saved.memberships.length > 0 ? saved : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [offlineUserId, setOfflineUserId] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    kvGet(ACTIVE_KEY).then(setActiveId); // the store you were last using
  }, []);

  useEffect(() => {
    let answered = false;
    /** Opens the app from the copy on this device. Uploads wait until the login has been refreshed. */
    const openFromCopy = async () => {
      const saved = await readSavedUser();
      if (saved) {
        setDisplayName(saved.displayName);
        setMemberships(saved.memberships);
        setLoadedFor(saved.userId);
        setOfflineUserId(saved.userId);
      }
      return saved !== null;
    };
    // A login older than an hour has to be refreshed online, and without a signal that takes about half a
    // minute to give up. Do not keep the counter waiting for it.
    const timer = setTimeout(async () => {
      if (!answered && (await openFromCopy())) setInitializing(false);
    }, OPEN_FROM_COPY_AFTER_MS);

    supabase.auth.getSession().then(async ({ data, error }) => {
      answered = true;
      clearTimeout(timer);
      if (data.session) setSession(data.session);
      else if (isAuthRetryableFetchError(error)) await openFromCopy();
      else setOfflineUserId(null); // really signed out
      setInitializing(false);
    });
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === 'SIGNED_OUT') {
        setOfflineUserId(null);
        kvRemove(SAVED_USER_KEY);
      }
    });
    return () => {
      clearTimeout(timer);
      data.subscription.unsubscribe();
    };
  }, []);

  const sessionUserId = session?.user.id ?? null;
  const userId = sessionUserId ?? offlineUserId;

  const load = useCallback(async (uid: string) => {
    // Show the copy on this device first, so a weak signal does not keep the app on the splash screen.
    const saved = await readSavedUser();
    const copy = saved?.userId === uid ? saved : null;
    if (copy) {
      setDisplayName((now) => now ?? copy.displayName);
      setMemberships((now) => (now.length > 0 ? now : copy.memberships));
      setLoadedFor(uid);
    }
    const [profile, members] = await Promise.all([
      supabase.from('profiles').select('display_name').eq('id', uid).maybeSingle(),
      supabase.from('store_members').select(MEMBERSHIP_SELECT).eq('user_id', uid).order('joined_at'),
    ]);
    if (members.error) {
      // No answer is not the same as "no stores": keep what we have and try again.
      setLoadFailed(true);
      setLoadedFor(uid);
      return;
    }
    const name = profile.data?.display_name ?? copy?.displayName ?? null;
    const rows = members.data as unknown as {
      role: Role;
      stores: StoreSummary | StoreSummary[] | null;
    }[];
    const next = rows.flatMap((row) => {
      const store = Array.isArray(row.stores) ? row.stores[0] : row.stores;
      return store ? [{ role: row.role, store }] : [];
    });
    setDisplayName(name);
    setMemberships(next);
    setLoadFailed(false);
    setLoadedFor(uid);
    await kvSet(SAVED_USER_KEY, JSON.stringify({ userId: uid, displayName: name, memberships: next } satisfies SavedUser));
  }, []);

  useEffect(() => {
    if (sessionUserId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: load the profile and stores after sign-in
      load(sessionUserId);
    } else if (!userId) {
      setDisplayName(null);
      setMemberships([]);
      setLoadedFor(null);
      setLoadFailed(false);
    }
  }, [sessionUserId, userId, load]);

  // The stores could not be loaded: keep trying quietly until the signal is back.
  useEffect(() => {
    if (!loadFailed || !sessionUserId) return;
    const timer = setInterval(() => load(sessionUserId), RETRY_EVERY_MS);
    return () => clearInterval(timer);
  }, [loadFailed, sessionUserId, load]);

  // Coming back to the app picks up store settings the owner changed on another phone.
  const lastRefresh = useRef(0);
  useEffect(() => {
    if (!sessionUserId) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || Date.now() - lastRefresh.current < REFRESH_AFTER_MS) return;
      lastRefresh.current = Date.now();
      load(sessionUserId);
    });
    return () => sub.remove();
  }, [sessionUserId, load]);

  const refresh = useCallback(async () => {
    if (userId) await load(userId);
  }, [userId, load]);

  const switchStore = useCallback((storeId: string) => {
    setActiveId(storeId);
    kvSet(ACTIVE_KEY, storeId);
  }, []);

  const signOut = useCallback(async () => {
    setSession(null);
    setOfflineUserId(null);
    await kvRemove(SAVED_USER_KEY);
    // 'local' signs out this device even without a signal, and leaves the person's other devices signed in.
    await supabase.auth.signOut({ scope: 'local' });
    await forgetPhotoLinks();
    await clearCache().catch(() => {}); // a shared phone should not keep the last store's prices
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      ready: !initializing && (userId === null || loadedFor === userId),
      session,
      userId,
      loadFailed,
      displayName,
      memberships,
      active: memberships.find((m) => m.store.id === activeId) ?? memberships[0] ?? null,
      switchStore,
      refresh,
      signOut,
    }),
    [initializing, userId, loadedFor, loadFailed, session, displayName, memberships, activeId, switchStore, refresh, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}

/** false when the owner turned off Count stock: hide stock numbers, and never block a sale because of them. */
export function useCountStock(): boolean {
  return useAuth().active?.store.count_stock !== false;
}

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Owner',
  co_manager: 'Co-manager',
  cashier: 'Cashier',
};
