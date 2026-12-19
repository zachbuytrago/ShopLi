import { Platform, useWindowDimensions } from 'react-native';

import { PhoneShell, WebShell } from '@/components/shells';
import { LockScreen } from '@/components/lock-screen';
import { AppLockProvider } from '@/lib/app-lock';
import { useAuth } from '@/lib/auth';
import { CartProvider } from '@/lib/cart';
import { CatalogProvider } from '@/lib/catalog';
import { SalesSyncProvider } from '@/lib/sync-sales';

// Wide browser windows get the dashboard (sidebar). Phones, and narrow browser windows such as an
// iPhone's "Add to Home Screen" web app, get the counter layout (bottom tabs).
export default function AppLayout() {
  const { width } = useWindowDimensions();
  const { active } = useAuth();
  if (!active) return null;
  const wide = Platform.OS === 'web' && width >= 900;
  // The catalog (products, categories, live updates) is shared by every screen in the app.
  // Changing store remounts everything below, so the catalog and cart never mix two stores.
  return (
    <AppLockProvider>
      <CatalogProvider key={active.store.id} storeId={active.store.id}>
        <SalesSyncProvider>
          <CartProvider>{wide ? <WebShell /> : <PhoneShell />}</CartProvider>
        </SalesSyncProvider>
      </CatalogProvider>
      <LockScreen />
    </AppLockProvider>
  );
}
