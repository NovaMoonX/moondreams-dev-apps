import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Text } from 'react-native';

import type { MyLive } from '@/live/myLive';
import { setTrialMyLive } from '@/live/myLiveStore';

// A development screen (waybi://dev/slowed?show=battery) that puts one of the slowed Live cards on the map, for a
// screens flow (.maestro/screens/live-slowed.yaml), since an emulator's own battery would have to run low. `battery`,
// `saver`, `both` and `kept` are with a build that can keep normal speed; `plain` is one that can't yet; `end` stops.
// Goes straight back. Release builds send it home.

const BASE: MyLive = { battery: true, saver: false, isKept: false, canKeep: true, hasChoice: true, isLimited: false };
const SHOWS: Record<string, MyLive> = {
  battery: BASE,
  saver: { ...BASE, battery: false, saver: true, canKeep: false, isLimited: true },
  both: { ...BASE, saver: true },
  kept: { ...BASE, isKept: true },
  plain: { ...BASE, canKeep: false, hasChoice: false },
};

export default function DevSlowedScreen() {
  const { show } = useLocalSearchParams<{ show?: string }>();
  useEffect(() => {
    if (!__DEV__) return;
    setTrialMyLive(SHOWS[show ?? ''] ?? null);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [show]);
  if (!__DEV__) return <Redirect href='/' />;
  return <Text>Showing a slowed Live card</Text>;
}
