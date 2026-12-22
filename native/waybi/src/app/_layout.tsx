import '../../global.css';

// Each weight from its own path: the packages' index would bundle all 21 font files into every build and update.
import { Fredoka_600SemiBold } from '@expo-google-fonts/fredoka/600SemiBold';
import { Nunito_400Regular } from '@expo-google-fonts/nunito/400Regular';
import { Nunito_600SemiBold } from '@expo-google-fonts/nunito/600SemiBold';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { Nunito_800ExtraBold } from '@expo-google-fonts/nunito/800ExtraBold';
import { NativeUIProvider } from '@moondreams/native-ui';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useCSSVariable } from 'uniwind';

import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { DebugDetailsProvider } from '@/debug/DebugDetails';
import { useRememberTimeZone } from '@/history/timeZone';
import { startAppCheck } from '@/lib/firebase/appCheck';
import { useAfterSignIn } from '@/onboarding/afterSignIn';
import { useDeviceToken } from '@/lib/notifications/deviceToken';
import { markIntroSeen, useIntroSeen } from '@/onboarding/introSeen';
import { startRoute } from '@/onboarding/startRoute';
import { UpdateRequired } from '@/versionGate/UpdateRequired';
import { useVersionGate } from '@/versionGate/versionGate';

// Pip's splash stays up until the fonts are in and any earlier sign-in is restored, so no screen draws in the
// system font or flashes the sign-in screen first.
SplashScreen.preventAutoHideAsync();
startAppCheck();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Fredoka_600SemiBold,
    Nunito_400Regular,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
  });
  useEffect(() => {
    if (fontError) console.error('Waybi fonts failed to load; showing the system font', fontError);
  }, [fontError]);

  if (!fontsLoaded && fontError === null) return null;
  return (
    <NativeUIProvider>
      <AuthProvider>
        <DebugDetailsProvider>
          <StatusBar style='auto' />
          <Routes />
        </DebugDetailsProvider>
      </AuthProvider>
    </NativeUIProvider>
  );
}

// Signed out, only the sign-in screens are reachable, with the welcome intro in front of them until this phone has
// been through it once; signed in, everything but them. An install older than the version gate sees only the update
// screen.
function Routes() {
  const { user, checking } = useAuth();
  const introSeen = useIntroSeen();
  const gate = useVersionGate();
  const background = String(useCSSVariable('--color-background') ?? '');
  const popover = String(useCSSVariable('--color-popover') ?? '');
  const ready = !checking && introSeen !== null;
  // Signed in with no circle yet, Home moves on to start-or-join (or to an invite link that came before sign-in).
  useAfterSignIn(ready && !gate.updateRequired);
  useDeviceToken(user?.uid ?? null);
  useRememberTimeZone(user?.uid ?? null);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  // Someone with an account already knows what Waybi is: after signing out they land on sign-in.
  useEffect(() => {
    if (user !== null && introSeen === false) markIntroSeen();
  }, [user, introSeen]);

  if (!ready) return null;
  if (gate.updateRequired) return <UpdateRequired minimum={gate.minimum} storeUrl={gate.storeUrl} />;
  // Every guard names where a blocked screen goes. Without one, Expo Router falls back to the shortest route name
  // (sign-in beat welcome), not the first screen written here, so a fresh install skipped the intro. Both groups go
  // to `start`, so signing in and out always lands where startRoute says: a screen that draws something, never one
  // that only redirects (signing back in by phone on iOS once showed a blank screen, #1653).
  const start = startRoute({ signedIn: user !== null, introSeen: introSeen === true });
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: background } }}>
      <Stack.Protected guard={user !== null} redirectTo={start}>
        <Stack.Screen name='index' />
        <Stack.Screen name='(tabs)' />
        <Stack.Screen name='account' />
        <Stack.Screen name='add-phone' />
        <Stack.Screen name='onboarding/start-or-join' />
        <Stack.Screen name='onboarding/start' />
        <Stack.Screen name='onboarding/join' />
        <Stack.Screen name='onboarding/ready' />
        <Stack.Screen name='circles/index' />
        <Stack.Screen name='circles/[cid]' />
        {/* A person's page is a sheet over the map (canvas ScreenPerson), dragged down or Back to close. Opened by a push
            from a cold start it is the only screen, with no map under it, so it is a full screen there. */}
        <Stack.Screen
          name='person/[id]'
          options={({ route, navigation }) =>
            navigation.getState()?.routes[0]?.key === route.key
              ? {}
              : {
                  presentation: 'formSheet',
                  sheetAllowedDetents: [0.56, 0.95],
                  sheetInitialDetentIndex: 0,
                  sheetCornerRadius: 28,
                  sheetGrabberVisible: false,
                  contentStyle: { backgroundColor: popover },
                }
          }
        />
        <Stack.Screen name='alerts/index' />
        <Stack.Screen name='alerts/[uid]' />
        <Stack.Screen name='tracking' />
        <Stack.Screen name='dev/components' />
        <Stack.Screen name='dev/keyboard' />
        <Stack.Screen name='dev/theme' />
      </Stack.Protected>
      <Stack.Protected guard={user === null} redirectTo={start}>
        {/* Once the intro is seen (Skip, the last page or "I already have an account"), the welcome gives way to
            sign-in in the same render. */}
        <Stack.Protected guard={!introSeen} redirectTo='sign-in'>
          <Stack.Screen name='welcome' />
        </Stack.Protected>
        <Stack.Screen name='sign-in' />
        <Stack.Screen name='sign-in-phone' />
      </Stack.Protected>
    </Stack>
  );
}
