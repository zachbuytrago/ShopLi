import { Baloo2_700Bold, Baloo2_800ExtraBold, useFonts } from '@expo-google-fonts/baloo-2';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { NoConnection } from '@/components/no-connection';
import { AuthProvider, useAuth } from '@/lib/auth';

SplashScreen.preventAutoHideAsync();

function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  const { ready, userId, active, loadFailed } = useAuth();
  const show = ready && fontsReady;

  useEffect(() => {
    if (show) SplashScreen.hideAsync();
  }, [show]);

  if (!show) return null; // the splash screen stays up until we know who is signed in and the heading font is in

  const signedIn = userId !== null;
  const hasStore = active !== null;

  // Signed in, but we could not find out which stores: that is a lost connection, not a new account.
  if (signedIn && !hasStore && loadFailed) return <NoConnection />;

  // Logging in or out goes straight to the right group. Going through index first left the phone on an empty
  // white screen after logging out; the key also gives each group a fresh stack, as if the app had just opened.
  const group = !signedIn ? '(auth)' : hasStore ? '(app)' : '(onboarding)';

  return (
    <Stack key={group} screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Protected guard={!signedIn} redirectTo={group}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !hasStore} redirectTo={group}>
        <Stack.Screen name="(onboarding)" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && hasStore} redirectTo={group}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  // If the font fails to load, carry on with the system font rather than keeping the splash screen up.
  const [fontsLoaded, fontError] = useFonts({ Baloo2_700Bold, Baloo2_800ExtraBold });
  return (
    <AuthProvider>
      <StatusBar style="light" />
      <RootNavigator fontsReady={fontsLoaded || !!fontError} />
    </AuthProvider>
  );
}
