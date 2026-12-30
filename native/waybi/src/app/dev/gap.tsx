import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { setTrialGap } from '@/sharingGap/trialGap';

// A development screen (waybi://dev/gap?show=back) that puts one of the sharing cards on the map, for a screens flow
// (.maestro/screens/power-saving.yaml): starting, failed, back, saving, or end to stop. Goes straight back. Release
// builds send it home.

const HOUR = 60 * 60 * 1000;

export default function DevGapScreen() {
  const { show } = useLocalSearchParams<{ show?: string }>();
  useEffect(() => {
    if (!__DEV__) return;
    const nowMs = Date.now();
    const gap = { fromMs: nowMs - 8 * HOUR, toMs: null, saver: true };
    // Far enough ahead that the card stays up for its picture.
    if (show === 'starting') setTrialGap({ kind: 'starting', gap, sinceMs: nowMs + HOUR });
    else if (show === 'failed') setTrialGap({ kind: 'failed', gap });
    else if (show === 'back') setTrialGap({ kind: 'back', gap: { ...gap, toMs: nowMs } });
    else if (show === 'saving') setTrialGap({ kind: 'saving' });
    else setTrialGap(null);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [show]);
  if (!__DEV__) return <Redirect href='/' />;
  return <Text>Showing a sharing card</Text>;
}
