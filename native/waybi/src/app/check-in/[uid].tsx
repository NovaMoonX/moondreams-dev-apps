import { Button, Screen } from '@moondreams/native-ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { useCheckIn } from '@/checkIn/useCheckIn';
import { goBack, PageHeader, useAndroidBack } from '@/circles/parts';
import { useMyCircles } from '@/data/alerts';
import { useMyBlocks } from '@/data/blocks';
import { ANSWER_WITHIN_MS } from '@/data/checkIns';
import { useShowError } from '@/debug/DebugDetails';
import { callFunction } from '@/lib/firebase/callable';

// Ask to check in (#1679), for the person asked: what "Kai is asking how you are" opens. Go Live for 1 hour (a
// one-to-one share with the asker alone), I'm OK, or Not now, stacked. Only this tap shares anything, also on a break or
// Hidden (owner, Dec 21); the server decides every answer (functions/src/apps/waybi/checkIn.ts) and keeps a block from
// showing. Never an emergency service, so the screen says to call emergency services in an emergency (Apple 5.1.5).

type Answer = 'live' | 'ok' | 'notNow';

export default function CheckInScreen() {
  const { uid: asker = '' } = useLocalSearchParams<{ uid: string }>();
  const { user } = useAuth();
  const me = user?.uid ?? '';
  const showError = useShowError();
  const { circles } = useMyCircles(me);
  const record = useCheckIn(me || null, asker || null);
  // Someone blocked since they asked can't be answered (the server refuses it), so this says so in place of the buttons;
  // the buttons wait for the blocks to be read, so they never show for a moment and go.
  const { blocks } = useMyBlocks(me || null);
  const isBlocked = blocks !== null && Object.hasOwn(blocks, asker);
  const [busy, setBusy] = useState<Answer | null>(null);
  const [said, setSaid] = useState<Answer | null>(null);
  const [nowMs] = useState(() => Date.now());
  useAndroidBack(goBack);

  const name = useMemo(
    () => circles?.flatMap((circle) => circle.members).find((member) => member.uid === asker)?.name ?? 'Someone',
    [circles, asker],
  );
  const open = blocks !== null && !isBlocked && !!record && record.answer === null && said === null && nowMs - record.askedAt <= ANSWER_WITHIN_MS;
  const answered = said ?? record?.answer ?? null;

  const answer = async (choice: Answer) => {
    setBusy(choice);
    try {
      await callFunction('answerWaybiCheckIn', { from: asker, answer: choice });
      // No message over the page: it covered the title and back button and said what the line below says (Dec 30).
      setSaid(choice);
    } catch (error) {
      showError("Couldn't send your answer. Try again.", error);
    } finally {
      setBusy(null);
    }
  };

  const line =
    record === undefined
      ? ' '
      : isBlocked
        ? `You blocked ${name}, so you can't answer this check-in.`
        : open
          ? `Go Live lets only ${name} see where you are, for 1 hour.`
          : answered === 'live'
            ? `${name} can see you Live for 1 hour.`
            : answered === 'ok'
              ? `${name} knows you're OK.`
              : answered === 'notNow'
                ? `${name} isn't told.`
                : `This check-in is over. If ${name} asks again, you'll be notified.`;

  return (
    <Screen
      className='gap-4 pt-3'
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
              size='full'
              variant='tertiary'
              loading={busy === 'notNow'}
              disabled={busy !== null}
              onPress={() => answer('notNow')}
            >
              Not now
            </Button>
          </View>
        ) : record === undefined ? undefined : (
          // Once answered, over or blocked, a way on to the map, so the page is never a dead end (Dec 30).
          <Button testID='check-in-done' size='full' onPress={() => router.replace('/')}>
            Done
          </Button>
        )
      }
    >
      <View testID='check-in-screen' className='gap-4'>
        <PageHeader title={record === undefined ? ' ' : open ? `${name} is asking how you are` : 'Check-in'} />
        <Text testID='check-in-line' className='text-foreground font-sans text-base'>
          {line}
        </Text>
        {open ? (
          <Text className='text-muted-foreground font-sans text-sm'>
            {"Waybi isn't an emergency service. In an emergency, call your local emergency number."}
          </Text>
        ) : null}
      </View>
    </Screen>
  );
}
