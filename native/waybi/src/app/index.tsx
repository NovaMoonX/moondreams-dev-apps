import { Redirect } from 'expo-router';

// Signed in, Waybi opens on the map.
export default function Index() {
  return <Redirect href='/map' />;
}
