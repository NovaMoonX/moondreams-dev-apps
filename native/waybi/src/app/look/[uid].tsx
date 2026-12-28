import { Button, Screen } from '@moondreams/native-ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { BackButton, Copy, goBack, GroupHeading, useAndroidBack } from '@/circles/parts';
import { useGrants } from '@/data/grants';
import { DebugOnly } from '@/debug/DebugBlock';
import { useShowError } from '@/debug/DebugDetails';
import { CallableError } from '@/lib/firebase/callable';
import { isLooking, turnedOffLine, viewerLine, viewerLook, viewerLookChangesAtMs } from '@/look/lookModel';
import { askToLook } from '@/look/looks';
import { LookSettingRow } from '@/look/LookSettingRow';
import { askableNow, useLookFrom, useLookSetting, useMyLook, useLookClock, useOtherPerson } from '@/look/useLookPerson';

// Look now (#1784), from the person asking: ask to see someone Live for a few minutes, wait for their yes, then see
// them on the map. Below it, the same person's own choice about whether that someone may look at them.
// For debug viewers until Look now is checked on phones; the answer screen (look/from) is open to everyone, since a
// notification leads there.
export default function LookRoute() {
  return (
    <DebugOnly fallback={<NotYet />}>
      <LookScreen />
    </DebugOnly>
  );
}

function NotYet() {
  return (
    <Screen className='gap-4 pt-14'>
      <BackButton />
      <Text className='font-title text-foreground text-3xl'>Not ready yet</Text>
      <Text className='font-sans text-muted-foreground text-base'>Look now is still being tested.</Text>
    </Screen>
  );
}

function LookScreen() {
  const { uid: other } = useLocalSearchParams<{ uid: string }>();
  const { user } = useAuth();
  const me = user?.uid ?? null;
  const showError = useShowError();
  const [asking, setAsking] = useState(false);
  const [unheard, setUnheard] = useState(false);
  const person = useOtherPerson(me, other);
  const mine = useMyLook(me, other);
  const theirs = useLookFrom(me, other);
  const setting = useLookSetting(me, other);
  // Their choice about me: a Never turns the button off and says so (owner, Dec 23: transparency over a fake wait).
  const theirChoice = useLookSetting(me === null ? null : other, me ?? '');

  const now = useLookClock((at) => viewerLookChangesAtMs(mine, at), mine);
  const look = viewerLook(mine, now);
  const turnedOff = me !== null && theirChoice === 'never' && look.kind !== 'looking';
  const name = person.name ?? 'They';
  const granted = useGrants(me, [other], true)[other];
  const can = askableNow(person.shared, granted, now);
  useAndroidBack(goBack);

  const ask = async () => {
    setAsking(true);
    setUnheard(false);
    try {
      const answer = await askToLook(other);
      setUnheard(!answer.delivered);
    } catch (error) {
      const reason = error instanceof CallableError ? error.details?.reason : null;
      showError(
        reason === 'tooManyAsks'
          ? `${name} has had a lot of asks this hour. Try again later.`
          : reason === 'alreadyLive'
            ? `You can already see ${name} Live.`
            : reason === 'turnedOff'
              ? turnedOffLine(name)
              : reason === 'notShared'
                ? `You can ask to look at ${name} once they're back from their break.`
                : reason === 'tooSoon'
                  ? `You asked ${name} a moment ago. You can ask again in a few min.`
                  : `Couldn't ask ${name}. Try again.`,
        error,
      );
    } finally {
      setAsking(false);
    }
  };

  const primary =
    look.kind === 'looking' ? (
      <Button size='full' onPress={() => router.navigate('/(tabs)/map')}>
        {`See ${name} on the map`}
      </Button>
    ) : (
      <Button
        testID='look-now'
        size='full'
        loading={asking}
        disabled={asking || look.kind !== 'none' || can !== 'yes' || turnedOff}
        onPress={ask}
      >
        {look.kind === 'waiting' ? 'Waiting for an answer' : 'Look now'}
      </Button>
    );

  return (
    <Screen className='gap-4 pt-14' footer={<View className='gap-2'>{primary}</View>}>
      <BackButton />
      <View className='gap-1'>
        <Text accessibilityRole='header' className='font-title text-foreground text-[30px] leading-[35px]'>
          Look now
        </Text>
        <Text className='text-muted-foreground font-sans text-base'>{person.name ?? ' '}</Text>
      </View>
      <Text testID='look-line' className='text-foreground font-sans text-base'>
        <Copy
          text={
            can === 'alreadyLive' && look.kind !== 'looking'
              ? `You can already see ${name} Live on the **Map**.`
              : turnedOff
                ? turnedOffLine(name)
                : can === 'notShared' && look.kind !== 'looking'
                  ? `${name} is taking a break, so you can ask to look once they're back.`
                  : viewerLine(look, name, now)
          }
        />
      </Text>
      {unheard && look.kind === 'waiting' ? (
        <Text className='text-muted-foreground font-sans text-sm'>
          {`${name}'s phone may not get notifications yet, so they may not see this soon.`}
        </Text>
      ) : null}
      <Text className='text-muted-foreground font-sans text-sm'>{`${name} is notified each time you look.`}</Text>
      {me && person.inCircle ? (
        <>
          <GroupHeading>{`Can ${name} look at you?`}</GroupHeading>
          <LookSettingRow
            me={me}
            viewer={other}
            name={name}
            setting={setting}
            looking={isLooking(theirs ?? null, now)}
          />
        </>
      ) : null}
    </Screen>
  );
}
