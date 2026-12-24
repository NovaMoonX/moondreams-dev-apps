import { Button, Screen, useToast } from '@moondreams/native-ui';
import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { BackButton, goBack, useAndroidBack } from '@/circles/parts';
import { useShowError } from '@/debug/DebugDetails';
import { callFunction } from '@/lib/firebase/callable';
import { useOtherPerson } from '@/look/useLookPerson';

// Ask to check in (#1679), for the person asked: what "Mom is asking how you are" opens. Go Live for 1 hour (a
// one-to-one share with the asker), I'm OK, or Not now. Only this tap shares anything, also on a break or at Watch
// only (owner, Dec 21); the server decides every answer (functions/src/apps/waybi/checkIn.ts). Never an emergency
// service, so the screen says to call emergency services in an emergency.

type Answer = 'live' | 'ok' | 'notNow';
type Ask = { askedAt: number; answer: Answer | null };

/** An ask can be answered for a day (the server's ANSWER_WITHIN_MS). */
const ANSWER_WITHIN_MS = 24 * 60 * 60 * 1000;

function readAsk(value: unknown): Ask | null {
  if (typeof value !== 'object' || value === null) return null;
  const r = value as Record<string, unknown>;
  if (typeof r.askedAt !== 'number') return null;
  const answer = r.answer === 'live' || r.answer === 'ok' || r.answer === 'notNow' ? r.answer : null;
  return { askedAt: r.askedAt, answer };
}

export default function CheckInScreen() {
  const { uid: asker } = useLocalSearchParams<{ uid: string }>();
  const { user } = useAuth();
  const me = user?.uid ?? null;
  const showError = useShowError();
  const { addToast } = useToast();
  const person = useOtherPerson(me, asker);
  const name = person.name ?? 'Someone';
  const [ask, setAsk] = useState<Ask | null | undefined>(undefined);
  const [busy, setBusy] = useState<Answer | null>(null);
  const [now] = useState(() => Date.now());
  useAndroidBack(goBack);

  useEffect(() => {
    if (me === null) return;
    return onValue(
      ref(getDatabase(), `waybi/checkIns/${me}/${asker}`),
      (snapshot) => setAsk(readAsk(snapshot.val())),
      (error) => showError("Couldn't read this check-in.", error),
    ) as () => void;
  }, [me, asker, showError]);

  const open = ask != null && ask.answer === null && now - ask.askedAt <= ANSWER_WITHIN_MS;

  const answer = async (choice: Answer) => {
    setBusy(choice);
    try {
      await callFunction('answerWaybiCheckIn', { from: asker, answer: choice });
      if (choice === 'live') addToast({ title: `${name} can see you Live for 1 hour`, type: 'success' });
      if (choice === 'ok') addToast({ title: `${name} knows you're OK`, type: 'success' });
    } catch (error) {
      showError("Couldn't send your answer. Try again.", error);
    } finally {
      setBusy(null);
    }
  };

  const line =
    ask === undefined
      ? ' '
      : open
        ? `Only your answer shares anything. **Go Live** lets ${name} alone see where you are, for 1 hour.`
        : ask?.answer === 'live'
          ? `You went Live for ${name} for 1 hour.`
          : ask?.answer === 'ok'
            ? `You told ${name} you're OK.`
            : ask?.answer === 'notNow'
              ? `You said not now. ${name} wasn't told.`
              : `This check-in is over. If ${name} asks again, you'll get a notification.`;

  return (
    <Screen
      className='gap-4 pt-14'
      footer={
        open ? (
          <View className='gap-2'>
            <Button testID='check-in-live' size='full' loading={busy === 'live'} disabled={busy !== null} onPress={() => answer('live')}>
              Go Live for 1 hour
            </Button>
            <Button testID='check-in-ok' size='full' variant='outline' loading={busy === 'ok'} disabled={busy !== null} onPress={() => answer('ok')}>
              {"I'm OK"}
            </Button>
            <Button
              testID='check-in-not-now'
              variant='tertiary'
              className='w-full'
              loading={busy === 'notNow'}
              disabled={busy !== null}
              onPress={() => answer('notNow')}
            >
              Not now
            </Button>
          </View>
        ) : undefined
      }
    >
      <BackButton />
      <Text accessibilityRole='header' className='font-title text-foreground text-[30px] leading-[35px]'>
        {ask === undefined ? ' ' : open ? `${name} is asking how you are` : 'Check-in'}
      </Text>
      <Text testID='check-in-line' className='text-foreground font-sans text-base'>
        {line.split(/\*\*(.+?)\*\*/).map((part, index) =>
          index % 2 === 1 ? (
            <Text key={index} className='font-sans-extrabold text-foreground'>
              {part}
            </Text>
          ) : (
            part
          ),
        )}
      </Text>
      {open ? (
        <Text className='text-muted-foreground font-sans text-sm'>
          {"Waybi isn't an emergency service. In an emergency, call your local emergency number."}
        </Text>
      ) : null}
    </Screen>
  );
}
