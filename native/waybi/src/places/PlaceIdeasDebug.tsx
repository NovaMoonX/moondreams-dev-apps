import { Button } from '@moondreams/native-ui';
import { useState } from 'react';
import { Text, View } from 'react-native';

import {
  getPointsBetween,
  isTrackingAvailable,
} from '../../modules/waybi-tracking';
import { DebugBlock } from '@/debug/DebugBlock';

import { forgetSuggestionMemory } from './suggestionsStore';
import { endTrialStay, startTrialStay, useTrialStay } from './trialStay';

/**
 * For debug viewers on Your account: try the "You've been here a while" card without waiting hours. It pretends a stay
 * at the phone's latest kept spot until the app closes (./trialStay.ts); the map then shows the card if the rules say
 * so. Forgetting clears every "Not here", the last ask and the kept stops on this phone, as signing out does.
 */
export function PlaceIdeasDebug() {
  const trial = useTrialStay();
  const [note, setNote] = useState<string | null>(null);
  const pretend = (mode: 'long' | 'days') => {
    const now = Date.now();
    const last = isTrackingAvailable
      ? getPointsBetween(now - 24 * 60 * 60 * 1000, now).at(-1)
      : undefined;
    if (!last) return setNote('No spot kept on this phone yet.');
    startTrialStay({ lat: last.lat, lng: last.lon }, mode);
    setNote('Open the map to see it.');
  };
  return (
    <DebugBlock title='Place ideas'>
      <View className='gap-2 pt-1'>
        <Button size='sm' variant='outline' onPress={() => pretend('long')}>
          Pretend 13 hours here
        </Button>
        <Button size='sm' variant='outline' onPress={() => pretend('days')}>
          Pretend a third day this week
        </Button>
        {trial ? (
          <Button size='sm' variant='outline' onPress={endTrialStay}>
            Stop pretending
          </Button>
        ) : null}
        <Button
          size='sm'
          variant='outline'
          onPress={() =>
            void forgetSuggestionMemory().then(() =>
              setNote('Forgot every Not here on this phone.'),
            )
          }
        >
          Forget place ideas
        </Button>
        {note ? (
          <Text className='text-muted-foreground font-sans text-xs'>
            {note}
          </Text>
        ) : null}
      </View>
    </DebugBlock>
  );
}
