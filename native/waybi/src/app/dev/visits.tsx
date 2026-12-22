import { Button, Screen } from '@moondreams/native-ui';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import {
  getPlaceVisits,
  type PlaceVisit,
  recordTestVisit,
} from '../../../modules/waybi-tracking';

// A development screen (waybi://dev/visits) for the emulator check that an arrival recorded with no connection
// reaches the server once the phone is back online (.maestro/ci/visits-offline.yaml). Release builds send it home.

const TEST_PLACE = 'ci-test-place-1';

export default function VisitsCheck() {
  const [visits, setVisits] = useState<PlaceVisit[]>([]);
  useEffect(() => {
    const read = () =>
      setVisits(
        getPlaceVisits(20).filter((v) => v.placeId.endsWith(TEST_PLACE)),
      );
    read();
    const timer = setInterval(read, 1000);
    return () => clearInterval(timer);
  }, []);
  if (!__DEV__) return <Redirect href='/' />;
  const waiting = visits.filter((v) => !v.sent).length;

  return (
    <Screen className='gap-4 pt-6'>
      <Text className='font-title text-foreground text-3xl'>Visits check</Text>
      <Button
        testID='record-test-visit'
        onPress={() => recordTestVisit(TEST_PLACE, 'ARRIVE')}
      >
        Record a test arrival
      </Button>
      <Text
        testID='visits-recorded'
        className='text-foreground font-sans text-base'
      >{`Recorded: ${visits.length}`}</Text>
      <Text
        testID='visits-waiting'
        className='text-foreground font-sans text-base'
      >{`Waiting to send: ${waiting}`}</Text>
    </Screen>
  );
}
