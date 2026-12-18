import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useWaybiColors } from '@/theme/colors';

export default function RootLayout() {
  const colors = useWaybiColors();
  return (
    <SafeAreaProvider>
      <StatusBar style='auto' />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </SafeAreaProvider>
  );
}
