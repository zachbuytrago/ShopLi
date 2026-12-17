import { Platform, useWindowDimensions } from 'react-native';

import { PhoneShell, WebShell } from '@/components/shells';

// Wide browser windows get the dashboard (sidebar). Phones, and narrow browser windows such as an
// iPhone's "Add to Home Screen" web app, get the counter layout (bottom tabs).
export default function AppLayout() {
  const { width } = useWindowDimensions();
  const wide = Platform.OS === 'web' && width >= 900;
  return wide ? <WebShell /> : <PhoneShell />;
}
