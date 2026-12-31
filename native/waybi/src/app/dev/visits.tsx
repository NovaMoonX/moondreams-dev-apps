import { Button, Screen } from '@moondreams/native-ui';
import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import {
  getPlaceVisits,
  type PlaceVisit,
  recordTestVisit,
} from '../../../modules/waybi-tracking';
import { useAuth } from '@/auth/AuthProvider';
import { holdForTest } from '@/places/useWatchPlaces';

// A development screen (waybi://dev/visits) for the emulator check that an arrival recorded with no connection
// reaches the server once the phone is back online (.maestro/ci/visits-offline.yaml). Release builds send it home.

const TEST_PLACE = 'ci-test-place-1';
const PLACE_ID = `own/${TEST_PLACE}`;
// Far out at sea, so no real crossing ever happens there; one circle hears about it until "Nobody hears" is tapped,
// as going Hidden or starting a break everywhere does (.maestro/ci/visits-offline.yaml).
// The person's real places (src/places/useWatchPlaces.ts) wait while this screen is open.
const watch = (heard: boolean) =>
  holdForTest([
    {
      id: PLACE_ID,
      name: 'Test place',
      lat: 0,
      lon: -30,
      radiusM: 100,
      reportTo: heard ? ['ci-test-circle'] : [],
    },
  ]);

export default function VisitsCheck() {
  const [visits, setVisits] = useState<PlaceVisit[]>([]);
  const [heard, setHeard] = useState(true);
  useEffect(() => {
    if (__DEV__) watch(heard);
  }, [heard]);
  useEffect(() => () => holdForTest(null), []);
  useEffect(() => {
    const read = () =>
      setVisits(
        getPlaceVisits(20).filter((v) => v.placeId.endsWith(TEST_PLACE)),
      );
    read();
    const timer = setInterval(read, 1000);
    return () => clearInterval(timer);
  }, []);
  // Whether the database connection is up, so the check waits for airplane mode to really cut it before recording:
  // a write made in the second or two before the phone drops its connection goes at once (Dec 28, #1974).
  const [connected, setConnected] = useState<boolean | null>(null);
  useEffect(
    () =>
      onValue(ref(getDatabase(), '.info/connected'), (snapshot) =>
        setConnected(snapshot.val() === true),
      ),
    [],
  );
  // With this on, the phone keeps a copy of the person's visits, so a read of a visit made offline is answered from that
  // copy; off, it fails (visits-offline.yaml runs the Hidden check both ways, so it can't pass by luck).
  const { user } = useAuth();
  const [keepRead, setKeepRead] = useState(false);
  useEffect(() => {
    if (!keepRead || !user) return undefined;
    return onValue(ref(getDatabase(), `waybi/visits/${user.uid}`), () => undefined);
  }, [keepRead, user]);
  if (!__DEV__) return <Redirect href='/' />;
  const waiting = visits.filter((v) => !v.sent).length;

  return (
    <Screen className='gap-4 pt-6'>
      <Text className='font-title text-foreground text-3xl'>Visits check</Text>
      <Button
        testID='record-test-visit'
        onPress={() => recordTestVisit(PLACE_ID, 'ARRIVE')}
      >
        Record a test arrival
      </Button>
      <Button
        testID='toggle-heard'
        variant='secondary'
        onPress={() => setHeard((now) => !now)}
      >
        {heard ? 'Nobody hears' : 'A circle hears'}
      </Button>
      <Text
        testID='visits-heard'
        className='text-foreground font-sans text-base'
      >
        {heard ? 'Heard by: 1 circle' : 'Heard by: nobody'}
      </Text>
      <Button
        testID='toggle-keep-read'
        variant='secondary'
        onPress={() => setKeepRead((now) => !now)}
      >
        {keepRead ? 'Stop keeping visits' : 'Keep visits on the phone'}
      </Button>
      <Text className='text-foreground font-sans text-base'>
        {keepRead ? 'Visits kept on the phone' : 'Visits not kept on the phone'}
      </Text>
      <Text
        testID='visits-recorded'
        className='text-foreground font-sans text-base'
      >{`Recorded: ${visits.length}`}</Text>
      <Text
        testID='visits-connection'
        className='text-foreground font-sans text-base'
      >
        {connected ? 'Database: connected' : 'Database: not connected'}
      </Text>
      <Text
        testID='visits-waiting'
        className='text-foreground font-sans text-base'
      >{`Waiting to send: ${waiting}`}</Text>
    </Screen>
  );
}
