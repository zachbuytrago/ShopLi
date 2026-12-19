import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { clearCache } from '@/lib/catalog-cache';
import { kvGet, kvSet } from '@/lib/kv';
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
};

export type Membership = { role: Role; store: StoreSummary };

type AuthState = {
  /** false until we know whether someone is signed in and which stores they belong to */
  ready: boolean;
  session: Session | null;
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
const MEMBERSHIP_SELECT =
  'role, joined_at, stores(id, name, tagline, logo_path, tax_rate, currency, time_zone, allow_cashier_utang)';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    kvGet(ACTIVE_KEY).then(setActiveId); // the store you were last using
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setInitializing(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;

  const load = useCallback(async (uid: string) => {
    const [profile, members] = await Promise.all([
      supabase.from('profiles').select('display_name').eq('id', uid).maybeSingle(),
      supabase.from('store_members').select(MEMBERSHIP_SELECT).eq('user_id', uid).order('joined_at'),
    ]);
    setDisplayName(profile.data?.display_name ?? null);
    const rows = (members.data ?? []) as unknown as {
      role: Role;
      stores: StoreSummary | StoreSummary[] | null;
    }[];
    setMemberships(
      rows.flatMap((row) => {
        const store = Array.isArray(row.stores) ? row.stores[0] : row.stores;
        return store ? [{ role: row.role, store }] : [];
      }),
    );
    setLoadedFor(uid);
  }, []);

  useEffect(() => {
    if (userId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: load the profile and stores after sign-in
      load(userId);
    } else {
      setDisplayName(null);
      setMemberships([]);
      setLoadedFor(null);
    }
  }, [userId, load]);

  const refresh = useCallback(async () => {
    if (userId) await load(userId);
  }, [userId, load]);

  const switchStore = useCallback((storeId: string) => {
    setActiveId(storeId);
    kvSet(ACTIVE_KEY, storeId);
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    await clearCache().catch(() => {}); // a shared phone should not keep the last store's prices
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      ready: !initializing && (userId === null || loadedFor === userId),
      session,
      displayName,
      memberships,
      active: memberships.find((m) => m.store.id === activeId) ?? memberships[0] ?? null,
      switchStore,
      refresh,
      signOut,
    }),
    [initializing, userId, loadedFor, session, displayName, memberships, activeId, switchStore, refresh, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Owner',
  co_manager: 'Co-manager',
  cashier: 'Cashier',
};
