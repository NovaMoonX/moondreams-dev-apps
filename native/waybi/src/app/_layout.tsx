import '../../global.css';

import { Fredoka_600SemiBold } from '@expo-google-fonts/fredoka';
import { Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold } from '@expo-google-fonts/nunito';
import { NativeUIProvider } from '@moondreams/native-ui';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useCSSVariable } from 'uniwind';

// Pip's splash stays up until the fonts are in, so no screen ever draws in the system font first.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Fredoka_600SemiBold, Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold });
  const background = String(useCSSVariable('--color-background') ?? '');
  const ready = fontsLoaded || fontError !== null;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;
  return (
    <NativeUIProvider>
      <StatusBar style='auto' />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: background } }} />
    </NativeUIProvider>
  );
}
