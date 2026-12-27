import { Button, Screen, useToast } from '@moondreams/native-ui';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { BackButton, goBack, GroupHeading, useAndroidBack } from '@/circles/parts';
import { useShowError } from '@/debug/DebugDetails';
import { ANSWER_WITHIN_MS, isLooking, isOpenAsk, LOOK_TIMES, minutesLeft } from '@/look/lookModel';
import { answerLook } from '@/look/looks';
import { getWhatLookNeeds, LOOK_NEEDS_LINE, lookMissing, startTrackingForLook } from '@/look/lookTracking';
import { usePermissions } from '@/lib/permissions';
import { LookSettingRow } from '@/look/LookSettingRow';
import { useLookFrom, useLookSetting, useLookClock, useOtherPerson } from '@/look/useLookPerson';

// Look now (#1784), for the person someone wants to look at: what a Look notification opens. An open ask gets Yes or
// No; a running Look shows how long is left and Stop. Below it, whether that person may look again without asking.
export default function LookFromScreen() {
  const { uid: viewer } = useLocalSearchParams<{ uid: string }>();
  const { user } = useAuth();
  const me = user?.uid ?? null;
  const showError = useShowError();
  const { addToast } = useToast();
  const [busy, setBusy] = useState<'yes' | 'no' | 'stop' | null>(null);
  // Anyone can be asked, whatever they share (owner, Dec 23): a yes from someone without location gets it first.
  const permissions = usePermissions();
  const missing = lookMissing(permissions);
  const person = useOtherPerson(me, viewer);
  const look = useLookFrom(me, viewer);
  const setting = useLookSetting(me, viewer);
  const record = look ?? null;
  const now = useLookClock(
    (at) =>
      isLooking(record, at)
        ? (record?.untilMs ?? null)
        : isOpenAsk(record, at)
          ? (record?.askedAt ?? 0) + ANSWER_WITHIN_MS + 1
          : null,
    record,
  );
  const name = person.name ?? 'Someone';
  const open = isOpenAsk(record, now);
  const looking = isLooking(record, now);
  useAndroidBack(goBack);

  const answer = async (choice: 'yes' | 'no' | 'stop') => {
    setBusy(choice);
    try {
      if (choice === 'yes') {
        const need = missing === null ? null : await getWhatLookNeeds(missing);
        // Nothing is shared until the location is there; the ask stays open, and the line says what's missing.
        if (need !== null) return;
        await startTrackingForLook();
      }
      await answerLook(viewer, choice);
      if (choice === 'yes')
        addToast({ title: `${name} can see you Live for ${LOOK_TIMES.LOOK_MIN} min`, type: 'success' });
      if (choice === 'stop') addToast({ title: `${name} can't see you Live anymore`, type: 'success' });
    } catch (error) {
      showError(
        choice === 'stop' ? `Couldn't stop ${name}'s look. Try again.` : `Couldn't send your answer. Try again.`,
        error,
      );
    } finally {
      setBusy(null);
    }
  };

  const title = open
    ? `${name} wants to see where you are right now`
    : looking
      ? `${name} is looking at where you are`
      : 'Nothing to answer';
  const line =
    look === undefined
      ? ' '
      : open
        ? `If you say yes, ${name} sees you Live for ${LOOK_TIMES.LOOK_MIN} min. Only ${name} sees it, not the rest of your circle.`
        : looking && record?.untilMs
          ? `${name} sees you Live for ${minutesLeft(record.untilMs, now)} more min. Only ${name} sees it.`
          : `This ask is over. If ${name} asks again, you'll get a notification.`;

  return (
    <Screen
      className='gap-4 pt-14'
      footer={
        open ? (
          <View className='gap-2'>
            <Button
              testID='look-yes'
              size='full'
              loading={busy === 'yes'}
              disabled={busy !== null}
              onPress={() => answer('yes')}
            >
              {missing ? 'Turn on location' : `Yes, for ${LOOK_TIMES.LOOK_MIN} min`}
            </Button>
            <Button
              testID='look-no'
              variant='tertiary'
              className='w-full'
              loading={busy === 'no'}
              disabled={busy !== null}
              onPress={() => answer('no')}
            >
              Not now
            </Button>
          </View>
        ) : looking ? (
          <Button
            testID='look-stop'
            size='full'
            variant='outline'
            loading={busy === 'stop'}
            disabled={busy !== null}
            onPress={() => answer('stop')}
          >
            Stop now
          </Button>
        ) : undefined
      }
    >
      <BackButton />
      <Text accessibilityRole='header' className='font-title text-foreground text-[30px] leading-[35px]'>
        {look === undefined ? ' ' : title}
      </Text>
      <Text testID='look-from-line' className='text-foreground font-sans text-base'>
        {line}
      </Text>
      {open && missing ? (
        <Text testID='look-needs' className='text-muted-foreground font-sans text-sm'>
          {LOOK_NEEDS_LINE[missing]}
        </Text>
      ) : null}
      {me && person.inCircle ? (
        <>
          <GroupHeading>{`Can ${name} look at you?`}</GroupHeading>
          <LookSettingRow me={me} viewer={viewer} name={name} setting={setting} looking={looking} />
        </>
      ) : null}
    </Screen>
  );
}
