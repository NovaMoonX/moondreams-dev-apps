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
import { startAppCheck } from '@/lib/firebase/appCheck';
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

// Signed out, only the sign-in screen is reachable; signed in, everything but it. An install older than the version
// gate sees only the update screen.
function Routes() {
  const { user, checking } = useAuth();
  const gate = useVersionGate();
  const background = String(useCSSVariable('--color-background') ?? '');

  useEffect(() => {
    if (!checking) SplashScreen.hideAsync();
  }, [checking]);

  if (checking) return null;
  if (gate.updateRequired) return <UpdateRequired minimum={gate.minimum} storeUrl={gate.storeUrl} />;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: background } }}>
      <Stack.Protected guard={user !== null}>
        <Stack.Screen name='index' />
        <Stack.Screen name='account' />
        <Stack.Screen name='add-phone' />
        <Stack.Screen name='dev/components' />
        <Stack.Screen name='dev/keyboard' />
      </Stack.Protected>
      <Stack.Protected guard={user === null}>
        <Stack.Screen name='sign-in' />
        <Stack.Screen name='sign-in-phone' />
      </Stack.Protected>
    </Stack>
  );
}
