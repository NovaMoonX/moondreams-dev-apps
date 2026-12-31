import { Button, Screen, useToast } from '@moondreams/native-ui';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { BackButton, goBack } from '@/circles/parts';
import { UNNAMED } from '@/components/PersonRow';
import { useShowError } from '@/debug/DebugDetails';
import { CallableError } from '@/lib/firebase/callable';
import { answerDayAsk, openAsks, useAsksToMe } from '@/history/dayChoices';
import { Note } from '@/history/DayParts';
import { useNow } from '@/history/days';
import { usePeopleInMyCircles } from '@/history/peopleDays';

// Answering an ask to see your day (owner, Dec 25, drawing 4c), opened from "Maya asked to see your day". Yes shares
// your day with Maya alone, from today on; Not now tells her nothing, and to her it looks the same as no answer.

const firstName = (name: string | null) =>
  (name ?? UNNAMED).trim().split(/\s+/)[0] || UNNAMED;

export default function DayAskScreen() {
  const { uid: asker } = useLocalSearchParams<{ uid: string }>();
  const { user } = useAuth();
  const me = user?.uid ?? null;
  const people = usePeopleInMyCircles(me);
  const name = firstName(people?.find((p) => p.uid === asker)?.name ?? null);
  const asks = useAsksToMe(me);
  const now = useNow();
  const open =
    asks.value === undefined
      ? undefined
      : openAsks(asks.value, now).some((a) => a.asker === asker);
  const [busy, setBusy] = useState<'yes' | 'notNow' | null>(null);
  const showError = useShowError();
  const { addToast } = useToast();

  const answer = async (choice: 'yes' | 'notNow') => {
    if (!asker) return;
    setBusy(choice);
    try {
      await answerDayAsk(asker, choice);
      if (choice === 'yes')
        addToast({
          title: `Sharing your day with ${name}`,
          description: 'From today on. Earlier days stay private.',
        });
      goBack();
    } catch (error) {
      if (
        error instanceof CallableError &&
        error.code === 'functions/failed-precondition'
      ) {
        addToast({
          title: `${name} isn't in your circles any more`,
          type: 'info',
        });
        goBack();
      } else showError("Couldn't send your answer. Try again.", error);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen className='gap-5 pt-14'>
      <View testID='day-ask-screen' className='gap-5'>
        <BackButton />
        <Text
          accessibilityRole='header'
          className='font-title text-foreground text-[30px] leading-[36px]'
        >
          {`${name} asked`}
        </Text>
        {open === undefined || people === undefined ? null : open ? (
          <>
            <Note
              title={`${name} asked to see your day`}
              line={`If you say yes, only ${name} sees it, from today on. Earlier days stay private. ${name} would see only what they could see of you at the time: where you stopped and the way you went while they saw you on the map.`}
            />
            <View className='gap-3'>
              <Button
                testID='day-ask-yes'
                size='full'
                loading={busy === 'yes'}
                disabled={busy !== null}
                onPress={() => answer('yes')}
              >
                {`Share with ${name}`}
              </Button>
              <Button
                testID='day-ask-not-now'
                size='full'
                variant='outline'
                loading={busy === 'notNow'}
                disabled={busy !== null}
                onPress={() => answer('notNow')}
              >
                Not now
              </Button>
            </View>
          </>
        ) : (
          <Note
            title='Nothing to answer'
            line={`There's no ask from ${name} waiting, or you already answered it.`}
          />
        )}
      </View>
    </Screen>
  );
}
