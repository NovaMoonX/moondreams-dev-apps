import { getAuth } from '@react-native-firebase/auth';
import { Redirect, router } from 'expo-router';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { markTold } from '@/looked/told';

// A development screen (waybi://dev/told) that counts the signed-in person as told that people can see when they look
// (src/looked/LookedTold.tsx) and goes straight back, so that one-time message covers no other screens flow
// (.maestro/screens/lib/start.yaml). Release builds send it home.

export default function DevToldScreen() {
  useEffect(() => {
    if (!__DEV__) return;
    const uid = getAuth().currentUser?.uid;
    if (uid) markTold(uid);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, []);
  if (!__DEV__) return <Redirect href='/' />;
  return <Text className='text-foreground p-6 font-sans text-base'>Counting you as told…</Text>;
}
