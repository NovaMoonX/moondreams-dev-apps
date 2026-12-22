import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Text } from 'react-native';
import { Uniwind } from 'uniwind';

// A development screen (waybi://dev/theme?to=dark, light or system) that switches the app between light and dark and
// goes straight back, so a Maestro flow can switch the theme with the map open (.maestro/ci/map-theme.yaml).
// Uniwind's setTheme goes through React Native's Appearance, which on Android sets the app's night mode: the same
// uiMode change the system's own switch delivers to the open map. Release builds send it home.

export default function ThemeSwitch() {
  const { to } = useLocalSearchParams<{ to?: string }>();
  useEffect(() => {
    if (!__DEV__) return;
    Uniwind.setTheme(to === 'dark' || to === 'light' ? to : 'system');
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [to]);
  if (!__DEV__) return <Redirect href='/' />;
  return <Text className='font-sans text-foreground p-6 text-base'>{`Switching to ${to ?? 'system'}…`}</Text>;
}
