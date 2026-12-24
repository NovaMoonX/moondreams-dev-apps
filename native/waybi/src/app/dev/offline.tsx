import { getDatabase, goOffline, goOnline } from '@react-native-firebase/database';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Text } from 'react-native';

// A development screen (waybi://dev/offline?on=1, or on=0) that cuts the app's database connection, or brings it
// back, and goes straight back, so a Maestro flow can make a change with no signal (.maestro/screens/not-sent.yaml,
// #1832). The phone's own network stays as it is. Release builds send it home.

export default function OfflineSwitch() {
  const { on } = useLocalSearchParams<{ on?: string }>();
  useEffect(() => {
    if (!__DEV__) return;
    const db = getDatabase();
    if (on === '0') goOnline(db);
    else goOffline(db);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [on]);
  if (!__DEV__) return <Redirect href='/' />;
  return <Text className='font-sans text-foreground p-6 text-base'>{on === '0' ? 'Back online…' : 'Going offline…'}</Text>;
}
