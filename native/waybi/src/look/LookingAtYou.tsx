import { Button, cn } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useShowError } from '@/debug/DebugDetails';

import { type LookRecord, LOOKING_AT_YOU, lookersNow, minutesLeft } from './lookModel';
import { answerLook, watchLooksAtMe } from './looks';
import { useLookClock, useOtherPerson } from './useLookPerson';

/**
 * For the person being looked at (#1784): while any Look of them runs, one plain line for each person looking, with
 * Stop. It shows on the map and on the Sharing tab, so being Live because of a Look is never a surprise. Nothing
 * shows while nobody is looking.
 */
export function LookingAtYou({ me, className }: { me: string | null; className?: string }) {
  const [atMe, setAtMe] = useState<Record<string, LookRecord>>({});
  useEffect(() => {
    if (me === null) return;
    const stop = watchLooksAtMe(me, setAtMe, (error) => console.warn("Look: couldn't read who is looking at you", error));
    return () => {
      stop();
      setAtMe({});
    };
  }, [me]);
  const now = useLookClock((at) => lookersNow(atMe, at)[0]?.untilMs ?? null, atMe);
  const lookers = lookersNow(atMe, now);
  if (me === null || lookers.length === 0) return null;
  return (
    <View testID='looking-at-you' className={cn('gap-2', className)}>
      {lookers.map(({ uid, untilMs }) => (
        <LookerRow key={uid} me={me} viewer={uid} minutes={minutesLeft(untilMs, now)} />
      ))}
    </View>
  );
}

function LookerRow({ me, viewer, minutes }: { me: string; viewer: string; minutes: number }) {
  const showError = useShowError();
  const [busy, setBusy] = useState(false);
  const name = useOtherPerson(me, viewer).name ?? 'Someone';

  const stop = async () => {
    setBusy(true);
    try {
      await answerLook(viewer, 'stop');
    } catch (error) {
      showError(`Couldn't stop ${name}'s look. Try again.`, error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className='bg-popover border-border min-h-[52px] flex-row items-center gap-3 rounded-[18px] border py-2 pl-4 pr-2'>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={`${name} ${LOOKING_AT_YOU}, for ${minutes} more min. Open to see more.`}
        onPress={() => router.push({ pathname: '/look/from/[uid]', params: { uid: viewer } })}
        className='min-w-0 flex-1'
      >
        <Text className='text-foreground font-sans text-base'>
          <Text className='font-sans-extrabold'>{name}</Text> {LOOKING_AT_YOU}
        </Text>
        <Text className='text-muted-foreground font-sans text-sm'>{`Only ${name} sees you Live, for ${minutes} more min.`}</Text>
      </Pressable>
      <Button
        testID='looking-at-you-stop'
        size='sm'
        variant='outline'
        loading={busy}
        disabled={busy}
        accessibilityLabel={`Stop ${name}'s look`}
        onPress={stop}
      >
        Stop
      </Button>
    </View>
  );
}
