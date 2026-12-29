import { Redirect } from 'expo-router';

import { PipOverApp } from '@/versionGate/OpeningCover';

// A development screen (waybi://dev/opening) that holds Pip's cover still: on a real start it's gone within a second
// or so, too short to picture (.maestro/screens/opening.yaml). Release builds send it home.

export default function DevOpeningScreen() {
  if (!__DEV__) return <Redirect href='/' />;
  return <PipOverApp />;
}
