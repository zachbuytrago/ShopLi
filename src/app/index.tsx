import { Redirect } from 'expo-router';
import { Platform } from 'react-native';

import { useAuth } from '@/lib/auth';

// "/" sends you to the right place: sign-in, store setup, or the app's first screen.
export default function Index() {
  const { session, active } = useAuth();
  if (!session) return <Redirect href="/login" />;
  if (!active) return <Redirect href="/welcome" />;
  return <Redirect href={Platform.OS === 'web' ? '/home' : '/scan'} />;
}
