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

// Pip's splash stays up until the fonts are in, so no screen ever draws in the system font first.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Fredoka_600SemiBold,
    Nunito_400Regular,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
  });
  const background = String(useCSSVariable('--color-background') ?? '');
  const ready = fontsLoaded || fontError !== null;

  useEffect(() => {
    if (fontError) console.error('Waybi fonts failed to load; showing the system font', fontError);
    if (ready) SplashScreen.hideAsync();
  }, [ready, fontError]);

  if (!ready) return null;
  return (
    <NativeUIProvider>
      <StatusBar style='auto' />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: background } }} />
    </NativeUIProvider>
  );
}
