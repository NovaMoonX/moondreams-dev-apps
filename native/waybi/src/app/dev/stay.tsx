import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { endTrialStay, startTrialStay } from '@/places/trialStay';

// A development screen (waybi://dev/stay?lat=40.68&lon=-73.93&mode=long) that pretends the phone has stayed at a spot,
// for a screens flow of the place offer (.maestro/screens/place-ideas.yaml): mode=long is 13 hours there, mode=days an
// hour on each of three days this week, mode=end stops pretending. Goes straight back. Release builds send it home.

export default function DevStayScreen() {
  const params = useLocalSearchParams<{
    lat?: string;
    lon?: string;
    mode?: string;
  }>();
  useEffect(() => {
    if (!__DEV__) return;
    const lat = Number(params.lat);
    const lng = Number(params.lon);
    if (params.mode === 'end') endTrialStay();
    else if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 85 &&
      Math.abs(lng) <= 180
    )
      startTrialStay({ lat, lng }, params.mode === 'days' ? 'days' : 'long');
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [params.lat, params.lon, params.mode]);
  if (!__DEV__) return <Redirect href='/' />;
  return (
    <Text className='text-foreground p-6 font-sans text-base'>
      Pretending a stay…
    </Text>
  );
}
