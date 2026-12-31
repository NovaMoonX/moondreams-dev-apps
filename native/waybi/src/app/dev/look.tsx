import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { askDevLook, readDevLook, setDevKeepTabs, setDevPlacesRead } from '@/map/devLook';

// A development screen (waybi://dev/look?lat=39.5&lon=-98.5&zoom=3) that moves the map to a spot and zoom and goes
// straight back, so a screens flow can take the far, state, city and street views (.maestro/screens/map-zooms.yaml).
// `places=all|paged` picks how place ideas read the phone's points (.maestro/timing/map-return-seeded.yaml).
// Release builds send it home.

export default function DevLookScreen() {
  const params = useLocalSearchParams<{
    lat?: string;
    lon?: string;
    zoom?: string;
    places?: string;
    tabs?: string;
  }>();
  const look = readDevLook(params);
  useEffect(() => {
    if (!__DEV__) return;
    if (look) askDevLook(look);
    if (params.places === 'all' || params.places === 'paged') setDevPlacesRead(params.places);
    if (params.tabs === 'keep' || params.tabs === 'detach') setDevKeepTabs(params.tabs === 'keep');
    if (router.canGoBack()) router.back();
    else router.replace('/');
    // A look is asked once per link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.lat, params.lon, params.zoom, params.places, params.tabs]);
  if (!__DEV__) return <Redirect href='/' />;
  return (
    <Text className='text-foreground p-6 font-sans text-base'>
      Moving the map…
    </Text>
  );
}
